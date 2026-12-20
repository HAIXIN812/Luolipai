/**
 * 洛阳理工学院「智慧用电」（http://zhyd.sec.lit.edu.cn/zhyd/）纯解析与常量模块（无平台依赖）
 */
import type { DormElectricityReading, DormRoom } from '../types/dorm-electricity.ts'

export const LIT_ZHYD_ORIGIN = 'http://zhyd.sec.lit.edu.cn'
export const LIT_ZHYD_HOME_URL = `${LIT_ZHYD_ORIGIN}/zhyd/`
export const LIT_ZHYD_BALANCE_URL = `${LIT_ZHYD_ORIGIN}/zhyd/sydl/index`
export const LIT_ZHYD_BUY_URL = `${LIT_ZHYD_ORIGIN}/zhyd/zzgd/index`
export const LIT_ZHYD_DETAIL_URL = `${LIT_ZHYD_ORIGIN}/zhyd/ydmx/index`

export type LitDormParseResult =
  | { status: 'ok'; room: DormRoom; reading: DormElectricityReading }
  | { status: 'auth_required'; message: string }
  | { status: 'no_data'; message: string }

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseNumberField(raw?: string): number | null {
  if (!raw) return null
  const m = /-?\d+(?:\.\d+)?/.exec(raw.replace(/,/g, ''))
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

/** 检测响应是否跳转或回落到洛阳理工统一身份认证（CAS）登录页 */
export function isLitCasAuthPage(html: string, url = ''): boolean {
  if (/ids\.lit\.edu\.cn|\/authserver\/login|open\.weixin\.qq\.com\/connect\/qrconnect/i.test(url)) {
    return true
  }
  return /统一身份认证|\/authserver\/login|id=["']wechatQrcode["']|tac\.min\.js/i.test(html)
}

/**
 * 解析 http://zhyd.sec.lit.edu.cn/zhyd/sydl/index 返回的 HTML 页面。
 * 提取：绑定楼栋、绑定房间、剩余电量、剩余金额、剩余补助、剩余补助金额。
 */
export function parseLitDormHtml(
  html: string,
  url = '',
  fetchedAt = new Date().toISOString()
): LitDormParseResult {
  const source = String(html || '')
  if (isLitCasAuthPage(source, url)) {
    return { status: 'auth_required', message: '智慧用电会话已过期，请重新授权登录' }
  }

  const fields = new Map<string, string>()
  const cellRegex = /<li[^>]*class=["'][^"']*mui-table-view-cell[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi
  let match: RegExpExecArray | null
  while ((match = cellRegex.exec(source)) !== null) {
    const inner = match[1]
    const badgeMatch = /<span[^>]*class=["'][^"']*mui-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(inner)
    if (!badgeMatch) continue
    const value = stripTags(badgeMatch[1])
    const label = stripTags(inner.slice(0, badgeMatch.index)).replace(/[：:]\s*$/, '')
    if (label) fields.set(label, value)
  }

  const buildName = (fields.get('绑定楼栋') || '').trim()
  const roomName = (fields.get('绑定房间') || '').trim()
  const remainingKwh = parseNumberField(fields.get('剩余电量'))
  const remainingYuan = parseNumberField(fields.get('剩余金额'))
  const subsidyKwh = parseNumberField(fields.get('剩余补助'))
  const subsidyYuan = parseNumberField(fields.get('剩余补助金额'))

  if (remainingKwh === null && remainingYuan === null && !buildName && !roomName) {
    return { status: 'no_data', message: '未在智慧用电页面识别到宿舍电量数据' }
  }

  const displayName = [buildName, roomName].filter(Boolean).join(' ') || '已绑定宿舍'
  const room: DormRoom = {
    areaId: 'lit',
    areaName: '洛阳理工学院',
    buildId: buildName || 'lit-build',
    buildName: buildName || '宿舍楼',
    roomId: roomName || 'lit-room',
    roomName: roomName || '已绑定房间',
    displayName
  }

  const reading: DormElectricityReading = {
    room,
    remainingKwh: remainingKwh ?? 0,
    usedKwh: null,
    quantityUnit: '度',
    remainingYuan,
    subsidyKwh,
    subsidyYuan,
    fetchedAt
  }

  return { status: 'ok', room, reading }
}
