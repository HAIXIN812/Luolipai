import { useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../icons'
import { Empty, PageHeader } from '../components/ui'
import { isPassedGrade, summarizeGrades } from '../adapters'
import { haptic } from '../haptics'
import type { GradeRecord, GradeResult } from '../types'

function scoreTone(item: GradeRecord): 'excellent' | 'good' | 'pass' | 'fail' | 'neutral' {
  if (!isPassedGrade(item)) return 'fail'
  if (item.scoreNumeric !== null) {
    if (item.scoreNumeric >= 90) return 'excellent'
    if (item.scoreNumeric >= 80) return 'good'
    return 'pass'
  }
  const t = item.scoreText.trim()
  if (/优秀|A/i.test(t)) return 'excellent'
  if (/良好|B/i.test(t)) return 'good'
  if (t) return 'pass'
  return 'neutral'
}

function formatSyncTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const TONE_COLOR: Record<ReturnType<typeof scoreTone>, string> = {
  excellent: 'var(--brand)',
  good: '#0f9d58',
  pass: 'var(--ink)',
  fail: 'var(--danger)',
  neutral: 'var(--muted)'
}

export function GradesPage(props: {
  result: GradeResult | null
  loading: boolean
  loggedIn: boolean
  supported: boolean
  onRefresh: () => void
  onFetchTerm?: (termCode: string) => void
  onBack: () => void
  onLogin: () => void
}) {
  const { result, loading, loggedIn, supported } = props
  const items = result?.items ?? []

  const [selectedTerm, setSelectedTerm] = useState('all')
  const [customTerm, setCustomTerm] = useState('')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const searchId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)

  const historyTermOptions = useMemo(() => {
    const nowYear = new Date().getFullYear()
    const opts: Array<{ code: string; name: string }> = []
    for (let y = nowYear; y >= nowYear - 6; y--) {
      opts.push({ code: `${y}02`, name: `${y}-${y + 1}-2` })
      opts.push({ code: `${y}01`, name: `${y}-${y + 1}-1` })
    }
    return opts
  }, [])

  const terms = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of items) {
      const code = item.termCode || 'unknown'
      if (!map.has(code)) map.set(code, item.termName || code)
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([code, name]) => ({ code, name }))
  }, [items])

  const activeTerm = selectedTerm === 'all' || terms.some((t) => t.code === selectedTerm) ? selectedTerm : 'all'
  const trimmedQuery = query.trim().toLowerCase()

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeTerm !== 'all' && (item.termCode || 'unknown') !== activeTerm) return false
      if (!trimmedQuery) return true
      return [item.courseName, item.category, item.studyType, item.termName, item.scoreText]
        .some((v) => v?.toLowerCase().includes(trimmedQuery))
    })
  }, [items, activeTerm, trimmedQuery])

  const summary = useMemo(() => summarizeGrades(filteredItems), [filteredItems])

  const grouped = useMemo(() => {
    const groups = new Map<string, { code: string; name: string; items: GradeRecord[] }>()
    for (const item of filteredItems) {
      const code = item.termCode || 'unknown'
      const existing = groups.get(code)
      if (existing) {
        existing.items.push(item)
      } else {
        groups.set(code, { code, name: item.termName || code, items: [item] })
      }
    }
    return [...groups.values()].sort((a, b) => b.code.localeCompare(a.code))
  }, [filteredItems])

  const syncTime = formatSyncTime(result?.fetchedAt)
  const subTitle = !supported
    ? '当前环境暂不支持成绩查询'
    : items.length
      ? `${terms.length > 1 ? `共 ${terms.length} 个学期 · ` : ''}${items.length} 门课程${syncTime ? ` · 同步于 ${syncTime}` : ''}`
      : loading
        ? '正在拉取全部历史成绩…'
        : loggedIn
          ? '暂无已发布成绩'
          : '登录教务后查看'

  function closeSearch() {
    setSearchOpen(false)
    setQuery('')
    searchTrigger.current?.focus()
  }

  return (
    <div className="notices-page">
      <PageHeader
        title="成绩查询"
        sub={subTitle}
        eyebrow="GRADES"
        refreshing={loading}
        onRefresh={props.onRefresh}
        onBack={props.onBack}
        extra={
          items.length > 0 ? (
            <button
              ref={searchTrigger}
              className="iconbtn"
              type="button"
              aria-label="搜索课程成绩"
              aria-expanded={searchOpen}
              aria-controls={searchOpen ? searchId : undefined}
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            >
              <Icon name="search" />
            </button>
          ) : undefined
        }
      />

      {searchOpen ? (
        <div className="notice-search-bar" id={searchId} role="search" aria-label="搜索课程成绩">
          <div className="notice-search notice-search-with-clear">
            <Icon name="search" />
            <input
              ref={searchInput}
              type="search"
              aria-label="搜索课程名、性质或修读方式"
              placeholder="搜索课程名、类别或分数…"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? (
              <button
                className="notice-search-clear"
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  setQuery('')
                  searchInput.current?.focus()
                }}
              >
                ×
              </button>
            ) : null}
          </div>
          <button className="notice-search-cancel" type="button" onClick={closeSearch}>
            取消
          </button>
        </div>
      ) : null}

      {!loading && result?.authRequired ? (
        <div className="demo-banner" role="status" style={{ marginBottom: 14 }}>
          <span className="demo-banner-text">
            {items.length ? '教务会话已过期，当前显示本地缓存成绩' : '教务会话已过期，请重新登录后查询成绩'}
          </span>
          <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
            去登录
          </button>
        </div>
      ) : !loading && result?.error && result?.stale ? (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 14, fontSize: 12 }}>
          本次刷新失败（{result.error}），当前展示本地离线缓存成绩。
        </div>
      ) : null}

      {!supported ? (
        <Empty title="当前模式暂未接入成绩查询" sub="请在洛理派教务适配模式下使用。" icon="cap" />
      ) : !loggedIn && !items.length ? (
        <Empty title="登录后查看学期成绩" sub="将直连洛阳理工学院乘方教务系统拉取个人课程成绩与绩点。" icon="cap">
          <button className="primary" style={{ marginTop: 14 }} type="button" onClick={props.onLogin}>
            登录洛理教务
          </button>
        </Empty>
      ) : loading && !items.length ? (
        <Empty title="正在同步教务成绩…" sub="首次加载全部学期成绩通常需要 1–3 秒，请稍候。" icon="cap" />
      ) : result?.error && !items.length ? (
        <Empty title="成绩拉取失败" sub={result.error} icon="warning">
          <button className="softbtn" style={{ marginTop: 14 }} type="button" onClick={props.onRefresh}>
            <Icon name="refresh" /> 重试
          </button>
        </Empty>
      ) : !items.length ? (
        <Empty title="教务暂未发布课程成绩" sub="出分后点右上角刷新即可同步。" icon="cap" />
      ) : (
        <>
          {/* 绩点与学分汇总卡 */}
          <section
            className="card"
            style={{
              padding: '16px 14px',
              marginBottom: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
              textAlign: 'center'
            }}
            aria-label="成绩汇总"
          >
            <div>
              <small style={{ color: 'var(--muted)', display: 'block', fontSize: 12 }}>加权平均绩点</small>
              <strong style={{ fontSize: 24, fontWeight: 700, color: 'var(--brand)', display: 'block', marginTop: 4 }}>
                {summary.weightedGpa !== null ? summary.weightedGpa.toFixed(2) : '—'}
              </strong>
            </div>
            <div>
              <small style={{ color: 'var(--muted)', display: 'block', fontSize: 12 }}>加权平均分</small>
              <strong style={{ fontSize: 24, fontWeight: 700, display: 'block', marginTop: 4 }}>
                {summary.weightedScore !== null ? summary.weightedScore.toFixed(1) : '—'}
              </strong>
            </div>
            <div>
              <small style={{ color: 'var(--muted)', display: 'block', fontSize: 12 }}>已获学分</small>
              <strong style={{ fontSize: 24, fontWeight: 700, display: 'block', marginTop: 4 }}>
                {summary.passedCredits}
              </strong>
              <small style={{ color: 'var(--muted)', fontSize: 11 }}>{summary.totalCourses} 门课</small>
            </div>
          </section>

          {/* 学期筛选条 */}
          <div className="notice-channels" role="group" aria-label="按学期筛选">
            <button
              type="button"
              className="notice-channel"
              aria-pressed={activeTerm === 'all'}
              onClick={() => {
                if (activeTerm !== 'all') haptic('light')
                setSelectedTerm('all')
              }}
            >
              全部学期 ({items.length})
            </button>
            {terms.map((t) => (
              <button
                key={t.code}
                type="button"
                className="notice-channel"
                aria-pressed={activeTerm === t.code}
                onClick={() => {
                  if (activeTerm !== t.code) haptic('light')
                  setSelectedTerm(t.code)
                }}
              >
                {t.name}
              </button>
            ))}
          </div>

          {props.onFetchTerm && loggedIn ? (
            <div
              className="card"
              style={{
                padding: '10px 12px',
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <select
                aria-label="选择以往学期补查"
                value={customTerm}
                onChange={(e) => setCustomTerm(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 36,
                  borderRadius: 10,
                  border: '1px solid var(--line)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  padding: '0 10px',
                  fontSize: 13
                }}
              >
                <option value="">查询全部以往学期成绩…</option>
                {historyTermOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.name} 学期
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="softbtn"
                disabled={loading}
                style={{ height: 36, padding: '0 12px', fontSize: 13, flexShrink: 0 }}
                onClick={() => {
                  haptic('light')
                  props.onFetchTerm?.(customTerm)
                  if (customTerm) setSelectedTerm(customTerm)
                  else setSelectedTerm('all')
                }}
              >
                {loading ? '查询中…' : customTerm ? '补查学期' : '同步全部'}
              </button>
            </div>
          ) : null}

          {grouped.length ? (
            grouped.map((group) => {
              const gSum = summarizeGrades(group.items)
              return (
                <section className="notice-group" key={group.code}>
                  <div className="notice-group-head">
                    <h3>{group.name}</h3>
                    <small style={{ color: 'var(--muted)', fontSize: 12 }}>
                      {group.items.length} 门{gSum.weightedGpa !== null ? ` · GPA ${gSum.weightedGpa.toFixed(2)}` : ''}
                    </small>
                  </div>
                  <div className="card notice-group-card">
                    {group.items.map((item) => {
                      const tone = scoreTone(item)
                      const expanded = expandedId === item.id
                      const metaParts = [
                        item.credits > 0 ? `${item.credits} 学分` : '',
                        item.studyType,
                        item.category,
                        !item.isActive ? '非有效' : ''
                      ].filter(Boolean)

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="setting taskrow"
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            alignItems: 'flex-start',
                            flexDirection: 'column',
                            gap: expanded ? 8 : 0
                          }}
                          aria-expanded={expanded}
                          onClick={() => {
                            haptic('light')
                            setExpandedId(expanded ? null : item.id)
                          }}
                        >
                          <div style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <b style={{ fontSize: 14.5, display: 'block', lineHeight: 1.35 }}>{item.courseName}</b>
                              <small style={{ color: 'var(--muted)', display: 'block', marginTop: 3 }}>
                                {metaParts.join(' · ') || '—'}
                              </small>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                              <span
                                style={{
                                  fontSize: 18,
                                  fontWeight: 700,
                                  color: TONE_COLOR[tone],
                                  display: 'block',
                                  lineHeight: 1.2
                                }}
                              >
                                {item.scoreText || (item.scoreNumeric !== null ? String(item.scoreNumeric) : '—')}
                              </span>
                              <small style={{ color: 'var(--muted)', fontSize: 11.5 }}>
                                {item.gpa !== null ? `绩点 ${item.gpa.toFixed(2)}` : item.gradingMode || '—'}
                              </small>
                            </div>
                          </div>
                          {expanded ? (
                            <div
                              style={{
                                width: '100%',
                                paddingTop: 8,
                                borderTop: '1px solid var(--hairline)',
                                display: 'grid',
                                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                gap: '4px 12px',
                                fontSize: 12,
                                color: 'var(--muted)'
                              }}
                            >
                              <span>成绩方式：{item.gradingMode || '—'}</span>
                              <span>折算分：{item.scoreNumeric !== null ? item.scoreNumeric : '—'}</span>
                              <span>课程大类：{item.category || '—'}</span>
                              <span>有效标记：{item.isActive ? '计入有效成绩' : '未标记有效'}</span>
                            </div>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })
          ) : (
            <Empty title="没有匹配的课程成绩" icon="search">
              <button
                className="softbtn"
                type="button"
                onClick={() => {
                  haptic('light')
                  setQuery('')
                  setSelectedTerm('all')
                }}
              >
                清除筛选
              </button>
            </Empty>
          )}

          <p className="footer-note">成绩数据直连洛阳理工乘方教务系统 · 加权绩点仅供参考，以教务官方成绩单为准</p>
        </>
      )}
    </div>
  )
}
