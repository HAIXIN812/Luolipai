import { useMemo, useState } from 'react'
import { daysUntil, openAtLabel } from '../adapters'
import { Empty, PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import type { Exam } from '../types'

export type ExamsPageProps = {
  exams: Exam[]
  loading?: boolean
  loggedIn?: boolean
  authRequired?: boolean
  stale?: boolean
  error?: string
  onRefresh: () => void
  onLogin?: () => void
  onOpenPortal?: () => void
  onBack: () => void
}

type ExamFilter = 'all' | 'upcoming' | 'finished'

export function ExamsPage(props: ExamsPageProps) {
  const [filter, setFilter] = useState<ExamFilter>('all')

  const enriched = useMemo(() => {
    return (props.exams || []).map((exam) => {
      const days = daysUntil(exam)
      const finished = days !== null && days < 0
      return { exam, days, finished }
    })
  }, [props.exams])

  const upcomingCount = enriched.filter((x) => !x.finished).length
  const finishedCount = enriched.filter((x) => x.finished).length
  const nearestDays = useMemo(() => {
    const future = enriched
      .filter((x) => x.days !== null && x.days >= 0)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999))
    return future[0]?.days ?? null
  }, [enriched])

  const visible = useMemo(() => {
    if (filter === 'upcoming') return enriched.filter((x) => !x.finished)
    if (filter === 'finished') return enriched.filter((x) => x.finished)
    return enriched
  }, [enriched, filter])

  const subText = enriched.length
    ? upcomingCount > 0
      ? `${upcomingCount} 场待考 · 共 ${enriched.length} 场`
      : `共 ${enriched.length} 场 · 已全部结束`
    : props.loading
      ? '正在同步教务考场…'
      : '暂无已发布考试'

  return (
    <div className="dashboard">
      <PageHeader
        title="考试安排"
        sub={subText}
        eyebrow="EXAMS"
        refreshing={Boolean(props.loading)}
        onRefresh={props.onRefresh}
        onBack={props.onBack}
      />

      {!props.loggedIn ? (
        <div className="demo-banner" role="status">
          <span className="demo-banner-text">登录洛阳理工教务账号后可同步本学期考试安排</span>
          {props.onLogin ? (
            <button type="button" className="demo-banner-btn" onClick={props.onLogin}>
              去登录
            </button>
          ) : null}
        </div>
      ) : props.authRequired ? (
        <div className="demo-banner" role="status">
          <span className="demo-banner-text">教务登录已过期，当前显示离线缓存</span>
          {props.onLogin ? (
            <button type="button" className="demo-banner-btn" onClick={props.onLogin}>
              重新登录
            </button>
          ) : null}
        </div>
      ) : props.error ? (
        <div className="card" style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
          {props.stale ? '当前展示离线缓存；' : ''}
          {props.error}，可点击下方按钮直接在教务系统核对考场。
        </div>
      ) : null}

      <section className="llp-gpa-hero" aria-label="考试汇总">
        <div>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>待考场次</span>
          <strong className="llp-gpa-main">{upcomingCount}</strong>
        </div>
        <div>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>最近一场</span>
          <strong style={{ fontSize: 22, fontWeight: 760, display: 'block', marginTop: 6 }}>
            {nearestDays === null ? '—' : nearestDays === 0 ? '今天' : `${nearestDays} 天`}
          </strong>
        </div>
        <div>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>已结束</span>
          <strong style={{ fontSize: 22, fontWeight: 760, display: 'block', marginTop: 6 }}>
            {finishedCount}
          </strong>
        </div>
      </section>

      {enriched.length > 0 ? (
        <div className="notice-channels" role="group" aria-label="筛选考试状态">
          {([
            ['all', `全部 (${enriched.length})`],
            ['upcoming', `待考 (${upcomingCount})`],
            ['finished', `已结束 (${finishedCount})`]
          ] as Array<[ExamFilter, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="notice-channel"
              aria-pressed={filter === id}
              onClick={() => {
                haptic('light')
                setFilter(id)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {visible.length > 0 ? (
        <div className="card">
          {visible.map(({ exam, days, finished }, idx) => {
            const urgent = days !== null && days >= 0 && days <= 7
            const badgeText =
              days === null ? '时间待定' : finished ? '已结束' : days === 0 ? '今天开考' : `${days} 天后`
            return (
              <div
                className="taskrow"
                key={`${exam.code}-${exam.name}-${idx}`}
                style={{ alignItems: 'flex-start', opacity: finished ? 0.68 : 1 }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <b style={{ fontSize: 14.5 }}>{exam.name}</b>
                    {exam.type ? (
                      <span className="pill" style={{ fontSize: 10.5, padding: '2px 7px' }}>
                        {exam.type}
                      </span>
                    ) : null}
                  </div>
                  <small style={{ display: 'block', marginTop: 6, lineHeight: 1.5 }}>
                    <span style={{ display: 'inline-block', marginRight: 10 }}>
                      时间：{openAtLabel(exam)}{exam.time ? ` ${exam.time}` : ''}
                    </span>
                    <br />
                    <span>
                      考场：{exam.room || '待教务公布'}
                      {exam.seat ? ` · 座位 ${exam.seat}` : ''}
                      {exam.note ? ` · ${exam.note}` : ''}
                    </span>
                  </small>
                </div>
                <span
                  className="due"
                  style={{
                    flexShrink: 0,
                    fontWeight: 700,
                    color: urgent ? 'var(--danger)' : finished ? 'var(--muted)' : 'var(--brand)'
                  }}
                >
                  {badgeText}
                </span>
              </div>
            )
          })}
        </div>
      ) : props.loading ? (
        <Empty title="正在查询教务考试安排…" sub="正在拉取本学期考场与座位信息，请稍候。" icon="clock" />
      ) : (
        <Empty
          title={enriched.length ? '当前筛选下没有考试' : '教务暂未发布考试安排'}
          sub={
            enriched.length
              ? '切换上方筛选标签即可查看全部场次。'
              : '考前公布考场后点右上角刷新即可同步，也可直接前往教务系统查看。'
          }
          icon="clock"
        />
      )}

      {props.onOpenPortal ? (
        <button
          type="button"
          className="softbtn"
          style={{ width: '100%' }}
          onClick={() => {
            haptic('light')
            props.onOpenPortal?.()
          }}
        >
          <Icon name="external" />
          <span>前往洛理教务系统查看考场安排</span>
        </button>
      ) : null}

      <p className="footer-note">数据直连洛阳理工乘方教务系统 · 考场如有临时调整请以学院通知为准</p>
    </div>
  )
}
