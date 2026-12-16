import { Capacitor, registerPlugin } from '@capacitor/core'
import { periodTime, sessionsForWeek } from '../../adapters.ts'
import type { CourseTable, Exam } from '../../types.ts'
import type { DormElectricityResult } from '../../types/dorm-electricity.ts'

export type WidgetStyleMode = 'glass' | 'card'
export type WidgetKind = 'today' | 'week' | 'status'

export interface WidgetCourseSnapshot {
  name: string
  room: string
  weekday: number
  startPeriod: number
  endPeriod: number
  timeText: string
}

export interface WidgetSnapshot {
  currentWeek: number
  updatedAt: number
  courses: WidgetCourseSnapshot[]
  nextExam: { name: string; daysLeft: number; dateText: string } | null
  chaoxingTodoCount: number
  dormBalance: string
  dormRoom: string
}

export interface WidgetAppearance {
  supported: boolean
  pinSupported: boolean
  style: WidgetStyleMode
  opacity: number
  showWeekend: boolean
}

type CampusWidgetPluginContract = {
  syncSnapshot(opts: { snapshot: WidgetSnapshot }): Promise<{ ok: boolean }>
  getAppearance(): Promise<WidgetAppearance>
  setAppearance(opts: { style: WidgetStyleMode; opacity: number; showWeekend: boolean }): Promise<{
    ok: boolean
    style: WidgetStyleMode
    opacity: number
    showWeekend: boolean
  }>
  requestPinWidget(opts: { kind: WidgetKind }): Promise<{ requested: boolean; pinSupported: boolean }>
}

const CampusWidget = registerPlugin<CampusWidgetPluginContract>('CampusWidget')

export function isAndroidWidgetSupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

function parseExamDaysLeft(exam: Exam, nowMs: number): number | null {
  const raw = `${exam.date || ''} ${exam.time || ''}`.trim()
  const m = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (!m) return null
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

export function buildWidgetSnapshot(input: {
  table: CourseTable | null
  currentWeek: number
  exams: Exam[]
  chaoxingTodoCount: number
  dormElectricity: DormElectricityResult | null
  dormRoomLabel?: string
  nowMs?: number
}): WidgetSnapshot {
  const nowMs = input.nowMs ?? Date.now()
  const week = Math.max(1, Number(input.currentWeek || 1))
  const sessions = input.table ? sessionsForWeek(input.table, week) : []
  const courses: WidgetCourseSnapshot[] = sessions.map((s) => {
    const startP = Math.max(1, Number(s.start || 1))
    const endP = Math.max(startP, Number(s.end || startP))
    const t0 = periodTime(startP)[0]
    const t1 = periodTime(endP)[1]
    return {
      name: String(s.name || '').trim(),
      room: String(s.room || '').trim(),
      weekday: Math.max(1, Math.min(7, Number(s.day || 1))),
      startPeriod: startP,
      endPeriod: endP,
      timeText: t0 && t1 ? `${t0}-${t1}` : ''
    }
  }).filter((c) => Boolean(c.name))

  let nextExam: WidgetSnapshot['nextExam'] = null
  let bestDays = Number.POSITIVE_INFINITY
  for (const ex of input.exams || []) {
    const name = String(ex.name || '').trim()
    if (!name) continue
    const days = parseExamDaysLeft(ex, nowMs)
    if (days !== null && days >= 0 && days < bestDays) {
      bestDays = days
      nextExam = { name, daysLeft: days, dateText: String(ex.date || '').trim() }
    }
  }

  let dormBalance = ''
  if (
    input.dormElectricity?.status === 'ok' &&
    typeof input.dormElectricity.reading.remainingKwh === 'number' &&
    !Number.isNaN(input.dormElectricity.reading.remainingKwh)
  ) {
    dormBalance = `${input.dormElectricity.reading.remainingKwh.toFixed(1)} 度`
  }

  return {
    currentWeek: week,
    updatedAt: nowMs,
    courses,
    nextExam,
    chaoxingTodoCount: typeof input.chaoxingTodoCount === 'number' ? input.chaoxingTodoCount : -1,
    dormBalance,
    dormRoom: String(input.dormRoomLabel || '').trim()
  }
}

export async function syncCampusWidgetSnapshot(snapshot: WidgetSnapshot): Promise<boolean> {
  if (!isAndroidWidgetSupported()) return false
  try {
    return Boolean((await CampusWidget.syncSnapshot({ snapshot })).ok)
  } catch {
    return false
  }
}

export async function getCampusWidgetAppearance(): Promise<WidgetAppearance> {
  if (!isAndroidWidgetSupported()) {
    return { supported: false, pinSupported: false, style: 'glass', opacity: 86, showWeekend: false }
  }
  try {
    return await CampusWidget.getAppearance()
  } catch {
    return { supported: false, pinSupported: false, style: 'glass', opacity: 86, showWeekend: false }
  }
}

export async function setCampusWidgetAppearance(opts: {
  style: WidgetStyleMode
  opacity: number
  showWeekend: boolean
}): Promise<boolean> {
  if (!isAndroidWidgetSupported()) return false
  try {
    return Boolean((await CampusWidget.setAppearance(opts)).ok)
  } catch {
    return false
  }
}

export async function requestPinCampusWidget(kind: WidgetKind): Promise<{ requested: boolean; pinSupported: boolean }> {
  if (!isAndroidWidgetSupported()) return { requested: false, pinSupported: false }
  try {
    return await CampusWidget.requestPinWidget({ kind })
  } catch {
    return { requested: false, pinSupported: false }
  }
}
