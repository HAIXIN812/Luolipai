import { Icon } from '../icons'
import { haptic } from '../haptics'
import appIconUrl from '../assets/app-icon.png'
import type { cardView } from '../adapters'
import type { NoticeItem } from '../types'
import type { DormElectricityResult, DormRoom } from '../types/dorm-electricity'

export type CampusHubProps = {
  dateText: string
  dayText: string
  week: number
  noticeUnread: number
  recentNotices?: NoticeItem[]
  gradesSummary?: { gpaText: string; count: number } | null
  card: ReturnType<typeof cardView>
  cardSupported?: boolean
  dormRoom: DormRoom | null
  dormElectricity: DormElectricityResult | null
  dormSupported?: boolean
  refreshing: boolean
  onRefresh: () => void
  onOpenNotices: () => void
  onOpenNotice?: (item: NoticeItem) => void
  onOpenGrades: () => void
  onOpenCard: () => void
  onBindDormRoom?: () => void
}

type BentoTile = {
  key: string
  title: string
  desc: string
  badge?: string
  icon: string
  tone: 'teal' | 'rose' | 'indigo' | 'amber'
  onClick: () => void
}

function formatDormStatus(
  room: DormRoom | null,
  result: DormElectricityResult | null,
  supported?: boolean
): { value: string; sub: string } {
  if (!supported) {
    return { value: '安卓端可用', sub: '已适配洛理智慧用电，点击查看或打开官网' }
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
  const { week, dateText, dayText, noticeUnread, card, cardSupported } = props
  const dormSummary = formatDormStatus(props.dormRoom, props.dormElectricity, props.dormSupported)
  const cardValue = card?.balance ? `¥${card.balance}` : cardSupported ? '点击授权' : '安卓端可用'
  const cardSub = card?.balance
    ? (card.context || '点击查看余额、NCT 水控与一卡通服务')
    : cardSupported
      ? '与宿舍电费共享统一认证，授权一次两项互通'
      : '已适配洛理校园一卡通，点击查看或打开官网'
  const recentNotices = (props.recentNotices || []).slice(0, 3)

  const bentoTiles: BentoTile[] = [
    {
      key: 'notices',
      title: '教务通知',
      desc: noticeUnread > 0 ? `${noticeUnread} 条未读公告` : '校内教务公告',
      badge: noticeUnread > 0 ? `${noticeUnread}` : undefined,
      icon: 'bell',
      tone: 'rose',
      onClick: props.onOpenNotices
    },
    {
      key: 'grades',
      title: '成绩查询',
      desc: props.gradesSummary
        ? `${props.gradesSummary.gpaText} · ${props.gradesSummary.count} 门`
        : '历年成绩与绩点',
      icon: 'cap',
      tone: 'indigo',
      onClick: props.onOpenGrades
    },
    {
      key: 'dorm',
      title: '宿舍电费',
      desc: dormSummary.value,
      icon: 'bolt',
      tone: 'teal',
      onClick: () => props.onBindDormRoom?.()
    },
    {
      key: 'card',
      title: '一卡通 · 水控',
      desc: card?.balance ? `余额 ¥${card.balance}` : cardValue,
      icon: 'card',
      tone: 'amber',
      onClick: props.onOpenCard
    }
  ]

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

        <div className="llp-hero-pills">
          <span className="llp-hero-pill">
            <Icon name="bolt" />
            <span>电费 {dormSummary.value}</span>
          </span>
          <span className="llp-hero-pill">
            <Icon name="card" />
            <span>一卡通 {card?.balance ? `¥${card.balance}` : cardValue}</span>
          </span>
          {noticeUnread > 0 ? (
            <span className="llp-hero-pill">
              <Icon name="bell" />
              <span>{noticeUnread} 条未读</span>
            </span>
          ) : null}
        </div>
      </section>

      <section className="llp-bento-grid" aria-label="校园服务快捷入口">
        {bentoTiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            className="llp-bento-tile"
            onClick={() => {
              haptic('light')
              tile.onClick()
            }}
          >
            <div className="llp-bento-head">
              <span className={`llp-bento-ico is-${tile.tone}`} aria-hidden="true">
                <Icon name={tile.icon} />
              </span>
              {tile.badge ? <span className="llp-bento-badge">{tile.badge}</span> : null}
            </div>
            <div className="llp-bento-copy">
              <b>{tile.title}</b>
              <small>{tile.desc}</small>
            </div>
          </button>
        ))}
      </section>

      <section aria-label="生活服务状态">
        <div className="group-label">宿舍电费与一卡通</div>
        <div className="card" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className="setting taskrow"
            style={{ width: '100%', textAlign: 'left' }}
            onClick={() => {
              haptic('light')
              props.onBindDormRoom?.()
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <b>宿舍电费</b>
              <br />
              <small>{dormSummary.sub}</small>
            </span>
            <span className="due" style={{ flexShrink: 0, marginRight: 6 }}>{dormSummary.value}</span>
            <Icon name="arrow" />
          </button>

          <button
            type="button"
            className="setting taskrow"
            style={{ width: '100%', textAlign: 'left' }}
            onClick={() => {
              haptic('light')
              props.onOpenCard()
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <b>校园一卡通 · NCT 水控</b>
              <br />
              <small>{cardSub}</small>
            </span>
            <span className="due" style={{ flexShrink: 0, marginRight: 6 }}>
              {cardValue}
            </span>
            <Icon name="arrow" />
          </button>
        </div>
      </section>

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
