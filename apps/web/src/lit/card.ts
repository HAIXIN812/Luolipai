/**
 * 洛阳理工学院「校园一卡通」（http://ecard.lit.edu.cn/homesso/openHomePage）安卓端服务实现
 *
 * - 与「智慧用电」（zhyd.sec.lit.edu.cn）共享同一套洛阳理工统一身份认证（ids.lit.edu.cn）。
 * - 若本机已有 ids.lit.edu.cn 的 CAS 登录态，先在隐藏 WebView 静默换票，免去重复扫码；
 *   若未登录，则打开可见 SchoolBrowser 由用户自主完成微信扫码或账号登录。
 */
import { CapacitorHttp } from '@capacitor/core'
import { browser, engine } from '../android/engine.ts'
import type { CardInfo } from '../types.ts'
import { isLitCasAuthPage } from './dorm-parser.ts'
import { LIT_ECARD_HOME_URL, LIT_ECARD_ORIGIN, parseLitCardHtml } from './card-parser.ts'

export { LIT_ECARD_HOME_URL, LIT_ECARD_ORIGIN, parseLitCardHtml }

const CARD_CACHE_KEY = 'lit.cache.card'
const IDS_CAS_COOKIE_URLS = ['http://ids.lit.edu.cn/authserver/', 'https://ids.lit.edu.cn/authserver/']
const ECARD_UA =
  'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'

function readCachedCard(): CardInfo | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(CARD_CACHE_KEY)
    return raw ? (JSON.parse(raw) as CardInfo) : null
  } catch {
    return null
  }
}

function writeCachedCard(info: CardInfo): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(CARD_CACHE_KEY, JSON.stringify(info))
  } catch {
    // ignore
  }
}

function clearCachedCard(): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(CARD_CACHE_KEY)
  } catch {
    // ignore
  }
}

function isEcardReadyUrl(url: string): boolean {
  return /^https?:\/\/ecard\.lit\.edu\.cn\/homesso\/openHomePage/i.test(url) && !/ticket=/i.test(url)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface LitCardService {
  refresh(): Promise<CardInfo>
  authorize(): Promise<boolean>
  cached(): CardInfo | null
  clear(): Promise<void>
}

export function createLitCapacitorCardService(): LitCardService {
  async function getCookieHeader(): Promise<string> {
    try {
      return ((await browser.cookies({ url: LIT_ECARD_HOME_URL })).cookies || '').trim()
    } catch {
      return ''
    }
  }

  async function hasCasCookie(): Promise<boolean> {
    for (const url of IDS_CAS_COOKIE_URLS) {
      try {
        const c = ((await browser.cookies({ url })).cookies || '').trim()
        if (c) return true
      } catch {
        // ignore
      }
    }
    return false
  }

  async function trySilentCasSso(): Promise<{ ok: boolean; url: string; html: string }> {
    try {
      if (!(await hasCasCookie())) return { ok: false, url: '', html: '' }
      const finalUrl = await engine.load(LIT_ECARD_HOME_URL, 15000)
      if (!isEcardReadyUrl(finalUrl)) return { ok: false, url: finalUrl, html: '' }
      const rawHtml = await engine.run('document.documentElement ? document.documentElement.outerHTML : ""').catch(() => '')
      return { ok: true, url: finalUrl, html: typeof rawHtml === 'string' ? rawHtml : '' }
    } catch {
      return { ok: false, url: '', html: '' }
    }
  }

  async function fetchOnce(): Promise<{ status: number; url: string; html: string } | null> {
    const cookie = await getCookieHeader()
    if (!cookie) return null
    const res = await CapacitorHttp.get({
      url: LIT_ECARD_HOME_URL,
      headers: {
        Cookie: cookie,
        Referer: `${LIT_ECARD_ORIGIN}/`,
        'User-Agent': ECARD_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      connectTimeout: 15000,
      readTimeout: 15000
    })
    return {
      status: res.status,
      url: typeof res.url === 'string' ? res.url : '',
      html: typeof res.data === 'string' ? res.data : String(res.data ?? '')
    }
  }

  async function refresh(): Promise<CardInfo> {
    const fetchedAt = new Date().toISOString()
    const cached = readCachedCard()

    try {
      let resp = await fetchOnce()
      const needsSso =
        !resp ||
        resp.status === 401 ||
        resp.status === 403 ||
        isLitCasAuthPage(resp.html, resp.url) ||
        /\/errorPage/i.test(resp.url)

      if (needsSso) {
        const sso = await trySilentCasSso()
        if (sso.ok) {
          resp = await fetchOnce()
          if ((!resp || isLitCasAuthPage(resp.html, resp.url) || /\/errorPage/i.test(resp.url)) && sso.html) {
            resp = { status: 200, url: sso.url, html: sso.html }
          }
        }
      }

      if (!resp) {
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
        writeCachedCard(info)
        return info
      }

      if (parsed.status === 'auth_required') {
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

  async function authorize(): Promise<boolean> {
    const existing = await refresh().catch(() => null)
    if (existing && existing.balance !== null && !existing.stale && !existing.authRequired) {
      return true
    }

    await browser.open({
      url: LIT_ECARD_HOME_URL,
      title: '授权洛理校园一卡通'
    })

    const deadline = Date.now() + 3 * 60 * 1000
    let authorized = false

    while (Date.now() < deadline) {
      await sleep(700)
      let open = true
      try {
        open = (await browser.isOpen()).open
      } catch {
        open = false
      }
      if (!open) break

      let cur = ''
      try {
        cur = (await browser.currentUrl()).url || ''
      } catch {
        cur = ''
      }
      if (isEcardReadyUrl(cur)) {
        authorized = true
        break
      }
    }

    await browser
      .close(authorized ? { successMessage: '✓ 校园一卡通授权成功，正在读取余额…' } : undefined)
      .catch(() => undefined)

    if (!authorized) {
      const probe = await refresh().catch(() => null)
      authorized = Boolean(probe && probe.balance !== null && !probe.authRequired)
    }
    return authorized
  }

  return {
    refresh,
    authorize,
    cached: () => readCachedCard(),
    clear: async () => {
      clearCachedCard()
      try {
        await browser.clearCookiesForHosts({ hosts: 'ecard.lit.edu.cn,waterecard.lit.edu.cn,ids.lit.edu.cn' })
      } catch {
        // ignore
      }
    }
  }
}
