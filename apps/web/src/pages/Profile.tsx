import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import { useAndroidBack } from '../hooks'
import { isDauConfigured, readDauEnabled, writeDauEnabled } from '../lib/dau'
import { UPDATE_GITHUB_REPO, isUpdateRepoConfigured } from '../update-config'
import {
  buildDiagnosticReport,
  buildGitHubIssueUrl,
  clearDiagnosticLogs,
  readDiagnosticLogs
} from '../lib/diagnostics'
import { data, supportsSaveImageToGallery } from '../api'
import { PushSettingsView } from '../components/PushSettingsView'
import { WidgetSettingsView } from '../components/WidgetSettingsView'
import { AppGlassButton, AppHeader } from '../components/AppGlassKit'
import { Modal } from '../components/ui'
import type { NativePushPrefs, NativePushScheduleItem } from '../android/lib/native-push'
import { isAndroidWidgetSupported, type WidgetSnapshot } from '../android/lib/campus-widget'
import appIconUrl from '../assets/app-icon.png'
import aboutHeroOceanUrl from '../assets/about-hero-ocean.jpg'
import type { Theme } from '../theme'
import type { SessionStatus } from '../types'
import './profile-system.css'

export type ProfileSubPage = 'root' | 'settings' | 'about' | 'privacy' | 'support' | 'feedback' | 'notifications' | 'widgets' | 'security' | 'charge-device'

const themeLabels: Record<Theme, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统'
}
const repository = isUpdateRepoConfigured(UPDATE_GITHUB_REPO) ? UPDATE_GITHUB_REPO : ''
const UPSTREAM_KEXIAOMIAO_REPO = 'asweopqvcbmbko-cmyk/kexiaomiao'
const UPSTREAM_KEXIAOMIAO_URL = `https://github.com/${UPSTREAM_KEXIAOMIAO_REPO}`

type ProfileProps = {
  status: SessionStatus | null
  week: number
  term: string
  theme: Theme
  lastSync: string
  refreshing: boolean
  syncMessage?: string
  onRefresh: () => void
  onLogin: () => void
  onClearCache: () => void | Promise<void>
  onClearCred: () => void
  onOpenTheme: () => void
  onChangeTheme: (t: Theme) => void
  onOpenAbout?: () => void
  onOpenUpdateSettings: () => void
  appVersionName?: string
  hasUpdate?: boolean
  demoMode?: boolean
  onReplayOnboarding: () => void
  onOpenExternal?: (url: string) => void
  onOpenGuide?: () => void
  onToast?: (msg: string) => void
  chaoxingSupported?: boolean
  chaoxingLoggedIn?: boolean
  onLogoutChaoxing?: () => void
  /** 充电匿名设备（ADR-006）：由 App 传入实时状态与操作 */
  chargeDevice?: {
    activated: boolean
    revoked: boolean
    userId: number | null
    favorites: number | null
    subscriptions: number | null
    busy?: boolean
    onRotate: () => void
    onRevoke: () => void
    /** Stage 3 原生后台轮询与充电灵动岛（仅 Android 原生传入，桌面端隐藏） */
    backgroundPollEnabled?: boolean
    lastPollText?: string
    liveActive?: boolean
    liveSummary?: string
    promotedAllowed?: boolean
    onToggleBackgroundPoll?: () => void
    onRunBackgroundPollNow?: () => void
    onStopLiveIsland?: () => void
    onOpenLiveIslandGuide?: () => void
  }
  subPage?: ProfileSubPage
  onSubPageChange?: (page: ProfileSubPage) => void
  pushPrefs?: NativePushPrefs
  pushScheduledCount?: number
  pushNextItem?: NativePushScheduleItem | null
  hasCourses?: boolean
  widgetSnapshot?: WidgetSnapshot | null
  onChangePushPrefs?: (next: NativePushPrefs) => Promise<void> | void
  onForceSyncPush?: () => Promise<void> | void
}

type Row = {
  title: string
  description?: string
  value?: string
  icon?: string
  tone: 'blue' | 'green' | 'amber' | 'violet' | 'teal' | 'sky' | 'red' | 'pink' | 'neutral'
  badge?: boolean
  dot?: boolean
  syncing?: boolean
  dialog?: boolean
  external?: boolean
  onClick?: () => void
}

function SettingsRow({ row, buttonRef, iosBadge = false }: { row: Row; buttonRef?: Ref<HTMLButtonElement>; iosBadge?: boolean }) {
  const hasIcon = Boolean(row.icon)
  const content = (
    <>
      {hasIcon ? (
        <span className={iosBadge ? 'pf-ios-icon' : 'pf-icon'} data-tone={row.tone} aria-hidden="true">
          <Icon name={row.icon!} className={row.syncing ? 'pf-spin' : undefined} />
        </span>
      ) : null}
      <span className="pf-row-copy">
        <span className="pf-row-title">{row.title}</span>
        {row.description ? <span className="pf-row-desc">{row.description}</span> : null}
      </span>
      {row.value ? (
        <span className={row.badge ? 'pf-value pf-pill-badge' : 'pf-value'}>
          {row.dot ? <span className="pf-online-dot" aria-hidden="true" /> : null}
          <span>{row.value}</span>
        </span>
      ) : null}
      {row.onClick ? <Icon name={row.external ? 'external' : 'arrow'} className="pf-chevron" /> : null}
    </>
  )

  return row.onClick ? (
    <button
      ref={buttonRef}
      type="button"
      className={`pf-row${hasIcon ? (iosBadge ? ' has-ios-icon' : ' has-icon') : ''}`}
      data-tone={row.tone}
      aria-haspopup={row.dialog ? 'dialog' : undefined}
      disabled={row.syncing}
      onClick={() => {
        haptic('light')
        row.onClick?.()
      }}
    >
      {content}
    </button>
  ) : (
    <div className={`pf-row${hasIcon ? (iosBadge ? ' has-ios-icon' : ' has-icon') : ''}`} data-tone={row.tone}>
      {content}
    </div>
  )
}

function SettingsGroup({ title, rows, iosBadge = false }: { title?: string; rows: Row[]; iosBadge?: boolean }) {
  return (
    <section className="pf-section" aria-label={title || '设置分组'}>
      {title ? <h2 className="pf-group-label">{title}</h2> : null}
      <div className="pf-card">
        {rows.map((row) => <SettingsRow key={row.title} row={row} iosBadge={iosBadge} />)}
      </div>
    </section>
  )
}

const credits: Row[] = [
  { title: 'React + TypeScript', description: '前端界面与状态架构', icon: 'grid', tone: 'blue' },
  { title: 'Capacitor Android', description: '原生 WebView 与系统桥接', icon: 'bolt', tone: 'teal' },
  {
    title: 'SleepDown-Schedule',
    description: '界面动效与 ColorOS / iOS 质感参考',
    icon: 'github',
    tone: 'neutral'
  }
]

const privacySections = [
  {
    title: '1. 本地优先与零教务中转服务器',
    body: '洛理派是一款纯本地运行的开源校园助手。你的教务课表、实践课安排、通知缓存与学习通待办均由本机直接与洛阳理工学院教务系统或超星官方接口通信，不经过开发者或任何第三方中转服务器。'
  },
  {
    title: '2. 账号凭据与密码安全',
    body: '洛阳理工教务登录密码仅在当次加密登录流程中使用，不在本地明文落盘保存。学习通如勾选记住密码，凭据仅保存在本机硬件加密存储区中，且应用已禁用系统云备份（allowBackup=false）。'
  },
  {
    title: '3. 联网访问范围说明',
    body: '应用仅在必要时访问以下合法域名：洛阳理工学院教务管理系统（lljw.lit.edu.cn）、超星学习通官方接口（*.chaoxing.com），以及你后续主动接入的校园电费/一卡通接口。默认不连接任何外部统计或第三方更新服务器。'
  },
  {
    title: '4. 权限最小化原则',
    body: '应用不申请通讯录、短信、通话记录、相机、定位或麦克风等敏感权限。相册写入、通知提醒与桌面小组件刷新仅在你主动使用对应功能时按系统规范申请。'
  },
  {
    title: '5. 随时可控与彻底清除',
    body: '你可以随时在「我的 → 设置 → 存储与账号安全」单独退出学习通，或一键彻底销毁本机所有会话、Cookie、诊断日志、桌面小组件数据与账号缓存。'
  },
  {
    title: '6. 非官方开源声明',
    body: '洛理派为基于开源项目二次适配的非官方第三方工具，免费无广告，与洛阳理工学院官方及超星官方无隶属关系。'
  }
]

function formatCacheBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

function measureLocalCacheBytes(): number {
  try {
    if (typeof localStorage === 'undefined') return 0
    let total = 0
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      // 跳过登录凭据与个性化设置，仅估算可清理的业务缓存
      if (key === 'llp_campus_home_modules_v1' || key === 'haust_theme' || key === 'haust_glass_mode') continue
      const val = localStorage.getItem(key) || ''
      total += (key.length + val.length) * 2
    }
    return total
  } catch {
    return 0
  }
}

const depthOf = (page: ProfileSubPage) =>
  page === 'root'
    ? 0
    : page === 'settings' || page === 'about' || page === 'notifications' || page === 'widgets'
      ? 1
      : 2

export function Profile(props: ProfileProps) {
  const [internalPage, setInternalPage] = useState<ProfileSubPage>('root')
  const [transitionDir, setTransitionDir] = useState<'none' | 'enter' | 'exit'>('none')
  const [query, setQuery] = useState('')
  const [diagCopied, setDiagCopied] = useState(false)
  const [diagRev, setDiagRev] = useState(0)
  const [accountModalOpen, setAccountModalOpen] = useState(false)
  const [credSavedState, setCredSavedState] = useState<boolean | null>(null)
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(() => readDauEnabled())
  const [clearingCache, setClearingCache] = useState(false)
  const [cacheRev, setCacheRev] = useState(0)
  const searchInput = useRef<HTMLInputElement>(null)
  const subHeading = useRef<HTMLHeadingElement>(null)
  const aboutTrigger = useRef<HTMLButtonElement>(null)
  const privacyReturnTo = useRef<'about' | 'settings'>('about')

  const page = props.subPage ?? internalPage
  const prevPage = useRef<ProfileSubPage>(page)

  useEffect(() => {
    if (page !== prevPage.current) {
      setTransitionDir(depthOf(page) >= depthOf(prevPage.current) ? 'enter' : 'exit')
      prevPage.current = page
      window.scrollTo({ top: 0 })
      if (page !== 'root') {
        subHeading.current?.focus({ preventScroll: true })
      } else {
        aboutTrigger.current?.focus({ preventScroll: true })
      }
    }
  }, [page])

  const navigate = (next: ProfileSubPage) => {
    haptic('light')
    setTransitionDir(depthOf(next) >= depthOf(page) ? 'enter' : 'exit')
    if (props.onSubPageChange) props.onSubPageChange(next)
    else setInternalPage(next)
  }

  const versionName = props.appVersionName || '0.2.3'
  const version = `v${versionName}`
  const releaseLabel = /beta/i.test(versionName) ? 'Beta' : '正式版'

  const openRepository = () => {
    if (!repository) return
    const url = `https://github.com/${repository}`
    if (props.onOpenExternal) props.onOpenExternal(url)
    else window.open(url, '_blank', 'noopener,noreferrer')
  }

  const loggedIn = !!props.status?.loggedIn && !props.demoMode
  const accountValue = loggedIn
    ? ['已登录', props.status?.studentName].filter(Boolean).join(' · ')
    : props.demoMode ? '演示模式' : '未登录'
  const syncValue = props.refreshing ? '正在同步…' : props.lastSync ? `上次 ${props.lastSync}` : '立即同步'
  const updateValue = props.hasUpdate ? '发现新版本' : version

  const pushEnabled = Boolean(props.pushPrefs?.enabled)
  const pushValue = pushEnabled
    ? (props.pushScheduledCount ? `已开启 · ${props.pushScheduledCount} 项` : '已开启')
    : props.hasCourses ? '可开启' : '未开启'

  const securityRows: Row[] = [
    {
      title: '缓存管理',
      description: '清除本地业务缓存，保留凭据与宿舍绑定',
      icon: 'storage',
      tone: 'sky',
      onClick: props.onClearCache
    },
    ...(props.chaoxingSupported && props.onLogoutChaoxing ? [{
      title: '退出学习通',
      description: '仅清除学习通会话与缓存，保留教务与电费',
      value: props.chaoxingLoggedIn === undefined ? undefined : props.chaoxingLoggedIn ? '已登录' : '未登录',
      icon: 'logout',
      tone: 'amber' as const,
      onClick: props.onLogoutChaoxing
    }] : []),
    {
      title: '清除登录凭据',
      description: '清除全部凭据、会话与账号缓存',
      icon: 'warning',
      tone: 'red',
      onClick: props.onClearCred
    }
  ]

  const chargeDeviceRows: Row[] = props.chargeDevice ? [
    {
      title: '设备状态',
      description: '仅用于充电后端，不含任何教务信息',
      value: props.chargeDevice.revoked ? '已吊销' : props.chargeDevice.activated ? '已激活' : '未激活',
      icon: 'bolt',
      tone: 'teal',
      dot: props.chargeDevice.activated && !props.chargeDevice.revoked
    },
    {
      title: '收藏与提醒',
      description: props.chargeDevice.favorites == null || props.chargeDevice.subscriptions == null ? '部分数据暂不可用' : '已同步到自建充电后端',
      value: `${props.chargeDevice.favorites ?? '—'} 收藏 · ${props.chargeDevice.subscriptions ?? '—'} 提醒`,
      icon: 'heart',
      tone: 'pink'
    },
    ...(props.chargeDevice.onToggleBackgroundPoll ? [{
      title: '后台空闲轮询（15 分钟）',
      description: props.chargeDevice.lastPollText || '应用切到后台后由系统定时检查空口提醒',
      value: props.chargeDevice.backgroundPollEnabled ? '已开启' : '未开启',
      icon: 'bell',
      tone: 'green' as const,
      dot: Boolean(props.chargeDevice.backgroundPollEnabled),
      onClick: props.chargeDevice.busy || props.chargeDevice.revoked ? undefined : props.chargeDevice.onToggleBackgroundPoll
    }] : []),
    ...(props.chargeDevice.onStopLiveIsland ? [{
      title: '充电灵动岛实况',
      description: props.chargeDevice.liveActive
        ? `${props.chargeDevice.liveSummary || '监控中'} · 点击关闭`
        : '点此查看开启引导、权限状态并前往挑选插口',
      value: props.chargeDevice.liveActive ? '监控中' : '去开启',
      icon: 'bolt',
      tone: 'amber' as const,
      dot: Boolean(props.chargeDevice.liveActive),
      onClick: props.chargeDevice.liveActive
        ? props.chargeDevice.onStopLiveIsland
        : props.chargeDevice.onOpenLiveIslandGuide
    }] : []),
    {
      title: '轮换设备凭证',
      description: '换发新的匿名令牌，旧令牌立即失效',
      icon: 'refresh',
      tone: 'blue',
      syncing: Boolean(props.chargeDevice.busy),
      onClick: props.chargeDevice.busy || !props.chargeDevice.activated ? undefined : props.chargeDevice.onRotate
    },
    {
      title: '注销并重置设备',
      description: '吊销匿名设备并清除本机密钥，需二次确认',
      icon: 'logout',
      tone: 'red',
      onClick: props.chargeDevice.busy || !props.chargeDevice.activated ? undefined : props.chargeDevice.onRevoke
    }
  ] : []

  const chargeSummaryValue = props.chargeDevice
    ? (props.chargeDevice.liveActive
      ? '实况监控中'
      : props.chargeDevice.revoked
        ? '已吊销'
        : props.chargeDevice.activated
          ? '已激活'
          : '未激活')
    : undefined

  const settingsGroups: { title?: string; rows: Row[] }[] = [
    {
      title: '数据与账号安全',
      rows: [
        {
          title: '存储与账号安全',
          description: '缓存管理、退出学习通与清除凭据',
          value: '缓存与凭据',
          icon: 'storage',
          tone: 'sky',
          onClick: () => navigate('security')
        },
        ...(props.chargeDevice ? [{
          title: '充电设备与实况',
          value: chargeSummaryValue,
          icon: 'bolt',
          tone: 'teal' as const,
          dot: props.chargeDevice.activated && !props.chargeDevice.revoked,
          onClick: () => navigate('charge-device')
        }] : [])
      ]
    },
    {
      title: '诊断与引导',
      rows: [
        {
          title: '问题诊断与日志',
          description: '复制脱敏排查报告或清空本地日志',
          value: '脱敏导出',
          icon: 'chat',
          tone: 'sky',
          onClick: () => navigate('feedback')
        },
        {
          title: '重新查看新手引导',
          description: '再次浏览洛理派核心功能介绍',
          icon: 'book',
          tone: 'blue',
          onClick: props.onReplayOnboarding
        }
      ]
    },
    {
      title: '应用与许可',
      rows: [
        ...(repository ? [{
          title: '软件更新',
          value: updateValue,
          icon: 'refresh',
          tone: 'violet' as const,
          badge: props.hasUpdate,
          onClick: props.onOpenUpdateSettings
        }] : []),
        {
          title: '隐私许可',
          value: '本地优先',
          icon: 'shield',
          tone: 'green',
          onClick: () => {
            privacyReturnTo.current = 'settings'
            navigate('privacy')
          }
        },
        {
          title: '关于应用',
          value: props.hasUpdate ? '发现新版本' : versionName,
          icon: 'info',
          tone: 'violet',
          badge: props.hasUpdate,
          onClick: () => navigate('about')
        }
      ]
    }
  ]

  const groups: { title?: string; rows: Row[] }[] = [
    {
      title: '账号与同步',
      rows: [
        {
          title: '教务账号',
          value: accountValue,
          icon: 'user',
          tone: 'blue',
          dot: loggedIn,
          onClick: () => {
            if (!loggedIn) {
              props.onLogin()
              return
            }
            setAccountModalOpen(true)
            void data.credStatus().then((res) => setCredSavedState(Boolean(res?.saved))).catch(() => setCredSavedState(null))
          }
        },
        { title: '数据同步', value: syncValue, icon: 'sync', tone: 'green', syncing: props.refreshing, onClick: props.onRefresh }
      ]
    },
    {
      title: '个性与提醒',
      rows: [
        { title: '外观主题', value: themeLabels[props.theme], icon: 'sun', tone: 'amber', dialog: true, onClick: props.onOpenTheme },
        ...(props.pushPrefs && props.onChangePushPrefs ? [{
          title: '推送与提醒',
          value: pushValue,
          icon: 'bell',
          tone: 'red' as const,
          badge: !pushEnabled && Boolean(props.hasCourses),
          dot: pushEnabled,
          onClick: () => navigate('notifications')
        }] : []),
        ...(isAndroidWidgetSupported() ? [{
          title: '桌面小组件',
          value: '3 款可添加',
          icon: 'grid',
          tone: 'blue' as const,
          onClick: () => navigate('widgets')
        }] : [])
      ]
    },
    {
      title: '通用',
      rows: [
        {
          title: '设置',
          value: '安全、诊断与杂项',
          icon: 'settings',
          tone: 'neutral',
          onClick: () => navigate('settings')
        }
      ]
    }
  ]

  const searchableGroups: { title?: string; rows: Row[] }[] = [
    ...groups,
    ...settingsGroups,
    { title: '存储与账号安全', rows: securityRows },
    ...(chargeDeviceRows.length ? [{ title: '充电设备与实况', rows: chargeDeviceRows }] : [])
  ]

  const aboutRow: Row = {
    title: '关于应用',
    value: props.hasUpdate ? '发现新版本' : versionName,
    icon: 'info',
    tone: 'violet',
    badge: props.hasUpdate,
    onClick: () => navigate('about')
  }

  const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (row: Row, groupTitle = '') => {
    const text = [row.title, row.description, row.value, groupTitle].join(' ').toLowerCase()
    return searchTerms.every((term) => text.includes(term))
  }
  const searchActive = searchTerms.length > 0
  const aboutMatches = searchActive && matches(aboutRow)
  const matchingRows = searchActive
    ? Array.from(
        new Map(
          searchableGroups
            .flatMap(({ title, rows }) => rows.filter((row) => matches(row, title || '')))
            .filter((row) => !(aboutMatches && row.title === aboutRow.title))
            .map((row) => [row.title, row] as const)
        ).values()
      )
    : []

  const pageAnimClass = transitionDir === 'enter' ? 'pf-page-enter' : transitionDir === 'exit' ? 'pf-page-return' : ''

  /* ── 设置子页（收纳存储安全、诊断日志、引导与协议杂项） ── */
  if (page === 'settings') {
    return (
      <div key="settings" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="设置" onBack={() => navigate('root')} backLabel="返回我的" />
        {settingsGroups.map((group, idx) => (
          <SettingsGroup key={group.title || idx} title={group.title} rows={group.rows} iosBadge />
        ))}
      </div>
    )
  }

  /* ── 推送与提醒子页 ── */
  if (page === 'notifications' && props.pushPrefs && props.onChangePushPrefs) {
    return (
      <PushSettingsView
        prefs={props.pushPrefs}
        nextItem={props.pushNextItem ?? null}
        scheduledCount={props.pushScheduledCount ?? 0}
        onChangePrefs={props.onChangePushPrefs}
        onForceSync={props.onForceSyncPush ?? (() => {})}
        onBack={() => navigate('root')}
        onToast={props.onToast}
        animClass={pageAnimClass}
      />
    )
  }

  /* ── 安卓桌面小组件子页 ── */
  if (page === 'widgets') {
    return (
      <WidgetSettingsView
        snapshot={props.widgetSnapshot ?? null}
        onBack={() => navigate('root')}
        onToast={props.onToast}
        animClass={pageAnimClass}
      />
    )
  }

  /* ── 隐私政策子页 ── */
  if (page === 'privacy') {
    const returnPage = privacyReturnTo.current
    return (
      <div key="privacy" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader
          title="隐私许可"
          onBack={() => navigate(returnPage)}
          backLabel={returnPage === 'settings' ? '返回设置' : '返回关于应用'}
        />

        <section className="pf-card pf-privacy-lead">
          <span className="pf-privacy-badge">
            <Icon name="shield" />
            本地优先 · 开源透明
          </span>
          <h2>洛理派隐私与数据安全许可</h2>
          <p>
            我们尊重每一位洛阳理工学院同学的隐私权。洛理派以「最小权限、本机存储、直连学校接口」为核心原则设计，以下是完整的数据处理说明。
          </p>
        </section>

        <div className="pf-card pf-privacy-list">
          {privacySections.map((sec) => (
            <article key={sec.title} className="pf-privacy-item">
              <h3>{sec.title}</h3>
              <p>{sec.body}</p>
            </article>
          ))}
        </div>

        {isDauConfigured() ? (
          <section className="pf-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 650 }}>匿名使用统计</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                仅统计日活与功能热度，不含个人信息；关闭后停止一切匿名上报
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-label="匿名使用统计开关"
              checked={analyticsEnabled}
              onChange={(e) => {
                const next = e.target.checked
                haptic('light')
                setAnalyticsEnabled(next)
                writeDauEnabled(next)
              }}
            />
          </section>
        ) : null}

        <p className="pf-privacy-foot">
          {repository
            ? `本项目遵循 MIT 开源许可协议 · 代码托管于 GitHub (${repository})`
            : '本项目遵循 MIT 开源许可协议 · 默认关闭外部统计与云端上报'}
        </p>
      </div>
    )
  }

  /* ── 反馈交流子页 ── */
  if (page === 'feedback') {
    void diagRev
    const diagCount = readDiagnosticLogs().length
    const diagReport = buildDiagnosticReport({
      appVersion: version,
      platform: supportsSaveImageToGallery() ? 'android' : 'desktop',
      schoolLoggedIn: Boolean(props.status?.loggedIn),
      chaoxingLoggedIn: Boolean(props.chaoxingLoggedIn)
    })
    const copyDiagReport = async () => {
      haptic('light')
      try {
        await navigator.clipboard.writeText(diagReport)
        setDiagCopied(true)
        props.onToast?.('已复制脱敏诊断报告，可直接发到 QQ 群或 Issue')
        setTimeout(() => setDiagCopied(false), 2000)
      } catch {
        props.onToast?.('复制失败，请展开下方预览手动复制')
      }
    }
    const openIssueWithDiag = () => {
      haptic('light')
      const url = buildGitHubIssueUrl(diagReport)
      if (!url) {
        props.onToast?.('暂未配置 GitHub 仓库，请先复制脱敏诊断报告')
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    }
    const handleClearDiag = () => {
      haptic('light')
      clearDiagnosticLogs()
      setDiagRev((n) => n + 1)
      props.onToast?.('已清空本地诊断日志')
    }

    return (
      <div key="feedback" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="问题诊断与日志" onBack={() => navigate('settings')} backLabel="返回设置" />

        <section className="pf-card pf-support-note">
          <h2>问题诊断与 Bug 反馈</h2>
          <p>
            遇到教务/学习通登不上、同步异常或闪退时，点下方一键复制脱敏诊断报告便于排查原因。当前已记录 <strong>{diagCount}</strong> 条日志（已自动抹除学号、手机号、密码、Cookie 与 URL 参数）。
          </p>
          <div className="pf-qr-action-bar pf-qr-action-stack" style={{ marginTop: 12 }}>
            <AppGlassButton
              variant="primary"
              block
              icon={<Icon name={diagCopied ? 'check' : 'copy'} />}
              onClick={() => void copyDiagReport()}
            >
              {diagCopied ? '已复制脱敏诊断报告' : '一键复制脱敏诊断报告'}
            </AppGlassButton>
            {repository ? (
              <AppGlassButton
                variant="secondary"
                block
                icon={<Icon name="external" />}
                onClick={openIssueWithDiag}
              >
                去 GitHub 提交 Issue（自动带摘要）
              </AppGlassButton>
            ) : null}
          </div>
          <details style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
            <summary style={{ cursor: 'pointer', userSelect: 'none' }}>查看脱敏报告内容 / 清空日志</summary>
            <pre
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.06)',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: 11,
                lineHeight: 1.5,
                maxHeight: 220
              }}
            >
              {diagReport}
            </pre>
            {diagCount > 0 && (
              <button
                type="button"
                className="softbtn"
                style={{ marginTop: 8, fontSize: 12 }}
                onClick={handleClearDiag}
              >
                清空本地日志
              </button>
            )}
          </details>
        </section>
      </div>
    )
  }

  /* ── 存储与账号安全子页 ── */
  if (page === 'security') {
    return (
      <div key="security" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="存储与账号安全" onBack={() => navigate('settings')} backLabel="返回设置" />
        <SettingsGroup rows={securityRows} iosBadge />
      </div>
    )
  }

  /* ── 充电设备与实况子页 ── */
  if (page === 'charge-device') {
    return (
      <div key="charge-device" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="充电设备与实况" onBack={() => navigate('settings')} backLabel="返回设置" />
        <SettingsGroup rows={chargeDeviceRows} iosBadge />
      </div>
    )
  }

  /* ── 关于应用子页（晴海沉浸式 Hero + 指标条 + 缓存清除） ── */
  if (page === 'about') {
    void cacheRev
    const cacheSizeText = formatCacheBytes(measureLocalCacheBytes())
    const handleClearCacheClick = async () => {
      if (clearingCache) return
      haptic('light')
      setClearingCache(true)
      try {
        await Promise.resolve(props.onClearCache())
      } finally {
        setClearingCache(false)
        setCacheRev((n) => n + 1)
      }
    }

    return (
      <div key="about" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="关于应用" onBack={() => navigate('root')} backLabel="返回我的" />

        <section className="llp-about-ocean-hero" aria-label="洛理派应用版本">
          <img
            className="llp-about-ocean-img"
            src={aboutHeroOceanUrl}
            alt="晴海波光背景"
          />
          <div className="llp-about-ocean-scrim" aria-hidden="true" />
          <div className="llp-about-ocean-content">
            <div className="llp-about-ocean-brand">
              <img className="llp-about-ocean-icon" src={appIconUrl} alt="洛理派图标" />
              <div style={{ minWidth: 0 }}>
                <div className="llp-about-ocean-title-row">
                  <h2 className="llp-about-ocean-title">洛理派</h2>
                  <span className="llp-about-ocean-ver">{version}</span>
                </div>
                <p className="llp-about-ocean-sub">洛阳理工学院 · 校园效率助手</p>
              </div>
            </div>
            {repository ? (
              <button
                type="button"
                className="pf-about-pill"
                style={{ marginTop: 0, flexShrink: 0 }}
                onClick={() => {
                  haptic('light')
                  props.onOpenUpdateSettings()
                }}
              >
                <span>{props.hasUpdate ? '新版本' : '检查更新'}</span>
                <Icon name="external" />
              </button>
            ) : null}
          </div>
        </section>

        <section className="llp-about-metrics" aria-label="应用运行概况">
          <div className="llp-about-metric">
            <span>当前教学周</span>
            <b>第 {props.week} 周</b>
          </div>
          <div className="llp-about-metric">
            <span>当前学期</span>
            <b>{props.term ? props.term.replace(/学年\s*/, ' ') : '自动识别'}</b>
          </div>
          <div className="llp-about-metric">
            <span>本地缓存</span>
            <b>{cacheSizeText}</b>
          </div>
        </section>

        <section className="llp-about-cache-card" aria-label="缓存管理">
          <div className="llp-about-cache-copy">
            <b>清除本地缓存</b>
            <small>
              当前约占 {cacheSizeText} · 清理课表、通知、成绩、考试与校历缓存，保留登录态与主页自定义
            </small>
          </div>
          <button
            type="button"
            className="llp-about-cache-btn"
            disabled={clearingCache}
            onClick={() => void handleClearCacheClick()}
          >
            {clearingCache ? '清理中…' : '清除缓存'}
          </button>
        </section>

        <SettingsGroup title="协议与支持" rows={[
          ...(repository ? [{
            title: '开源代码仓库',
            description: repository,
            icon: 'github',
            tone: 'neutral' as const,
            external: true,
            onClick: openRepository
          }] : []),
          {
            title: '隐私许可',
            description: '本地优先 · 零中转服务器',
            icon: 'shield',
            tone: 'green',
            onClick: () => {
              privacyReturnTo.current = 'about'
              navigate('privacy')
            }
          },
          {
            title: '重新查看新手引导',
            description: '快速了解洛理派核心功能',
            icon: 'book',
            tone: 'blue',
            onClick: props.onReplayOnboarding
          },
          {
            title: '开源许可',
            value: 'MIT License',
            icon: 'info',
            tone: 'violet'
          }
        ]} iosBadge />

        <section className="pf-section" aria-label="开源鸣谢">
          <h2 className="pf-group-label">鸣谢</h2>
          <div className="llp-about-credit-card">
            <p className="llp-about-credit-copy">
              本项目基于开源校园助手 <strong>「科小喵」</strong> 二次开发与适配构建，保留原仓库 MIT 开源协议与署名并已移除原版赞赏码。衷心感谢原项目作者与 <strong>Gemini 4 Neon</strong> 的支持与协助。
            </p>
            <button
              type="button"
              className="llp-about-credit-link"
              onClick={() => {
                haptic('light')
                if (props.onOpenExternal) props.onOpenExternal(UPSTREAM_KEXIAOMIAO_URL)
                else window.open(UPSTREAM_KEXIAOMIAO_URL, '_blank', 'noopener,noreferrer')
              }}
            >
              <span className="llp-about-credit-link-main">
                <Icon name="github" />
                <span>
                  <b>科小喵原项目仓库</b>
                  <small>{UPSTREAM_KEXIAOMIAO_URL}</small>
                </span>
              </span>
              <Icon name="external" />
            </button>
          </div>
        </section>

        <section className="pf-section" aria-label="技术栈与致谢">
          <h2 className="pf-group-label">架构与技术栈</h2>
          <div className="llp-about-stack-tags">
            <span className="llp-about-stack-tag">React + TypeScript</span>
            <span className="llp-about-stack-tag">Capacitor Android</span>
            <span className="llp-about-stack-tag">乘方教务直连</span>
            <span className="llp-about-stack-tag">液态折射玻璃 UI</span>
            <span className="llp-about-stack-tag">MIT Open Source</span>
          </div>
        </section>
      </div>
    )
  }

  /* ── 我的主页面（iOS Inset Grouped 风格） ── */
  return (
    <div key="root" className={`profile-system pf-page ${pageAnimClass}`}>
      <div className="pf-root-head">
        <h1 className="pf-title">我的</h1>
      </div>

      <div className="pf-search" role="search" aria-label="搜索设置项">
        <Icon name="search" />
        <input
          ref={searchInput}
          type="search"
          aria-label="搜索设置项"
          placeholder="搜索设置项"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={`pf-search-clear${query ? ' visible' : ''}`}
          aria-label="清除搜索"
          tabIndex={query ? 0 : -1}
          onClick={() => {
            haptic('light')
            setQuery('')
            searchInput.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      </div>

      {props.syncMessage ? (
        <div className="pf-sync-pill" role="status">
          <Icon name="sync" className={props.refreshing ? 'pf-spin' : undefined} />
          <span>{props.syncMessage}</span>
        </div>
      ) : null}

      {searchActive ? (
        aboutMatches || matchingRows.length ? (
          <section className="pf-card pf-search-results" aria-label="搜索结果">
            {aboutMatches ? <SettingsRow row={aboutRow} buttonRef={aboutTrigger} iosBadge /> : null}
            {matchingRows.map((row) => <SettingsRow key={row.title} row={row} iosBadge />)}
          </section>
        ) : (
          <p className="pf-empty" role="status">没有找到相关设置</p>
        )
      ) : (
        <>
          <button
            ref={aboutTrigger}
            type="button"
            className="pf-card pf-identity"
            onClick={() => navigate('about')}
          >
            <span className="pf-app-icon-img-wrap">
              <img className="pf-app-icon-img" src={appIconUrl} alt="洛理派应用图标" />
            </span>
            <span className="pf-row-copy">
              <span className="pf-app-title">洛理派</span>
              <span className="pf-row-desc">
                版本 {versionName} · {props.hasUpdate ? <strong className="pf-update-accent">发现新版本</strong> : releaseLabel}
              </span>
            </span>
            <Icon name="arrow" className="pf-chevron" />
          </button>

          {groups.map((group, idx) => (
            <SettingsGroup key={group.title || idx} title={group.title} rows={group.rows} iosBadge />
          ))}
        </>
      )}
      {accountModalOpen && loggedIn ? (
        <Modal title="教务账号管理" onClose={() => setAccountModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="detailrows">
              <p>
                <span>当前状态</span>
                <strong style={{ color: 'var(--teal, #1e9b72)' }}>已登录{props.status?.studentName ? ` · ${props.status.studentName}` : ''}</strong>
              </p>
              <p>
                <span>自动续登</span>
                {credSavedState === null ? '检测中…' : credSavedState ? '已通过本机 Keystore 加密保存密码' : '未保存密码（过期需手动登录）'}
              </p>
            </div>
            <p className="bodycopy" style={{ margin: 0 }}>
              当前教务会话有效，无需重复登录（短时间频繁登录可能触发学校统一认证风控）。
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setAccountModalOpen(false)
                props.onRefresh()
              }}
            >
              立即同步教务数据
            </button>
            <button
              type="button"
              className="softbtn"
              onClick={() => {
                setAccountModalOpen(false)
                props.onLogin()
              }}
            >
              切换其他教务账号
            </button>
            <button
              type="button"
              className="softbtn"
              style={{ color: 'var(--danger, #e14d43)' }}
              onClick={() => {
                setAccountModalOpen(false)
                props.onClearCred()
              }}
            >
              退出登录并清除凭据
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
