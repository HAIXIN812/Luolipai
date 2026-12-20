/**
 * 快递取件码一键直达（淘宝 / 拼多多）
 * - 淘宝：优先通过 taobao:// 直达菜鸟取件身份码页，失败则降级拉起淘宝 App 或打开网页
 * - 拼多多：预留链接配置位（PDD_PICKUP_URLS），填入链接后即可自动直达
 */

const TAOBAO_IDENTITY_H5 =
  'https://pages-fast.m.taobao.com/wow/z/uniapp/1011717/last-mile-fe/end-collect-platform/identity-code'

export const TAOBAO_PACKAGE = 'com.taobao.taobao'
export const PDD_PACKAGE = 'com.xunmeng.pinduoduo'

export const TAOBAO_PICKUP_URLS: readonly string[] = [
  TAOBAO_IDENTITY_H5.replace(/^https:\/\//, 'taobao://')
]

/** 拼多多取件码深链配置位（待填入后自动生效） */
export const PDD_PICKUP_URLS: readonly string[] = []

export type PickupLaunchResult = {
  ok: boolean
  fallbackApp?: boolean
  pending?: boolean
  message?: string
}

type PickupBridge = {
  openExternal: (url: string) => Promise<boolean>
  launchApp: (packageName: string) => Promise<{ launched: boolean; installed: boolean }>
  isNative: boolean
}

export async function openTaobaoPickup(bridge: PickupBridge): Promise<PickupLaunchResult> {
  if (bridge.isNative) {
    for (const url of TAOBAO_PICKUP_URLS) {
      if (await bridge.openExternal(url)) {
        return { ok: true }
      }
    }
    const launched = await bridge.launchApp(TAOBAO_PACKAGE)
    if (launched.launched) {
      return { ok: true, fallbackApp: true, message: '已打开淘宝，可在「我的淘宝 → 菜鸟驿站」查看取件码' }
    }
    if (await bridge.openExternal(TAOBAO_IDENTITY_H5)) {
      return { ok: true, message: '未检测到淘宝 App，已尝试通过浏览器打开' }
    }
    return { ok: false, message: '未检测到淘宝 App，请先安装淘宝客户端' }
  }
  const opened = await bridge.openExternal(TAOBAO_IDENTITY_H5)
  return opened
    ? { ok: true }
    : { ok: false, message: '请在安卓端点击直达淘宝取件码' }
}

export async function openPddPickup(bridge: PickupBridge): Promise<PickupLaunchResult> {
  if (PDD_PICKUP_URLS.length === 0) {
    return {
      ok: false,
      pending: true,
      message: '拼多多取件码链接待接入，敬请期待'
    }
  }
  if (bridge.isNative) {
    for (const url of PDD_PICKUP_URLS) {
      if (await bridge.openExternal(url)) {
        return { ok: true }
      }
    }
    const launched = await bridge.launchApp(PDD_PACKAGE)
    if (launched.launched) {
      return { ok: true, fallbackApp: true, message: '已打开拼多多，请在「多多驿站」查看取件码' }
    }
    return { ok: false, message: '未检测到拼多多 App，请先安装拼多多客户端' }
  }
  const firstHttp = PDD_PICKUP_URLS.find((u) => /^https?:\/\//i.test(u))
  if (firstHttp && (await bridge.openExternal(firstHttp))) {
    return { ok: true }
  }
  return { ok: false, message: '请在安卓端点击直达拼多多取件码' }
}
