/**
 * 洛阳理工学院「校园一卡通」（http://ecard.lit.edu.cn/homesso/openHomePage）纯解析与常量模块
 */
import { isLitCasAuthPage } from './dorm-parser.ts'

export const LIT_ECARD_ORIGIN = 'http://ecard.lit.edu.cn'
export const LIT_ECARD_HOME_URL = `${LIT_ECARD_ORIGIN}/homesso/openHomePage`

export type LitCardParseResult =
  | {
      status: 'ok'
      balance: string
      validUntil?: string
      nctWaterUrl?: string
      waterServiceUrl?: string
      fetchedAt: string
    }
  | { status: 'auth_required'; message: string }
  | { status: 'no_data'; message: string }

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatMoney(raw: string): string | null {
  const m = /-?\d+(?:\.\d+)?/.exec(raw.replace(/,/g, ''))
  if (!m) return null
  const n = Number(m[0])
  if (!Number.isFinite(n)) return null
  return n.toFixed(2)
}

/** 检测一卡通页面是否处于会话失效、CAS 登录页或错误页状态 */
export function isLitCardErrorPage(html: string, url = ''): boolean {
  const source = String(html || '')
  return (
    isLitCasAuthPage(source, url) ||
    /\/errorPage/i.test(url) ||
    /请使用微信客户端访问|糟糕，页面丢失/.test(source)
  )
}

/**
 * 解析 http://ecard.lit.edu.cn/homesso/openHomePage 返回的 HTML 页面。
 * 优先匹配 name="showbalanceid" 内的「余额：XX.XX 元」，并提取可选有效期（不保存卡号/姓名等个人敏感字段）。
 */
export function parseLitCardHtml(
  html: string,
  url = '',
  fetchedAt = new Date().toISOString()
): LitCardParseResult {
  const source = String(html || '')
  if (isLitCardErrorPage(source, url)) {
    return { status: 'auth_required', message: '一卡通会话已过期，请重新授权登录' }
  }

  let balance: string | null = null

  // 1. 精准匹配 <span ... name="showbalanceid">余额：XX.XX 元</span>
  const spanMatch = /<span[^>]*name=["']showbalanceid["'][^>]*>([\s\S]*?)<\/span>/i.exec(source)
  if (spanMatch) {
    balance = formatMoney(stripTags(spanMatch[1]))
  }

  // 2. 回退匹配正文中的「余额：XX.XX 元」
  if (balance === null) {
    const text = stripTags(source)
    const fallbackMatch = /(?:账户|卡)?余额[：:]\s*(-?\d+(?:\.\d+)?)\s*元?/i.exec(text)
    if (fallbackMatch) {
      balance = formatMoney(fallbackMatch[1])
    }
  }

  if (balance === null) {
    return { status: 'no_data', message: '未在一卡通页面识别到余额数据' }
  }

  const validMatch = /有效期[：:]\s*(\d{4}-\d{2}-\d{2})/.exec(stripTags(source))

  let nctWaterUrl: string | undefined
  let waterServiceUrl: string | undefined
  const linkRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  let linkMatch: RegExpExecArray | null
  while ((linkMatch = linkRegex.exec(source)) !== null) {
    const rawHref = linkMatch[1].replace(/&amp;/gi, '&').trim()
    const bodyText = stripTags(linkMatch[2])
    const resolved = /^https?:\/\//i.test(rawHref)
      ? rawHref
      : `${LIT_ECARD_ORIGIN}${rawHref.startsWith('/') ? rawHref : `/${rawHref}`}`
    if (!nctWaterUrl && (/NCT水控/i.test(bodyText) || /waterecard\.lit\.edu\.cn|authenticationNct/i.test(rawHref))) {
      nctWaterUrl = resolved
    } else if (!waterServiceUrl && (/用水服务/.test(bodyText) || /\/waterpage\/waterHomePage/i.test(rawHref))) {
      waterServiceUrl = resolved
    }
  }

  return {
    status: 'ok',
    balance,
    validUntil: validMatch ? validMatch[1] : undefined,
    nctWaterUrl,
    waterServiceUrl,
    fetchedAt
  }
}
