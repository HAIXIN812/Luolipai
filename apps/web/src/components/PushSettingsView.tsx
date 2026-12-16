import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import {
  AppActionSheet,
  AppGlassButton,
  AppHeader,
  AppSwitch,
  FloatingGlassCta,
  type AppActionOption
} from './AppGlassKit'
import * as nativePush from '../android/lib/native-push'
import type {
  LiveChipMode,
  NativePushPrefs,
  NativePushScheduleItem,
  NativePushStatus
} from '../android/lib/native-push'

type PushSettingsViewProps = {
  prefs: NativePushPrefs
  nextItem: NativePushScheduleItem | null
  scheduledCount: number
  onChangePrefs: (next: NativePushPrefs) => Promise<void> | void
  onForceSync: () => Promise<void> | void
  onBack: () => void
  onToast?: (msg: string) => void
  animClass?: string
}

type ExtendedPrefs = NativePushPrefs & {
  autoMuteMedia?: boolean
  soundMode?: 'silent' | 'vibrate'
  quietLeadMinutes?: number
  quietDelayRestoreMinutes?: number
  showLiveActions?: boolean
  duringClassLive?: boolean
  breakLive?: boolean
  bedtime?: boolean
  bedtimeTime?: string
}

type PickerKey =
  | null
  | 'soundMode'
  | 'quietLead'
  | 'quietDelay'
  | 'courseLead'
  | 'notifStyle'
  | 'chipMode'
  | 'bedtimeTime'
  | 'powerThreshold'
  | 'digestTime'
  | 'noticeDigestTime'

function formatNextTrigger(ts: number): string {
  const dt = new Date(ts)
  const now = new Date()
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate()
  const hm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  if (sameDay) return `今天 ${hm}`
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const isTomorrow =
    dt.getFullYear() === tomorrow.getFullYear() &&
    dt.getMonth() === tomorrow.getMonth() &&
    dt.getDate() === tomorrow.getDate()
  if (isTomorrow) return `明天 ${hm}`
  return `${dt.getMonth() + 1}月${dt.getDate()}日 ${hm}`
}

function ChevronsIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 6.2 8 3.2 11 6.2M5 9.8 8 12.8 11 9.8" />
    </svg>
  )
}

export function PushSettingsView({
  prefs,
  nextItem,
  scheduledCount,
  onChangePrefs,
  onBack,
  onToast,
  animClass = ''
}: PushSettingsViewProps) {
  const supported = nativePush.isAndroidNativePushSupported()
  const ext = prefs as ExtendedPrefs
  const [status, setStatus] = useState<NativePushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [picker, setPicker] = useState<PickerKey>(null)

  const refreshStatus = useCallback(async () => {
    const st = await nativePush.getNativePushStatus()
    setStatus(st)
  }, [])

  useEffect(() => {
    void refreshStatus()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshStatus()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshStatus])

  const patchPrefs = async (patch: Partial<ExtendedPrefs>) => {
    await onChangePrefs({ ...prefs, ...patch } as NativePushPrefs)
    await refreshStatus()
  }

  const handleMasterToggle = async (wantEnable: boolean) => {
    if (busy) return
    if (!wantEnable) {
      await patchPrefs({ enabled: false })
      onToast?.('已关闭本地原生推送')
      return
    }
    if (!supported) {
      await patchPrefs({ enabled: true })
      onToast?.('已保存偏好（原生系统推送在安卓端生效）')
      return
    }
    setBusy(true)
    try {
      const perm = await nativePush.requestNativePushPermission()
      setStatus(perm)
      if (!perm.notificationsEnabled || !perm.permissionGranted) {
        onToast?.('请先在系统设置中允许科小喵发送通知')
        await nativePush.openNativeNotificationSettings()
        return
      }
      await patchPrefs({ enabled: true })
      haptic('success')
      onToast?.('已开启原生推送，正在自动排程提醒')
    } finally {
      setBusy(false)
    }
  }

  const handleAutoDndToggle = async (nextVal: boolean) => {
    if (nextVal && supported && !status?.dndAccessGranted) {
      onToast?.('请先授予「勿扰权限」，授权后上课将自动静音')
      await nativePush.openNativeDndSettings()
      return
    }
    await patchPrefs({ autoDnd: nextVal })
    onToast?.(nextVal ? '已开启上课自动勿扰（下课自动恢复）' : '已关闭上课自动勿扰')
  }

  const handleLivePreview = async () => {
    if (!supported) {
      onToast?.('请在安卓设备上测试实时活动胶囊')
      return
    }
    const perm = await nativePush.requestNativePushPermission()
    setStatus(perm)
    if (!perm.notificationsEnabled || !perm.permissionGranted) {
      onToast?.('通知权限未开启，请先授权')
      await nativePush.openNativeNotificationSettings()
      return
    }
    const ok = await nativePush.sendNativeLivePreview()
    if (ok) {
      haptic('success')
      onToast?.('实况预览已启动（前 20 秒课前倒计时，后 40 秒上课进度条）')
    } else {
      onToast?.('无法启动实况预览，请检查通知权限')
    }
  }

  const handleNoticeDigestTest = async () => {
    if (!supported) {
      onToast?.('请在安卓设备上测试校园通知午报')
      return
    }
    const perm = await nativePush.requestNativePushPermission()
    setStatus(perm)
    if (!perm.notificationsEnabled || !perm.permissionGranted) {
      onToast?.('通知权限未开启，请先授权')
      await nativePush.openNativeNotificationSettings()
      return
    }
    const res = await nativePush.sendNativeNoticeDigestTest()
    if (res.sent) {
      haptic('success')
      onToast?.(res.count > 0 ? `已拉取并推送 ${res.count} 条通知汇总` : '午报测试通知已发送，请查看通知栏')
    } else {
      onToast?.('午报测试发送失败，请检查网络与通知权限')
    }
  }

  const handleDelayedAlarmTest = async () => {
    if (!supported) {
      onToast?.('请在安卓设备上测试后台定时闹钟')
      return
    }
    const perm = await nativePush.requestNativePushPermission()
    setStatus(perm)
    if (!perm.notificationsEnabled || !perm.permissionGranted) {
      onToast?.('通知权限未开启，请先授权')
      await nativePush.openNativeNotificationSettings()
      return
    }
    const res = await nativePush.scheduleNativeDelayedTest(10)
    if (res.scheduled) {
      haptic('success')
      onToast?.(
        res.exact
          ? '已预约 10 秒后强唤醒定时测试，现在可锁屏或退回桌面验证'
          : '已预约 10 秒后测试（未开启精准闹钟，建议同时授权精准闹钟）'
      )
    } else {
      onToast?.('定时测试预约失败，请检查通知与精确闹钟权限')
    }
  }

  const handleToggleHideFromRecents = async (nextVal: boolean) => {
    const applied = await nativePush.setNativeHideFromRecents(nextVal)
    setStatus((prev) => (prev ? { ...prev, hideFromRecents: applied } : prev))
    haptic('light')
    onToast?.(applied ? '已开启：退后台后自动隐藏最近任务卡片，防一键清理误杀' : '已关闭：恢复在最近任务列表显示科小喵卡片')
  }

  const handleOpenBattery = async () => {
    const fn = (nativePush as Record<string, unknown>).openNativeBatterySettings as (() => Promise<boolean>) | undefined
    if (fn) {
      const ok = await fn()
      if (!ok) await nativePush.openNativeExactAlarmSettings()
      return
    }
    await nativePush.openNativeExactAlarmSettings()
  }

  const activeCount = Math.max(scheduledCount, status?.scheduledCount ?? 0)
  const soundMode = ext.soundMode ?? 'silent'
  const quietLead = ext.quietLeadMinutes ?? 0
  const quietDelay = ext.quietDelayRestoreMinutes ?? 0
  const showLiveActions = ext.showLiveActions !== false
  const duringClassLive = ext.duringClassLive !== false
  const breakLive = ext.breakLive !== false
  const bedtime = Boolean(ext.bedtime)
  const bedtimeTime = ext.bedtimeTime || '22:00'

  const chipLabelMap: Record<LiveChipMode, string> = {
    countdown: '倒计时',
    room: '地点',
    course: '课程名'
  }

  const sheetConfig: Record<
    Exclude<PickerKey, null>,
    { title: string; subtitle?: string; value: string | number; options: AppActionOption<any>[]; onSelect: (v: any) => Promise<void> }
  > = {
    soundMode: {
      title: '上课声音模式',
      subtitle: '上课时自动切换的系统声音状态',
      value: soundMode,
      options: [
        { value: 'silent', label: '静音', description: '将媒体与铃声均置为静音' },
        { value: 'vibrate', label: '震动', description: '媒体静音，来电与提醒保持震动' }
      ],
      onSelect: (v) => patchPrefs({ soundMode: v })
    },
    quietLead: {
      title: '提前开启',
      subtitle: '开课前提前进入勿扰 / 静音状态',
      value: quietLead,
      options: [0, 5, 10].map((m) => ({ value: m, label: `${m} 分钟` })),
      onSelect: (v) => patchPrefs({ quietLeadMinutes: v })
    },
    quietDelay: {
      title: '下课后延迟恢复',
      subtitle: '下课后稍作延迟再恢复原有音量与勿扰状态',
      value: quietDelay,
      options: [0, 5, 10].map((m) => ({ value: m, label: `${m} 分钟` })),
      onSelect: (v) => patchPrefs({ quietDelayRestoreMinutes: v })
    },
    courseLead: {
      title: '提前提醒时间',
      subtitle: '上课前弹出实况胶囊或通知的提前时长',
      value: prefs.courseLeadMinutes,
      options: [10, 15, 20, 30].map((m) => ({ value: m, label: `${m} 分钟` })),
      onSelect: (v) => patchPrefs({ courseLeadMinutes: v })
    },
    notifStyle: {
      title: '通知样式',
      value: prefs.liveCourse ? 'live' : 'standard',
      options: [
        { value: 'live', label: '实时活动', description: '状态栏实况胶囊 + 课前倒计时 + 上课进度条' },
        { value: 'standard', label: '普通通知', description: '仅在课前弹出一次性标准系统通知' }
      ],
      onSelect: (v) => patchPrefs({ liveCourse: v === 'live' })
    },
    chipMode: {
      title: '岛上缩略态',
      subtitle: '状态栏实况胶囊上展示的核心短文本',
      value: prefs.liveChipMode,
      options: [
        { value: 'countdown', label: '倒计时', description: '例如：15分钟' },
        { value: 'room', label: '地点', description: '例如：公教1-201' },
        { value: 'course', label: '课程名', description: '例如：高等数学' }
      ],
      onSelect: (v) => patchPrefs({ liveChipMode: v })
    },
    bedtimeTime: {
      title: '睡前提醒时间',
      subtitle: '次日有课时提醒检查并设置闹钟',
      value: bedtimeTime,
      options: ['21:00', '21:30', '22:00', '22:30'].map((t) => ({ value: t, label: t })),
      onSelect: (v) => patchPrefs({ bedtimeTime: v })
    },
    powerThreshold: {
      title: '低电量预警阈值',
      subtitle: '宿舍或空调剩余电量低于该值时立即提醒',
      value: prefs.powerThresholdKwh,
      options: [5, 10, 15, 20].map((kwh) => ({ value: kwh, label: `${kwh} 度` })),
      onSelect: (v) => patchPrefs({ powerThresholdKwh: v })
    },
    digestTime: {
      title: '每日早报时间',
      value: prefs.digestTime,
      options: ['07:00', '07:30', '08:00'].map((t) => ({ value: t, label: t })),
      onSelect: (v) => patchPrefs({ digestTime: v })
    },
    noticeDigestTime: {
      title: '校园通知午报时间',
      subtitle: '汇总过去 24 小时新发布的全校/教务/学院通知',
      value: prefs.noticeDigestTime,
      options: ['12:00', '18:00', '21:00'].map((t) => ({ value: t, label: t })),
      onSelect: (v) => patchPrefs({ noticeDigestTime: v })
    }
  }

  const activeSheet = picker ? sheetConfig[picker] : null

  return (
    <div key="notifications" className={`sd-page ${animClass}`}>
      <AppHeader title="推送与提醒" onBack={onBack} backLabel="返回我的" />

      {/* 总开关 */}
      <section className="sd-group">
        <div className="sd-card">
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">开启安卓原生推送</span>
              <span className="sd-row-desc">
                {prefs.enabled
                  ? activeCount > 0
                    ? `已排程 ${activeCount} 项提醒 · 零服务器纯本地运行`
                    : '已开启 · 同步课表与待办后自动排程'
                  : '纯本地系统通知与实况胶囊，支持重启自动恢复'}
              </span>
            </span>
            <AppSwitch checked={prefs.enabled} disabled={busy} onChange={handleMasterToggle} label="开启安卓原生推送" />
          </div>
          {prefs.enabled && nextItem ? (
            <div className="sd-next-pill">
              <span className="sd-next-pill-badge">下一条</span>
              <span className="sd-next-pill-text">
                {formatNextTrigger(nextItem.triggerAt)} · {nextItem.title}
              </span>
            </div>
          ) : null}
        </div>
      </section>

      {/* 分组 1：自动勿扰（1:1 对齐 SleepDown-Schedule） */}
      <section className="sd-group">
        <div className="sd-group-title">自动勿扰</div>
        <div className={`sd-card${!prefs.enabled ? ' is-dimmed' : ''}`}>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">自动勿扰</span>
            </span>
            <AppSwitch
              checked={prefs.autoDnd}
              disabled={!prefs.enabled}
              onChange={handleAutoDndToggle}
              label="自动勿扰"
            />
          </div>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">自动静音 / 震动</span>
              <span className="sd-row-desc">上课时静音媒体，下课恢复原音量；课中手动调整会保留</span>
            </span>
            <AppSwitch
              checked={Boolean(ext.autoMuteMedia)}
              disabled={!prefs.enabled}
              onChange={(v) => patchPrefs({ autoMuteMedia: v })}
              label="自动静音 / 震动"
            />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled} onClick={() => setPicker('soundMode')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">上课声音模式</span>
            </span>
            <span className="sd-row-trailing">
              <span>{soundMode === 'vibrate' ? '震动' : '静音'}</span>
              <ChevronsIcon />
            </span>
          </button>
          <button type="button" className="sd-row" disabled={!prefs.enabled} onClick={() => setPicker('quietLead')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">提前开启</span>
            </span>
            <span className="sd-row-trailing">
              <span>{quietLead} 分钟</span>
              <Icon name="arrow" />
            </span>
          </button>
          <button type="button" className="sd-row" disabled={!prefs.enabled} onClick={() => setPicker('quietDelay')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">下课后延迟恢复</span>
            </span>
            <span className="sd-row-trailing">
              <span>{quietDelay} 分钟</span>
              <Icon name="arrow" />
            </span>
          </button>
        </div>
      </section>

      {/* 分组 2：课前提醒 */}
      <section className="sd-group">
        <div className="sd-group-title">课前提醒</div>
        <div className={`sd-card${!prefs.enabled ? ' is-dimmed' : ''}`}>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">课程提醒</span>
            </span>
            <AppSwitch
              checked={prefs.course}
              disabled={!prefs.enabled}
              onChange={(v) => patchPrefs({ course: v })}
              label="课程提醒"
            />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.course} onClick={() => setPicker('courseLead')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">提前提醒时间</span>
            </span>
            <span className="sd-row-trailing">
              <span>{prefs.courseLeadMinutes} 分钟</span>
              <Icon name="arrow" />
            </span>
          </button>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.course} onClick={() => setPicker('notifStyle')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">通知样式</span>
            </span>
            <span className="sd-row-trailing">
              <span>{prefs.liveCourse ? '实时活动' : '普通通知'}</span>
              <ChevronsIcon />
            </span>
          </button>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.course || !prefs.liveCourse} onClick={() => setPicker('chipMode')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">岛上缩略态</span>
            </span>
            <span className="sd-row-trailing">
              <span>{chipLabelMap[prefs.liveChipMode]}</span>
              <ChevronsIcon />
            </span>
          </button>
        </div>
      </section>

      {/* 分组 3：课程实时活动 */}
      <section className="sd-group">
        <div className="sd-group-title">课程实时活动</div>
        <div className={`sd-card${!prefs.enabled || !prefs.course || !prefs.liveCourse ? ' is-dimmed' : ''}`}>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">实时活动按钮</span>
              <span className="sd-row-desc">显示取消提醒和课程勿扰按钮</span>
            </span>
            <AppSwitch
              checked={showLiveActions}
              disabled={!prefs.enabled || !prefs.course || !prefs.liveCourse}
              onChange={(v) => patchPrefs({ showLiveActions: v })}
              label="实时活动按钮"
            />
          </div>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">上课中实时活动</span>
              <span className="sd-row-desc">开启后会用实时活动进度条提醒距离最近课间或下课还有多久</span>
            </span>
            <AppSwitch
              checked={duringClassLive}
              disabled={!prefs.enabled || !prefs.course || !prefs.liveCourse}
              onChange={(v) => patchPrefs({ duringClassLive: v })}
              label="上课中实时活动"
            />
          </div>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">课间提醒</span>
              <span className="sd-row-desc">开启后会在课间用实时活动提醒你还有多久上课</span>
            </span>
            <AppSwitch
              checked={breakLive}
              disabled={!prefs.enabled || !prefs.course || !prefs.liveCourse || !duringClassLive}
              onChange={(v) => patchPrefs({ breakLive: v })}
              label="课间提醒"
            />
          </div>
          {supported && status && status.sdkInt >= 36 && (
            <button
              type="button"
              className="sd-row"
              onClick={() => {
                haptic('light')
                void nativePush.openNativeNotificationSettings(true)
              }}
            >
              <span className="sd-row-copy">
                <span className="sd-row-title">超级岛 / 实时更新权限</span>
                <span className="sd-row-desc">
                  {status.liveUpdatesAllowed
                    ? '已开启，课程倒计时与上课进度可直接上岛显示'
                    : '未开启时将退化为普通通知，点此去系统设置开启「实时更新 / 焦点通知」'}
                </span>
              </span>
              <span className="sd-row-trailing">
                <span>{status.liveUpdatesAllowed ? '已开启' : '去开启'}</span>
                <Icon name="arrow" />
              </span>
            </button>
          )}
          {supported && status && status.sdkInt > 0 && status.sdkInt < 36 && status.isXiaomiDevice && (
            <div className="sd-row">
              <span className="sd-row-copy">
                <span className="sd-row-title">小米低版本焦点通知说明</span>
                <span className="sd-row-desc">
                  当前为 Android 15 及以下，小米私有焦点通知需企业白名单；已附带兼容参数并自动降级为常驻进度通知
                </span>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 分组 4：明日课程 */}
      <section className="sd-group">
        <div className="sd-group-title">明日课程</div>
        <div className={`sd-card${!prefs.enabled ? ' is-dimmed' : ''}`}>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">睡前提醒</span>
              <span className="sd-row-desc">第二天有课时，在你设置的时间提醒你检查闹钟</span>
            </span>
            <AppSwitch
              checked={bedtime}
              disabled={!prefs.enabled}
              onChange={(v) => patchPrefs({ bedtime: v })}
              label="睡前提醒"
            />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !bedtime} onClick={() => setPicker('bedtimeTime')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">提醒时间</span>
            </span>
            <span className="sd-row-trailing">
              <span>{bedtimeTime}</span>
              <Icon name="arrow" />
            </span>
          </button>
        </div>
      </section>

      {/* 分组 5：科小喵校园提醒 */}
      <section className="sd-group">
        <div className="sd-group-title">校园通知与待办</div>
        <div className={`sd-card${!prefs.enabled ? ' is-dimmed' : ''}`}>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">校园通知午报（过去 24h）</span>
              <span className="sd-row-desc">定时后台汇总全校、新闻、教务处与订阅学院新通知</span>
            </span>
            <AppSwitch
              checked={prefs.noticeDigest}
              disabled={!prefs.enabled}
              onChange={(v) => patchPrefs({ noticeDigest: v })}
              label="校园通知午报"
            />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.noticeDigest} onClick={() => setPicker('noticeDigestTime')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">午报推送时间</span>
            </span>
            <span className="sd-row-trailing">
              <span>{prefs.noticeDigestTime}</span>
              <Icon name="arrow" />
            </span>
          </button>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">考试倒计时提醒</span>
              <span className="sd-row-desc">教务考试与学习通考试，考前 1 天及 1 小时提醒</span>
            </span>
            <AppSwitch checked={prefs.exam} disabled={!prefs.enabled} onChange={(v) => patchPrefs({ exam: v })} label="考试倒计时提醒" />
          </div>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">学习通作业截止提醒</span>
              <span className="sd-row-desc">未提交作业截止前 24 小时与 2 小时自动提醒</span>
            </span>
            <AppSwitch checked={prefs.chaoxing} disabled={!prefs.enabled} onChange={(v) => patchPrefs({ chaoxing: v })} label="学习通作业截止提醒" />
          </div>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">低电量预警</span>
              <span className="sd-row-desc">宿舍或空调剩余电量低于阈值时即时弹窗（24h 内防重复）</span>
            </span>
            <AppSwitch checked={prefs.power} disabled={!prefs.enabled} onChange={(v) => patchPrefs({ power: v })} label="低电量预警" />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.power} onClick={() => setPicker('powerThreshold')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">低电量预警阈值</span>
            </span>
            <span className="sd-row-trailing">
              <span>{prefs.powerThresholdKwh} 度</span>
              <Icon name="arrow" />
            </span>
          </button>
          <div className="sd-row">
            <span className="sd-row-copy">
              <span className="sd-row-title">每日早报</span>
              <span className="sd-row-desc">每天定时汇总今日课程数、第一节课教室与近期考试</span>
            </span>
            <AppSwitch checked={prefs.digest} disabled={!prefs.enabled} onChange={(v) => patchPrefs({ digest: v })} label="每日早报" />
          </div>
          <button type="button" className="sd-row" disabled={!prefs.enabled || !prefs.digest} onClick={() => setPicker('digestTime')}>
            <span className="sd-row-copy">
              <span className="sd-row-title">每日早报时间</span>
            </span>
            <span className="sd-row-trailing">
              <span>{prefs.digestTime}</span>
              <Icon name="arrow" />
            </span>
          </button>
        </div>
      </section>

      {/* 分组 6：系统权限（1:1 复刻 SleepDown 双按钮卡片） */}
      {supported ? (
        <section className="sd-group">
          <div className="sd-card">
            <div className="sd-row">
              <span className="sd-row-copy">
                <span className="sd-row-title">系统权限与保活</span>
                <span className="sd-row-desc">
                  {status?.notificationsEnabled && status?.exactAlarmAllowed && status?.ignoringBatteryOptimizations
                    ? '通知、精准闹钟与后台保活均已就绪，提醒将准点送达'
                    : '请同时开启「精准闹钟」与「后台运行」，避免锁屏休眠时提醒延迟'}
                </span>
              </span>
            </div>
            <div className="sd-row">
              <span className="sd-row-copy">
                <span className="sd-row-title">从最近任务隐藏</span>
                <span className="sd-row-desc">退后台后自动隐藏多任务卡片，防止一键清理误杀闹钟与实况</span>
              </span>
              <AppSwitch
                checked={Boolean(status?.hideFromRecents)}
                onChange={handleToggleHideFromRecents}
                label="从最近任务隐藏"
              />
            </div>
            <div className="sd-dual-actions">
              <AppGlassButton variant="secondary" block onClick={() => nativePush.openNativeNotificationSettings()}>
                {status?.notificationsEnabled ? '通知已开启' : '去开启通知'}
              </AppGlassButton>
              <AppGlassButton variant="secondary" block onClick={handleOpenBattery}>
                {status?.ignoringBatteryOptimizations ? '后台已放行' : '放行后台运行'}
              </AppGlassButton>
            </div>
            <div className="sd-dual-actions" style={{ paddingTop: 0 }}>
              <AppGlassButton variant="secondary" size="sm" block onClick={() => nativePush.openNativeExactAlarmSettings()}>
                {status?.exactAlarmAllowed ? '精准闹钟已开启' : '授权精准闹钟'}
              </AppGlassButton>
              <AppGlassButton variant="secondary" size="sm" block onClick={handleDelayedAlarmTest}>
                10秒定时测试
              </AppGlassButton>
            </div>
            <div className="sd-dual-actions" style={{ paddingTop: 0 }}>
              <AppGlassButton variant="secondary" size="sm" block onClick={handleNoticeDigestTest}>
                测试通知午报
              </AppGlassButton>
            </div>
          </div>
        </section>
      ) : null}

      {/* 底部悬浮液态玻璃主 CTA（1:1 复刻 SleepDown「测试实时活动」） */}
      <FloatingGlassCta label="测试实时活动" onClick={handleLivePreview} />

      {/* 统一底部液态玻璃选择抽屉 */}
      {activeSheet ? (
        <AppActionSheet
          open={picker !== null}
          title={activeSheet.title}
          subtitle={activeSheet.subtitle}
          options={activeSheet.options}
          value={activeSheet.value}
          onSelect={activeSheet.onSelect}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </div>
  )
}
