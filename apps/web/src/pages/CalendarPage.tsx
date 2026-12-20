import { useEffect, useMemo, useState } from 'react'
import { addDaysToIsoDate, bellTable, litFormatTermName, litWeekOfDate, sessionsForWeek, type Sess } from '../adapters'
import { PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import type { Course, SchoolCalendarDay, SchoolCalendarMonth } from '../types'

export type CalendarPageProps = {
  term: string
  currentWeek: number
  courses: Course[]
  loadMonth: (month: string) => Promise<SchoolCalendarMonth | null>
  onBack: () => void
}

type CalendarCell = {
  iso: string
  dayNum: number
  inMonth: boolean
  weekday: number // 1=Mon..7=Sun
  teachingWeek: number | null
  hasCourses: boolean
  courseCount: number
}

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日']
const TOTAL_WEEKS = 20

function localTodayIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function formatYm(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

/** 1=周一 ~ 7=周日 */
function isoWeekday(iso: string): number {
  const p = parseIso(iso)
  if (!p) return 1
  const wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
  return wd === 0 ? 7 : wd
}

function estimateFirstMonday(today: string, currentWeek: number): string {
  const wd = isoWeekday(today)
  const safeWeek = Math.max(1, Math.min(30, currentWeek || 1))
  const offset = (safeWeek - 1) * 7 + (wd - 1)
  return addDaysToIsoDate(today, -offset) || today
}

function formatShortMd(iso: string): string {
  const p = parseIso(iso)
  if (!p) return iso
  return `${p.m}/${p.d}`
}

export function CalendarPage(props: CalendarPageProps) {
  const today = useMemo(() => localTodayIso(), [])
  const todayParts = useMemo(() => parseIso(today) || { y: 2026, m: 12, d: 20 }, [today])

  const [viewMode, setViewMode] = useState<'month' | 'weeks'>('month')
  const [cursor, setCursor] = useState<{ year: number; month: number }>({
    year: todayParts.y,
    month: todayParts.m - 1
  })
  const [selectedIso, setSelectedIso] = useState<string>(today)
  const [loading, setLoading] = useState(false)
  const [monthCache, setMonthCache] = useState<Record<string, SchoolCalendarMonth>>({})

  const ym = formatYm(cursor.year, cursor.month)
  const activeMonthData = monthCache[ym]

  useEffect(() => {
    if (monthCache[ym]) return
    let alive = true
    setLoading(true)
    void props
      .loadMonth(ym)
      .then((res) => {
        if (!alive || !res) return
        setMonthCache((prev) => ({ ...prev, [ym]: res }))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [ym, monthCache, props])

  const firstMonday = useMemo(() => {
    if (activeMonthData?.firstMonday) return activeMonthData.firstMonday
    for (const item of Object.values(monthCache)) {
      if (item.firstMonday) return item.firstMonday
    }
    return estimateFirstMonday(today, props.currentWeek)
  }, [activeMonthData, monthCache, today, props.currentWeek])

  const displayTerm = useMemo(() => {
    if (props.term) return props.term
    const code = activeMonthData?.xnxqdm || Object.values(monthCache).find((x) => x.xnxqdm)?.xnxqdm || ''
    return code ? litFormatTermName(code) : '当前学期'
  }, [props.term, activeMonthData, monthCache])

  const serverDayMap = useMemo(() => {
    const map = new Map<string, SchoolCalendarDay>()
    for (const m of Object.values(monthCache)) {
      for (const d of m.days || []) {
        map.set(d.rq, d)
      }
    }
    return map
  }, [monthCache])

  const weekSessionsMap = useMemo(() => {
    const cache = new Map<number, Sess[]>()
    return (weekNum: number | null): Sess[] => {
      if (!weekNum) return []
      const hit = cache.get(weekNum)
      if (hit) return hit
      const list = sessionsForWeek(
        { fetchedAt: '', term: props.term, courses: props.courses || [], labs: [], practice: [] },
        weekNum
      )
      cache.set(weekNum, list)
      return list
    }
  }, [props.courses])

  const sessionsForDay = useMemo(() => {
    return (weekNum: number | null, weekday: number): Sess[] => {
      if (!weekNum) return []
      return weekSessionsMap(weekNum).filter((s) => s.day === weekday)
    }
  }, [weekSessionsMap])

  const bellPeriods = useMemo(() => bellTable().periods.filter((p) => !p.isBreak), [])

  const monthRows = useMemo(() => {
    const firstOfMonthIso = `${ym}-01`
    const firstWd = isoWeekday(firstOfMonthIso)
    const gridStart = addDaysToIsoDate(firstOfMonthIso, -(firstWd - 1)) || firstOfMonthIso
    const rows: Array<{ weekNo: number | null; cells: CalendarCell[] }> = []

    for (let r = 0; r < 6; r++) {
      const cells: CalendarCell[] = []
      let rowWeek: number | null = null
      let anyInMonth = false
      for (let c = 0; c < 7; c++) {
        const iso = addDaysToIsoDate(gridStart, r * 7 + c) || gridStart
        const p = parseIso(iso)
        const inMonth = Boolean(p && p.y === cursor.year && p.m === cursor.month + 1)
        if (inMonth) anyInMonth = true
        const serverDay = serverDayMap.get(iso)
        const tw = serverDay ? serverDay.zc : litWeekOfDate(firstMonday, iso)
        if (tw && rowWeek === null) rowWeek = tw
        const wd = c + 1
        const daySessions = sessionsForDay(tw, wd)
        cells.push({
          iso,
          dayNum: p?.d ?? 1,
          inMonth,
          weekday: wd,
          teachingWeek: tw,
          hasCourses: daySessions.length > 0,
          courseCount: daySessions.length
        })
      }
      if (r === 5 && !anyInMonth) break
      rows.push({ weekNo: rowWeek, cells })
    }
    return rows
  }, [ym, cursor.year, cursor.month, serverDayMap, firstMonday, sessionsForDay])

  const selectedWeekday = isoWeekday(selectedIso)
  const selectedServerDay = serverDayMap.get(selectedIso)
  const selectedWeek = selectedServerDay ? selectedServerDay.zc : litWeekOfDate(firstMonday, selectedIso)
  const selectedSessions = useMemo(
    () => sessionsForDay(selectedWeek, selectedWeekday),
    [sessionsForDay, selectedWeek, selectedWeekday]
  )

  const semesterWeeks = useMemo(() => {
    return Array.from({ length: TOTAL_WEEKS }, (_, idx) => {
      const weekNo = idx + 1
      const start = addDaysToIsoDate(firstMonday, idx * 7) || firstMonday
      const end = addDaysToIsoDate(firstMonday, idx * 7 + 6) || firstMonday
      return { weekNo, start, end }
    })
  }, [firstMonday])

  const progressPct = Math.max(0, Math.min(100, Math.round((props.currentWeek / TOTAL_WEEKS) * 100)))
  const semesterEnd = addDaysToIsoDate(firstMonday, TOTAL_WEEKS * 7 - 1) || firstMonday

  const shiftMonth = (delta: number) => {
    haptic('light')
    setCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const jumpToToday = () => {
    haptic('light')
    setCursor({ year: todayParts.y, month: todayParts.m - 1 })
    setSelectedIso(today)
    setViewMode('month')
  }

  return (
    <div className="dashboard">
      <PageHeader
        title="校历查询"
        sub={`${displayTerm} · 第 ${props.currentWeek} 周`}
        eyebrow="CALENDAR"
        refreshing={loading}
        onRefresh={() => {
          setMonthCache((prev) => {
            const next = { ...prev }
            delete next[ym]
            return next
          })
        }}
        onBack={props.onBack}
      />

      <section className="llp-campus-hero" aria-label="学期进度概览">
        <div className="llp-hero-top">
          <div style={{ minWidth: 0 }}>
            <h2 className="llp-hero-title" style={{ fontSize: 17 }}>{displayTerm}</h2>
            <div className="llp-hero-sub">
              第 {props.currentWeek} 教学周 / 共 {TOTAL_WEEKS} 周 · {formatShortMd(firstMonday)} – {formatShortMd(semesterEnd)}
            </div>
          </div>
          <button type="button" className="llp-hero-pill" style={{ cursor: 'pointer' }} onClick={jumpToToday}>
            回到本周
          </button>
        </div>
        <div className="llp-cal-progress-track" aria-hidden="true">
          <span className="llp-cal-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </section>

      <div className="notice-channels" role="group" aria-label="切换校历视图">
        <button
          type="button"
          className="notice-channel"
          aria-pressed={viewMode === 'month'}
          onClick={() => {
            haptic('light')
            setViewMode('month')
          }}
        >
          月历视图
        </button>
        <button
          type="button"
          className="notice-channel"
          aria-pressed={viewMode === 'weeks'}
          onClick={() => {
            haptic('light')
            setViewMode('weeks')
          }}
        >
          全学期周次（1–20 周）
        </button>
      </div>

      {viewMode === 'month' ? (
        <>
          <section className="card llp-cal-card" aria-label="月历">
            <div className="llp-cal-toolbar">
              <button type="button" className="iconbtn" aria-label="上个月" onClick={() => shiftMonth(-1)}>
                <Icon name="left" />
              </button>
              <strong className="llp-cal-month-label">
                {cursor.year} 年 {cursor.month + 1} 月
              </strong>
              <button type="button" className="iconbtn" aria-label="下个月" onClick={() => shiftMonth(1)}>
                <Icon name="arrow" />
              </button>
            </div>

            <div className="llp-cal-head-row">
              <span className="llp-cal-wk-col">周次</span>
              {WEEKDAY_HEADERS.map((w) => (
                <span key={w} className="llp-cal-wd">
                  {w}
                </span>
              ))}
            </div>

            <div className="llp-cal-body">
              {monthRows.map((row, rIdx) => (
                <div className="llp-cal-row" key={`${ym}-r-${rIdx}`}>
                  <span className={`llp-cal-wk-tag${row.weekNo === props.currentWeek ? ' is-now' : ''}`}>
                    {row.weekNo ? `W${row.weekNo}` : '休'}
                  </span>
                  {row.cells.map((cell) => {
                    const isToday = cell.iso === today
                    const isSelected = cell.iso === selectedIso
                    const isWeekend = cell.weekday >= 6
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        className={[
                          'llp-cal-cell',
                          !cell.inMonth ? 'is-muted' : '',
                          isWeekend ? 'is-weekend' : '',
                          isToday ? 'is-today' : '',
                          isSelected ? 'is-selected' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => {
                          haptic('light')
                          setSelectedIso(cell.iso)
                        }}
                      >
                        <span>{cell.dayNum}</span>
                        {cell.hasCourses ? <i className="llp-cal-dot" aria-hidden="true" /> : null}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </section>

          <section className="card" style={{ padding: '14px 16px' }} aria-label="选中日期详情">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>
                  {selectedIso} · 星期{WEEKDAY_HEADERS[selectedWeekday - 1]}
                </b>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                  {selectedWeek ? `第 ${selectedWeek} 教学周` : '非教学周 / 假期'}
                  {selectedServerDay?.zt ? ` · ${selectedServerDay.zt}` : ''}
                </div>
              </div>
              <span className="pill">
                {selectedSessions.length ? `${selectedSessions.length} 节次` : '当日无课'}
              </span>
            </div>

            {selectedSessions.length > 0 ? (
              <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                {selectedSessions.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 12,
                      background: 'var(--raised)',
                      fontSize: 13
                    }}
                  >
                    <b style={{ display: 'block' }}>{s.name}</b>
                    <small style={{ color: 'var(--muted)' }}>
                      第 {s.start}-{s.end} 节{s.room ? ` · ${s.room}` : ''}{s.teacher ? ` · ${s.teacher}` : ''}
                    </small>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </>
      ) : (
        <section className="card" aria-label="全学期周次总览">
          {semesterWeeks.map((item) => {
            const isNow = item.weekNo === props.currentWeek
            return (
              <button
                key={item.weekNo}
                type="button"
                className="setting taskrow"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => {
                  haptic('light')
                  const p = parseIso(item.start)
                  if (p) setCursor({ year: p.y, month: p.m - 1 })
                  setSelectedIso(item.start)
                  setViewMode('month')
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>
                    第 {item.weekNo} 教学周{isNow ? '（本周）' : ''}
                  </b>
                  <br />
                  <small>
                    {item.start} 至 {item.end}
                  </small>
                </span>
                {isNow ? <span className="pill">当前周</span> : <Icon name="arrow" />}
              </button>
            )
          })}
        </section>
      )}

      <section aria-label="洛阳理工学院作息时间表">
        <div className="group-label">洛阳理工学院作息时间</div>
        <div className="card llp-bell-grid">
          {bellPeriods.map((p) => (
            <div key={p.id} className="llp-bell-item">
              <span className="llp-bell-no">{p.section} · {p.name}</span>
              <b>
                {p.start} – {p.end}
              </b>
            </div>
          ))}
        </div>
      </section>

      <p className="footer-note">
        校历数据同步自乘方教务 /new/curMonthXnxq · 离线时自动按本学期第 1 周周一推算
      </p>
    </div>
  )
}
