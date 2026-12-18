import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../haptics'
import { useAndroidBack } from '../hooks'
import { AppGlassButton, AppHeader, AppSwitch } from './AppGlassKit'
import {
  getCampusWidgetAppearance,
  isAndroidWidgetSupported,
  requestPinCampusWidget,
  setCampusWidgetAppearance,
  type WidgetKind,
  type WidgetSnapshot,
  type WidgetStyleMode
} from '../android/lib/campus-widget'

type WidgetSettingsViewProps = {
  snapshot?: WidgetSnapshot | null
  onBack: () => void
  onToast?: (msg: string) => void
  animClass?: string
}

const WEEKDAY_LABELS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

export function WidgetSettingsView({ snapshot, onBack, onToast, animClass = '' }: WidgetSettingsViewProps) {
  const supported = isAndroidWidgetSupported()
  const [style, setStyle] = useState<WidgetStyleMode>('glass')
  const [opacity, setOpacity] = useState<number>(86)
  const [showWeekend, setShowWeekend] = useState<boolean>(false)
  const [pinSupported, setPinSupported] = useState<boolean>(false)
  const [pinning, setPinning] = useState<WidgetKind | null>(null)
  const [guideWidgetLabel, setGuideWidgetLabel] = useState<string | null>(null)

  useAndroidBack(() => {
    if (!guideWidgetLabel) return false
    setGuideWidgetLabel(null)
    return true
  })

  useEffect(() => {
    let active = true
    void getCampusWidgetAppearance().then((res) => {
      if (!active) return
      setStyle(res.style)
      setOpacity(res.opacity)
      setShowWeekend(res.showWeekend)
      setPinSupported(res.pinSupported)
    })
    return () => {
      active = false
    }
  }, [])

  const applyAppearance = (next: { style?: WidgetStyleMode; opacity?: number; showWeekend?: boolean }) => {
    const nextStyle = next.style ?? style
    const nextOpacity = next.opacity ?? opacity
    const nextWeekend = next.showWeekend ?? showWeekend
    setStyle(nextStyle)
    setOpacity(nextOpacity)
    setShowWeekend(nextWeekend)
    void setCampusWidgetAppearance({ style: nextStyle, opacity: nextOpacity, showWeekend: nextWeekend })
  }

  const handlePin = async (kind: WidgetKind, label: string) => {
    haptic('light')
    if (!supported) {
      setGuideWidgetLabel(label)
      return
    }
    setPinning(kind)
    try {
      const res = await requestPinCampusWidget(kind)
      if (res.requested) {
        onToast?.(`已请求添加「${label}」，若桌面未弹出请点右上角「添加说明」手动添加`)
      } else {
        setGuideWidgetLabel(label)
      }
    } finally {
      setPinning(null)
    }
  }

  const todayDow = (() => {
    const d = new Date().getDay()
    return d === 0 ? 7 : d
  })()
  const todayCourses = (snapshot?.courses ?? []).filter((c) => c.weekday === todayDow).slice(0, 2)
  const previewBg =
    style === 'glass'
      ? `linear-gradient(180deg, rgba(255,255,255,${(opacity / 100).toFixed(2)}) 0%, rgba(238,243,252,${Math.max(0.32, (opacity - 10) / 100).toFixed(2)}) 100%)`
      : `rgba(255,255,255,${(opacity / 100).toFixed(2)})`

  return (
    <div className={`page push-settings-page ${animClass}`}>
      <AppHeader
        title="桌面小组件"
        sub="随系统深浅色自适应 · 离线毫秒刷新"
        onBack={() => {
          haptic('light')
          onBack()
        }}
        right={
          <AppGlassButton
            size="sm"
            variant="secondary"
            onClick={() => {
              haptic('light')
              setGuideWidgetLabel('今日课表 4×2')
            }}
          >
            添加说明
          </AppGlassButton>
        }
      />

      <div className="sd-body" style={{ paddingBottom: 40 }}>
        {/* 外观设置 */}
        <section className="sd-group">
          <div className="sd-group-title">外观样式</div>
          <div className="sd-card">
            <div className="sd-row">
              <span className="sd-row-copy">
                <span className="sd-row-title">卡片材质</span>
                <span className="sd-row-desc">磨砂玻璃带渐变微光边缘，纯净卡片更通透简洁</span>
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <AppGlassButton
                  size="sm"
                  variant={style === 'glass' ? 'primary' : 'secondary'}
                  onClick={() => {
                    haptic('light')
                    applyAppearance({ style: 'glass' })
                  }}
                >
                  磨砂玻璃
                </AppGlassButton>
                <AppGlassButton
                  size="sm"
                  variant={style === 'card' ? 'primary' : 'secondary'}
                  onClick={() => {
                    haptic('light')
                    applyAppearance({ style: 'card' })
                  }}
                >
                  纯净卡片
                </AppGlassButton>
              </div>
            </div>

            <div className="sd-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="sd-row-title">背景不透明度</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>{opacity}%</span>
              </div>
              <input
                type="range"
                min={35}
                max={100}
                step={5}
                value={opacity}
                onChange={(e) => applyAppearance({ opacity: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--accent)' }}
              />
            </div>

            <div className="sd-row">
              <span className="sd-row-copy">
                <span className="sd-row-title">整周课表常显周末</span>
                <span className="sd-row-desc">关闭时仅周一至周五（周末有课时仍会自动显示）</span>
              </span>
              <AppSwitch
                checked={showWeekend}
                onChange={(v) => {
                  haptic('light')
                  applyAppearance({ showWeekend: v })
                }}
                label="整周课表常显周末"
              />
            </div>
          </div>
        </section>

        {/* 三款小组件预览与一键添加 */}
        <section className="sd-group">
          <div className="sd-group-title">桌面小组件阵容（3 款）</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* 1. 今日课表 4x2 */}
            <div
              className="sd-card"
              style={{
                padding: 14,
                background: 'linear-gradient(135deg, rgba(102,115,245,0.16), rgba(56,189,248,0.12))'
              }}
            >
              <div
                style={{
                  background: previewBg,
                  borderRadius: 18,
                  padding: '12px 14px',
                  border: '1px solid rgba(255,255,255,0.75)',
                  color: '#1a2233',
                  boxShadow: '0 6px 18px rgba(15,23,42,0.08)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>今日课表 · {WEEKDAY_LABELS[todayDow]}</strong>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#5560f5' }}>
                    第 {snapshot?.currentWeek || 1} 周
                  </span>
                </div>
                {todayCourses.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {todayCourses.map((c, idx) => (
                      <div
                        key={`${c.name}-${idx}`}
                        style={{
                          background: idx === 0 ? '#e9edff' : '#e3f5ee',
                          borderRadius: 10,
                          padding: '6px 10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>{c.name}</span>
                        <span style={{ color: '#64748b' }}>{c.room || c.timeText}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#64748b', padding: '10px 0', textAlign: 'center' }}>
                    今日无课 · 点击卡片查看整周课表
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <div>
                  <div className="sd-row-title">今日课表（4×2）</div>
                  <div className="sd-row-desc">当天课程、时间与教室一目了然</div>
                </div>
                <AppGlassButton
                  size="sm"
                  variant="primary"
                  disabled={pinning !== null}
                  onClick={() => void handlePin('today', '今日课表')}
                >
                  {pinning === 'today' ? '添加中…' : '添加到桌面'}
                </AppGlassButton>
              </div>
            </div>

            {/* 2. 整周课表 4x4 */}
            <div
              className="sd-card"
              style={{
                padding: 14,
                background: 'linear-gradient(135deg, rgba(139,92,246,0.14), rgba(236,72,153,0.10))'
              }}
            >
              <div
                style={{
                  background: previewBg,
                  borderRadius: 18,
                  padding: '12px 14px',
                  border: '1px solid rgba(255,255,255,0.75)',
                  color: '#1a2233',
                  boxShadow: '0 6px 18px rgba(15,23,42,0.08)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>第 {snapshot?.currentWeek || 1} 周课表</strong>
                  <span style={{ fontSize: 11, color: '#64748b' }}>
                    {showWeekend ? '周一至周日' : '周一至周五'} · {snapshot?.courses.length ?? 0} 门
                  </span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${showWeekend ? 7 : 5}, 1fr)`,
                    gap: 4
                  }}
                >
                  {Array.from({ length: showWeekend ? 7 : 5 }, (_, i) => i + 1).map((d) => (
                    <div key={d} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div
                        style={{
                          fontSize: 10,
                          textAlign: 'center',
                          borderRadius: 8,
                          padding: '2px 0',
                          background: d === todayDow ? '#5560f5' : 'transparent',
                          color: d === todayDow ? '#fff' : '#64748b',
                          fontWeight: d === todayDow ? 700 : 500
                        }}
                      >
                        {WEEKDAY_LABELS[d]}
                      </div>
                      <div style={{ height: 22, borderRadius: 6, background: d % 2 === 1 ? '#e9edff' : '#e3f5ee' }} />
                      <div style={{ height: 18, borderRadius: 6, background: d % 2 === 0 ? '#ffefe3' : 'rgba(148,163,184,0.12)' }} />
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <div>
                  <div className="sd-row-title">整周课表（4×4）</div>
                  <div className="sd-row-desc">完整网格课表，自动高亮今天列</div>
                </div>
                <AppGlassButton
                  size="sm"
                  variant="primary"
                  disabled={pinning !== null}
                  onClick={() => void handlePin('week', '整周课表')}
                >
                  {pinning === 'week' ? '添加中…' : '添加到桌面'}
                </AppGlassButton>
              </div>
            </div>

            {/* 3. 校园状态 2x2 */}
            <div
              className="sd-card"
              style={{
                padding: 14,
                background: 'linear-gradient(135deg, rgba(16,185,129,0.14), rgba(59,130,246,0.10))'
              }}
            >
              <div
                style={{
                  background: previewBg,
                  borderRadius: 18,
                  padding: '12px 14px',
                  border: '1px solid rgba(255,255,255,0.75)',
                  color: '#1a2233',
                  boxShadow: '0 6px 18px rgba(15,23,42,0.08)',
                  maxWidth: 210
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>校园状态</strong>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#5560f5' }}>科小喵</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5 }}>
                  <div style={{ background: '#ffecef', borderRadius: 9, padding: '5px 8px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>最近考试</span>
                    <strong style={{ color: '#e14b68' }}>
                      {snapshot?.nextExam ? `${snapshot.nextExam.daysLeft}天` : '安心'}
                    </strong>
                  </div>
                  <div style={{ background: '#eceeff', borderRadius: 9, padding: '5px 8px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>学习通待办</span>
                    <strong style={{ color: '#5560f5' }}>
                      {snapshot && snapshot.chaoxingTodoCount >= 0 ? `${snapshot.chaoxingTodoCount} 项` : '未同步'}
                    </strong>
                  </div>
                  <div style={{ background: '#e4f6ee', borderRadius: 9, padding: '5px 8px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>宿舍电费</span>
                    <strong style={{ color: '#1e9b72' }}>{snapshot?.dormBalance || '未查询'}</strong>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <div>
                  <div className="sd-row-title">校园状态（2×2）</div>
                  <div className="sd-row-desc">一屏聚合考试、学习通待办与宿舍电费</div>
                </div>
                <AppGlassButton
                  size="sm"
                  variant="primary"
                  disabled={pinning !== null}
                  onClick={() => void handlePin('status', '校园状态')}
                >
                  {pinning === 'status' ? '添加中…' : '添加到桌面'}
                </AppGlassButton>
              </div>
            </div>
          </div>
          {supported && !pinSupported && (
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8, padding: '0 4px' }}>
              提示：若系统桌面未弹出确认窗，可点击右上角「添加说明」查看手动添加步骤。
            </div>
          )}
        </section>
      </div>

      {guideWidgetLabel && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="手动添加方法"
          onClick={() => setGuideWidgetLabel(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999,
            background: 'rgba(15, 23, 42, 0.38)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '16px 14px calc(18px + env(safe-area-inset-bottom, 0px))'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 28,
              padding: '22px 20px 18px',
              background: 'var(--card-glass, rgba(248, 250, 255, 0.94))',
              backdropFilter: 'blur(24px) saturate(1.4)',
              WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
              border: '1px solid rgba(255, 255, 255, 0.65)',
              boxShadow: '0 18px 48px rgba(15, 23, 42, 0.22)'
            }}
          >
            <h3
              style={{
                margin: '0 0 12px',
                textAlign: 'center',
                fontSize: 19,
                fontWeight: 700,
                color: 'var(--text)'
              }}
            >
              手动添加方法
            </h3>
            <p
              style={{
                margin: '0 0 20px',
                fontSize: 14.5,
                lineHeight: 1.7,
                color: 'var(--muted)'
              }}
            >
              返回桌面，长按空白处（或双指捏合），打开“小组件”或“添加小部件”，找到
              <strong style={{ color: 'var(--text)' }}> 科小喵</strong>，再选择“{guideWidgetLabel}”等组件。小米/澎湃桌面可能需要继续进入底部的“安卓小部件”。不同桌面版本的入口名称可能不同，添加后会自动同步课表与校园状态。
            </p>
            <button
              type="button"
              onClick={() => {
                haptic('light')
                setGuideWidgetLabel(null)
              }}
              style={{
                width: '100%',
                height: 46,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '0 16px',
                borderRadius: 999,
                border: 'none',
                background: 'var(--accent, #5560f5)',
                color: '#ffffff',
                fontSize: 15.5,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              知道了
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
