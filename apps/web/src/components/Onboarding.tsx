import './onboarding-oobe.css'
import { useState, type TouchEvent } from 'react'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import { applyTheme, readTheme, type Theme } from '../theme'
import appIconUrl from '../assets/app-icon.png'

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

const STEPS = [
  {
    title: '你好，洛理派',
    description: '洛阳理工学院校园助手，先挑一个顺眼的外观主题。'
  },
  {
    title: '校园日常，一屏搞定',
    description: '课表、成绩、教务通知、学习通、宿舍电费与校园一卡通，全都就手好用。'
  },
  {
    title: '开启有条不紊的校园生活',
    description: '登录洛阳理工教务系统同步真实课表与成绩，也可以先体验示例数据。'
  }
] as const

const THEMES = [
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
  { value: 'system', label: '跟随系统', icon: 'monitor' }
] as const

const CORE_CARDS = [
  {
    icon: 'calendar',
    tone: 'indigo',
    title: '洛理课表与成绩查询',
    desc: '直连乘方教务，内置洛阳理工真实作息，自动识别换教室周次、实践课与分学期绩点。'
  },
  {
    icon: 'book',
    tone: 'sky',
    title: '超星学习通作业待办',
    desc: '集中查看未交作业、测验与考试提醒，不错过任何课程截止时间。'
  },
  {
    icon: 'bell',
    tone: 'amber',
    title: '教务通知与桌面小组件',
    desc: '同步教务未读通知并离线缓存，支持安卓桌面课表小组件与课前提醒。'
  },
  {
    icon: 'bolt',
    tone: 'teal',
    title: '宿舍电费、一卡通与 NCT 水控',
    desc: '共用洛理统一身份认证，一次扫码同步宿舍电量、校园卡余额并直达 NCT 水控。'
  }
] as const

const PRIVACY_BULLETS = [
  {
    icon: 'shield',
    tone: 'indigo',
    title: '本机直连学校系统',
    desc: '所有课表、成绩、电费与一卡通数据均由本机直连洛阳理工官方系统，无第三方中转。'
  },
  {
    icon: 'storage',
    tone: 'teal',
    title: '凭据最小化留存',
    desc: '教务密码仅在当次加密登录时使用，不明文落盘；随时可在「我的」一键清除缓存。'
  },
  {
    icon: 'check',
    tone: 'sky',
    title: '纯净免费无上报',
    desc: '默认关闭云端统计与多余后台外连，清爽无广告，专注校园日常体验。'
  }
] as const

export function Onboarding({
  step,
  replayMode = false,
  onStepChange,
  onBindAccount,
  onStartDemo,
  onSkip,
  theme,
  onChangeTheme
}: OnboardingProps) {
  const [localTheme, setLocalTheme] = useState<Theme>(() => theme ?? readTheme())
  const [swipeStart, setSwipeStart] = useState<{ x: number; y: number } | null>(null)

  const total = STEPS.length
  const currentStep = Math.max(0, Math.min(total - 1, step))
  const meta = STEPS[currentStep]
  const isLast = currentStep === total - 1
  const activeTheme = theme ?? localTheme

  const chooseTheme = (next: Theme) => {
    haptic('light')
    setLocalTheme(next)
    if (onChangeTheme) {
      onChangeTheme(next)
    } else {
      applyTheme(next)
    }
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

  return (
    <div className="oobe" role="region" aria-label="欢迎使用洛理派">
      <header className="oobe-top">
        <div className="oobe-brand">
          <img
            src={appIconUrl}
            alt="洛理派"
            style={{ width: 32, height: 32, borderRadius: 9, display: 'block', objectFit: 'cover' }}
          />
          <b>洛理派</b>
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
            </div>
          ) : null}

          {currentStep === 1 ? (
            <div className="oobe-v2-feature-list">
              {CORE_CARDS.map((card) => (
                <article key={card.title} className="oobe-v2-feature">
                  <span className={`oobe-v2-ficon is-${card.tone}`} aria-hidden="true">
                    <Icon name={card.icon} />
                  </span>
                  <div className="oobe-v2-fcopy">
                    <strong>{card.title}</strong>
                    <p>{card.desc}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {currentStep === 2 ? (
            <div className="oobe-v2-feature-list">
              {PRIVACY_BULLETS.map((item) => (
                <article key={item.title} className="oobe-v2-feature">
                  <span className={`oobe-v2-ficon is-${item.tone}`} aria-hidden="true">
                    <Icon name={item.icon} />
                  </span>
                  <div className="oobe-v2-fcopy">
                    <strong>{item.title}</strong>
                    <p>{item.desc}</p>
                  </div>
                </article>
              ))}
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
              进入洛理派
            </button>
          ) : (
            <div className="oobe-v2-final">
              <button type="button" className="primary" onClick={onBindAccount}>
                登录洛理教务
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
