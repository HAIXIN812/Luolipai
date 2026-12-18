import { Icon } from '../icons'
import { PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import type { cardView, chargerView } from '../adapters'
import type { Exam } from '../types'
import { CAMPUS_SHORT_LABEL, type MapCampusId } from '../campus-map'

export type CampusHubProps = {
  campusId: MapCampusId
  week: number
  noticeUnread: number
  chargers: ReturnType<typeof chargerView>
  card: ReturnType<typeof cardView>
  exam: { ex: Exam; days: number | null } | null
  refreshing: boolean
  onRefresh: () => void
  onOpenChargers: () => void
  onOpenClassrooms: () => void
  onOpenNotices: () => void
  onOpenSchedule: () => void
  onOpenExam: () => void
  onOpenCard: () => void
  onOpenGuide: () => void
  onOpenUjing?: () => void
}

type CampusTile = {
  key: string
  title: string
  desc: string
  badge?: string
  icon: string
  tone: 'teal' | 'cyan' | 'rose' | 'indigo' | 'violet' | 'amber' | 'green'
  onClick: () => void
}

export function CampusHub(props: CampusHubProps) {
  const { campusId, week, noticeUnread, chargers, card, exam } = props
  const campusLabel = CAMPUS_SHORT_LABEL[campusId]

  const primaryTiles: CampusTile[] = [
    {
      key: 'chargers',
      title: '充电桩',
      desc: chargers ? `空闲 ${chargers.free} / 共 ${chargers.total} 口` : '实时空闲查询',
      badge: chargers && chargers.free > 0 ? `${chargers.free} 空闲` : undefined,
      icon: 'bolt',
      tone: 'teal',
      onClick: props.onOpenChargers
    },
    {
      key: 'classrooms',
      title: '空闲教室',
      desc: `${campusLabel} · 按教学楼与节次`,
      icon: 'grid',
      tone: 'cyan',
      onClick: props.onOpenClassrooms
    },
    {
      key: 'notices',
      title: '校园通知',
      desc: noticeUnread > 0 ? `${noticeUnread} 条未读公告` : '教务 / 全校 / 学院动态',
      badge: noticeUnread > 0 ? `${noticeUnread}` : undefined,
      icon: 'bell',
      tone: 'rose',
      onClick: props.onOpenNotices
    },
    {
      key: 'schedule',
      title: '课程表',
      desc: `第 ${week} 教学周`,
      icon: 'calendar',
      tone: 'indigo',
      onClick: props.onOpenSchedule
    },
    {
      key: 'exam',
      title: '考试日程',
      desc: exam
        ? `${exam.ex.name} · ${exam.days == null ? '待定' : exam.days <= 0 ? '今天' : `${exam.days}天后`}`
        : '近期考试倒计时',
      icon: 'cap',
      tone: 'violet',
      onClick: props.onOpenExam
    },
    {
      key: 'card',
      title: '校园卡',
      desc: card?.balance ? `余额 ¥${card.balance}` : '余额与消费记录',
      icon: 'card',
      tone: 'amber',
      onClick: props.onOpenCard
    }
  ]

  const toolTiles: CampusTile[] = [
    ...(campusId === 'xiyuan' && props.onOpenUjing
      ? [
          {
            key: 'ujing',
            title: 'U净洗衣',
            desc: '西苑宿舍专属入口',
            icon: 'sparkles',
            tone: 'teal' as const,
            onClick: props.onOpenUjing
          }
        ]
      : []),
    {
      key: 'guide',
      title: '河科大生存指北',
      desc: '报道 / 校园网 / 选课 / 体测',
      icon: 'book',
      tone: 'green',
      onClick: props.onOpenGuide
    }
  ]

  const renderTile = (tile: CampusTile) => (
    <button
      key={tile.key}
      type="button"
      className="campus-hub-tile"
      onClick={() => {
        haptic('light')
        tile.onClick()
      }}
    >
      <span className={`campus-hub-ico is-${tile.tone}`} aria-hidden="true">
        <Icon name={tile.icon} />
      </span>
      <span className="campus-hub-copy">
        <span className="campus-hub-title-row">
          <b>{tile.title}</b>
          {tile.badge ? <span className={`campus-hub-badge is-${tile.tone}`}>{tile.badge}</span> : null}
        </span>
        <small>{tile.desc}</small>
      </span>
      <Icon name="arrow" className="campus-hub-arrow" />
    </button>
  )

  return (
    <div className="campus-hub">
      <div className="campus-hub-ambient" aria-hidden="true" />
      <PageHeader
        title="校园"
        sub={`当前校区 · ${campusLabel}校区`}
        eyebrow="CAMPUS HUB"
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
      />

      <section className="campus-hub-glass-panel" aria-label="常用校园服务">
        <div className="campus-hub-panel-head">
          <h2 className="campus-hub-panel-title">常用服务</h2>
          <span className="campus-hub-campus-chip">{campusLabel}校区</span>
        </div>
        <div className="campus-hub-orb-grid">
          {primaryTiles.map((tile) => (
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

      <section className="campus-hub-glass-panel" aria-label="更多校园工具">
        <h2 className="campus-hub-panel-title">更多工具</h2>
        <div className="campus-hub-list">{toolTiles.map(renderTile)}</div>
      </section>
    </div>
  )
}
