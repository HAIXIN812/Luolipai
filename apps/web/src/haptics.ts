import { Capacitor, registerPlugin } from '@capacitor/core'

export type HapticStyle = 'light' | 'medium' | 'success' | 'error'

const SchoolBrowserHaptic = registerPlugin<{
  haptic(o: { style: HapticStyle }): Promise<void>
}>('SchoolBrowser')

const HAPTIC_MIN_INTERVAL_MS = 90
let lastHapticAt = 0

/** 触发 Android 原生线性马达微触感（带全局防抖，杜绝父子组件/回调叠加导致二次震动） */
export function haptic(style: HapticStyle = 'light'): void {
  if (!Capacitor.isNativePlatform()) return
  const now = Date.now()
  if (now - lastHapticAt < HAPTIC_MIN_INTERVAL_MS) return
  lastHapticAt = now
  void SchoolBrowserHaptic.haptic({ style }).catch(() => {})
}
