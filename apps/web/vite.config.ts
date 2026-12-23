import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const LIT_ORIGIN = 'https://lljw.lit.edu.cn'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  base: './',
  optimizeDeps: { exclude: ['maplibre-gl'] },
  server: {
    port: 5183,
    strictPort: true,
    proxy: {
      '/lit-api': {
        target: LIT_ORIGIN,
        changeOrigin: true,
        secure: true,
        rewrite: (p) => p.replace(/^\/lit-api/, '') || '/',
        cookieDomainRewrite: '',
        cookiePathRewrite: { '*': '/' },
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            const customReferer = req.headers['x-lit-referer']
            const referer = Array.isArray(customReferer)
              ? customReferer[0]
              : customReferer || `${LIT_ORIGIN}/`
            proxyReq.setHeader('referer', referer)
            proxyReq.setHeader('origin', LIT_ORIGIN)
            proxyReq.removeHeader('x-lit-referer')
          })
          proxy.on('proxyRes', (proxyRes) => {
            const setCookies = proxyRes.headers['set-cookie']
            if (!setCookies) return
            proxyRes.headers['set-cookie'] = setCookies.map((cookie) =>
              cookie
                .replace(/;\s*Secure/gi, '')
                .replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
            )
          })
        }
      }
    }
  },
  build: {
    target: 'chrome80',
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
            return 'react-vendor'
          }
          if (id.includes('node_modules/@ui-sdk/')) {
            return 'ui-sdk'
          }
          if (id.includes('node_modules/crypto-js/')) {
            return 'crypto-vendor'
          }
        }
      }
    }
  }
})
