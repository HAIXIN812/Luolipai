import { Icon } from '../icons'
import { haptic } from '../haptics'
import appIconUrl from '../assets/app-icon.png'
import type { cardView } from '../adapters'
import type { NoticeItem } from '../types'
import type { DormElectricityResult, DormRoom } from '../types/dorm-electricity'
import {
  getCampusModuleMeta,
  getSecondaryCampusModules,
  type CampusModuleId
} from '../lib/campus-layout'
import type { CampusModuleSummaryMap } from './CampusMorePage'

export type CampusHubProps = {
  dateText: string
  dayText: string
  week: number
  noticeUnread: number
  recentNotices?: NoticeItem[]
  homeModules: CampusModuleId[]
  summaries: CampusModuleSummaryMap
  card: ReturnType<typeof cardView>
  cardSupported?: boolean
  dormRoom: DormRoom | null
  dormElectricity: DormElectricityResult | null
  dormSupported?: boolean
  refreshing: boolean
  onRefresh: () => void
  onOpenNotices: () => void
  onOpenNotice?: (item: NoticeItem) => void
  onOpenCard: () => void
  onBindDormRoom?: () => void
  onOpenMore: () => void
  onOpenCustomize: () => void
}

export function formatDormStatus(
  room: DormRoom | null,
  result: DormElectricityResult | null,
  supported?: boolean
): { value: string; sub: string } {
  if (!supported) {
    return { value: '', sub: '已适配洛理智慧用电，点击查看或打开官网' }
  }
  if (result?.status === 'ok') {
    const unit = result.reading.quantityUnit || '度'
    const label = room ? [room.buildName, room.roomName].filter(Boolean).join(' ') : '已绑定宿舍'
    const yuanPart = result.reading.remainingYuan != null ? ` · 余额 ¥${result.reading.remainingYuan.toFixed(2)}` : ''
    return {
      value: `${result.reading.remainingKwh.toFixed(1)} ${unit}`,
      sub: `${label}${yuanPart}`
    }
  }
  if (result?.status === 'auth_required') {
    const label = room ? [room.buildName, room.roomName].filter(Boolean).join(' ') : ''
    return { value: '点击授权', sub: label ? `${label} · 需重新授权智慧用电` : '微信扫码或统一认证授权智慧用电' }
  }
  if (room) {
    const label = [room.buildName, room.roomName].filter(Boolean).join(' ')
    if (result?.status === 'query_failed' || result?.status === 'no_data') {
      return { value: '点击重试', sub: result.message || label }
    }
    return { value: '待刷新', sub: label }
  }
  return { value: '点击授权', sub: '授权智慧用电后自动读取宿舍与电量' }
}

export function CampusHub(props: CampusHubProps) {
  const { week, dateText, dayText, noticeUnread, card, cardSupported, homeModules, summaries } = props
  const dormSummary = formatDormStatus(props.dormRoom, props.dormElectricity, props.dormSupported)
  const cardValue = card?.balance ? `¥${card.balance}` : cardSupported ? '点击授权' : ''
  const cardSub = card?.balance
    ? (card.context || '点击查看余额、NCT 水控与一卡通服务')
    : cardSupported
      ? '与宿舍电费共享统一认证，授权一次两项互通'
      : '已适配洛理校园一卡通，点击查看或打开官网'

  const pinnedSet = new Set(homeModules)
  const secondaryIds = getSecondaryCampusModules(homeModules)
  const secondaryNames = secondaryIds.map((id) => getCampusModuleMeta(id).title)
  const showDormCard = pinnedSet.has('dorm')
  const showCardCard = pinnedSet.has('card')
  const metricCount = (showDormCard ? 1 : 0) + (showCardCard ? 1 : 0)
  const gridModules = homeModules.filter((id) => id !== 'dorm' && id !== 'card')
  const recentNotices = (props.recentNotices || []).slice(0, 3)

  return (
    <div className="dashboard">
      <section className="llp-campus-hero" aria-label="洛理派校园概览">
        <div className="llp-hero-top">
          <div className="llp-hero-brand">
            <img className="llp-hero-logo" src={appIconUrl} alt="洛理派" />
            <div style={{ minWidth: 0 }}>
              <h1 className="llp-hero-title">洛阳理工学院</h1>
              <div className="llp-hero-sub">
                第 {week} 教学周 · {dateText} {dayText}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              className="llp-hero-sync"
              aria-label="自定义校园主页"
              title="自定义校园主页"
              onClick={() => {
                haptic('light')
                props.onOpenCustomize()
              }}
            >
              <Icon name="settings" />
            </button>
            <button
              type="button"
              className="llp-hero-sync"
              aria-label="刷新校园数据"
              disabled={props.refreshing}
              onClick={() => {
                haptic('light')
                props.onRefresh()
              }}
            >
              <Icon name="refresh" className={props.refreshing ? 'spin' : undefined} />
            </button>
          </div>
        </div>

        {noticeUnread > 0 ? (
          <div className="llp-hero-pills">
            <button
              type="button"
              className="llp-hero-pill"
              onClick={() => {
                haptic('light')
                props.onOpenNotices()
              }}
            >
              <Icon name="bell" />
              <span>{noticeUnread} 条未读教务公告</span>
            </button>
          </div>
        ) : null}
      </section>

      {metricCount > 0 ? (
        <section
          className={`llp-metric-row${metricCount === 1 ? ' is-single' : ''}`}
          aria-label="宿舍电费与校园一卡通"
        >
          {showDormCard ? (
            <button
              type="button"
              className="llp-metric-card is-teal"
              onClick={() => {
                haptic('light')
                props.onBindDormRoom?.()
              }}
            >
              <div className="llp-metric-head">
                <span className="llp-metric-label">
                  <Icon name="bolt" />
                  <span>宿舍电费</span>
                </span>
                <Icon name="arrow" />
              </div>
              {dormSummary.value ? <div className="llp-metric-value">{dormSummary.value}</div> : null}
              <div className="llp-metric-sub">{dormSummary.sub}</div>
            </button>
          ) : null}

          {showCardCard ? (
            <button
              type="button"
              className="llp-metric-card is-amber"
              onClick={() => {
                haptic('light')
                props.onOpenCard()
              }}
            >
              <div className="llp-metric-head">
                <span className="llp-metric-label">
                  <Icon name="card" />
                  <span>一卡通 · 水控</span>
                </span>
                <Icon name="arrow" />
              </div>
              {cardValue ? <div className="llp-metric-value">{cardValue}</div> : null}
              <div className="llp-metric-sub">{cardSub}</div>
            </button>
          ) : null}
        </section>
      ) : null}

      {gridModules.length > 0 ? (
        <section className="llp-bento-grid" aria-label="校园服务快捷入口">
          {gridModules.map((id) => {
            const meta = getCampusModuleMeta(id)
            const summary = summaries[id]
            return (
              <button
                key={id}
                type="button"
                className="llp-bento-tile"
                onClick={() => {
                  haptic('light')
                  summary.onOpen()
                }}
              >
                <div className="llp-bento-head">
                  <span className={`llp-bento-ico is-${meta.tone}`} aria-hidden="true">
                    <Icon name={meta.icon} />
                  </span>
                  {summary.badge ? <span className="llp-bento-badge">{summary.badge}</span> : null}
                </div>
                <div className="llp-bento-copy">
                  <b>{meta.title}</b>
                  <small>{summary.desc}</small>
                </div>
              </button>
            )
          })}
        </section>
      ) : null}

      {secondaryIds.length > 0 ? (
        <section aria-label="更多校园服务">
          <button
            type="button"
            className="card llp-more-entry"
            onClick={() => {
              haptic('light')
              props.onOpenMore()
            }}
          >
            <span className="llp-more-entry-ico" aria-hidden="true">
              <Icon name="grid" />
            </span>
            <span className="llp-more-entry-copy">
              <b>更多校园服务</b>
              <small>{secondaryNames.join(' · ')}</small>
            </span>
            <span className="llp-more-entry-count">{secondaryIds.length} 项</span>
            <Icon name="arrow" />
          </button>
        </section>
      ) : null}

      {recentNotices.length > 0 ? (
        <section aria-label="最新教务通知">
          <div className="group-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>最新教务通知</span>
            <button
              type="button"
              className="notice-mark-read"
              onClick={() => {
                haptic('light')
                props.onOpenNotices()
              }}
            >
              查看全部
            </button>
          </div>
          <div className="card">
            {recentNotices.map((n, idx) => (
              <button
                key={`${n.id || n.title}-${idx}`}
                type="button"
                className="setting taskrow"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => {
                  haptic('light')
                  if (props.onOpenNotice) props.onOpenNotice(n)
                  else props.onOpenNotices()
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {n.title}
                  </b>
                  <small>{[n.dept || n.sourceName || '教务处', n.date].filter(Boolean).join(' · ')}</small>
                </span>
                <Icon name="arrow" />
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
