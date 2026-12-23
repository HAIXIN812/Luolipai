/**
 * 洛阳理工学院「校园一卡通」（http://ecard.lit.edu.cn/homesso/openHomePage）安卓端服务实现
 *
 * - 与「智慧用电」（zhyd.sec.lit.edu.cn）共享同一套洛阳理工统一身份认证（ids.lit.edu.cn）。
 * - 所有隐藏 WebView 静默换票均经 sharedEngineQueue 串行调度，杜绝与电费/学习通并发踩踏。
 * - 提供 prepareNctWater()：在进入 NCT 水控（thirdredirect/thirdurl）前校验或静默续签 ecard 会话，
 *   避免旧 JSESSIONID 直跳 thirdredirect 触发 CAS 参数丢失而出现首次 404。
 */
import { CapacitorHttp } from '@capacitor/core'
import { createInFlightCoalescer, type EnginePriority } from '../android/lib/engine-queue.ts'
import type { CardInfo } from '../types.ts'
import {
  authorizeLitOverlay,
  defaultLitCasRuntime,
  getHostCookieHeader,
  LIT_MOBILE_UA,
  loadLitPageViaWebView,
  readStorageJson,
  removeStorageKey,
  silentLitCasSso,
  writeStorageJson,
  type LitCasRuntime
} from './cas-sso.ts'
import {
  isLitCardErrorPage,
  LIT_ECARD_HOME_URL,
  LIT_ECARD_ORIGIN,
  parseLitCardHtml
} from './card-parser.ts'

export { isLitCardErrorPage, LIT_ECARD_HOME_URL, LIT_ECARD_ORIGIN, parseLitCardHtml }

const CARD_CACHE_KEY = 'lit.cache.card'
const DEFAULT_NCT_FRESH_MS = 90 * 1000

export type NctWaterPrepareResult =
  | { status: 'ready'; url: string; card: CardInfo; refreshed: boolean }
  | { status: 'auth_required'; card: CardInfo | null }

export interface LitCardHttpResponse {
  status: number
  url: string
  html: string
  hasSetCookie: boolean
}

export interface CreateLitCardServiceOptions {
  runtime?: LitCasRuntime
  httpGet?: (url: string, headers: Record<string, string>) => Promise<LitCardHttpResponse>
  now?: () => number
  liveFreshMs?: number
}

function readCachedCard(): CardInfo | null {
  return readStorageJson<CardInfo>(CARD_CACHE_KEY)
}

function writeCachedCard(info: CardInfo): void {
  writeStorageJson(CARD_CACHE_KEY, info)
}

function isEcardReadyUrl(url: string): boolean {
  return /^https?:\/\/ecard\.lit\.edu\.cn\/homesso\/openHomePage/i.test(url) && !/ticket=/i.test(url)
}

function responseHasSetCookie(headers?: Record<string, unknown>): boolean {
  if (!headers || typeof headers !== 'object') return false
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'set-cookie' && v && String(v).trim()) {
      return true
    }
  }
  return false
}

async function defaultHttpGet(url: string, headers: Record<string, string>): Promise<LitCardHttpResponse> {
  const res = await CapacitorHttp.get({
    url,
    headers,
    connectTimeout: 15000,
    readTimeout: 15000
  })
  return {
    status: res.status,
    url: typeof res.url === 'string' ? res.url : '',
    html: typeof res.data === 'string' ? res.data : String(res.data ?? ''),
    hasSetCookie: responseHasSetCookie(res.headers as Record<string, unknown> | undefined)
  }
}

export interface LitCardService {
  refresh(opts?: { priority?: EnginePriority; forceWebViewWarm?: boolean }): Promise<CardInfo>
  prepareNctWater(): Promise<NctWaterPrepareResult>
  authorize(): Promise<boolean>
  cached(): CardInfo | null
  /** 仅清理本地业务缓存与内存验活时间戳，保留 CAS / 一卡通登录态 Cookie */
  clearCache(): Promise<void>
  /** 退出登录或切号：递增代际拦截在途回写，并清理本地缓存与站点 Cookie */
  clearSession(): Promise<void>
  /** 兼容旧调用，等价于 clearSession() */
  clear(): Promise<void>
}

export function createLitCapacitorCardService(options: CreateLitCardServiceOptions = {}): LitCardService {
  const runtime = options.runtime ?? defaultLitCasRuntime
  const httpGet = options.httpGet ?? defaultHttpGet
  const now = options.now ?? (() => Date.now())
  const liveFreshMs = options.liveFreshMs ?? DEFAULT_NCT_FRESH_MS
  const coalescer = createInFlightCoalescer()

  let generation = 0
  let lastLiveVerifiedAt = 0
  let lastWebViewWarmedAt = 0

  async function getCookieHeader(): Promise<string> {
    return getHostCookieHeader([LIT_ECARD_HOME_URL], runtime)
  }

  async function fetchOnce(): Promise<LitCardHttpResponse | null> {
    const cookie = await getCookieHeader()
    if (!cookie) return null
    return httpGet(LIT_ECARD_HOME_URL, {
      Cookie: cookie,
      Referer: `${LIT_ECARD_ORIGIN}/`,
      'User-Agent': LIT_MOBILE_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    })
  }

  async function runRefresh(myGen: number, opts?: { priority?: EnginePriority; forceWebViewWarm?: boolean }): Promise<CardInfo> {
    const priority = opts?.priority ?? 'normal'
    const fetchedAt = new Date(now()).toISOString()
    const cached = readCachedCard()

    try {
      let resp: LitCardHttpResponse | null = opts?.forceWebViewWarm ? null : await fetchOnce()
      let fromWebView = false
      const needsSso =
        !resp ||
        resp.status >= 400 ||
        isLitCardErrorPage(resp.html, resp.url)

      if (needsSso) {
        const sso = await silentLitCasSso({
          targetUrl: LIT_ECARD_HOME_URL,
          isReadyUrl: isEcardReadyUrl,
          captureHtml: true,
          priority,
          queueKey: 'lit-card-sso',
          runtime
        })
        if (sso.ok) {
          fromWebView = true
          if (myGen === generation) lastWebViewWarmedAt = now()
          const ssoParsed = sso.html ? parseLitCardHtml(sso.html, sso.url, fetchedAt) : null
          if (ssoParsed?.status === 'ok') {
            resp = { status: 200, url: sso.url, html: sso.html, hasSetCookie: false }
          } else {
            resp = await fetchOnce()
            if ((!resp || resp.status >= 400 || isLitCardErrorPage(resp.html, resp.url)) && sso.html) {
              resp = { status: 200, url: sso.url, html: sso.html, hasSetCookie: false }
            }
          }
        }
      } else if (resp?.hasSetCookie) {
        // CapacitorHttp 收到 Set-Cookie 轮换不会写回 Android WebView CookieManager，
        // 顺手经隐藏 WebView 刷新一次 openHomePage 保证打开 NCT 水控时 Cookie 同步。
        const warmed = await loadLitPageViaWebView({
          targetUrl: LIT_ECARD_HOME_URL,
          isReadyUrl: isEcardReadyUrl,
          captureHtml: true,
          priority,
          queueKey: 'lit-card-warm',
          runtime
        })
        if (warmed.ok) {
          fromWebView = true
          if (myGen === generation) lastWebViewWarmedAt = now()
          if (warmed.html) {
            const warmedParsed = parseLitCardHtml(warmed.html, warmed.url, fetchedAt)
            if (warmedParsed.status === 'ok') {
              resp = { status: 200, url: warmed.url, html: warmed.html, hasSetCookie: false }
            }
          }
        }
      }

      if (!resp) {
        if (myGen === generation) lastLiveVerifiedAt = 0
        return cached
          ? { ...cached, stale: true, authRequired: true }
          : { fetchedAt, balance: null, authRequired: true }
      }

      const parsed = parseLitCardHtml(resp.html, resp.url, fetchedAt)
      if (parsed.status === 'ok') {
        const info: CardInfo = {
          fetchedAt: parsed.fetchedAt,
          balance: parsed.balance,
          context: parsed.validUntil ? `有效期至 ${parsed.validUntil}` : '洛阳理工校园一卡通',
          stale: false,
          authRequired: false,
          nctWaterUrl: parsed.nctWaterUrl,
          waterServiceUrl: parsed.waterServiceUrl
        }
        if (myGen === generation) {
          const ts = now()
          lastLiveVerifiedAt = ts
          if (fromWebView) lastWebViewWarmedAt = ts
          writeCachedCard(info)
        }
        return info
      }

      if (parsed.status === 'auth_required') {
        if (myGen === generation) lastLiveVerifiedAt = 0
        return cached
          ? { ...cached, stale: true, authRequired: true }
          : { fetchedAt, balance: null, authRequired: true }
      }

      return cached
        ? { ...cached, stale: true }
        : { fetchedAt, balance: null }
    } catch {
      return cached
        ? { ...cached, stale: true }
        : { fetchedAt, balance: null }
    }
  }

  function refresh(opts?: { priority?: EnginePriority; forceWebViewWarm?: boolean }): Promise<CardInfo> {
    const myGen = generation
    const key = opts?.forceWebViewWarm ? `refresh:warm:${myGen}` : `refresh:${myGen}`
    return coalescer.run(key, () => runRefresh(myGen, opts))
  }

  /**
   * 进入 NCT 水控前的高可靠预热：
   * - 90 秒内已在当前进程验活且存在 ecard Cookie 与入口 URL：零延迟直接放行；
   * - 其余场景（冷启动、缓存过期、authRequired、无 Cookie）：高优先级刷新并走 openHomePage 静默续签，
   *   保证打开 thirdredirect/thirdurl 前 ecard 会话已初始化，彻底避免首次 404。
   */
  async function prepareNctWater(): Promise<NctWaterPrepareResult> {
    const cached = readCachedCard()
    const cachedUrl = cached?.nctWaterUrl || cached?.waterServiceUrl
    const freshInMemory =
      Boolean(cached && cachedUrl && !cached.stale && !cached.authRequired) &&
      lastLiveVerifiedAt > 0 &&
      now() - lastLiveVerifiedAt < liveFreshMs

    if (freshInMemory && cached && cachedUrl) {
      const cookie = await getCookieHeader()
      if (cookie) {
        return { status: 'ready', url: cachedUrl, card: cached, refreshed: false }
      }
    }

    const latest = await refresh({ priority: 'high' })
    const latestUrl = latest.nctWaterUrl || latest.waterServiceUrl

    if (latest.authRequired) {
      return { status: 'auth_required', card: latest }
    }

    if (latestUrl) {
      // 若本进程尚未通过 WebView 访问过 openHomePage 且此时 Cookie 为空，补一次轻量 WebView 预热
      if (lastWebViewWarmedAt === 0 && !(await getCookieHeader())) {
        const warmed = await refresh({ priority: 'high', forceWebViewWarm: true })
        const warmedUrl = warmed.nctWaterUrl || warmed.waterServiceUrl
        if (warmed.authRequired) {
          return { status: 'auth_required', card: warmed }
        }
        if (warmedUrl) {
          return { status: 'ready', url: warmedUrl, card: warmed, refreshed: true }
        }
      }
      return { status: 'ready', url: latestUrl, card: latest, refreshed: true }
    }

    return { status: 'auth_required', card: latest }
  }

  async function authorize(): Promise<boolean> {
    const existing = await refresh({ priority: 'high' }).catch(() => null)
    if (existing && existing.balance !== null && !existing.stale && !existing.authRequired) {
      return true
    }

    const myGen = generation
    let authorized = await authorizeLitOverlay({
      url: LIT_ECARD_HOME_URL,
      title: '授权洛理校园一卡通',
      isReadyUrl: isEcardReadyUrl,
      successMessage: '校园一卡通授权成功，正在读取余额…',
      runtime
    })

    if (authorized && myGen === generation) {
      lastWebViewWarmedAt = now()
    }

    if (!authorized) {
      const probe = await refresh({ priority: 'high' }).catch(() => null)
      authorized = Boolean(probe && probe.balance !== null && !probe.authRequired)
    }
    return authorized
  }

  async function clearCache(): Promise<void> {
    lastLiveVerifiedAt = 0
    lastWebViewWarmedAt = 0
    coalescer.clear()
    removeStorageKey(CARD_CACHE_KEY)
  }

  async function clearSession(): Promise<void> {
    generation += 1
    lastLiveVerifiedAt = 0
    lastWebViewWarmedAt = 0
    coalescer.clear()
    removeStorageKey(CARD_CACHE_KEY)
    try {
      await runtime.clearCookiesForHosts('ecard.lit.edu.cn,waterecard.lit.edu.cn,ids.lit.edu.cn')
    } catch {
      // ignore
    }
  }

  return {
    refresh,
    prepareNctWater,
    authorize,
    cached: () => readCachedCard(),
    clearCache,
    clearSession,
    clear: clearSession
  }
}
