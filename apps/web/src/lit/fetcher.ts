/**
 * 洛阳理工乘方教务可注入 HTTP 传输层（LitFetcher）
 *
 * 重要提示（移动端真机打包）：
 * 1. 浏览器本地开发调试时，默认使用 createBrowserLitFetcher()，通过 Vite 代理 `/lit-api`
 *    转发到 `https://lljw.lit.edu.cn` 并重写 Set-Cookie 域/路径，依赖浏览器同源 Cookie 自动维护 JSESSIONID。
 * 2. 打包到真机（Capacitor Android / iOS、React Native、Cordova）时，WebView 的 fetch 会受 CORS
 *    限制且跨源难以稳定维护教务 JSESSIONID；必须切换为支持 CookieJar 的原生 HTTP 客户端
 *    （本文件提供的 createCapacitorLitFetcher() 或自定义注入的 LitFetcher 实现）。
 */
import { CapacitorHttp } from '@capacitor/core'

export const LIT_ORIGIN = 'https://lljw.lit.edu.cn'

export interface LitFetchRequest {
  /** 相对于教务根路径的 path，如 "/"、"/yzm?d=..."、"/new/login" */
  path: string
  method: 'GET' | 'POST'
  headers?: Record<string, string>
  /** 已序列化为 application/x-www-form-urlencoded 的请求体字符串 */
  body?: string
  /** 目标 Referer（真机/Node 原生请求直接写入 Referer；浏览器开发代理通过 X-Lit-Referer 透传改写） */
  referer?: string
  responseType?: 'text' | 'binary'
  signal?: AbortSignal
  timeoutMs?: number
}

export interface LitFetchResponse {
  status: number
  headers: Record<string, string>
  /** responseType === 'text' 时的响应正文 */
  text: string
  /** responseType === 'binary' 时的 base64 字符串（不带 data:... 前缀） */
  base64?: string
  contentType: string
  url: string
}

export interface LitFetcher {
  request(req: LitFetchRequest): Promise<LitFetchResponse>
  /** 退出登录或重置会话时清空本地维护的 Cookie（浏览器端由服务端 /new/logout 清理） */
  clearCookies?: () => void | Promise<void>
}

/**
 * 简易内存 CookieJar，供原生 HTTP（CapacitorHttp）与自定义 fetcher 维护 JSESSIONID。
 * 正确拆分多条 Set-Cookie（避免误切 Expires 中的逗号日期）。
 */
export class MemoryCookieJar {
  private readonly store = new Map<string, string>()
  private readonly storageKey?: string

  constructor(storageKey?: string) {
    this.storageKey = storageKey || undefined
    this.hydrate()
  }

  private hydrate(): void {
    if (!this.storageKey || typeof localStorage === 'undefined') return
    try {
      const raw = localStorage.getItem(this.storageKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') return
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof k === 'string' && k && typeof v === 'string' && v) {
          this.store.set(k, v)
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }

  private persist(): void {
    if (!this.storageKey || typeof localStorage === 'undefined') return
    try {
      if (this.store.size === 0) {
        localStorage.removeItem(this.storageKey)
      } else {
        localStorage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(this.store.entries())))
      }
    } catch {
      // storage quota or private mode
    }
  }

  updateFromHeader(raw: string | string[] | undefined): void {
    if (!raw) return
    const items = Array.isArray(raw)
      ? raw
      : raw.split(/,\s*(?=[^;,=\s]+=[^;,]+)/)
    let changed = false
    for (const item of items) {
      const firstPart = item.split(';')[0]?.trim()
      if (!firstPart) continue
      const eq = firstPart.indexOf('=')
      if (eq <= 0) continue
      const name = firstPart.slice(0, eq).trim()
      const value = firstPart.slice(eq + 1).trim()
      if (!name) continue
      const isExpired = /;\s*max-age\s*=\s*0(?:\s*;|$)/i.test(item)
      if (!value || isExpired) {
        if (this.store.delete(name)) changed = true
      } else if (this.store.get(name) !== value) {
        this.store.set(name, value)
        changed = true
      }
    }
    if (changed) this.persist()
  }

  toCookieHeader(): string {
    return Array.from(this.store.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  }

  get(name: string): string | undefined {
    return this.store.get(name)
  }

  clear(): void {
    this.store.clear()
    this.persist()
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function joinUrl(base: string, path: string): string {
  const cleanBase = base.replace(/\/+$/, '')
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${cleanBase}${cleanPath}`
}

function normalizeHeaders(raw: Record<string, unknown> | Headers): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof Headers !== 'undefined' && raw instanceof Headers) {
    raw.forEach((value, key) => {
      out[key.toLowerCase()] = value
    })
    return out
  }
  for (const [k, v] of Object.entries(raw || {})) {
    if (v === undefined || v === null) continue
    out[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v)
  }
  return out
}

/**
 * 浏览器 / Vite 本地联调传输层：
 * - 默认请求前缀 `/lit-api`（可通过 VITE_LIT_BASE 覆盖）
 * - 使用 `credentials: 'include'` 让浏览器自动保存并携带 JSESSIONID
 * - 由于浏览器禁止脚本设置 Referer 头，将目标 Referer 通过 `X-Lit-Referer` 传给 Vite proxy 改写
 */
export function createBrowserLitFetcher(basePath = '/lit-api'): LitFetcher {
  return {
    async request(req: LitFetchRequest): Promise<LitFetchResponse> {
      const headers: Record<string, string> = { ...(req.headers || {}) }
      if (req.referer) {
        headers['X-Lit-Referer'] = req.referer
      }
      const url = joinUrl(basePath, req.path)
      const res = await fetch(url, {
        method: req.method,
        headers,
        body: req.method === 'POST' ? req.body : undefined,
        credentials: 'include',
        redirect: 'follow',
        signal: req.signal
      })
      const lower = normalizeHeaders(res.headers)
      const contentType = lower['content-type'] || ''
      if (req.responseType === 'binary') {
        const buf = await res.arrayBuffer()
        return {
          status: res.status,
          headers: lower,
          text: '',
          base64: arrayBufferToBase64(buf),
          contentType,
          url: res.url || url
        }
      }
      return {
        status: res.status,
        headers: lower,
        text: await res.text(),
        contentType,
        url: res.url || url
      }
    }
  }
}

/**
 * Capacitor 原生 HTTP 传输层（推荐用于 Android / iOS 真机打包）：
 * - 直接请求 https://lljw.lit.edu.cn，绕开 WebView CORS 限制
 * - 内置 MemoryCookieJar，自动收集每次响应的 Set-Cookie（JSESSIONID）并在后续请求中透传
 * - 如需更换为 React Native / Cordova 原生插件，按 LitFetcher 接口注入即可
 */
export const DEFAULT_LIT_COOKIE_STORAGE_KEY = 'lit.cookie.jar.v1'

export function createCapacitorLitFetcher(
  origin = LIT_ORIGIN,
  options?: { cookieStorageKey?: string }
): LitFetcher {
  const storageKey = options?.cookieStorageKey === undefined
    ? DEFAULT_LIT_COOKIE_STORAGE_KEY
    : options.cookieStorageKey
  const jar = new MemoryCookieJar(storageKey || undefined)
  return {
    async request(req: LitFetchRequest): Promise<LitFetchResponse> {
      const url = joinUrl(origin, req.path)
      const headers: Record<string, string> = { ...(req.headers || {}) }
      if (req.referer) {
        headers['Referer'] = req.referer
      }
      headers['Origin'] = origin
      const cookie = jar.toCookieHeader()
      if (cookie) {
        headers['Cookie'] = cookie
      }
      const timeout = req.timeoutMs ?? 15_000
      const res = await CapacitorHttp.request({
        url,
        method: req.method,
        headers,
        data: req.method === 'POST' ? (req.body ?? '') : undefined,
        responseType: req.responseType === 'binary' ? ('arraybuffer' as const) : ('text' as const),
        connectTimeout: timeout,
        readTimeout: timeout
      })
      const lower = normalizeHeaders((res.headers || {}) as Record<string, unknown>)
      jar.updateFromHeader((res.headers as Record<string, string | string[]> | undefined)?.['Set-Cookie']
        ?? (res.headers as Record<string, string | string[]> | undefined)?.['set-cookie']
        ?? lower['set-cookie'])
      const contentType = lower['content-type'] || ''
      if (req.responseType === 'binary') {
        const b64 = typeof res.data === 'string' ? res.data : ''
        return {
          status: res.status,
          headers: lower,
          text: '',
          base64: b64,
          contentType,
          url: res.url || url
        }
      }
      const text = typeof res.data === 'string'
        ? res.data
        : res.data === undefined || res.data === null
          ? ''
          : JSON.stringify(res.data)
      return {
        status: res.status,
        headers: lower,
        text,
        contentType,
        url: res.url || url
      }
    },
    clearCookies() {
      jar.clear()
    }
  }
}
