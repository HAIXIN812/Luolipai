import { useEffect } from 'react'

export type GlassMode = 'refraction'

const GLASS_MODE_KEY = 'haust.ui.glass-mode.v1'

export function readGlassMode(): GlassMode {
  return 'refraction'
}

export function applyGlassMode(_mode: GlassMode = 'refraction') {
  try {
    localStorage.setItem(GLASS_MODE_KEY, 'refraction')
  } catch {}
  try {
    document.documentElement.dataset.glassMode = 'refraction'
  } catch {}
}

export function useGlassMode(): [GlassMode, (next: GlassMode) => void] {
  useEffect(() => {
    applyGlassMode('refraction')
  }, [])
  return ['refraction', () => applyGlassMode('refraction')]
}
