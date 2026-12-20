import React from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import App from './App'
import { notifyNativeFirstPaint } from './theme'
import './styles/liquid-glass-tw.css'
import './styles/tokens.css'
import './styles/app-glass-kit.css'
import './app.css'
import './styles/luolipai.css'

/**
 * 启动：
 * - Capacitor（安卓/iOS）原生壳：保留 androidApi 的非教务能力，教务方法覆盖为洛阳理工乘方教务（CapacitorHttp + CookieJar）。
 * - Electron 桌面端：沿用 preload 注入的 window.haust。
 * - 普通浏览器 / Vite 开发模式：挂载洛阳理工乘方教务 Web 适配（默认走 /lit-api 本地代理）；?preview 仍保留预览模式。
 */
async function boot() {
  try {
    if (Capacitor.isNativePlatform()) {
      const [{ androidApi }, { createLitHaustOverrides }] = await Promise.all([
        import('./android/api'),
        import('./lit/haust')
      ])
      ;(window as any).haust = createLitHaustOverrides(androidApi as any, { transport: 'capacitor' })
    } else if (import.meta.env.DEV && !(window as any).haust && new URLSearchParams(location.search).has('preview')) {
      const { createDevPreviewHaust } = await import('./dev-preview')
      ;(window as any).haust = createDevPreviewHaust()
    } else if (!(window as any).haust) {
      const { createLitHaust } = await import('./lit/haust')
      ;(window as any).haust = createLitHaust({ transport: 'browser' })
    }
  } catch (_) {
    // 异常时静默降级，界面按未连接状态渲染
  }
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
  requestAnimationFrame(() => {
    requestAnimationFrame(() => notifyNativeFirstPaint())
  })
}

boot()
