/**
 * 洛阳理工学院（乘方教务）window.haust 数据适配层
 *
 * - 浏览器 / Vite 本地联调：通过 createLitHaust({ transport: 'browser' }) 直接提供完整的 window.haust。
 * - Capacitor 原生外壳：通过 createLitHaustOverrides(androidApi, { transport: 'capacitor' })
 *   仅覆盖教务相关方法（登录/会话/课表/考试/成绩/教务通知/登出），保留充电桩、宿舍电费、学习通等既有能力。
 * - 支持通过 options.fetcher 注入任意原生 HTTP / CookieJar 实现或测试桩。
 */
import type { Haust } from '../api.ts'
import type {
  AuthOptions,
  AuthRequest,
  AuthResult,
  CaptchaAnswer,
  CardInfo,
  ChargerData,
  CourseTable,
  Exam,
  GradeRecord,
  GradeResult,
  NoticeBody,
  NoticeItem,
  PracticeScheduleItem,
  SchoolLogin,
  SessionStatus
} from '../types.ts'
import {
  litExamRowsToExams,
  litFirstMonday,
  litGradeRowsToRecords,
  litNoticeRowsToItems,
  litPracticeToItems,
  litSemesterDateRange,
  litToCourseTable,
  litWeekOfDate
} from '../adapters.ts'
import {
  assertNotAborted,
  AuthFlowError,
  classifyAuthError,
  waitForAuthInput
} from '../android/lib/auth-flow.ts'
import { LitApiError, LitAuthExpiredError, LitClient } from './client.ts'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { createInFlightCoalescer } from '../android/lib/engine-queue.ts'
import { createLitCapacitorCardService, type LitCardService } from './card.ts'
import { createLitCapacitorDormService, type LitDormService } from './dorm.ts'
import {
  createBrowserLitFetcher,
  createCapacitorLitFetcher,
  LIT_ORIGIN,
  type LitFetcher
} from './fetcher.ts'

const CACHE_PREFIX = 'lit.cache.'
const KEEPALIVE_INTERVAL_MS = 4 * 60 * 1000

type CachedCalendar = {
  xnxqdm: string
  firstMonday: string
  resolvedAt: string
}

export interface LitCredentialStore {
  read?: () => Promise<{ username?: string; password?: string } | null>
  save?: (username: string, password: string) => Promise<boolean>
  clear?: () => Promise<boolean>
  status?: () => Promise<{ saved: boolean; username: string; encryptionAvailable: boolean }>
}

const nativeSchoolCredentials = registerPlugin<{
  read(): Promise<{ username?: string; password?: string }>
  write(credential: { username: string; password: string }): Promise<void>
  clear(): Promise<void>
}>('SchoolCredentials')

/**
 * 读取已保存的教务账号凭据（Android 原生端从 Keystore 加密存储读取完整学号/密码，Web 端仅回退上次学号）。
 */
export async function readSavedSchoolCredential(): Promise<{ username: string; password: string } | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const saved = await nativeSchoolCredentials.read()
      if (saved?.username && saved?.password) {
        return { username: saved.username, password: saved.password }
      }
    }
  } catch {
    // 原生凭据读取不可用时回退
  }
  const cachedUser = readCache<string>('username')
  return cachedUser ? { username: cachedUser, password: '' } : null
}

export interface CreateLitHaustOptions {
  /** 自定义 HTTP 传输层（优先级最高；真机打包或单测可直接注入支持 CookieJar 的实现） */
  fetcher?: LitFetcher
  /** 未传 fetcher 时的内置传输层选择 */
  transport?: 'browser' | 'capacitor'
  /** 浏览器代理前缀，默认读取 VITE_LIT_BASE 或 '/lit-api' */
  basePath?: string
  /** 教务源站地址，默认 https://lljw.lit.edu.cn */
  origin?: string
  /** 可选凭据存储适配（Android 原生端默认接入 SchoolCredentials Keystore） */
  credentialStore?: LitCredentialStore
  /** 测试注入用：可选自定义一卡通 / 智慧用电服务 */
  cardService?: LitCardService
  dormService?: LitDormService
}

function readCache<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeCache<T>(key: string, value: T): T {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value))
    }
  } catch {
    // Storage quota or private mode
  }
  return value
}

function clearLitCache(): void {
  try {
    if (typeof localStorage === 'undefined') return
    const toRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(CACHE_PREFIX)) toRemove.push(k)
    }
    for (const k of toRemove) localStorage.removeItem(k)
  } catch {
    // ignore
  }
}

function formatYearMonthOffset(base: Date, monthOffset: number): string {
  const d = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function resolveDefaultBasePath(explicit?: string): string {
  if (explicit) return explicit
  try {
    const envBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_LIT_BASE
    if (envBase) return envBase
  } catch {
    // Non-Vite runtime (e.g. Node unit tests)
  }
  return '/lit-api'
}

function resolveFetcher(options: CreateLitHaustOptions): LitFetcher {
  if (options.fetcher) return options.fetcher
  if (options.transport === 'capacitor') {
    return createCapacitorLitFetcher(options.origin || LIT_ORIGIN)
  }
  return createBrowserLitFetcher(resolveDefaultBasePath(options.basePath))
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  return (err as { name?: string }).name === 'AbortError'
}

/**
 * 构建洛阳理工教务核心服务，供浏览器全量挂载或 Capacitor 局部覆盖共用。
 */
export function createLitSchoolService(options: CreateLitHaustOptions = {}) {
  const origin = options.origin || LIT_ORIGIN
  const fetcher = resolveFetcher(options)
  const client = new LitClient({ fetcher, origin })

  const listeners = new Set<(st: SessionStatus) => void>()
  const noticeBodies = new Map<string, string>()
  const coalescer = createInFlightCoalescer()
  let sessionVersion = 0
  let lastAliveAt = 0
  let keepAliveInFlight = false
  let currentSession: SessionStatus | null = readCache<SessionStatus>('session')
  let hasSavedCred = Boolean(currentSession?.credentialSaved)
  let calendarCache: CachedCalendar | null = readCache<CachedCalendar>('calendar')

  // 启动时恢复缓存的通知正文映射
  const savedBodies = readCache<Record<string, string>>('noticeBodies')
  if (savedBodies) {
    for (const [k, v] of Object.entries(savedBodies)) {
      noticeBodies.set(k, v)
    }
  }

  function hasLocalAcademicAccount(): boolean {
    return Boolean(
      currentSession?.loggedIn ||
      calendarCache ||
      readCache<CourseTable>('courses') ||
      readCache<GradeResult>('grades') ||
      readCache<{ exams?: Exam[] }>('exams')?.exams?.length
    )
  }

  function emitSession(st: SessionStatus): SessionStatus {
    currentSession = st
    writeCache('session', st)
    for (const cb of listeners) {
      try {
        cb(st)
      } catch {
        // ignore listener error
      }
    }
    return st
  }

  function markLoggedOut(hint?: string): SessionStatus {
    return emitSession({
      loggedIn: false,
      checkedAt: new Date().toISOString(),
      verified: true,
      credentialSaved: false,
      ...(hint ? { hint } : {})
    })
  }

  /**
   * 服务端 JSESSIONID 闲置超时后的软过期：保留已登录态与离线课表/成绩/考试，
   * 避免用户每次隔半小时打开 App 就被踢回未登录界面。
   */
  function markSessionExpired(hint = '教务会话已过期，可离线查看课表，点击刷新重新验证'): SessionStatus {
    if (!hasLocalAcademicAccount()) {
      return markLoggedOut(hint)
    }
    return emitSession({
      ...(currentSession || {}),
      loggedIn: true,
      checkedAt: currentSession?.checkedAt || new Date().toISOString(),
      verified: false,
      credentialSaved: hasSavedCred || Boolean(currentSession?.credentialSaved),
      hint
    })
  }

  function touchAlive(currentWeek?: number | null): void {
    lastAliveAt = Date.now()
    if (currentSession?.loggedIn && (currentSession.verified === false || currentSession.hint)) {
      const next: SessionStatus = {
        ...currentSession,
        loggedIn: true,
        checkedAt: new Date().toISOString(),
        ...(currentWeek !== undefined ? { currentWeek } : {}),
        verified: true,
        credentialSaved: hasSavedCred || Boolean(currentSession.credentialSaved)
      }
      delete next.hint
      emitSession(next)
    }
  }

  // 前台轻量保活：应用回到前台且距上次有效通信超过 4 分钟时刷新一次会话 TTL
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return
      if (!currentSession?.loggedIn || currentSession.verified === false) return
      if (keepAliveInFlight || Date.now() - lastAliveAt < KEEPALIVE_INTERVAL_MS) return
      keepAliveInFlight = true
      const myVersion = sessionVersion
      void client.getCurMonthCalendar(formatYearMonthOffset(new Date(), 0))
        .then(() => {
          if (myVersion === sessionVersion) lastAliveAt = Date.now()
        })
        .catch((err) => {
          if (myVersion === sessionVersion && err instanceof LitAuthExpiredError) {
            markSessionExpired('教务会话已过期，可离线查看课表，点击刷新重新验证')
          }
        })
        .finally(() => {
          keepAliveInFlight = false
        })
    })
  }

  /**
   * 查询当前月份（并在寒暑假时回退探测邻近月份）获取 xnxqdm 与第一周周一日期。
   */
  async function resolveCalendar(signal?: AbortSignal): Promise<CachedCalendar> {
    const now = new Date()
    const offsets = [0, -1, 1, -2, 2]
    for (const offset of offsets) {
      const month = formatYearMonthOffset(now, offset)
      const days = await client.getCurMonthCalendar(month, signal)
      const info = litFirstMonday(days)
      if (info) {
        const next: CachedCalendar = {
          xnxqdm: info.xnxqdm,
          firstMonday: info.firstMonday,
          resolvedAt: new Date().toISOString()
        }
        calendarCache = next
        writeCache('calendar', next)
        return next
      }
    }
    if (calendarCache) return calendarCache
    throw new LitApiError('未能从教务日历中解析到有效教学周，请稍后重试')
  }

  async function authenticateSchool(
    request: Extract<AuthRequest, { platform: 'school' }>,
    authOptions: AuthOptions
  ): Promise<AuthResult> {
    const { signal, onProgress } = authOptions
    const myVersion = ++sessionVersion
    coalescer.clear()
    try {
      assertNotAborted(signal)
      onProgress({ type: 'stage', message: '正在初始化洛阳理工教务会话…' })
      await client.initSession(signal)

      let captchaMessage = '请输入 4 位图片验证码'
      for (let attempt = 0; attempt < 6; attempt++) {
        assertNotAborted(signal)
        onProgress({ type: 'stage', message: '正在获取验证码…' })
        const { dataUrl } = await client.getCaptcha(signal)

        const answer = await waitForAuthInput<CaptchaAnswer>(signal, (respond) => {
          onProgress({ type: 'captcha', dataUrl, message: captchaMessage, respond })
        })
        assertNotAborted(signal)

        if ('refresh' in answer && answer.refresh) {
          captchaMessage = '已刷新，请输入新的 4 位验证码'
          continue
        }

        const code = ('text' in answer ? answer.text : '').trim()
        if (code.length !== 4) {
          captchaMessage = '验证码应为 4 位字符，请重新输入'
          continue
        }

        onProgress({ type: 'stage', message: '正在加密并验证登录…' })
        const outcome = await client.login(request.username, request.password, code, signal)
        assertNotAborted(signal)

        if (outcome.ok) {
          let currentWeek: number | null = null
          try {
            const cal = await resolveCalendar(signal)
            currentWeek = litWeekOfDate(cal.firstMonday, new Date())
          } catch {
            // 登录本身已成功，日历在寒暑假可能为空，不阻断登录成功态
          }
          if (myVersion !== sessionVersion) {
            return { ok: false, reason: 'cancelled', message: '登录已被新操作取消' }
          }
          writeCache('username', request.username)
          let saved = false
          if (request.remember && options.credentialStore?.save) {
            saved = await options.credentialStore.save(request.username, request.password).catch(() => false)
          } else if (!request.remember && options.credentialStore?.clear) {
            await options.credentialStore.clear().catch(() => false)
          }
          hasSavedCred = saved
          lastAliveAt = Date.now()
          const session = emitSession({
            loggedIn: true,
            checkedAt: new Date().toISOString(),
            url: outcome.url || '/new/welcome.page',
            currentWeek,
            verified: true,
            credentialSaved: saved
          })
          return { ok: true, platform: 'school', session }
        }

        if (outcome.requiresSecondAuth || outcome.code === -302) {
          return {
            ok: false,
            reason: 'verification',
            message: outcome.message || '账号需要二次扫码验证（/new/login/auth），请先在教务网页端完成认证'
          }
        }

        const classified = classifyAuthError(outcome.message)
        if (classified && (classified.reason === 'credentials' || classified.reason === 'locked')) {
          return { ok: false, reason: classified.reason, message: outcome.message || classified.message }
        }

        // code === -1 且为验证码错误或未明原因时，刷新验证码留在当前弹窗重试
        captchaMessage = outcome.message || '验证码或账号有误，请重新输入验证码'
      }

      return { ok: false, reason: 'captcha', message: '验证码重试次数过多，请稍后再试' }
    } catch (err) {
      if (signal.aborted || isAbortError(err)) {
        return { ok: false, reason: 'cancelled', message: '登录已取消' }
      }
      if (err instanceof AuthFlowError) {
        return { ok: false, ...err.failure }
      }
      const message = err instanceof Error ? err.message : '登录请求失败，请检查网络或代理配置'
      return { ok: false, reason: 'network', message }
    }
  }

  function status(): Promise<SessionStatus> {
    const myVersion = sessionVersion
    return coalescer.run(`status:${myVersion}`, async () => {
      try {
        const cal = await resolveCalendar()
        if (myVersion !== sessionVersion) {
          return currentSession || { loggedIn: false, checkedAt: new Date().toISOString(), verified: false }
        }
        lastAliveAt = Date.now()
        const currentWeek = litWeekOfDate(cal.firstMonday, new Date())
        return emitSession({
          loggedIn: true,
          checkedAt: new Date().toISOString(),
          url: '/new/welcome.page',
          currentWeek,
          verified: true,
          credentialSaved: hasSavedCred || Boolean(currentSession?.credentialSaved)
        })
      } catch (err) {
        if (err instanceof LitAuthExpiredError) {
          return markSessionExpired('教务会话已过期，可离线查看课表，点击刷新重新验证')
        }
        if (currentSession) {
          return { ...currentSession, verified: false }
        }
        return {
          loggedIn: false,
          checkedAt: new Date().toISOString(),
          verified: false,
          credentialSaved: false
        }
      }
    })
  }

  function refreshCourses(): Promise<CourseTable> {
    const myVersion = sessionVersion
    return coalescer.run(`courses:${myVersion}`, async () => {
      try {
        const cal = await resolveCalendar()
        const { d1, d2 } = litSemesterDateRange(cal.firstMonday)

        const [weekRows, practiceRes] = await Promise.all([
          client.getCalendarWeekDatas({ xnxqdm: cal.xnxqdm, zc: '', d1, d2 }),
          client.getPracticeDatas(cal.xnxqdm).catch((err) => {
            if (err instanceof LitAuthExpiredError) throw err
            return { total: 0, rows: [] }
          })
        ])

        const table = litToCourseTable({
          xnxqdm: cal.xnxqdm,
          weekRows,
          practiceRows: practiceRes.rows,
          firstMonday: cal.firstMonday
        })
        const practiceItems: PracticeScheduleItem[] = litPracticeToItems(practiceRes.rows, cal.firstMonday)

        if (myVersion === sessionVersion) {
          writeCache('courses', table)
          writeCache('practice', practiceItems)
          const currentWeek = litWeekOfDate(cal.firstMonday, new Date())
          touchAlive(currentWeek)
          if (currentSession?.loggedIn && currentWeek !== currentSession.currentWeek) {
            emitSession({ ...currentSession, currentWeek, checkedAt: new Date().toISOString(), verified: true })
          }
        }
        return table
      } catch (err) {
        if (err instanceof LitAuthExpiredError) {
          markSessionExpired('教务会话已过期，当前显示离线课表')
        }
        throw err
      }
    })
  }

  function refreshExams(): Promise<{ fetchedAt: string; exams: Exam[]; stale?: boolean; authRequired?: boolean; error?: string }> {
    const myVersion = sessionVersion
    return coalescer.run(`exams:${myVersion}`, async () => {
      const fetchedAt = new Date().toISOString()
      try {
        const cal = await resolveCalendar().catch(() => null)
        const res = await client.getExams({ xnxqdm: cal?.xnxqdm || '' })
        const exams = litExamRowsToExams(res.rows)
        if (myVersion === sessionVersion) {
          writeCache('exams', { fetchedAt, exams })
          touchAlive()
        }
        return { fetchedAt, exams }
      } catch (err) {
        const cached = readCache<{ fetchedAt?: string; exams?: Exam[] }>('exams')
        if (err instanceof LitAuthExpiredError) {
          markSessionExpired('教务会话已过期，当前显示离线考试安排')
          return {
            fetchedAt,
            exams: cached?.exams ?? [],
            stale: Boolean(cached?.exams?.length),
            authRequired: true,
            error: err.message
          }
        }
        return {
          fetchedAt,
          exams: cached?.exams ?? [],
          stale: Boolean(cached?.exams?.length),
          error: err instanceof Error ? err.message : '考试安排查询失败'
        }
      }
    })
  }

  async function monthCalendar(month: string): Promise<{
    month: string
    xnxqdm: string
    firstMonday: string
    days: Array<{ rq: string; xnxqdm: string; zc: number | null; xqxh: number; xqmc: string; zt: string }>
    fromServer: boolean
  }> {
    const targetMonth = /^\d{4}-\d{2}$/.test(String(month || '').trim())
      ? String(month).trim()
      : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
    const cacheKey = `monthCal:${targetMonth}`
    try {
      const rawDays = await client.getCurMonthCalendar(targetMonth)
      const first = litFirstMonday(rawDays)
      if (first && (!calendarCache || calendarCache.xnxqdm === first.xnxqdm)) {
        calendarCache = {
          xnxqdm: first.xnxqdm,
          firstMonday: first.firstMonday,
          resolvedAt: new Date().toISOString()
        }
        writeCache('calendar', calendarCache)
      }
      const normalized = rawDays.map((d) => {
        const zcNum = Number(d.zc)
        const xqNum = Number(d.xqxh)
        return {
          rq: String(d.rq || '').trim(),
          xnxqdm: String(d.xnxqdm || '').trim(),
          zc: Number.isInteger(zcNum) && zcNum >= 1 && zcNum <= 30 ? zcNum : null,
          xqxh: Number.isInteger(xqNum) && xqNum >= 1 && xqNum <= 7 ? xqNum : 1,
          xqmc: String(d.xqmc || '').trim(),
          zt: String(d.zt ?? '').trim()
        }
      }).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.rq))
      const payload = {
        month: targetMonth,
        xnxqdm: first?.xnxqdm || calendarCache?.xnxqdm || '',
        firstMonday: first?.firstMonday || calendarCache?.firstMonday || '',
        days: normalized,
        fromServer: true
      }
      if (normalized.length) writeCache(cacheKey, payload)
      return payload
    } catch {
      const cached = readCache<{
        month: string
        xnxqdm: string
        firstMonday: string
        days: Array<{ rq: string; xnxqdm: string; zc: number | null; xqxh: number; xqmc: string; zt: string }>
      }>(cacheKey)
      if (cached?.days?.length) {
        return { ...cached, fromServer: false }
      }
      return {
        month: targetMonth,
        xnxqdm: calendarCache?.xnxqdm || '',
        firstMonday: calendarCache?.firstMonday || '',
        days: [],
        fromServer: false
      }
    }
  }

  function mergeGradeRecords(...lists: GradeRecord[][]): GradeRecord[] {
    const map = new Map<string, GradeRecord>()
    for (const list of lists) {
      for (const rec of list) {
        const key = rec.id && !rec.id.startsWith('grade-')
          ? `${rec.termCode}|${rec.id}`
          : `${rec.termCode}|${rec.courseName}|${rec.scoreText}|${rec.credits}`
        map.set(key, rec)
      }
    }
    return [...map.values()].sort((a, b) => {
      const tc = b.termCode.localeCompare(a.termCode)
      if (tc !== 0) return tc
      return a.courseName.localeCompare(b.courseName, 'zh-CN')
    })
  }

  function buildHistoricalTermCodes(anchorXnxqdm?: string): string[] {
    const m = /^(\d{4})0([12])$/.exec(String(anchorXnxqdm || '').trim())
    const anchorYear = m ? Number(m[1]) : new Date().getFullYear()
    const codes: string[] = []
    for (let y = anchorYear; y >= anchorYear - 5; y--) {
      codes.push(`${y}02`, `${y}01`)
    }
    return codes
  }

  async function fetchAllGradePages(xnxqdm: string): Promise<GradeRecord[]> {
    const pageSize = 200
    const maxPages = 15
    const all: GradeRecord[] = []
    const seen = new Set<string>()
    for (let page = 1; page <= maxPages; page++) {
      const res = await client.getGrades({ xnxqdm, page, rows: pageSize })
      const batch = litGradeRowsToRecords(res.rows)
      let added = 0
      for (const rec of batch) {
        const key = rec.id && !rec.id.startsWith('grade-')
          ? `${rec.termCode}|${rec.id}`
          : `${rec.termCode}|${rec.courseName}|${rec.scoreText}|${rec.credits}`
        if (!seen.has(key)) {
          seen.add(key)
          all.push(rec)
          added += 1
        }
      }
      if (batch.length === 0 || added === 0 || all.length >= res.total) {
        break
      }
    }
    return all
  }

  function refreshGrades(termCode = ''): Promise<GradeResult> {
    const myVersion = sessionVersion
    const cleanTerm = String(termCode || '').trim()
    return coalescer.run(`grades:${myVersion}:${cleanTerm}`, async () => {
      const fetchedAt = new Date().toISOString()
      try {
        let records = await fetchAllGradePages(cleanTerm)

        if (cleanTerm) {
          // 指定补查某一历史学期：与已缓存的其他学期成绩合并保留
          const prev = readCache<GradeResult>('grades')?.items ?? []
          records = mergeGradeRecords(prev, records)
        } else {
          // 查询全部历史成绩：若服务端将空 xnxqdm 视作仅当前学期，则自动并行探测近 5 学年全部历史学期
          const distinctTerms = new Set(records.map((r) => r.termCode).filter(Boolean))
          if (distinctTerms.size <= 1) {
            const anchor = calendarCache?.xnxqdm || [...distinctTerms][0] || ''
            const candidates = buildHistoricalTermCodes(anchor).filter((c) => !distinctTerms.has(c))
            const extraLists: GradeRecord[][] = []
            for (let i = 0; i < candidates.length; i += 3) {
              const chunk = candidates.slice(i, i + 3)
              const settled = await Promise.allSettled(chunk.map((code) => fetchAllGradePages(code)))
              for (const s of settled) {
                if (s.status === 'fulfilled' && s.value.length > 0) {
                  extraLists.push(s.value)
                } else if (s.status === 'rejected' && s.reason instanceof LitAuthExpiredError) {
                  throw s.reason
                }
              }
            }
            records = mergeGradeRecords(records, ...extraLists)
          } else {
            records = mergeGradeRecords(records)
          }
        }

        const result: GradeResult = {
          fetchedAt,
          total: records.length,
          items: records
        }
        if (myVersion === sessionVersion) {
          writeCache('grades', result)
          touchAlive()
        }
        return result
      } catch (err) {
        if (err instanceof LitAuthExpiredError) {
          markSessionExpired('教务会话已过期，当前显示离线成绩')
          const cached = readCache<GradeResult>('grades')
          return {
            fetchedAt,
            total: cached?.total ?? 0,
            items: cached?.items ?? [],
            stale: Boolean(cached?.items?.length),
            authRequired: true,
            error: err.message
          }
        }
        const cached = readCache<GradeResult>('grades')
        return {
          fetchedAt,
          total: cached?.total ?? 0,
          items: cached?.items ?? [],
          stale: Boolean(cached?.items?.length),
          error: err instanceof Error ? err.message : '成绩查询失败'
        }
      }
    })
  }

  function refreshNotices(): Promise<{
    fetchedAt: string
    items: NoticeItem[]
    stale?: boolean
    authRequired?: boolean
  }> {
    const myVersion = sessionVersion
    return coalescer.run(`notices:${myVersion}`, async () => {
      const fetchedAt = new Date().toISOString()
      try {
        const rows = await client.getUnreadNotices({ page: 1, rows: 2000 })
        const mapped = litNoticeRowsToItems(rows, origin)
        const items = mapped.map((m) => m.item)
        const bodyDict: Record<string, string> = {}
        for (const entry of mapped) {
          if (entry.bodyText) {
            noticeBodies.set(entry.item.id, entry.bodyText)
            bodyDict[entry.item.id] = entry.bodyText
          }
        }
        if (myVersion === sessionVersion) {
          writeCache('notices', { fetchedAt, items })
          writeCache('noticeBodies', bodyDict)
          touchAlive()
        }
        return { fetchedAt, items }
      } catch (err) {
        const cached = readCache<{ fetchedAt: string; items: NoticeItem[] }>('notices')
        if (err instanceof LitAuthExpiredError) {
          markSessionExpired('教务会话已过期，当前显示离线通知')
          return {
            fetchedAt,
            items: cached?.items ?? [],
            stale: Boolean(cached?.items?.length),
            authRequired: true
          }
        }
        return {
          fetchedAt,
          items: cached?.items ?? [],
          stale: true
        }
      }
    })
  }

  async function noticeBody(item: NoticeItem): Promise<NoticeBody | null> {
    const text = noticeBodies.get(item.id)
    const targetUrl = item.url || `${origin.replace(/\/+$/, '')}/`
    if (text) {
      return {
        title: item.title,
        text,
        date: item.date,
        url: targetUrl,
        sourceUrl: targetUrl
      }
    }
    return {
      title: item.title,
      text: '请前往教务系统查看通知全文。',
      date: item.date,
      url: targetUrl,
      sourceUrl: targetUrl
    }
  }

  async function clearCache(): Promise<boolean> {
    coalescer.clear()
    const preservedSession = currentSession
    clearLitCache()
    calendarCache = null
    noticeBodies.clear()
    if (preservedSession) writeCache('session', preservedSession)
    return true
  }

  async function clearCred(): Promise<boolean> {
    sessionVersion += 1
    coalescer.clear()
    lastAliveAt = 0
    hasSavedCred = false
    try {
      await client.logout()
    } catch {
      // 退出登录网络失败时仍需清理本地状态与 Cookie
      await fetcher.clearCookies?.()
    }
    await options.credentialStore?.clear?.().catch(() => false)
    clearLitCache()
    calendarCache = null
    noticeBodies.clear()
    markLoggedOut('已退出登录')
    return true
  }

  async function credStatus(): Promise<{ saved: boolean; username: string; encryptionAvailable: boolean }> {
    if (options.credentialStore?.status) {
      try {
        const st = await options.credentialStore.status()
        hasSavedCred = Boolean(st.saved)
        return st
      } catch {
        // fall through
      }
    }
    return {
      saved: false,
      username: readCache<string>('username') || '',
      encryptionAvailable: false
    }
  }

  function cachedAcademic() {
    const cachedExams = readCache<{ exams?: Exam[]; fetchedAt?: string }>('exams')
    return {
      courses: readCache<CourseTable>('courses'),
      exams: {
        exams: cachedExams?.exams ?? ([] as Exam[]),
        fetchedAt: cachedExams?.fetchedAt
      },
      grades: readCache<GradeResult>('grades'),
      notices: readCache<{ items: NoticeItem[]; fetchedAt?: string }>('notices'),
      session: currentSession
    }
  }

  function onSession(cb: (st: SessionStatus) => void): () => void {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  }

  return {
    client,
    authenticateSchool,
    status,
    refreshCourses,
    refreshExams,
    monthCalendar,
    refreshGrades,
    refreshNotices,
    noticeBody,
    clearCache,
    clearCred,
    credStatus,
    cachedAcademic,
    onSession
  }
}

/**
 * 浏览器 / Web 端完整 window.haust 实现（直连洛阳理工乘方教务，通过可注入 LitFetcher 访问）。
 */
export function createLitHaust(options: CreateLitHaustOptions = {}): Haust {
  const school = createLitSchoolService(options)

  const haust: Haust = {
    nativeAuth: async (request: AuthRequest, authOptions: AuthOptions): Promise<AuthResult> => {
      if (request.platform !== 'school') {
        return { ok: false, reason: 'unsupported', message: '当前模式仅支持洛阳理工教务账号登录' }
      }
      return school.authenticateSchool(request, authOptions)
    },
    status: () => school.status(),
    login: async (_schoolLogin?: SchoolLogin): Promise<SessionStatus> => ({
      loggedIn: false,
      checkedAt: new Date().toISOString(),
      verified: false,
      hint: '请使用带图形验证码的教务登录窗口登录'
    }),
    refreshCourses: () => school.refreshCourses(),
    refreshExams: () => school.refreshExams(),
    monthCalendar: (month: string) => school.monthCalendar(month),
    refreshGrades: (termCode?: string) => school.refreshGrades(termCode),
    refreshNotices: () => school.refreshNotices(),
    refreshChargers: async (): Promise<ChargerData> => ({
      fetchedAt: new Date().toISOString(),
      anchor: { name: '洛阳理工学院', lat: 34.624, lng: 112.422 },
      rows: [],
      byArea: {},
      totals: { points: 0, devices: 0, total: 0, free: 0 },
      coverageNote: '当前版本未接入充电桩服务'
    }),
    refreshCard: async (): Promise<CardInfo> => ({
      fetchedAt: new Date().toISOString(),
      balance: null
    }),
    noticeBody: async (item: NoticeItem): Promise<NoticeBody> =>
      (await school.noticeBody(item)) ?? { title: item.title, text: '暂无正文内容', date: item.date, url: item.url },
    cached: async () => {
      const ac = school.cachedAcademic()
      return {
        courses: ac.courses,
        exams: ac.exams,
        grades: ac.grades,
        notices: ac.notices,
        chargers: null,
        card: null,
        session: ac.session
      }
    },
    openExternal: async (url: string) => {
      if (!url || typeof window === 'undefined') return false
      window.open(url, '_blank', 'noopener,noreferrer')
      return true
    },
    credStatus: () => school.credStatus(),
    clearCred: () => school.clearCred(),
    clearCache: () => school.clearCache(),
    onSession: (cb) => school.onSession(cb)
  }

  return haust
}

/**
 * Capacitor 原生端增量覆盖：仅替换教务相关方法，保留充电桩、宿舍/空调电费、学习通等既有能力。
 */
export function createLitHaustOverrides(
  base: Haust,
  options: CreateLitHaustOptions = {}
): Haust {
  const defaultCredStore: LitCredentialStore = {
    read: readSavedSchoolCredential,
    save: async (username: string, password: string) => {
      if (base.credSave) return base.credSave(username, password)
      try {
        if (Capacitor.isNativePlatform()) {
          await nativeSchoolCredentials.write({ username, password })
          return true
        }
      } catch {
        // ignore
      }
      return false
    },
    clear: async () => {
      if (base.credClear) return base.credClear()
      try {
        if (Capacitor.isNativePlatform()) {
          await nativeSchoolCredentials.clear()
          return true
        }
      } catch {
        // ignore
      }
      return false
    },
    status: async () => {
      if (base.credStatus) return base.credStatus()
      const saved = await readSavedSchoolCredential()
      return {
        saved: Boolean(saved?.username && saved?.password),
        username: saved?.username || '',
        encryptionAvailable: Capacitor.isNativePlatform()
      }
    }
  }
  const school = createLitSchoolService({
    transport: 'capacitor',
    credentialStore: defaultCredStore,
    ...options
  })
  const dorm = options.dormService ?? createLitCapacitorDormService()
  const card = options.cardService ?? createLitCapacitorCardService()

  return {
    ...base,
    // 洛理派已停用原版河科大充电后端与空调电费，显式置空防止「我的」页触发外连请求
    refreshChargers: async (): Promise<ChargerData> => ({
      fetchedAt: new Date().toISOString(),
      anchor: { name: '洛阳理工学院', lat: 34.624, lng: 112.422 },
      rows: [],
      byArea: {},
      totals: { points: 0, devices: 0, total: 0, free: 0 },
      coverageNote: '当前版本未接入充电桩服务'
    }),
    chargeStations: undefined,
    chargeSiteDetail: undefined,
    chargeFavorites: undefined,
    chargeAddFavorite: undefined,
    chargeRemoveFavorite: undefined,
    chargeNotifySubs: undefined,
    chargeAddNotifySub: undefined,
    chargeRemoveNotifySub: undefined,
    chargePollEvents: undefined,
    chargeAckEvents: undefined,
    chargeRotateDevice: undefined,
    chargeRevokeDevice: undefined,
    chargeDeviceState: undefined,
    chargeAppConfig: undefined,
    chargeTrackEvents: undefined,
    nativeAuth: async (request: AuthRequest, authOptions: AuthOptions): Promise<AuthResult> => {
      if (request.platform === 'school') {
        return school.authenticateSchool(request, authOptions)
      }
      if (base.nativeAuth) {
        return base.nativeAuth(request, authOptions)
      }
      return { ok: false, reason: 'unsupported', message: '当前客户端不支持此登录方式' }
    },
    status: () => school.status(),
    login: async (_schoolLogin?: SchoolLogin): Promise<SessionStatus> => ({
      loggedIn: false,
      checkedAt: new Date().toISOString(),
      verified: false,
      hint: '请通过教务登录窗口完成验证码登录'
    }),
    refreshCourses: () => school.refreshCourses(),
    refreshExams: () => school.refreshExams(),
    monthCalendar: (month: string) => school.monthCalendar(month),
    refreshGrades: (termCode?: string) => school.refreshGrades(termCode),
    refreshNotices: () => school.refreshNotices(),
    refreshCard: () => card.refresh(),
    prepareNctWater: () => card.prepareNctWater(),
    authorizeCard: () => card.authorize(),
    dormElectricity: dorm,
    authorizeDormElectricity: () => dorm.authorize(),
    airconElectricity: undefined,
    airconRequest: undefined,
    noticeBody: async (item: NoticeItem): Promise<NoticeBody> => {
      if (item.source === 'jwc') {
        const body = await school.noticeBody(item)
        if (body) return body
      }
      return base.noticeBody(item)
    },
    // 直接返回洛理本地业务缓存，不再调用旧河科大 base.cached()，避免更新后后台误触发河科大 status()
    cached: async () => {
      const ac = school.cachedAcademic()
      return {
        courses: ac.courses,
        exams: ac.exams,
        grades: ac.grades,
        notices: ac.notices,
        chargers: null,
        card: card.cached(),
        session: ac.session
      }
    },
    credStatus: () => school.credStatus(),
    clearCred: async () => {
      await dorm.clearSession()
      await card.clearSession()
      return school.clearCred()
    },
    // 清除业务缓存：仅清本地数据缓存，保留 ids.lit.edu.cn / 一卡通 / 智慧用电登录态 Cookie
    clearCache: async () => {
      await school.clearCache()
      await dorm.clearCache()
      await card.clearCache()
      await base.clearCache().catch(() => false)
      return true
    },
    onSession: (cb) => school.onSession(cb)
  }
}
