/**
 * 洛阳理工学院「智慧用电」（http://zhyd.sec.lit.edu.cn/zhyd/）安卓端服务实现
 */
import { CapacitorHttp } from '@capacitor/core'
import { browser, engine } from '../android/engine.ts'
import type {
  DormElectricityResult,
  DormElectricityService,
  DormRoom,
  DormRoomListOptions,
  DormRoomListQuery,
  DormRoomListResult
} from '../types/dorm-electricity.ts'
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
const ZHYD_UA =
  'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'

function readJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore storage quota errors
  }
}

function removeKey(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

function isZhydReadyUrl(url: string): boolean {
  return /^https?:\/\/zhyd\.sec\.lit\.edu\.cn\/zhyd\//i.test(url) && !/ticket=/i.test(url)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface LitDormService extends DormElectricityService {
  authorize(): Promise<boolean>
  clear(): Promise<void>
}

export function createLitCapacitorDormService(): LitDormService {
  async function getCookieHeader(): Promise<string> {
    try {
      const c1 = (await browser.cookies({ url: LIT_ZHYD_BALANCE_URL })).cookies || ''
      if (c1.trim()) return c1.trim()
      const c2 = (await browser.cookies({ url: LIT_ZHYD_HOME_URL })).cookies || ''
      return c2.trim()
    } catch {
      return ''
    }
  }

  async function hasCasCookie(): Promise<boolean> {
    for (const url of ['http://ids.lit.edu.cn/authserver/', 'https://ids.lit.edu.cn/authserver/']) {
      try {
        const c = ((await browser.cookies({ url })).cookies || '').trim()
        if (c) return true
      } catch {
        // ignore
      }
    }
    return false
  }

  async function trySilentCasSso(): Promise<boolean> {
    try {
      if (!(await hasCasCookie())) return false
      const finalUrl = await engine.load(LIT_ZHYD_HOME_URL, 15000)
      return isZhydReadyUrl(finalUrl)
    } catch {
      return false
    }
  }

  async function fetchBalanceViaWebView(): Promise<{ url: string; html: string } | null> {
    try {
      const finalUrl = await engine.load(LIT_ZHYD_BALANCE_URL, 15000)
      if (!isZhydReadyUrl(finalUrl)) return null
      const rawHtml = await engine.run('document.documentElement ? document.documentElement.outerHTML : ""').catch(() => '')
      return typeof rawHtml === 'string' && rawHtml ? { url: finalUrl, html: rawHtml } : null
    } catch {
      return null
    }
  }

  async function query(): Promise<DormElectricityResult> {
    const cachedRoom = readJson<DormRoom>(DORM_ROOM_CACHE_KEY)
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
      let res = await CapacitorHttp.get({
        url: LIT_ZHYD_BALANCE_URL,
        headers: {
          Cookie: cookie,
          Referer: LIT_ZHYD_HOME_URL,
          'User-Agent': ZHYD_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        connectTimeout: 15000,
        readTimeout: 15000
      })

      let finalUrl = typeof res.url === 'string' ? res.url : ''
      let html = typeof res.data === 'string' ? res.data : String(res.data ?? '')

      if (res.status === 401 || res.status === 403 || isLitCasAuthPage(html, finalUrl)) {
        const ssoOk = await trySilentCasSso()
        if (ssoOk) {
          const freshCookie = await getCookieHeader()
          if (freshCookie) {
            res = await CapacitorHttp.get({
              url: LIT_ZHYD_BALANCE_URL,
              headers: {
                Cookie: freshCookie,
                Referer: LIT_ZHYD_HOME_URL,
                'User-Agent': ZHYD_UA,
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
              },
              connectTimeout: 15000,
              readTimeout: 15000
            })
            finalUrl = typeof res.url === 'string' ? res.url : ''
            html = typeof res.data === 'string' ? res.data : String(res.data ?? '')
          }
          if (res.status === 401 || res.status === 403 || isLitCasAuthPage(html, finalUrl)) {
            const wv = await fetchBalanceViaWebView()
            if (wv) {
              res = { ...res, status: 200 }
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
        writeJson(DORM_ROOM_CACHE_KEY, parsed.room)
        writeJson(DORM_READING_CACHE_KEY, parsed.reading)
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

  async function authorize(): Promise<boolean> {
    const existing = await query().catch(() => null)
    if (existing?.status === 'ok') return true

    await browser.open({
      url: LIT_ZHYD_HOME_URL,
      title: '授权洛理智慧用电（宿舍电费）'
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
      if (isZhydReadyUrl(cur)) {
        authorized = true
        break
      }
    }

    await browser
      .close(authorized ? { successMessage: '✓ 智慧用电授权成功，正在查询电量…' } : undefined)
      .catch(() => undefined)

    if (!authorized) {
      const cookie = await getCookieHeader()
      if (cookie) {
        const probe = await query().catch(() => null)
        authorized = probe?.status === 'ok'
      }
    }
    return authorized
  }

  return {
    getRoom: async () => readJson<DormRoom>(DORM_ROOM_CACHE_KEY),
    saveRoom: async (room: DormRoom | null) => {
      if (room) writeJson(DORM_ROOM_CACHE_KEY, room)
      else removeKey(DORM_ROOM_CACHE_KEY)
      return true
    },
    listRooms: async (_query: DormRoomListQuery, _opts?: DormRoomListOptions): Promise<DormRoomListResult> => ({
      status: 'ok',
      options: []
    }),
    query,
    resetSession: () => {
      // 下一次查询将重新读取 SchoolBrowser Cookie
    },
    authorize,
    clear: async () => {
      removeKey(DORM_ROOM_CACHE_KEY)
      removeKey(DORM_READING_CACHE_KEY)
      try {
        await browser.clearCookiesForHosts({ hosts: 'zhyd.sec.lit.edu.cn,ids.lit.edu.cn' })
      } catch {
        // ignore
      }
    }
  }
}
