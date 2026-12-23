/**
 * 洛阳理工学院统一身份认证（ids.lit.edu.cn）共享底层能力：
 * - 统一管理本地 JSON 缓存读写
 * - 统一通过 sharedEngineQueue 串行调度隐藏 WebView 静默 CAS 续签，彻底杜绝一卡通/宿舍电费/学习通并发踩踏
 * - 统一封装可见授权窗轮询逻辑，支持在单测中通过 runtime 注入桩实现
 */
import { browser, engine } from '../android/engine.ts'
import { withSharedEngine, type EnginePriority } from '../android/lib/engine-queue.ts'

export const IDS_CAS_COOKIE_URLS = [
  'http://ids.lit.edu.cn/authserver/',
  'https://ids.lit.edu.cn/authserver/'
] as const

export const LIT_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'

export interface LitCasRuntime {
  getCookies(url: string): Promise<string>
  loadHidden(url: string, timeoutMs: number): Promise<string>
  evalHidden(js: string): Promise<unknown>
  openOverlay(opts: { url: string; title: string }): Promise<unknown>
  closeOverlay(opts?: { successMessage?: string }): Promise<unknown>
  isOverlayOpen(): Promise<boolean>
  currentOverlayUrl(): Promise<string>
  clearCookiesForHosts(hosts: string): Promise<unknown>
  withEngine<T>(fn: () => Promise<T>, priority?: EnginePriority, key?: string): Promise<T>
  sleep(ms: number): Promise<void>
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const defaultLitCasRuntime: LitCasRuntime = {
  getCookies: async (url: string) => ((await browser.cookies({ url })).cookies || '').trim(),
  loadHidden: (url: string, timeoutMs: number) => engine.load(url, timeoutMs),
  evalHidden: (js: string) => engine.run(js),
  openOverlay: (opts) => browser.open(opts),
  closeOverlay: (opts) => browser.close(opts),
  isOverlayOpen: async () => (await browser.isOpen()).open,
  currentOverlayUrl: async () => (await browser.currentUrl()).url || '',
  clearCookiesForHosts: (hosts: string) => browser.clearCookiesForHosts({ hosts }),
  withEngine: withSharedEngine,
  sleep: defaultSleep
}

export function readStorageJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function writeStorageJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore storage quota / private mode
  }
}

export function removeStorageKey(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

export async function getHostCookieHeader(
  urls: readonly string[],
  runtime: LitCasRuntime = defaultLitCasRuntime
): Promise<string> {
  for (const url of urls) {
    try {
      const c = (await runtime.getCookies(url)).trim()
      if (c) return c
    } catch {
      // ignore
    }
  }
  return ''
}

export async function hasLitCasCookie(runtime: LitCasRuntime = defaultLitCasRuntime): Promise<boolean> {
  return Boolean(await getHostCookieHeader(IDS_CAS_COOKIE_URLS, runtime))
}

export async function loadLitPageViaWebView(opts: {
  targetUrl: string
  isReadyUrl: (url: string) => boolean
  captureHtml?: boolean
  timeoutMs?: number
  priority?: EnginePriority
  queueKey?: string
  runtime?: LitCasRuntime
}): Promise<{ ok: boolean; url: string; html: string }> {
  const runtime = opts.runtime ?? defaultLitCasRuntime
  const timeoutMs = opts.timeoutMs ?? 15000
  try {
    return await runtime.withEngine(async () => {
      const finalUrl = await runtime.loadHidden(opts.targetUrl, timeoutMs)
      if (!opts.isReadyUrl(finalUrl)) {
        return { ok: false, url: finalUrl, html: '' }
      }
      if (!opts.captureHtml) {
        return { ok: true, url: finalUrl, html: '' }
      }
      const rawHtml = await runtime
        .evalHidden('document.documentElement ? document.documentElement.outerHTML : ""')
        .catch(() => '')
      return { ok: true, url: finalUrl, html: typeof rawHtml === 'string' ? rawHtml : '' }
    }, opts.priority ?? 'normal', opts.queueKey)
  } catch {
    return { ok: false, url: '', html: '' }
  }
}

export async function silentLitCasSso(opts: {
  targetUrl: string
  isReadyUrl: (url: string) => boolean
  captureHtml?: boolean
  timeoutMs?: number
  priority?: EnginePriority
  queueKey?: string
  runtime?: LitCasRuntime
}): Promise<{ ok: boolean; url: string; html: string }> {
  const runtime = opts.runtime ?? defaultLitCasRuntime
  if (!(await hasLitCasCookie(runtime))) {
    return { ok: false, url: '', html: '' }
  }
  return loadLitPageViaWebView(opts)
}

export async function authorizeLitOverlay(opts: {
  url: string
  title: string
  isReadyUrl: (url: string) => boolean
  successMessage: string
  timeoutMs?: number
  pollIntervalMs?: number
  runtime?: LitCasRuntime
}): Promise<boolean> {
  const runtime = opts.runtime ?? defaultLitCasRuntime
  const timeoutMs = opts.timeoutMs ?? 3 * 60 * 1000
  const pollIntervalMs = opts.pollIntervalMs ?? 700

  await runtime.openOverlay({
    url: opts.url,
    title: opts.title
  })

  const deadline = Date.now() + timeoutMs
  let authorized = false

  while (Date.now() < deadline) {
    await runtime.sleep(pollIntervalMs)
    let open = true
    try {
      open = await runtime.isOverlayOpen()
    } catch {
      open = false
    }
    if (!open) break

    let cur = ''
    try {
      cur = await runtime.currentOverlayUrl()
    } catch {
      cur = ''
    }
    if (opts.isReadyUrl(cur)) {
      authorized = true
      break
    }
  }

  await runtime
    .closeOverlay(authorized ? { successMessage: opts.successMessage } : undefined)
    .catch(() => undefined)

  return authorized
}
