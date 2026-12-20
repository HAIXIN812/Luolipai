/**
 * 洛阳理工学院教务管理系统（乘方教务）API 客户端
 *
 * 通用请求约定：
 * - 所有业务 POST 接口使用 `application/x-www-form-urlencoded; charset=UTF-8`
 * - 请求头携带 `X-Requested-With: XMLHttpRequest`、`Accept: application/json, text/javascript, *\/\*; q=0.01` 与对应 `Referer`
 * - 全程通过可注入的 LitFetcher 维护同一个会话 Cookie（JSESSIONID）
 */
import { encryptLitPassword } from './crypto.ts'
import { LIT_ORIGIN, type LitFetcher, type LitFetchResponse } from './fetcher.ts'
import type {
  LitApiEnvelope,
  LitCalendarDay,
  LitEasyUiResponse,
  LitExamRow,
  LitGradeRow,
  LitLoginData,
  LitNoticeRow,
  LitPracticeRow,
  LitWeekCourseRow
} from './types.ts'

export const LIT_AJAX_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  'X-Requested-With': 'XMLHttpRequest',
  Accept: 'application/json, text/javascript, */*; q=0.01'
}

export class LitAuthExpiredError extends Error {
  readonly code = 'AUTH_EXPIRED'
  constructor(message = '教务登录会话已过期，请重新登录') {
    super(message)
    this.name = 'LitAuthExpiredError'
  }
}

export class LitApiError extends Error {
  readonly status?: number
  readonly apiCode?: number
  constructor(message: string, opts?: { status?: number; apiCode?: number }) {
    super(message)
    this.name = 'LitApiError'
    this.status = opts?.status
    this.apiCode = opts?.apiCode
  }
}

export interface LitLoginOutcome {
  ok: boolean
  code: number
  message: string
  url?: string
  /** code === -302：需要二次扫码验证（/new/login/auth） */
  requiresSecondAuth?: boolean
}

export interface LitClientOptions {
  fetcher: LitFetcher
  /** 仅用于构造 Referer 头，默认 https://lljw.lit.edu.cn */
  origin?: string
}

function encodeForm(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    sp.append(key, value === undefined || value === null ? '' : String(value))
  }
  return sp.toString()
}

function looksLikeLoginPage(res: LitFetchResponse, endpoint: string): boolean {
  if (res.status === 401 || res.status === 403) return true
  const trimmed = (res.text || '').trimStart()
  if (/^<!doctype\s+html|^<html/i.test(trimmed)) {
    return /\/new\/login|verifycode|统一身份|教务管理系统|请登录|登录超时/i.test(trimmed)
  }
  if (
    endpoint !== '/new/login' &&
    /\/login(?:\.page)?(?:\?|$)/i.test(res.url || '') &&
    !trimmed.startsWith('{') &&
    !trimmed.startsWith('[')
  ) {
    return true
  }
  return false
}

function parseJsonResponse<T>(res: LitFetchResponse, endpoint: string): T {
  if (looksLikeLoginPage(res, endpoint)) {
    throw new LitAuthExpiredError()
  }
  if (res.status < 200 || res.status >= 300) {
    throw new LitApiError(`接口 ${endpoint} 请求失败（HTTP ${res.status}）`, { status: res.status })
  }
  const text = (res.text || '').trim()
  if (!text) {
    throw new LitApiError(`接口 ${endpoint} 返回空响应`, { status: res.status })
  }
  try {
    return JSON.parse(text) as T
  } catch {
    if (/^<|<!doctype/i.test(text)) {
      throw new LitAuthExpiredError('教务会话已失效（返回了 HTML 登录页）')
    }
    throw new LitApiError(`接口 ${endpoint} 返回内容不是有效 JSON`, { status: res.status })
  }
}

function formatYearMonth(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export class LitClient {
  readonly fetcher: LitFetcher
  readonly origin: string

  constructor(options: LitClientOptions) {
    this.fetcher = options.fetcher
    this.origin = (options.origin || LIT_ORIGIN).replace(/\/+$/, '')
  }

  private ref(path: string): string {
    return `${this.origin}${path.startsWith('/') ? path : `/${path}`}`
  }

  private async postForm<T>(
    path: string,
    params: Record<string, string | number | undefined | null>,
    refererPath: string,
    signal?: AbortSignal
  ): Promise<T> {
    const res = await this.fetcher.request({
      path,
      method: 'POST',
      headers: { ...LIT_AJAX_HEADERS },
      body: encodeForm(params),
      referer: this.ref(refererPath),
      responseType: 'text',
      signal
    })
    return parseJsonResponse<T>(res, path)
  }

  /** 1. 初始化会话：GET /（获取初始 JSESSIONID） */
  async initSession(signal?: AbortSignal): Promise<void> {
    const res = await this.fetcher.request({
      path: '/',
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      referer: this.ref('/'),
      responseType: 'text',
      signal
    })
    if (res.status < 200 || res.status >= 400) {
      throw new LitApiError(`初始化教务会话失败（HTTP ${res.status}）`, { status: res.status })
    }
  }

  /** 2. 获取验证码：GET /yzm?d=<毫秒时间戳>（与登录请求共享同一个 Cookie） */
  async getCaptcha(signal?: AbortSignal): Promise<{ dataUrl: string; contentType: string }> {
    const res = await this.fetcher.request({
      path: `/yzm?d=${Date.now()}`,
      method: 'GET',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/*,*/*;q=0.8'
      },
      referer: this.ref('/'),
      responseType: 'binary',
      signal
    })
    if (res.status < 200 || res.status >= 300 || !res.base64) {
      throw new LitApiError(`获取验证码失败（HTTP ${res.status}）`, { status: res.status })
    }
    const mime = (res.contentType || 'image/jpeg').split(';')[0].trim() || 'image/jpeg'
    return {
      dataUrl: `data:${mime};base64,${res.base64}`,
      contentType: mime
    }
  }

  /** 3. 账密登录：POST /new/login */
  async login(
    account: string,
    password: string,
    verifycode: string,
    signal?: AbortSignal
  ): Promise<LitLoginOutcome> {
    const trimmedAccount = account.trim()
    const trimmedCode = verifycode.trim()
    const encryptedPwd = encryptLitPassword(password, trimmedCode)

    const envelope = await this.postForm<LitApiEnvelope<LitLoginData>>(
      '/new/login',
      {
        account: trimmedAccount,
        pwd: encryptedPwd,
        verifycode: trimmedCode
      },
      '/',
      signal
    )

    const code = Number(envelope?.code)
    const message = String(envelope?.message || envelope?.msg || '')
    const url = typeof envelope?.data?.url === 'string' ? envelope.data.url : undefined

    if (code === 0) {
      return { ok: true, code: 0, message: message || '登录成功', url }
    }
    if (code === -302) {
      return {
        ok: false,
        code: -302,
        message: message || '需要完成二次扫码验证（/new/login/auth）',
        url: url || '/new/login/auth',
        requiresSecondAuth: true
      }
    }
    return {
      ok: false,
      code: Number.isFinite(code) ? code : -1,
      message: message || '验证码或账号密码错误',
      url
    }
  }

  /** 4. 学期与教学周日历：POST /new/curMonthXnxq */
  async getCurMonthCalendar(month?: string, signal?: AbortSignal): Promise<LitCalendarDay[]> {
    const targetMonth = month || formatYearMonth(new Date())
    const envelope = await this.postForm<LitApiEnvelope<LitCalendarDay[]>>(
      '/new/curMonthXnxq',
      { month: targetMonth },
      '/new/welcome.page',
      signal
    )
    if (Number(envelope?.code) !== 0) {
      const msg = String(envelope?.message || envelope?.msg || '获取教学周日历失败')
      if (/登录|超时|过期|未认证/.test(msg)) throw new LitAuthExpiredError(msg)
      throw new LitApiError(msg, { apiCode: Number(envelope?.code) })
    }
    return Array.isArray(envelope.data) ? envelope.data : []
  }

  /** 5. 个人周课表：POST /new/student/xsgrkb/getCalendarWeekDatas */
  async getCalendarWeekDatas(
    params: { xnxqdm: string; zc?: string | number; d1: string; d2: string },
    signal?: AbortSignal
  ): Promise<LitWeekCourseRow[]> {
    const envelope = await this.postForm<LitApiEnvelope<LitWeekCourseRow[]>>(
      '/new/student/xsgrkb/getCalendarWeekDatas',
      {
        xnxqdm: params.xnxqdm,
        zc: params.zc === undefined || params.zc === null ? '' : String(params.zc),
        d1: params.d1,
        d2: params.d2
      },
      '/new/student/xsgrkb/main.page',
      signal
    )
    if (Number(envelope?.code) !== 0) {
      const msg = String(envelope?.message || envelope?.msg || '获取个人课表失败')
      if (/登录|超时|过期|未认证/.test(msg)) throw new LitAuthExpiredError(msg)
      throw new LitApiError(msg, { apiCode: Number(envelope?.code) })
    }
    return Array.isArray(envelope.data) ? envelope.data : []
  }

  /** 6. 整周/实践环节课表：POST /new/student/xsgrkb/zthbDatas */
  async getPracticeDatas(xnxqdm: string, signal?: AbortSignal): Promise<LitEasyUiResponse<LitPracticeRow>> {
    const data = await this.postForm<LitEasyUiResponse<LitPracticeRow>>(
      '/new/student/xsgrkb/zthbDatas',
      {
        ui: 'student',
        xnxqdm
      },
      '/new/student/xsgrkb/main.page',
      signal
    )
    const rows = Array.isArray(data?.rows) ? data.rows : []
    const total = Number.isFinite(Number(data?.total)) ? Number(data.total) : rows.length
    return { total, rows }
  }

  /** 7. 课程成绩查询：POST /new/student/xskccj/kccjDatas */
  async getGrades(
    opts: { xnxqdm?: string; page?: number; rows?: number } = {},
    signal?: AbortSignal
  ): Promise<LitEasyUiResponse<LitGradeRow>> {
    const data = await this.postForm<LitEasyUiResponse<LitGradeRow>>(
      '/new/student/xskccj/kccjDatas',
      {
        xnxqdm: opts.xnxqdm ?? '',
        source: 'kccjlist',
        primarySort: ' cjdm desc ',
        page: opts.page ?? 1,
        rows: opts.rows ?? 500,
        sort: 'xnxqdm,kcmc',
        order: 'asc'
      },
      '/new/student/xskccj/kccjlist.page',
      signal
    )
    const rows = Array.isArray(data?.rows) ? data.rows : []
    const total = Number.isFinite(Number(data?.total)) ? Number(data.total) : rows.length
    return { total, rows }
  }

  /** 7.5 考试安排查询：按乘方常见考务端点顺序探测 */
  async getExams(
    opts: { xnxqdm?: string; page?: number; rows?: number } = {},
    signal?: AbortSignal
  ): Promise<{ total: number; rows: LitExamRow[]; endpoint: string }> {
    const candidates: Array<{ path: string; referer: string; form: Record<string, string | number> }> = [
      {
        path: '/new/student/xsksap/xsksapDatas',
        referer: '/new/student/xsksap/main.page',
        form: {
          xnxqdm: opts.xnxqdm ?? '',
          page: opts.page ?? 1,
          rows: opts.rows ?? 100
        }
      },
      {
        path: '/new/student/xsksrw/paginateXsksrw',
        referer: '/new/student/xsksrw/main.page',
        form: {
          xnxqdm: opts.xnxqdm ?? '',
          page: opts.page ?? 1,
          rows: opts.rows ?? 100
        }
      },
      {
        path: '/new/student/xsks/xsksDatas',
        referer: '/new/student/xsks/main.page',
        form: {
          xnxqdm: opts.xnxqdm ?? '',
          page: opts.page ?? 1,
          rows: opts.rows ?? 100
        }
      }
    ]

    let lastErr: unknown = null
    for (const cand of candidates) {
      try {
        const raw = await this.postForm<
          LitEasyUiResponse<LitExamRow> | LitApiEnvelope<LitExamRow[] | LitEasyUiResponse<LitExamRow>>
        >(cand.path, cand.form, cand.referer, signal)

        if (raw && typeof raw === 'object') {
          if ('rows' in raw && Array.isArray(raw.rows)) {
            const total = Number.isFinite(Number(raw.total)) ? Number(raw.total) : raw.rows.length
            return { total, rows: raw.rows, endpoint: cand.path }
          }
          if ('code' in raw) {
            if (Number(raw.code) !== 0) {
              const msg = String(raw.message || raw.msg || '获取考试安排失败')
              if (/登录|超时|过期|未认证/.test(msg)) throw new LitAuthExpiredError(msg)
              lastErr = new LitApiError(msg, { apiCode: Number(raw.code) })
              continue
            }
            if (Array.isArray(raw.data)) {
              return { total: raw.data.length, rows: raw.data, endpoint: cand.path }
            }
            if (raw.data && typeof raw.data === 'object' && Array.isArray((raw.data as LitEasyUiResponse<LitExamRow>).rows)) {
              const d = raw.data as LitEasyUiResponse<LitExamRow>
              const total = Number.isFinite(Number(d.total)) ? Number(d.total) : d.rows.length
              return { total, rows: d.rows, endpoint: cand.path }
            }
          }
        }
      } catch (err) {
        if (err instanceof LitAuthExpiredError) throw err
        lastErr = err
      }
    }
    throw lastErr instanceof Error ? lastErr : new LitApiError('教务考试查询接口暂不可用')
  }

  /** 8. 未读通知：POST /new/notice/getNotRead */
  async getUnreadNotices(
    opts: { page?: number; rows?: number } = {},
    signal?: AbortSignal
  ): Promise<LitNoticeRow[]> {
    const raw = await this.postForm<
      LitEasyUiResponse<LitNoticeRow> | LitApiEnvelope<LitNoticeRow[] | LitEasyUiResponse<LitNoticeRow>>
    >(
      '/new/notice/getNotRead',
      {
        page: opts.page ?? 1,
        rows: opts.rows ?? 2000
      },
      '/new/welcome.page',
      signal
    )
    if (raw && typeof raw === 'object') {
      if ('rows' in raw && Array.isArray(raw.rows)) return raw.rows
      if ('code' in raw) {
        if (Number(raw.code) !== 0) {
          const msg = String(raw.message || raw.msg || '获取未读通知失败')
          if (/登录|超时|过期|未认证/.test(msg)) throw new LitAuthExpiredError(msg)
          throw new LitApiError(msg, { apiCode: Number(raw.code) })
        }
        if (Array.isArray(raw.data)) return raw.data
        if (raw.data && typeof raw.data === 'object' && Array.isArray((raw.data as LitEasyUiResponse<LitNoticeRow>).rows)) {
          return (raw.data as LitEasyUiResponse<LitNoticeRow>).rows
        }
      }
    }
    return []
  }

  /** 9. 退出登录：GET /new/logout */
  async logout(signal?: AbortSignal): Promise<void> {
    try {
      await this.fetcher.request({
        path: '/new/logout',
        method: 'GET',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'
        },
        referer: this.ref('/new/welcome.page'),
        responseType: 'text',
        signal
      })
    } finally {
      await this.fetcher.clearCookies?.()
    }
  }
}
