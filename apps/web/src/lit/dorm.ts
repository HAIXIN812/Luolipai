/**
 * 洛阳理工学院「智慧用电」（http://zhyd.sec.lit.edu.cn/zhyd/）安卓端服务实现
 *
 * - 通过 cas-sso.ts 共用洛理 CAS 静默换票与 sharedEngineQueue 串行锁，杜绝与一卡通/学习通抢占隐藏 WebView。
 * - 支持并发 query() 合并与退登代际防回写，并区分 clearCache()（仅清业务缓存）与 clearSession()（清 Cookie）。
 */
import { CapacitorHttp } from '@capacitor/core'
import { createInFlightCoalescer } from '../android/lib/engine-queue.ts'
import type {
  DormElectricityResult,
  DormElectricityService,
  DormRoom,
  DormRoomListOptions,
  DormRoomListQuery,
  DormRoomListResult
} from '../types/dorm-electricity.ts'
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
  isLitCasAuthPage,
  LIT_ZHYD_BALANCE_URL,
  LIT_ZHYD_BUY_URL,
  LIT_ZHYD_DETAIL_URL,
  LIT_ZHYD_HOME_URL,
  LIT_ZHYD_ORIGIN,
  parseLitDormHtml,
  type LitDormParseResult
} from './dorm-parser.ts'

export {
  isLitCasAuthPage,
  LIT_ZHYD_BALANCE_URL,
  LIT_ZHYD_BUY_URL,
  LIT_ZHYD_DETAIL_URL,
  LIT_ZHYD_HOME_URL,
  LIT_ZHYD_ORIGIN,
  parseLitDormHtml,
  type LitDormParseResult
}

const DORM_ROOM_CACHE_KEY = 'lit.cache.dorm_room'
const DORM_READING_CACHE_KEY = 'lit.cache.dorm_reading'

export interface LitDormHttpResponse {
  status: number
  url: string
  html: string
}

export interface CreateLitDormServiceOptions {
  runtime?: LitCasRuntime
  httpGet?: (url: string, headers: Record<string, string>) => Promise<LitDormHttpResponse>
}

function isZhydReadyUrl(url: string): boolean {
  return /^https?:\/\/zhyd\.sec\.lit\.edu\.cn\/zhyd\//i.test(url) && !/ticket=/i.test(url)
}

async function defaultHttpGet(url: string, headers: Record<string, string>): Promise<LitDormHttpResponse> {
  const res = await CapacitorHttp.get({
    url,
    headers,
    connectTimeout: 15000,
    readTimeout: 15000
  })
  return {
    status: res.status,
    url: typeof res.url === 'string' ? res.url : '',
    html: typeof res.data === 'string' ? res.data : String(res.data ?? '')
  }
}

export interface LitDormService extends DormElectricityService {
  authorize(): Promise<boolean>
  /** 仅清理本地房间与电量缓存，保留 CAS / 智慧用电登录态 Cookie */
  clearCache(): Promise<void>
  /** 退出登录或切号：递增代际拦截在途回写，并清理本地缓存与站点 Cookie */
  clearSession(): Promise<void>
  /** 兼容旧调用，等价于 clearSession() */
  clear(): Promise<void>
}

export function createLitCapacitorDormService(options: CreateLitDormServiceOptions = {}): LitDormService {
  const runtime = options.runtime ?? defaultLitCasRuntime
  const httpGet = options.httpGet ?? defaultHttpGet
  const coalescer = createInFlightCoalescer()
  let generation = 0

  async function getCookieHeader(): Promise<string> {
    return getHostCookieHeader([LIT_ZHYD_BALANCE_URL, LIT_ZHYD_HOME_URL], runtime)
  }

  async function trySilentCasSso(): Promise<boolean> {
    const res = await silentLitCasSso({
      targetUrl: LIT_ZHYD_HOME_URL,
      isReadyUrl: isZhydReadyUrl,
      captureHtml: false,
      queueKey: 'lit-dorm-sso',
      runtime
    })
    return res.ok
  }

  async function fetchBalanceViaWebView(): Promise<{ url: string; html: string } | null> {
    const res = await loadLitPageViaWebView({
      targetUrl: LIT_ZHYD_BALANCE_URL,
      isReadyUrl: isZhydReadyUrl,
      captureHtml: true,
      queueKey: 'lit-dorm-balance',
      runtime
    })
    return res.ok && res.html ? { url: res.url, html: res.html } : null
  }

  function buildHeaders(cookie: string): Record<string, string> {
    return {
      Cookie: cookie,
      Referer: LIT_ZHYD_HOME_URL,
      'User-Agent': LIT_MOBILE_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    }
  }

  async function runQuery(myGen: number): Promise<DormElectricityResult> {
    const cachedRoom = readStorageJson<DormRoom>(DORM_ROOM_CACHE_KEY)
    let cookie = await getCookieHeader()
    if (!cookie) {
      const ssoOk = await trySilentCasSso()
      if (ssoOk) cookie = await getCookieHeader()
    }
    if (!cookie) {
      return {
        status: 'auth_required',
        room: cachedRoom ?? undefined,
        message: '请先授权洛理智慧用电以查询宿舍电量'
      }
    }

    try {
      let res = await httpGet(LIT_ZHYD_BALANCE_URL, buildHeaders(cookie))
      let finalUrl = res.url
      let html = res.html

      if (res.status === 401 || res.status === 403 || res.status === 404 || isLitCasAuthPage(html, finalUrl)) {
        const ssoOk = await trySilentCasSso()
        if (ssoOk) {
          const freshCookie = await getCookieHeader()
          if (freshCookie) {
            res = await httpGet(LIT_ZHYD_BALANCE_URL, buildHeaders(freshCookie))
            finalUrl = res.url
            html = res.html
          }
          if (res.status === 401 || res.status === 403 || res.status === 404 || isLitCasAuthPage(html, finalUrl)) {
            const wv = await fetchBalanceViaWebView()
            if (wv) {
              res = { status: 200, url: wv.url, html: wv.html }
              finalUrl = wv.url
              html = wv.html
            }
          }
        }
      }

      if (res.status === 401 || res.status === 403 || isLitCasAuthPage(html, finalUrl)) {
        return {
          status: 'auth_required',
          room: cachedRoom ?? undefined,
          message: '智慧用电登录态已过期，请重新授权'
        }
      }

      if (res.status < 200 || res.status >= 400) {
        return {
          status: 'query_failed',
          room: cachedRoom ?? {
            areaId: 'lit',
            areaName: '洛阳理工学院',
            buildId: 'lit-build',
            buildName: '宿舍楼',
            roomId: 'lit-room',
            roomName: '已绑定宿舍'
          },
          message: `智慧用电服务返回异常（HTTP ${res.status}）`
        }
      }

      const parsed = parseLitDormHtml(html, finalUrl)
      if (parsed.status === 'ok') {
        if (myGen === generation) {
          writeStorageJson(DORM_ROOM_CACHE_KEY, parsed.room)
          writeStorageJson(DORM_READING_CACHE_KEY, parsed.reading)
        }
        return { status: 'ok', reading: parsed.reading }
      }
      if (parsed.status === 'auth_required') {
        return {
          status: 'auth_required',
          room: cachedRoom ?? undefined,
          message: parsed.message
        }
      }
      return {
        status: 'no_data',
        room: cachedRoom ?? {
          areaId: 'lit',
          areaName: '洛阳理工学院',
          buildId: 'lit-build',
          buildName: '宿舍楼',
          roomId: 'lit-room',
          roomName: '已绑定宿舍'
        },
        message: parsed.message
      }
    } catch (err) {
      return {
        status: 'query_failed',
        room: cachedRoom ?? {
          areaId: 'lit',
          areaName: '洛阳理工学院',
          buildId: 'lit-build',
          buildName: '宿舍楼',
          roomId: 'lit-room',
          roomName: '已绑定宿舍'
        },
        message: err instanceof Error ? err.message : '网络异常，请稍后重试'
      }
    }
  }

  function query(): Promise<DormElectricityResult> {
    const myGen = generation
    return coalescer.run(`query:${myGen}`, () => runQuery(myGen))
  }

  async function authorize(): Promise<boolean> {
    const existing = await query().catch(() => null)
    if (existing?.status === 'ok') return true

    let authorized = await authorizeLitOverlay({
      url: LIT_ZHYD_HOME_URL,
      title: '授权洛理智慧用电（宿舍电费）',
      isReadyUrl: isZhydReadyUrl,
      successMessage: '智慧用电授权成功，正在查询电量…',
      runtime
    })

    if (!authorized) {
      const cookie = await getCookieHeader()
      if (cookie) {
        const probe = await query().catch(() => null)
        authorized = probe?.status === 'ok'
      }
    }
    return authorized
  }

  async function clearCache(): Promise<void> {
    coalescer.clear()
    removeStorageKey(DORM_ROOM_CACHE_KEY)
    removeStorageKey(DORM_READING_CACHE_KEY)
  }

  async function clearSession(): Promise<void> {
    generation += 1
    coalescer.clear()
    removeStorageKey(DORM_ROOM_CACHE_KEY)
    removeStorageKey(DORM_READING_CACHE_KEY)
    try {
      await runtime.clearCookiesForHosts('zhyd.sec.lit.edu.cn,ids.lit.edu.cn')
    } catch {
      // ignore
    }
  }

  return {
    getRoom: async () => readStorageJson<DormRoom>(DORM_ROOM_CACHE_KEY),
    saveRoom: async (room: DormRoom | null) => {
      if (room) writeStorageJson(DORM_ROOM_CACHE_KEY, room)
      else removeStorageKey(DORM_ROOM_CACHE_KEY)
      return true
    },
    listRooms: async (_query: DormRoomListQuery, _opts?: DormRoomListOptions): Promise<DormRoomListResult> => ({
      status: 'ok',
      options: []
    }),
    query,
    resetSession: () => {
      generation += 1
      coalescer.clear()
    },
    authorize,
    clearCache,
    clearSession,
    clear: clearSession
  }
}
