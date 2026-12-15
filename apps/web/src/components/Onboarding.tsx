import './onboarding-oobe.css'
import { useState, type TouchEvent } from 'react'
import {
  COLLEGES,
  MAX_SUBSCRIBED_COLLEGES,
  readSubscribedColleges,
  sanitizeCollegeIds,
  writeSubscribedColleges
} from '../college-notices'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import { applyTheme, readTheme, type Theme } from '../theme'

export type OnboardingProps = {
  step: number
  replayMode?: boolean
  onStepChange: (step: number) => void
  onBindAccount: () => void
  onStartDemo: () => void
  onSkip: () => void
  theme?: Theme
  onChangeTheme?: (t: Theme) => void
  subscribedColleges?: string[]
  onChangeSubscribedColleges?: (ids: string[]) => void
}

const MAP_CAMPUS_KEY = 'haust-map-campus'
const QQ_GROUP_NUMBER = '1091433495'

const STEPS = [
  {
    title: '你好，科小喵',
    description: '河南科技大学校园助手，先挑一个顺眼的外观和常驻校区。'
  },
  {
    title: '校园日常，一屏搞定',
    description: '从查课表、找充电桩到下复习资料、取快递，全都就手好用。'
  },
  {
    title: '订阅你的学院通知',
    description: '勾选所属学院（最多 3 个），全校与学院重要通知第一时间直达。'
  },
  {
    title: '开启有条不紊的校园生活',
    description: '绑定校园账号同步真实课表、电费与成绩，也可以先体验示例数据。'
  }
] as const

const THEMES = [
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
  { value: 'system', label: '跟随系统', icon: 'monitor' }
] as const

const CAMPUSES = [
  {
    id: 'kaiyuan' as const,
    name: '开元校区',
    sub: '公教 / 图书馆 / 乾嘉菁德生活区'
  },
  {
    id: 'xiyuan' as const,
    name: '西苑校区',
    sub: '1–11 号楼 / 天桥操场 / 南北苑'
  }
] as const

const CORE_CARDS = [
  {
    icon: 'map',
    tone: 'indigo',
    title: '双校区 3D 地图 + 取件快码',
    desc: '离线查建筑、空教室、快递点与澡堂；淘宝/拼多多/京东等驿站一键亮身份码。'
  },
  {
    icon: 'bolt',
    tone: 'teal',
    title: '四平台充电桩 + 灵动岛',
    desc: '聚合双新/乐摇摇/大功率快充实时插口明细、步行测距、后台空闲提醒与实况胶囊。'
  },
  {
    icon: 'book',
    tone: 'sky',
    title: '学习通 + 河科汇资料库',
    desc: '作业考试提醒合一，内置 9 大学科 PDF/DOCX 在线预览、AI 专区与 GPA 计算器。'
  },
  {
    icon: 'bell',
    tone: 'amber',
    title: '原生课程实况窗与推送',
    desc: '课前倒计时、上课实时进度条、自动勿扰与每日 12:00 校园通知汇总。'
  }
] as const

const TRUST_NOTES = [
  { icon: 'storage', title: '凭据本机加密', desc: '使用 Android Keystore 硬件加密存储，随时可一键清除。' },
  { icon: 'card', title: '双电费与校园卡', desc: '空调/宿舍电费、校园卡余额与低电预警一屏掌握。' },
  { icon: 'sparkles', title: '零广告纯净体验', desc: '本地离线优先，弱网或断网时依旧秒开课表与地图。' }
] as const

function readInitialCampus(): 'kaiyuan' | 'xiyuan' {
  try {
    return localStorage.getItem(MAP_CAMPUS_KEY) === 'xiyuan' ? 'xiyuan' : 'kaiyuan'
  } catch {
    return 'kaiyuan'
  }
}

export function Onboarding({
  step,
  replayMode = false,
  onStepChange,
  onBindAccount,
  onStartDemo,
  onSkip,
  theme,
  onChangeTheme,
  subscribedColleges,
  onChangeSubscribedColleges
}: OnboardingProps) {
  const [localTheme, setLocalTheme] = useState<Theme>(readTheme)
  const [campus, setCampus] = useState<'kaiyuan' | 'xiyuan'>(readInitialCampus)
  const [localColleges, setLocalColleges] = useState<string[]>(readSubscribedColleges)
  const [collegeQuery, setCollegeQuery] = useState('')
  const [groupCopied, setGroupCopied] = useState(false)
  const [swipeStart, setSwipeStart] = useState<{ x: number; y: number } | null>(null)

  const total = STEPS.length
  const currentStep = Math.max(0, Math.min(total - 1, Math.floor(step) || 0))
  const meta = STEPS[currentStep]
  const activeTheme = theme ?? localTheme
  const activeColleges = sanitizeCollegeIds(subscribedColleges ?? localColleges)
  const isLast = currentStep === total - 1

  const chooseTheme = (next: Theme) => {
    if (next === activeTheme) return
    haptic('light')
    setLocalTheme(next)
    applyTheme(next)
    onChangeTheme?.(next)
  }

  const chooseCampus = (next: 'kaiyuan' | 'xiyuan') => {
    if (next === campus) return
    haptic('light')
    setCampus(next)
    try {
      localStorage.setItem(MAP_CAMPUS_KEY, next)
    } catch {
      // ignore storage errors
    }
  }

  const toggleCollege = (id: string) => {
    haptic('light')
    let next: string[]
    if (activeColleges.includes(id)) {
      next = activeColleges.filter((c) => c !== id)
    } else {
      if (activeColleges.length >= MAX_SUBSCRIBED_COLLEGES) return
      next = [...activeColleges, id]
    }
    const clean = writeSubscribedColleges(next)
    setLocalColleges(clean)
    onChangeSubscribedColleges?.(clean)
  }

  const goStep = (next: number) => {
    const clamped = Math.max(0, Math.min(total - 1, next))
    if (clamped === currentStep) return
    haptic('light')
    onStepChange(clamped)
  }

  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    setSwipeStart({ x: t.clientX, y: t.clientY })
  }

  const onTouchEnd = (e: TouchEvent<HTMLElement>) => {
    if (!swipeStart) return
    const t = e.changedTouches[0]
    const dx = t.clientX - swipeStart.x
    const dy = t.clientY - swipeStart.y
    setSwipeStart(null)
    if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.4) return
    if (dx < 0 && currentStep < total - 1) goStep(currentStep + 1)
    else if (dx > 0 && currentStep > 0) goStep(currentStep - 1)
  }

  const filteredColleges = collegeQuery.trim()
    ? COLLEGES.filter(
        (c) =>
          c.shortName.includes(collegeQuery.trim()) ||
          c.id.toLowerCase().includes(collegeQuery.trim().toLowerCase())
      )
    : COLLEGES

  return (
    <div className="oobe" role="region" aria-label="欢迎使用科小喵">
      <header className="oobe-top">
        <div className="oobe-brand">
          <span aria-hidden="true">
            <Icon name="cat" />
          </span>
          <b>科小喵</b>
        </div>

        <div className="oobe-progress" aria-label={`第 ${currentStep + 1} 步，共 ${total} 步`}>
          <span className="oobe-progress-track" aria-hidden="true">
            <i style={{ width: `${((currentStep + 1) / total) * 100}%` }} />
          </span>
          <span>
            {currentStep + 1} / {total}
          </span>
        </div>

        <button type="button" className="oobe-skip" onClick={onSkip}>
          {replayMode ? '关闭' : '跳过'}
        </button>
      </header>

      <main className="oobe-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="oobe-slide oobe-v2-slide" key={currentStep}>
          <div className="oobe-head">
            <h1>{meta.title}</h1>
            <p>{meta.description}</p>
          </div>

          {currentStep === 0 ? (
            <div className="oobe-v2-stack">
              <section className="oobe-panel oobe-v2-card" aria-label="外观模式">
                <div className="oobe-v2-label">外观主题</div>
                <div className="oobe-v2-theme-grid">
                  {THEMES.map((item) => {
                    const active = activeTheme === item.value
                    return (
                      <button
                        key={item.value}
                        type="button"
                        className={`oobe-v2-choice${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => chooseTheme(item.value)}
                      >
                        <Icon name={item.icon} />
                        <span>{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              </section>

              <section className="oobe-panel oobe-v2-card" aria-label="默认校区">
                <div className="oobe-v2-label">常驻校区（首页 3D 地图默认定位）</div>
                <div className="oobe-v2-campus-grid">
                  {CAMPUSES.map((item) => {
                    const active = campus === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`oobe-v2-campus${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => chooseCampus(item.id)}
                      >
                        <div className="oobe-v2-campus-top">
                          <Icon name="map" />
                          <strong>{item.name}</strong>
                        </div>
                        <small>{item.sub}</small>
                      </button>
                    )
                  })}
                </div>
              </section>
            </div>
          ) : null}

          {currentStep === 1 ? (
            <div className="oobe-v2-feature-list">
              {CORE_CARDS.map((card) => (
                <div key={card.title} className="oobe-panel oobe-v2-feature">
                  <span className={`oobe-v2-ficon is-${card.tone}`} aria-hidden="true">
                    <Icon name={card.icon} />
                  </span>
                  <div className="oobe-v2-fcopy">
                    <strong>{card.title}</strong>
                    <p>{card.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {currentStep === 2 ? (
            <section className="oobe-panel oobe-v2-card oobe-v2-colleges" aria-label="选择订阅学院">
              <div className="oobe-v2-college-head">
                <span className="oobe-v2-label">
                  已选 {activeColleges.length} / {MAX_SUBSCRIBED_COLLEGES} 个学院
                </span>
                {activeColleges.length > 0 ? (
                  <button
                    type="button"
                    className="oobe-v2-clear"
                    onClick={() => {
                      const clean = writeSubscribedColleges([])
                      setLocalColleges(clean)
                      onChangeSubscribedColleges?.(clean)
                    }}
                  >
                    清空
                  </button>
                ) : null}
              </div>

              <div className="oobe-v2-search">
                <Icon name="search" />
                <input
                  type="search"
                  value={collegeQuery}
                  onChange={(e) => setCollegeQuery(e.target.value)}
                  placeholder="搜索学院名称（可跳过，稍后随时修改）…"
                  aria-label="搜索学院"
                />
              </div>

              <div className="oobe-v2-college-grid">
                {filteredColleges.map((c) => {
                  const selected = activeColleges.includes(c.id)
                  const disabled = !selected && activeColleges.length >= MAX_SUBSCRIBED_COLLEGES
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`oobe-v2-college-chip${selected ? ' is-active' : ''}`}
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => toggleCollege(c.id)}
                    >
                      {c.shortName}
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}

          {currentStep === 3 ? (
            <div className="oobe-v2-feature-list">
              {TRUST_NOTES.map((item) => (
                <div key={item.title} className="oobe-panel oobe-v2-feature">
                  <span className="oobe-v2-ficon is-indigo" aria-hidden="true">
                    <Icon name={item.icon} />
                  </span>
                  <div className="oobe-v2-fcopy">
                    <strong>{item.title}</strong>
                    <p>{item.desc}</p>
                  </div>
                </div>
              ))}
              <div className="oobe-panel oobe-v2-thanks">
                <div className="oobe-v2-thanks-head">
                  <span className="oobe-v2-ficon is-amber" aria-hidden="true">
                    <Icon name="heart" />
                  </span>
                  <div className="oobe-v2-fcopy">
                    <strong>致谢所有赞助支持与社区贡献者</strong>
                    <p>感谢每一位赞赏支持科小喵的同学，也欢迎加入交流群反馈建议与新需求。</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="softbtn oobe-v2-copy-btn"
                  onClick={async () => {
                    haptic('light')
                    try {
                      if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(QQ_GROUP_NUMBER)
                      }
                    } catch {
                      // ignore
                    }
                    setGroupCopied(true)
                    window.setTimeout(() => setGroupCopied(false), 2400)
                  }}
                >
                  <Icon name="copy" /> {groupCopied ? `已复制 QQ 群号 ${QQ_GROUP_NUMBER}` : `一键复制 QQ 交流群：${QQ_GROUP_NUMBER}`}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <footer className="oobe-footer">
        <div className="oobe-v2-actions">
          {currentStep > 0 ? (
            <button type="button" className="softbtn oobe-v2-back" onClick={() => goStep(currentStep - 1)}>
              上一步
            </button>
          ) : null}

          {!isLast ? (
            <button type="button" className="primary oobe-v2-next" onClick={() => goStep(currentStep + 1)}>
              下一步
            </button>
          ) : replayMode ? (
            <button type="button" className="primary oobe-v2-next" onClick={onSkip}>
              进入新版科小喵
            </button>
          ) : (
            <div className="oobe-v2-final">
              <button type="button" className="primary" onClick={onBindAccount}>
                绑定校园账号
              </button>
              <button type="button" className="softbtn" onClick={onStartDemo}>
                先用示例数据逛逛
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  )
}
