/**
 * 适配层：把主进程抓到的真实数据（教务课表 / 考试 / 通知 / 充电桩 / 校园卡 / 学习通任务）
 * 映射成科小喵原型需要的视图模型。这里不做任何"补数据"——缺什么就让它空着，由界面显示暂无。
 */
import type {
  CardInfo,
  ChargerData,
  Course,
  CourseTable,
  Exam,
  GradeRecord,
  NoticeItem,
  PracticeScheduleItem,
  Slot,
  TaskData
} from './types'
import type {
  LitCalendarDay,
  LitExamRow,
  LitGradeRow,
  LitNoticeRow,
  LitPracticeRow,
  LitWeekCourseRow
} from './lit/types'

export type Cat = 'math' | 'mech' | 'elec' | 'polit' | 'sport' | 'lab'

/** 一节课的"一次上"（同一天、连续节次合并后的一条） */
export type Sess = {
  id: string
  no: string
  name: string
  teacher: string
  room: string
  cat: Cat
  day: number
  start: number
  end: number
  weeks: string
  conflictIds: string[]
  startTime?: string
  endTime?: string
  kind?: 'course' | 'lab'
  labCourse?: string
  labProject?: string
  labBatch?: string
  note?: string
}

export type ScheduleExtraItem = {
  id: string
  kind: 'lab' | 'practice'
  title: string
  courseName: string
  projectName: string
  teacher: string
  room: string
  weeks: string
  timeText: string
  batch: string
  note: string
  scheduled: boolean
  activeInWeek: boolean
}

export type TaskVM = {
  id: string
  key: string
  title: string
  course: string
  kind: 'work' | 'exam' | 'message'
  state: string
  sourceCompleted?: boolean
  dueAt: string | null
  bucket: 'today' | 'soon' | 'none'
  dueLabel: string
  overdue: boolean
  url: string
  activeTypeLabel: string
  sender?: string
  publishedAt?: string | null
}

export type DoneRec = TaskVM & { at: number }

function normalizeTaskPart(value: unknown): string {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}

/** Remove changing Chaoxing signatures so a refreshed assignment keeps its local completion mark. */
function stableTaskUrl(value: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    for (const key of [...url.searchParams.keys()]) {
      if (/^(enc|workenc|openc|token|sign|signature|timestamp|_t|random)$/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    return `${url.origin}${url.pathname}${url.search}`
  } catch {
    return value.split('#')[0]
  }
}

/** Stable identity used to reconcile local completion marks with refreshed task rows. */
export function taskIdentityKey(task: Pick<TaskVM, 'kind' | 'course' | 'title' | 'url'>): string {
  const course = normalizeTaskPart(task.course)
  const url = stableTaskUrl(task.url)
  const subject = url || normalizeTaskPart(task.title)
  return `${task.kind}|${course}|${subject}`
}

/**
 * 作息时间：洛阳理工学院标准作息表（第 1–8 节按校方真实钟点，第 9–12 节为晚间参考时段）。
 * - 第 1-2 节：08:00 - 09:40
 * - 第 3-4 节：10:00 - 11:40
 * - 第 5-6 节：14:30 - 16:10（5-7 连节：14:30 - 17:15）
 * - 第 7-8 节：16:30 - 18:10
 */
export type BellPeriod = {
  id: number
  name: string
  section: '上午' | '下午' | '晚上'
  start: string
  end: string
  isBreak?: boolean
}

export type BellTable = {
  key: 'summer' | 'winter'
  name: string
  season: string
  startDate: string
  endDate: string
  periods: BellPeriod[]
}

const period = (
  id: number,
  section: BellPeriod['section'],
  start: string,
  end: string
): BellPeriod => ({ id, name: `第${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][id - 1] || id}节`, section, start, end })

const LIT_PERIODS: BellPeriod[] = [
  period(1, '上午', '08:00', '08:45'),
  period(2, '上午', '08:55', '09:40'),
  { id: 0, name: '大课间', section: '上午', start: '09:40', end: '10:00', isBreak: true },
  period(3, '上午', '10:00', '10:45'),
  period(4, '上午', '10:55', '11:40'),
  period(5, '下午', '14:30', '15:15'),
  period(6, '下午', '15:25', '16:10'),
  period(7, '下午', '16:30', '17:15'),
  period(8, '下午', '17:25', '18:10'),
  period(9, '晚上', '19:00', '19:45'),
  period(10, '晚上', '19:55', '20:40'),
  period(11, '晚上', '20:50', '21:35'),
  period(12, '晚上', '21:45', '22:30')
]

export const BELL_TABLES: Record<'summer' | 'winter', BellTable> = {
  summer: {
    key: 'summer',
    name: '洛阳理工作息',
    season: '全年',
    startDate: '01-01',
    endDate: '12-31',
    periods: LIT_PERIODS
  },
  winter: {
    key: 'winter',
    name: '洛阳理工作息',
    season: '全年',
    startDate: '01-01',
    endDate: '12-31',
    periods: LIT_PERIODS
  }
}

const md = (d: Date) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 今天该用哪一套：05-01 ~ 09-30 用夏季（第一套），其余用冬季（第二套） */
export function bellTable(date: Date = new Date()): BellTable {
  const t = md(date)
  return t >= '05-01' && t <= '09-30' ? BELL_TABLES.summer : BELL_TABLES.winter
}

/** 作息表名字，给页面注明用：「第二套 · 冬季 10/1–4/30」 */
export function bellTableLabel(date: Date = new Date()): string {
  const t = bellTable(date)
  return `${t.name} · ${t.season} ${t.startDate.replace('-', '/')}–${t.endDate.replace('-', '/')}`
}

/** 第 p 节的起止钟点（p 从 1 开始；找不到就退回第一节） */
export function periodTime(p: number, date: Date = new Date()): [string, string] {
  const list = bellTable(date).periods.filter((x) => !x.isBreak)
  const slot = list[Math.max(0, Math.min(list.length - 1, Math.round(p) - 1))]
  return slot ? [slot.start, slot.end] : ['--:--', '--:--']
}

/** 第 p 节属于上午/下午/晚上 */
export function periodSection(p: number, date: Date = new Date()): string {
  const list = bellTable(date).periods.filter((x) => !x.isBreak)
  const slot = list[Math.max(0, Math.min(list.length - 1, Math.round(p) - 1))]
  return slot ? slot.section : ''
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
export const weekdayName = (d: number) => `周${WEEKDAYS[Math.max(0, Math.min(6, d - 1))]}`

export type WeekAnchor = { week: number; monday: string }

/** 本地时区下某天所在周的周一日期 YYYY-MM-DD */
export function localMondayString(date: Date = new Date()): string {
  const x = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const wd = x.getDay() === 0 ? 7 : x.getDay()
  x.setDate(x.getDate() - (wd - 1))
  return [x.getFullYear(), x.getMonth() + 1, x.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

/**
 * 从教务会话生成周次锚点：必须使用 status.checkedAt 所在周的周一（绝不用当前时间），
 * 防止跨周加载上周缓存的 currentWeek 时把旧周次错误绑定到新一周的周一。
 */
export function anchorFromSession(
  status: { currentWeek?: number | null; checkedAt?: string; verified?: boolean } | null | undefined
): WeekAnchor | null {
  if (!status || status.verified === false) return null
  const cw = Number(status.currentWeek)
  if (!Number.isInteger(cw) || cw < 1 || cw > 25) return null
  if (!status.checkedAt) return null
  const checkedDate = new Date(status.checkedAt)
  if (!Number.isFinite(checkedDate.getTime())) return null
  return { week: cw, monday: localMondayString(checkedDate) }
}

/** 按锚点与当前本地日期推算真实教学周（跨周一零点自动推进） */
export function computeCurrentWeek(anchor: WeekAnchor, now: Date = new Date()): number {
  const currentMonday = new Date(`${localMondayString(now)}T00:00:00`)
  const anchorMonday = new Date(`${anchor.monday}T00:00:00`)
  if (!Number.isFinite(anchorMonday.getTime())) return Math.max(1, Math.min(20, anchor.week || 1))
  const weeksFromAnchor = Math.round((currentMonday.getTime() - anchorMonday.getTime()) / 604_800_000)
  return Math.max(1, Math.min(20, anchor.week + weeksFromAnchor))
}

function parseWeekParts(weeks: string): Array<{ from: number; to: number; parity: 'all' | 'odd' | 'even' }> {
  const normalized = String(weeks || '').normalize('NFKC').trim()
  if (!normalized) return []
  const out: Array<{ from: number; to: number; parity: 'all' | 'odd' | 'even' }> = []
  for (const rawPart of normalized.split(/[,，、;；]+/)) {
    const part = rawPart.trim()
    if (!part) continue
    const odd = /单/.test(part)
    const even = /双/.test(part)
    const parity: 'all' | 'odd' | 'even' = odd && !even ? 'odd' : even && !odd ? 'even' : 'all'
    const cleaned = part
      .replace(/[第周单双[\]()（）【】]/g, ' ')
      .replace(/[~～—–至]/g, '-')
      .replace(/\s*-\s*/g, '-')
      .trim()
    if (!cleaned) continue
    for (const token of cleaned.split(/\s+/)) {
      if (!token) continue
      const m = token.match(/^(\d+)-(\d+)$/)
      if (m) {
        const from = Number(m[1])
        const to = Number(m[2])
        if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 30) {
          out.push({ from, to, parity })
        }
        continue
      }
      if (/^\d+$/.test(token)) {
        const n = Number(token)
        if (Number.isFinite(n) && n > 0 && n <= 30) out.push({ from: n, to: n, parity })
      }
    }
  }
  return out
}

export function weeksInclude(weeks: string, w: number): boolean {
  const raw = String(weeks || '').trim()
  if (!raw) return true
  if (/全周|每周/.test(raw)) return true
  const parts = parseWeekParts(raw)
  if (!parts.length) return false
  for (const part of parts) {
    if (w < part.from || w > part.to) continue
    if (part.parity === 'odd' && w % 2 === 0) continue
    if (part.parity === 'even' && w % 2 === 1) continue
    return true
  }
  return false
}

/** 从 "6-18" / "[2-6],[8-13]" / "第13周" / "1-15(单)" 里取最小与最大周，仅用于详情里展示起止 */
export function weekRange(weeks: string): [number, number] | null {
  let min = Infinity
  let max = -Infinity
  for (const part of parseWeekParts(weeks)) {
    min = Math.min(min, part.from)
    max = Math.max(max, part.to)
  }
  return Number.isFinite(min) ? [min, max] : null
}

/** 课程分类色：按课名关键词归类，归不进去的按教务的 category 兜底 */
export function categoryOf(c: Course): Cat {
  const n = c.name || ''
  if (/体育|足球|篮球|排球|乒乓|羽毛|网球|游泳|田径/.test(n)) return 'sport'
  if (/电工|电子|电路|编程|程序设计|C语言|计算机|软件|算法|人工智能/.test(n)) return 'elec'
  if (/力学|图学|制图|机械|材料|工程|测量|公差/.test(n)) return 'mech'
  if (/马克思|毛泽东|思想|政治|形势|政策|历史|哲学|法治/.test(n)) return 'polit'
  if (/数学|代数|高数|英语|物理|化学|概率|统计|分析/.test(n)) return 'math'
  const cat = c.category || ''
  if (/体育/.test(cat)) return 'sport'
  if (/思政|思想/.test(cat)) return 'polit'
  if (/基础|自然/.test(cat)) return 'math'
  return 'math'
}

function runs(periods: number[]): Array<[number, number]> {
  const ps = Array.from(new Set(periods.filter((p) => Number.isFinite(p)))).sort((a, b) => a - b)
  const out: Array<[number, number]> = []
  let start = ps[0]
  let prev = ps[0]
  for (let i = 1; i <= ps.length; i++) {
    const p = ps[i]
    if (p === prev + 1) {
      prev = p
      continue
    }
    if (start !== undefined) out.push([start, prev])
    start = p
    prev = p
  }
  return out
}

function pickRowField(row: Record<string, string>, patterns: RegExp[]): string {
  const entries = Object.entries(row || {})
  for (const re of patterns) {
    for (const [k, v] of entries) {
      const val = String(v || '').trim()
      if (val && re.test(k.trim())) return val
    }
  }
  return ''
}

function parseWeekdayToken(raw: string): number {
  const s = String(raw || '').normalize('NFKC').trim()
  if (!s) return 0
  const m = s.match(/(?:星期|周|礼拜)?([一二三四五六日天1-7])/)
  if (!m) return 0
  const ch = m[1]
  if (/^[1-7]$/.test(ch)) return Number(ch)
  if (ch === '天') return 7
  const idx = '一二三四五六日'.indexOf(ch)
  return idx >= 0 ? idx + 1 : 0
}

function parsePeriodNumbers(raw: string): number[] {
  const cleaned = String(raw || '')
    .normalize('NFKC')
    .replace(/[第节[\]()（）【】]/g, ' ')
    .replace(/[~～—–至]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .trim()
  if (!cleaned) return []
  const out: number[] = []
  for (const part of cleaned.split(/[,，、\s]+/)) {
    if (!part) continue
    const m = part.match(/^(\d+)-(\d+)$/)
    if (m) {
      const from = Number(m[1])
      const to = Number(m[2])
      if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 20) {
        for (let i = from; i <= to; i++) out.push(i)
      }
      continue
    }
    if (/^\d+$/.test(part)) {
      const n = Number(part)
      if (Number.isFinite(n) && n > 0 && n <= 20) out.push(n)
    }
  }
  return out
}

function extractInlineWeeks(raw: string): string {
  const s = String(raw || '').normalize('NFKC')
  const patterns = [
    /(?:第\s*)?(?:[单双]\s*)?\d+(?:\s*[-~～—–至,，、]\s*\d+)*\s*周(?:\s*[(\[（【]?[单双][)\]）】]?)?/,
    /(?:第\s*)?\d+(?:\s*[-~～—–至,，、]\s*\d+)*\s*[(\[（【][单双][)\]）】]/,
    /[单双]周?\s*\d+(?:\s*[-~～—–至,，、]\s*\d+)*/
  ]
  for (const re of patterns) {
    const m = s.match(re)
    if (m) return m[0].trim()
  }
  return ''
}

type ParsedExtraSlot = { weeks: string; weekday: number; periods: number[]; room: string }

function parseExtraRowSlots(row: Record<string, string>): ParsedExtraSlot[] {
  const weeksField = pickRowField(row, [/^周次$/, /^实验周次$/, /^上课周次$/, /周次/, /起止周/])
  const weekdayField = pickRowField(row, [/^星期$/, /^上课星期$/, /^实验星期$/, /星期/])
  const periodField = pickRowField(row, [/^节次$/, /^实验节次$/, /^上课节次$/, /节次/])
  const timeField = pickRowField(row, [/^实验时间$/, /^上课时间$/, /^排课时间$/, /^时间$/, /时间|安排/])
  const roomField = pickRowField(row, [/^实验地点$/, /^实验室$/, /^上课地点$/, /^地点$/, /^教室$/, /地点|实验室|教室/])

  const slots: ParsedExtraSlot[] = []
  const seen = new Set<string>()
  const pushSlot = (weeks: string, weekday: number, periods: number[], room: string) => {
    if (!weekday || !periods.length) return
    const key = `${weeks}|${weekday}|${periods.join(',')}|${room}`
    if (seen.has(key)) return
    seen.add(key)
    slots.push({ weeks, weekday, periods, room })
  }

  // 1) Separate weekday + period columns
  if (weekdayField && periodField) {
    const wd = parseWeekdayToken(weekdayField)
    const ps = parsePeriodNumbers(periodField)
    if (wd && ps.length) {
      pushSlot(weeksField || extractInlineWeeks(timeField), wd, ps, roomField)
    }
  }

  // 2) Combined time text (in timeField or any column value as fallback)
  const candidates = timeField ? [timeField] : Object.values(row || {}).map((v) => String(v || '').trim()).filter(Boolean)
  for (const text of candidates) {
    for (const seg of text.split(/[;；\n]+/)) {
      const part = seg.trim()
      if (!part) continue
      const segWeeks = extractInlineWeeks(part) || weeksField
      const patterns = [
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*[\[【(（]\s*([^\]】)）]+?)\s*节?\s*[\]】)）]/g,
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*(?:第\s*)?(\d+(?:\s*[-~～—–至,，、]\s*\d+)*)\s*节/g,
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]+(\d+(?:\s*[-~～—–至,，、]\s*\d+)+)(?!\s*周)/g
      ]
      let matched = false
      for (const re of patterns) {
        let m: RegExpExecArray | null
        while ((m = re.exec(part)) !== null) {
          const wd = parseWeekdayToken(m[1])
          const ps = parsePeriodNumbers(m[2])
          if (wd && ps.length) {
            pushSlot(segWeeks, wd, ps, roomField)
            matched = true
          }
        }
        if (matched) break
      }
    }
  }

  return slots
}

function normalizeExtraRow(row: Record<string, string>, kind: 'lab' | 'practice', index: number) {
  const rawCourse = pickRowField(row, [/^课程名称$/, /^实验课程$/, /^所属课程$/, /课程名/]).replace(/^\[[^\]]+\]/, '').trim()
  const projectName = pickRowField(row, [/^实验项目$/, /^实验名称$/, /^项目名称$/, /项目/])
  const teacher = pickRowField(row, [/^指导教师$/, /^实验教师$/, /^任课教师$/, /教师/])
  const room = pickRowField(row, [/^实验地点$/, /^实验室$/, /^上课地点$/, /^地点$/, /^教室$/, /地点|实验室|教室/])
  const weeks = pickRowField(row, [/^周次$/, /^实验周次$/, /^起止周$/, /周次|起止周/])
  const timeText = pickRowField(row, [/^实验时间$/, /^上课时间$/, /^排课时间$/, /^时间$/, /时间|安排/])
  const weekdayText = pickRowField(row, [/^星期$/, /星期/])
  const periodText = pickRowField(row, [/^节次$/, /节次/])
  const batch = pickRowField(row, [/^批号$/, /^实验批次$/, /^批次$/, /^组号$/, /批|组/])
  const note = pickRowField(row, [/^备注$/, /^说明$/, /备注|说明/])
  const no = pickRowField(row, [/^课程序号$/, /^课程代码$/, /^序号$/]) || `${kind}-${index + 1}`

  const title =
    projectName && rawCourse && !projectName.includes(rawCourse)
      ? `${rawCourse} · ${projectName}`
      : projectName || rawCourse || (kind === 'lab' ? '实验课' : '实践课')
  const combinedTime = timeText || [weeks, weekdayText, periodText].filter(Boolean).join(' ')
  const slots = parseExtraRowSlots(row)
  const effectiveWeeks = weeks || extractInlineWeeks(combinedTime)

  return {
    id: `${kind}|${index}|${no}`,
    no,
    kind,
    title,
    courseName: rawCourse,
    projectName,
    teacher,
    room,
    weeks: effectiveWeeks,
    timeText: combinedTime,
    batch,
    note,
    slots
  }
}

/** 实验课与实践安排清单（含已排入课表的实验与无固定节次的集中实践） */
export function scheduleExtras(table: CourseTable | null, week: number): ScheduleExtraItem[] {
  const out: ScheduleExtraItem[] = []
  const pushRows = (rows: Array<Record<string, string>> | undefined, kind: 'lab' | 'practice') => {
    ;(rows || []).forEach((row, index) => {
      const item = normalizeExtraRow(row, kind, index)
      if (!item.title && !item.room && !item.timeText) return
      const activeInWeek = item.slots.length
        ? item.slots.some((slot) => weeksInclude(slot.weeks, week))
        : item.weeks
          ? weeksInclude(item.weeks, week)
          : true
      out.push({
        id: item.id,
        kind,
        title: item.title,
        courseName: item.courseName,
        projectName: item.projectName,
        teacher: item.teacher,
        room: item.room,
        weeks: item.weeks,
        timeText: item.timeText,
        batch: item.batch,
        note: item.note,
        scheduled: item.slots.length > 0,
        activeInWeek
      })
    })
  }
  pushRows(table?.labs, 'lab')
  pushRows(table?.practice, 'practice')
  return out
}

/** 某一周的课程安排（含理论课 + 有明确节次的实验/实践课，连续节次已合并），并标注同一时段的重叠冲突 */
export function sessionsForWeek(table: CourseTable | null, week: number): Sess[] {
  const list: Sess[] = []
  for (const c of table?.courses || []) {
    for (const slot of c.slots || []) {
      if (!slot.weekday || !weeksInclude(slot.weeks, week)) continue
      for (const [start, end] of runs(slot.periods || [])) {
        list.push({
          id: `${c.no}|${slot.weekday}|${start}`,
          no: c.no,
          name: c.name,
          teacher: c.teacher || '',
          room: slot.roomByWeek?.[week] || slot.room || '',
          cat: categoryOf(c),
          day: slot.weekday,
          start,
          end,
          weeks: slot.weeks || c.weeks || '',
          conflictIds: [],
          startTime: slot.startTime,
          endTime: slot.endTime,
          kind: 'course'
        })
      }
    }
  }
  const appendExtraSessions = (rows: Array<Record<string, string>> | undefined, kind: 'lab' | 'practice') => {
    ;(rows || []).forEach((row, index) => {
      const item = normalizeExtraRow(row, kind, index)
      for (const slot of item.slots) {
        if (!slot.weekday || !weeksInclude(slot.weeks, week)) continue
        for (const [start, end] of runs(slot.periods)) {
          const id = `${kind}|${index}|${slot.weekday}|${start}`
          if (list.some((existing) => existing.id === id)) continue
          list.push({
            id,
            no: item.no,
            name: item.title,
            teacher: item.teacher,
            room: slot.room || item.room,
            cat: 'lab',
            day: slot.weekday,
            start,
            end,
            weeks: slot.weeks || item.weeks,
            conflictIds: [],
            kind: 'lab',
            labCourse: item.courseName,
            labProject: item.projectName,
            labBatch: item.batch,
            note: item.note
          })
        }
      }
    })
  }
  appendExtraSessions(table?.labs, 'lab')
  appendExtraSessions(table?.practice, 'practice')

  // 同一时段重叠 → 互相记冲突（同一门课的不同 slot 不算）
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]
      const b = list[j]
      if (a.day !== b.day || a.name === b.name) continue
      if (a.start <= b.end && b.start <= a.end) {
        a.conflictIds.push(b.id)
        b.conflictIds.push(a.id)
      }
    }
  }
  return list.sort((a, b) => a.day - b.day || a.start - b.start)
}

/** 本周概览：真正上几门课、几组冲突（同一组重叠只算一次） */
export function weekSummary(sessions: Sess[]) {
  const names = new Set(sessions.map((s) => s.name))
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const groups = new Set<string>()
  for (const s of sessions) {
    for (const cid of s.conflictIds) {
      const o = byId.get(cid)
      if (!o) continue
      const day = s.day
      const from = Math.min(s.start, o.start)
      const to = Math.max(s.end, o.end)
      groups.add(`${day}|${from}|${to}`)
    }
  }
  return { courses: names.size, conflicts: groups.size }
}

/** 冲突分组：把互相重叠的课并成一组，供「课程冲突」弹窗使用 */
export type ConflictGroup = { day: number; start: number; end: number; items: Sess[] }

export function conflictGroups(sessions: Sess[]): ConflictGroup[] {
  const out: ConflictGroup[] = []
  for (const s of sessions) {
    if (!s.conflictIds.length) continue
    const g = out.find((x) => x.day === s.day && s.start <= x.end && x.start <= s.end)
    if (g) {
      if (!g.items.some((it) => it.id === s.id)) g.items.push(s)
      g.start = Math.min(g.start, s.start)
      g.end = Math.max(g.end, s.end)
    } else {
      out.push({ day: s.day, start: s.start, end: s.end, items: [s] })
    }
  }
  return out.filter((g) => g.items.length > 1).sort((a, b) => a.day - b.day || a.start - b.start)
}

export function tasksFrom(_data: TaskData | null): TaskVM[] {
  return []
}

export function examsSorted(exams: Exam[]): Exam[] {
  return [...exams].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

export function daysUntil(ex: Exam, from = Date.now()): number | null {
  if (!ex.date) return null
  const time = (ex.time || '08:00').slice(0, 5)
  const t = new Date(`${ex.date}T${time}:00`).getTime()
  if (!Number.isFinite(t)) return null
  return Math.ceil((t - from) / 86400000)
}

export function openAtLabel(ex: Exam): string {
  const d = ex.date || ''
  const md = d.match(/^\d{4}-(\d{2})-(\d{2})$/)
  return md ? `${Number(md[1])}月${Number(md[2])}日` : d
}

export function chargerView(c: ChargerData | null) {
  if (!c) return null
  const free = c.totals?.free ?? 0
  const total = c.totals?.total ?? 0
  const charging = (c.rows || []).reduce((acc, r) => acc + (Number(r.charging) || 0), 0)
  return {
    free,
    total,
    charging,
    points: c.totals?.points ?? (c.rows?.length || 0),
    devices: c.totals?.devices ?? 0,
    ageSec: c.ageSec ?? null,
    providers: c.providers ?? [],
    rows: (c.rows || []).map((r) => ({
      name: r.display || r.area,
      key: r.key || '',
      provider: r.provider || '',
      providerName: r.providerName || '',
      areaId: r.areaId || '',
      // 详情接口按后端原名查询；卡片标题用 name（短名）
      stationName: r.stationName || r.raw || r.display || r.area,
      zoneLabel: r.zoneLabel,
      stationIds: r.stationIds || [],
      free: r.free,
      total: r.total,
      charging: r.charging,
      devices: r.deviceCount,
      distance: r.distanceMeters ?? r.distance ?? null,
      maxElapsedMinutes: r.maxElapsedMinutes ?? null,
      full: Boolean(r.full),
      connectors: r.connectors || [],
      jump: r.jump ?? null,
      lat: r.lat ?? null,
      lng: r.lng ?? null,
      percent: r.total ? Math.round((r.free / r.total) * 100) : 0
    })),
    at: c.fetchedAt,
    stale: !!c.stale,
    localCache: !!c.localCache,
    error: c.error
  }
}

export function cardView(c: CardInfo | null) {
  if (!c) return null
  return {
    balance: c.balance,
    at: c.fetchedAt,
    stale: !!c.stale,
    context: c.context,
    authRequired: !!c.authRequired,
    nctWaterUrl: c.nctWaterUrl,
    waterServiceUrl: c.waterServiceUrl
  }
}

export function noticeKey(n: NoticeItem) {
  return `${n.source}:${n.id}`
}

export function noticeDate(n: NoticeItem) {
  const m = String(n.date || '').match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${Number(m[2])}月${Number(m[3])}日`
  return n.date || ''
}

/* ============================================================================
 * 洛阳理工学院（乘方教务 https://lljw.lit.edu.cn）数据 1:1 映射适配器
 * ============================================================================ */

const DAY_MS = 86_400_000

function parseIsoDateUtc(raw: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(raw || '').trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return null
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return Date.UTC(y, mo - 1, d)
}

function formatUtcDate(ms: number): string {
  const dt = new Date(ms)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string | null {
  const base = parseIsoDateUtc(isoDate)
  if (base === null) return null
  return formatUtcDate(base + deltaDays * DAY_MS)
}

function localTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 从 /new/curMonthXnxq 的任意有效教学日反推第 1 周周一日期：
 * firstMonday = rq - ((zc - 1) * 7 + (xqxh - 1)) 天，无需硬编码开学日期。
 */
export function litFirstMonday(
  days: LitCalendarDay[]
): { xnxqdm: string; firstMonday: string; sampleDate: string } | null {
  for (const day of days || []) {
    const xnxqdm = String(day?.xnxqdm || '').trim()
    const rq = String(day?.rq || '').trim()
    const zc = Number(day?.zc)
    const xqxh = Number(day?.xqxh)
    if (!xnxqdm || !Number.isInteger(zc) || zc < 1 || zc > 30) continue
    if (!Number.isInteger(xqxh) || xqxh < 1 || xqxh > 7) continue
    const offset = (zc - 1) * 7 + (xqxh - 1)
    const monday = addDaysToIsoDate(rq, -offset)
    if (monday) {
      return { xnxqdm, firstMonday: monday, sampleDate: rq }
    }
  }
  return null
}

/** 按第一周周一日期推算指定日期所在教学周（1 起；超出 [1, 30] 返回 null） */
export function litWeekOfDate(firstMonday: string, dateOrIso: Date | string = new Date()): number | null {
  const startMs = parseIsoDateUtc(firstMonday)
  const targetIso = typeof dateOrIso === 'string' ? dateOrIso : localTodayIso(dateOrIso)
  const targetMs = parseIsoDateUtc(targetIso)
  if (startMs === null || targetMs === null) return null
  const diffDays = Math.floor((targetMs - startMs) / DAY_MS)
  const week = Math.floor(diffDays / 7) + 1
  if (week < 1 || week > 30) return null
  return week
}

/** 由第一周周一构造 getCalendarWeekDatas 所需的全学期时间范围（YYYY-MM-DD HH:mm:ss） */
export function litSemesterDateRange(firstMonday: string, totalWeeks = 25): { d1: string; d2: string } {
  const end = addDaysToIsoDate(firstMonday, Math.max(1, totalWeeks) * 7 - 1) || firstMonday
  return {
    d1: `${firstMonday} 00:00:00`,
    d2: `${end} 23:59:59`
  }
}

/** 将学年学期代码（如 "202601"）格式化为可读学期名称 */
export function litFormatTermName(xnxqdm: string): string {
  const m = /^(\d{4})(\d{2})$/.exec(String(xnxqdm || '').trim())
  if (!m) return String(xnxqdm || '').trim()
  const year = Number(m[1])
  const term = Number(m[2])
  return `${year}-${year + 1}学年 第${term}学期`
}

/** 解析逗号分隔且可能乱序的周次字符串（如 "3,1,5,7"）为升序去重数字数组 */
export function parseLitWeeks(zc: string | number | undefined | null): number[] {
  const raw = String(zc ?? '').trim()
  if (!raw) return []
  const nums = new Set<number>()
  for (const part of raw.split(/[,，、;\s]+/)) {
    const token = part.trim()
    if (!token) continue
    const rangeMatch = /^(\d+)[-~～](\d+)$/.exec(token)
    if (rangeMatch) {
      const from = Number(rangeMatch[1])
      const to = Number(rangeMatch[2])
      if (Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= 30) {
        for (let w = from; w <= to; w++) nums.add(w)
      }
      continue
    }
    const n = Number(token)
    if (Number.isInteger(n) && n >= 1 && n <= 30) nums.add(n)
  }
  return Array.from(nums).sort((a, b) => a - b)
}

/** 将升序周次数组折叠为紧凑区间串（如 [1,2,3,5,7] -> "1-3,5,7"） */
export function formatLitWeeks(weeks: number[]): string {
  const sorted = Array.from(new Set(weeks.filter((w) => Number.isInteger(w) && w >= 1 && w <= 30))).sort((a, b) => a - b)
  if (!sorted.length) return ''
  const parts: string[] = []
  let start = sorted[0]
  let prev = sorted[0]
  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i]
    if (cur === prev + 1) {
      prev = cur
      continue
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`)
    start = cur
    prev = cur
  }
  return parts.join(',')
}

/**
 * 解析逐周教室明细 jxcdmc2（如 "XC110-7,XB109-11" 或 "教A-101-7" 或 "XC110-1~8"）
 * 返回 { [week]: room } 映射表。
 */
export function parseLitRoomByWeek(jxcdmc2: string | undefined | null): Record<number, string> {
  const raw = String(jxcdmc2 || '').trim()
  if (!raw) return {}
  const map: Record<number, string> = {}
  for (const entry of raw.split(/[,，;；]+/)) {
    const token = entry.trim()
    if (!token) continue
    // 形式 1：教室-起始周~结束周，如 "XC110-1~8"
    const rangeMatch = /^(.+?)-(\d+)[~～](\d+)$/.exec(token)
    if (rangeMatch) {
      const room = rangeMatch[1].trim()
      const from = Number(rangeMatch[2])
      const to = Number(rangeMatch[3])
      if (room && Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= 30) {
        for (let w = from; w <= to; w++) map[w] = room
        continue
      }
    }
    // 形式 2：教室-单周，如 "XC110-7"、"教A-101-12"（取最后一个 -数字）
    const singleMatch = /^(.+)-(\d+)$/.exec(token)
    if (singleMatch) {
      const room = singleMatch[1].trim()
      const week = Number(singleMatch[2])
      if (room && Number.isInteger(week) && week >= 1 && week <= 30) {
        map[week] = room
      }
    }
  }
  return map
}

/** 从 qssj / jssj 中截取 HH:mm（兼容 "08:00"、"08:00:00"、"2026-12-21 08:00:00"） */
export function extractLitTimeHm(raw: string | undefined | null): string | undefined {
  const s = String(raw || '').trim()
  if (!s) return undefined
  const m = /(\d{1,2}):(\d{2})/.exec(s)
  if (!m) return undefined
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

function parseLitPeriodRange(ps: string | number | undefined, pe: string | number | undefined): number[] {
  const start = parseInt(String(ps ?? '').trim(), 10)
  const endRaw = parseInt(String(pe ?? '').trim(), 10)
  if (!Number.isInteger(start) || start < 1 || start > 20) return []
  const end = Number.isInteger(endRaw) && endRaw >= start && endRaw <= 20 ? endRaw : start
  const out: number[] = []
  for (let p = start; p <= end; p++) out.push(p)
  return out
}

/**
 * 将乘方教务个人周课表（getCalendarWeekDatas）映射为原项目 Course[]。
 * 严格遵循乘方数据契约：
 * - 星期仅使用 xq（1=周一 ~ 7=周日），严禁读取 qsxq
 * - zc 乱序周次转数字并排序去重
 * - jxcdmc2 逐周教室按教室拆分 Slot，确保同一课程不同周次换教室能准确展示
 * - bapjxcd === "1" 且无教室时展示为 "未安排场地"
 * - 节次取 ps/pe，起止时间截取 qssj/jssj 的 HH:mm
 */
export function litWeekRowsToCourses(rows: LitWeekCourseRow[]): Course[] {
  const byCourse = new Map<string, { course: Course; allWeeks: Set<number>; slotKeys: Set<string> }>()
  let seq = 0

  for (const row of rows || []) {
    if (!row) continue
    // 严格只读 xq（1=周一 ~ 7=周日），绝不碰 qsxq
    const weekday = Number(row.xq)
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) continue

    const periods = parseLitPeriodRange(row.ps, row.pe)
    if (!periods.length) continue

    const roomByWeek = parseLitRoomByWeek(row.jxcdmc2)
    let weeks = parseLitWeeks(row.zc)
    if (!weeks.length) {
      weeks = Object.keys(roomByWeek).map(Number).sort((a, b) => a - b)
    }
    if (!weeks.length) continue

    const name = String(row.kcmc || '').trim() || '未命名课程'
    const code = String(row.kcdm || row.kcbh || row.kcrwdm || '').trim()
    const teacher = String(row.teaxms || row.jsmc || row.xm || '').trim()
    const defaultRoomRaw = String(row.jxcdmc || row.jxcdmcs || '').trim()
    const noRoomScheduled = String(row.bapjxcd ?? '').trim() === '1'
    const fallbackRoom = defaultRoomRaw || (noRoomScheduled ? '未安排场地' : '')
    const startTime = extractLitTimeHm(row.qssj)
    const endTime = extractLitTimeHm(row.jssj)

    const courseKey = `${code || name}|${teacher}`
    let entry = byCourse.get(courseKey)
    if (!entry) {
      seq += 1
      entry = {
        course: {
          no: code || `lit-${seq}`,
          code: code || `LIT-${seq}`,
          name,
          teacher,
          credits: String(row.xf ?? '').trim(),
          hours: String(row.zxs ?? '').trim(),
          weeks: '',
          attendees: String(row.jxbmc || row.bjmc || '').trim(),
          category: String(row.kcdlmc || row.kclbmc || '').trim(),
          examType: String(row.khfsmc || '').trim(),
          slots: []
        },
        allWeeks: new Set<number>(),
        slotKeys: new Set<string>()
      }
      byCourse.set(courseKey, entry)
    }

    for (const w of weeks) entry.allWeeks.add(w)

    // 按每周波动教室归组，拆成独立 Slot，保证 sessionsForWeek 按周显示对应教室
    const weeksByRoom = new Map<string, number[]>()
    for (const w of weeks) {
      const resolvedRoom = roomByWeek[w] || fallbackRoom
      const bucket = weeksByRoom.get(resolvedRoom)
      if (bucket) bucket.push(w)
      else weeksByRoom.set(resolvedRoom, [w])
    }

    for (const [room, groupWeeks] of weeksByRoom.entries()) {
      const weeksStr = formatLitWeeks(groupWeeks)
      const slotKey = `${weekday}|${periods.join(',')}|${weeksStr}|${room}`
      if (entry.slotKeys.has(slotKey)) continue
      entry.slotKeys.add(slotKey)

      const slotRoomMap: Record<number, string> = {}
      for (const w of groupWeeks) {
        if (room) slotRoomMap[w] = room
      }

      const slot: Slot = {
        weeks: weeksStr,
        weekday,
        periods,
        room,
        ...(startTime ? { startTime } : {}),
        ...(endTime ? { endTime } : {}),
        ...(Object.keys(slotRoomMap).length ? { roomByWeek: slotRoomMap } : {})
      }
      entry.course.slots.push(slot)
    }
  }

  return Array.from(byCourse.values()).map(({ course, allWeeks }) => {
    course.weeks = formatLitWeeks(Array.from(allWeeks))
    return course
  })
}

/**
 * 解析整周/实践环节课表（zthbDatas）：
 * 根据 xslxmc 区分 "周"（qsrq/jsrq 为周次）和 "天"（qsrq/jsrq 为 YYYY-MM-DD 日期）。
 */
export function litPracticeToItems(
  rows: LitPracticeRow[],
  firstMonday?: string | null
): PracticeScheduleItem[] {
  const out: PracticeScheduleItem[] = []
  ;(rows || []).forEach((row, index) => {
    if (!row) return
    const courseName = String(row.kcmc || '').trim()
    const courseCode = String(row.kcdm || row.kcbh || row.kcrwdm || '').trim()
    const teacher = String(row.teaxms || row.zdjs || row.jsmc || '').trim()
    const room = String(row.jxcdmc || row.dd || '').trim()
    const note = String(row.bz || row.sm || '').trim()
    const unitLabel = String(row.xslxmc || '').trim() || '周'
    const startValue = String(row.qsrq ?? '').trim()
    const endValue = String(row.jsrq ?? '').trim() || startValue

    const isDayUnit =
      unitLabel.includes('天') ||
      (/^\d{4}-\d{1,2}-\d{1,2}/.test(startValue) && !unitLabel.includes('周'))

    let weeks: number[] = []
    let weeksText = ''
    let timeText = ''

    if (isDayUnit) {
      const startDate = startValue.slice(0, 10)
      const endDate = endValue.slice(0, 10)
      if (firstMonday && startDate) {
        const w1 = litWeekOfDate(firstMonday, startDate)
        const w2 = endDate ? litWeekOfDate(firstMonday, endDate) : w1
        if (w1 !== null) {
          const from = w2 !== null ? Math.min(w1, w2) : w1
          const to = w2 !== null ? Math.max(w1, w2) : w1
          for (let w = from; w <= to; w++) weeks.push(w)
          weeksText = formatLitWeeks(weeks)
        }
      }
      const dateRange = startDate && endDate && startDate !== endDate
        ? `${startDate} 至 ${endDate}`
        : startDate || endDate
      timeText = dateRange
        ? (weeksText ? `${dateRange}（第${weeksText}周）` : dateRange)
        : ''
    } else {
      const w1 = parseInt(startValue, 10)
      const w2 = parseInt(endValue, 10)
      if (Number.isInteger(w1) && w1 >= 1 && w1 <= 30) {
        const to = Number.isInteger(w2) && w2 >= w1 && w2 <= 30 ? w2 : w1
        for (let w = w1; w <= to; w++) weeks.push(w)
        weeksText = formatLitWeeks(weeks)
        timeText = w1 === to ? `第${w1}周（整周）` : `第${w1}-${to}周（整周）`
      } else if (startValue) {
        weeks = parseLitWeeks(startValue)
        weeksText = formatLitWeeks(weeks)
        timeText = weeksText ? `第${weeksText}周` : startValue
      }
    }

    if (!courseName && !timeText && !room) return

    out.push({
      id: `${courseCode || 'practice'}-${index + 1}`,
      termCode: String(row.xnxqdm || '').trim(),
      courseCode,
      courseName: courseName || '实践环节',
      teacher,
      room,
      unitType: isDayUnit ? 'day' : 'week',
      unitLabel,
      startValue,
      endValue,
      weeks,
      weeksText,
      timeText,
      note
    })
  })
  return out
}

/**
 * 将整周/实践环节映射为 CourseTable.practice 行（供现有 scheduleExtras 与课表页直接附带展示）。
 */
export function litPracticeToTableRows(
  rows: LitPracticeRow[],
  firstMonday?: string | null
): Array<Record<string, string>> {
  return litPracticeToItems(rows, firstMonday).map((item) => {
    const rec: Record<string, string> = {
      课程序号: item.courseCode || item.id,
      课程名称: item.courseName,
      周次: item.weeksText,
      时间: item.timeText
    }
    if (item.teacher) rec['指导教师'] = item.teacher
    if (item.room) rec['地点'] = item.room
    if (item.note) rec['备注'] = item.note
    return rec
  })
}

/** 将洛阳理工乘方教务课表 + 实践课一步映射为原项目 CourseTable */
export function litToCourseTable(input: {
  xnxqdm: string
  weekRows: LitWeekCourseRow[]
  practiceRows?: LitPracticeRow[]
  firstMonday?: string | null
  fetchedAt?: string
}): CourseTable {
  return {
    fetchedAt: input.fetchedAt || new Date().toISOString(),
    term: litFormatTermName(input.xnxqdm),
    courses: litWeekRowsToCourses(input.weekRows),
    labs: [],
    practice: litPracticeToTableRows(input.practiceRows || [], input.firstMonday)
  }
}

/** 将乘方教务课程成绩（kccjDatas）1:1 映射为 GradeRecord[] */
export function litGradeRowsToRecords(rows: LitGradeRow[]): GradeRecord[] {
  const toNullableNumber = (v: unknown): number | null => {
    if (v === undefined || v === null || String(v).trim() === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return (rows || []).map((row, index) => {
    const creditsNum = toNullableNumber(row.xf)
    return {
      id: String(row.cjdm ?? `grade-${index + 1}`).trim(),
      termCode: String(row.xnxqdm ?? '').trim(),
      termName: String(row.xnxqmc ?? '').trim() || litFormatTermName(String(row.xnxqdm ?? '')),
      courseName: String(row.kcmc ?? '').trim() || '未命名课程',
      category: String(row.kcdlmc ?? '').trim(),
      studyType: String(row.xdfsmc ?? '').trim(),
      credits: creditsNum ?? 0,
      scoreText: String(row.zcj ?? '').trim(),
      scoreNumeric: toNullableNumber(row.zcjfs),
      gpa: toNullableNumber(row.cjjd),
      gradingMode: String(row.cjfsmc ?? '').trim(),
      isActive: String(row.isactive ?? '').trim() === '1'
    }
  })
}

/** 将乘方教务考试安排记录映射为通用 Exam[] */
export function litExamRowsToExams(rows: LitExamRow[]): Exam[] {
  const seen = new Set<string>()
  const out: Exam[] = []
  for (let i = 0; i < (rows || []).length; i++) {
    const row = rows[i]
    const name = String(row.kcmc ?? '').trim()
    if (!name) continue
    const code = String(row.kcbh ?? row.kcdm ?? `lit-exam-${i + 1}`).trim()
    const rawDate = String(row.ksrq ?? '').trim()
    const rawTime = String(row.kssj ?? row.kssd ?? row.ksjcsj ?? '').trim()
    const combined = `${rawDate} ${rawTime}`.trim()
    const dateMatch = /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/.exec(combined)
    const date = dateMatch
      ? dateMatch[1]
          .replace(/[/.]/g, '-')
          .replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
      : rawDate
    const timeRangeMatch = /(\d{1,2}:\d{2}\s*[-~～]\s*\d{1,2}:\d{2})/.exec(combined)
    const time = timeRangeMatch
      ? timeRangeMatch[1].replace(/\s+/g, '').replace(/[~～]/g, '-')
      : rawTime.replace(dateMatch?.[1] || '', '').replace(/[()（）]/g, '').trim()
    const room = String(row.jxcdmc ?? row.ksdd ?? row.cdmc ?? '').trim() || '待教务公布'
    const seat = String(row.zwh ?? row.kszw ?? row.zw ?? '').trim()
    const type = String(row.kslx ?? row.ksfs ?? '').trim() || '期末考试'
    const status = String(row.kszt ?? '').trim() || '正常'
    const note = [String(row.xqmc ?? '').trim(), String(row.bz ?? '').trim()].filter(Boolean).join(' · ')
    const dedupKey = `${code}|${name}|${date}|${time}|${room}`
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)
    const batch = String(row.xnxqdm ?? '').trim()
    out.push({ batch, code, name, type, date, time, room, seat, status, note })
  }
  return out.sort((a, b) => {
    const ka = `${a.date || '9999-99-99'} ${a.time || ''}`
    const kb = `${b.date || '9999-99-99'} ${b.time || ''}`
    return ka.localeCompare(kb)
  })
}

/** 将乘方教务未读通知（getNotRead）映射为原项目 NoticeItem 与正文文本 */
export function litNoticeRowsToItems(
  rows: LitNoticeRow[],
  origin = 'https://lljw.lit.edu.cn'
): Array<{ item: NoticeItem; bodyText: string }> {
  const cleanOrigin = origin.replace(/\/+$/, '')
  return (rows || []).map((row, index) => {
    const id = String(row.ggdm ?? row.tzdm ?? row.xxdm ?? row.id ?? `lit-notice-${index + 1}`).trim()
    const title = String(row.bt ?? row.ggbt ?? row.xxbt ?? row.title ?? '').trim() || '教务通知'
    const rawDate = String(row.fbsj ?? row.cjsj ?? row.fssj ?? row.createTime ?? row.date ?? '').trim()
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(rawDate)
    const date = dateMatch ? dateMatch[1] : rawDate
    const dept = String(row.fbdw ?? row.fbr ?? row.dept ?? '').trim() || '教务处'
    const bodyText = String(row.ggnr ?? row.xxnr ?? row.nr ?? row.content ?? '').trim()
    const rawCandidate = String(
      row.url ?? row.gglj ?? row.lj ?? row.href ?? row.link ?? row.detailUrl ?? ''
    ).trim()
    const bodyHrefMatch = /href=["'](https?:\/\/[^"'\s<>]+)["']/i.exec(bodyText)
    const bodyPlainUrlMatch = /(https?:\/\/[^\s"'<>）)]+)/i.exec(bodyText)
    const rawUrl = rawCandidate || bodyHrefMatch?.[1] || bodyPlainUrlMatch?.[1] || ''
    const url = rawUrl
      ? (/^https?:\/\//i.test(rawUrl) ? rawUrl : `${cleanOrigin}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`)
      : `${cleanOrigin}/`

    return {
      item: {
        source: 'jwc',
        sourceName: '教务通知',
        id,
        title,
        date,
        dept,
        url
      },
      bodyText
    }
  })
}

export type GradeSummary = {
  totalCourses: number
  activeCourses: number
  passedCredits: number
  totalCredits: number
  weightedGpa: number | null
  weightedScore: number | null
}

export function isPassedGrade(item: GradeRecord): boolean {
  if (item.scoreNumeric !== null) return item.scoreNumeric >= 60
  if (item.gpa !== null) return item.gpa > 0
  const t = item.scoreText.trim()
  if (!t) return false
  if (/不及格|不合格|未通过|缺考|作弊|取消|缓考/.test(t)) return false
  return true
}

/** 汇总成绩列表：优先按有效成绩（isActive）计算加权平均绩点与平均分 */
export function summarizeGrades(items: GradeRecord[]): GradeSummary {
  const list = items || []
  const hasActiveFlag = list.some((x) => x.isActive)
  const effective = hasActiveFlag ? list.filter((x) => x.isActive) : list

  let gpaCredits = 0
  let gpaSum = 0
  let scoreCredits = 0
  let scoreSum = 0
  let totalCredits = 0
  let passedCredits = 0

  for (const item of effective) {
    const cr = Number.isFinite(item.credits) && item.credits > 0 ? item.credits : 0
    totalCredits += cr
    if (isPassedGrade(item)) passedCredits += cr
    if (cr > 0 && item.gpa !== null && Number.isFinite(item.gpa)) {
      gpaCredits += cr
      gpaSum += item.gpa * cr
    }
    if (cr > 0 && item.scoreNumeric !== null && Number.isFinite(item.scoreNumeric)) {
      scoreCredits += cr
      scoreSum += item.scoreNumeric * cr
    }
  }

  return {
    totalCourses: list.length,
    activeCourses: effective.length,
    passedCredits: Math.round(passedCredits * 100) / 100,
    totalCredits: Math.round(totalCredits * 100) / 100,
    weightedGpa: gpaCredits > 0 ? Math.round((gpaSum / gpaCredits) * 100) / 100 : null,
    weightedScore: scoreCredits > 0 ? Math.round((scoreSum / scoreCredits) * 10) / 10 : null
  }
}
