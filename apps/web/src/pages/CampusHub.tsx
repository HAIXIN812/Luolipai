import { Icon } from '../icons'
import { haptic } from '../haptics'
import { PageHeader } from '../components/ui'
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

type CampusOrb = {
  key: string
  title: string
  desc: string
  badge?: string
  icon: string
  tone: 'teal' | 'cyan' | 'rose' | 'indigo' | 'violet' | 'amber' | 'green'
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
    ? (card.context || '点击查看余额与一卡通服务')
    : cardSupported
      ? '与宿舍电费共享统一认证，授权一次两项互通'
      : '已适配洛理校园一卡通，点击查看或打开官网'
  const recentNotices = (props.recentNotices || []).slice(0, 3)

  const orbTiles: CampusOrb[] = [
    {
      key: 'notices',
      title: '教务通知',
      desc: noticeUnread > 0 ? `${noticeUnread} 条未读` : '校内教务公告',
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
        : '学期成绩与绩点',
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
      title: '校园一卡通',
      desc: card?.balance ? `余额 ¥${card.balance}` : cardValue,
      icon: 'card',
      tone: 'amber',
      onClick: props.onOpenCard
    }
  ]

  return (
    <div className="dashboard">
      <PageHeader
        title="校园"
        sub={`洛阳理工学院 · 第 ${week} 周 · ${dateText} ${dayText}`}
        eyebrow="LIT CAMPUS"
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
      />

      <section className="card" style={{ padding: '16px 14px 18px', marginBottom: 14 }} aria-label="校园服务快捷入口">
        <div
          className="campus-glass-orb-grid"
          style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
        >
          {orbTiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              className="campus-hub-orb-tile"
              onClick={() => {
                haptic('light')
                tile.onClick()
              }}
            >
              <span className={`campus-hub-orb-ico is-${tile.tone}`} aria-hidden="true">
                <Icon name={tile.icon} />
                {tile.badge ? <em className={`campus-hub-orb-badge is-${tile.tone}`}>{tile.badge}</em> : null}
              </span>
              <b>{tile.title}</b>
              <small>{tile.desc}</small>
            </button>
          ))}
        </div>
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
              <b>校园一卡通</b>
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
