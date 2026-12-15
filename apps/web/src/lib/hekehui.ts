import { Capacitor, CapacitorHttp } from '@capacitor/core'
import fallbackCatalogRaw from '../../../hekehui/data/catalog.json'

export const HEKEHUI_CATALOG_ENDPOINT = 'https://files.luoyangcampus.cn/catalog.json'

export const STUDY_DISCIPLINES = [
  '高等数学与理化',
  '计算机与软件',
  '机械与车辆',
  '电子与电气',
  '外语与四六级',
  '思政与人文通识',
  '经管与法学',
  '医学与农林',
  '考研与学科竞赛'
] as const

export type StudyDiscipline = (typeof STUDY_DISCIPLINES)[number]

export type FeedItemType = 'announcement' | 'resource' | 'job' | 'ai'

export interface FeaturedItem {
  id: string
  tag: string
  title: string
  subtitle: string
  targetType: FeedItemType
  targetId: string
  accentHint?: 'blue' | 'vermilion' | 'celadon' | 'amber' | 'violet'
  publishedAt: string
}

export interface AnnouncementItem {
  id: string
  title: string
  department: string
  category: string
  summary: string
  content: string
  pinned: boolean
  publishedAt: string
  sourceUrl?: string
}

export interface ResourceItem {
  id: string
  title: string
  discipline: StudyDiscipline
  course: string
  materialType: string
  fileType: 'pdf' | 'docx'
  fileSizeBytes: number
  year: string
  summary: string
  r2Url: string
  publishedAt: string
}

export interface JobItem {
  id: string
  title: string
  company: string
  tier: 'A' | 'B' | 'C'
  isVacationSpecial: boolean
  salaryText: string
  settlement: string
  location: string
  workTime: string
  summary: string
  requirements: string
  contact: string
  licenseImageUrl: string
  auditNote: string
  publishedAt: string
}

export type AiCategory = '全部' | '模型动态' | '科研效率' | '编程工具' | '校园实践'

export interface AiNewsItem {
  id: string
  title: string
  category: Exclude<AiCategory, '全部'>
  summary: string
  keyPoints: string[]
  content: string
  sourceName: string
  sourceUrl: string
  publishedAt: string
}

export interface CampusCatalog {
  schemaVersion: number
  updatedAt: string
  featured: FeaturedItem[]
  announcements: AnnouncementItem[]
  resources: ResourceItem[]
  jobs: JobItem[]
  aiNews: AiNewsItem[]
}

export interface GpaCourseEntry {
  id: string
  name: string
  credits: number
  score: number
}

const CATALOG_DATA_KEY = 'hekehui:catalog:data:v1'
const CATALOG_ETAG_KEY = 'hekehui:catalog:etag:v1'
const CATALOG_SYNCED_AT_KEY = 'hekehui:catalog:syncedAt:v1'
const FAVORITES_KEY = 'hekehui:favorites:v1'
const GPA_COURSES_KEY = 'hekehui:gpa:courses:v1'
const CATALOG_SYNC_COOLDOWN_MS = 5 * 60 * 1000

export const FALLBACK_CATALOG = fallbackCatalogRaw as unknown as CampusCatalog

let memoryCatalogState: {
  catalog: CampusCatalog
  etag: string | null
  syncedAt: string | null
  hasLocalCache: boolean
  lastCheckMs: number
} | null = null

function isValidCatalogShape(value: unknown): value is CampusCatalog {
  if (!value || typeof value !== 'object') return false
  const c = value as Partial<CampusCatalog>
  return (
    typeof c.schemaVersion === 'number' &&
    typeof c.updatedAt === 'string' &&
    Array.isArray(c.featured) &&
    Array.isArray(c.announcements) &&
    Array.isArray(c.resources) &&
    Array.isArray(c.jobs) &&
    Array.isArray(c.aiNews)
  )
}

export function readCachedHekehuiCatalog(): {
  catalog: CampusCatalog
  etag: string | null
  syncedAt: string | null
  hasLocalCache: boolean
} {
  if (memoryCatalogState) {
    return {
      catalog: memoryCatalogState.catalog,
      etag: memoryCatalogState.etag,
      syncedAt: memoryCatalogState.syncedAt,
      hasLocalCache: memoryCatalogState.hasLocalCache
    }
  }
  try {
    const raw = localStorage.getItem(CATALOG_DATA_KEY)
    const etag = localStorage.getItem(CATALOG_ETAG_KEY)
    const syncedAt = localStorage.getItem(CATALOG_SYNCED_AT_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isValidCatalogShape(parsed)) {
        memoryCatalogState = { catalog: parsed, etag, syncedAt, hasLocalCache: true, lastCheckMs: 0 }
        return { catalog: parsed, etag, syncedAt, hasLocalCache: true }
      }
    }
  } catch {
    // ignore storage errors
  }
  memoryCatalogState = { catalog: FALLBACK_CATALOG, etag: null, syncedAt: null, hasLocalCache: false, lastCheckMs: 0 }
  return { catalog: FALLBACK_CATALOG, etag: null, syncedAt: null, hasLocalCache: false }
}

function saveCatalogCache(catalog: CampusCatalog, etag: string | null, syncedAt: string): void {
  memoryCatalogState = {
    catalog,
    etag,
    syncedAt,
    hasLocalCache: true,
    lastCheckMs: Date.now()
  }
  try {
    localStorage.setItem(CATALOG_DATA_KEY, JSON.stringify(catalog))
    localStorage.setItem(CATALOG_SYNCED_AT_KEY, syncedAt)
    if (etag) localStorage.setItem(CATALOG_ETAG_KEY, etag)
  } catch {
    // ignore quota errors
  }
}

export function shouldAutoSyncHekehui(): boolean {
  if (!memoryCatalogState) return true
  return Date.now() - memoryCatalogState.lastCheckMs >= CATALOG_SYNC_COOLDOWN_MS
}

export interface HekehuiSyncResult {
  catalog: CampusCatalog
  source: 'remote-updated' | 'remote-not-modified' | 'offline-fallback'
  syncedAt: string
  error?: string
}

export async function syncHekehuiCatalog(force = false): Promise<HekehuiSyncResult> {
  const cached = readCachedHekehuiCatalog()
  const nowIso = new Date().toISOString()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (!force && cached.etag) headers['If-None-Match'] = cached.etag

  try {
    let status = 0
    let payload: unknown = null
    let nextEtag: string | null = cached.etag

    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url: HEKEHUI_CATALOG_ENDPOINT,
        headers,
        connectTimeout: 10000,
        readTimeout: 10000
      })
      status = res.status
      const resHeaders = res.headers || {}
      const rawEtag = resHeaders.etag || resHeaders.ETag || resHeaders.Etag
      if (typeof rawEtag === 'string' && rawEtag) nextEtag = rawEtag
      if (status === 200) {
        payload = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      }
    } else {
      const res = await fetch(HEKEHUI_CATALOG_ENDPOINT, {
        headers,
        cache: 'no-store'
      })
      status = res.status
      const rawEtag = res.headers.get('etag')
      if (rawEtag) nextEtag = rawEtag
      if (status === 200) {
        payload = await res.json()
      }
    }

    if (status === 304) {
      saveCatalogCache(cached.catalog, nextEtag, nowIso)
      return { catalog: cached.catalog, source: 'remote-not-modified', syncedAt: nowIso }
    }
    if (status === 200 && isValidCatalogShape(payload)) {
      saveCatalogCache(payload, nextEtag, nowIso)
      return { catalog: payload, source: 'remote-updated', syncedAt: nowIso }
    }
    throw new Error(`HTTP ${status || 'ERR'}`)
  } catch (err) {
    return {
      catalog: cached.catalog,
      source: 'offline-fallback',
      syncedAt: cached.syncedAt || nowIso,
      error: err instanceof Error ? err.message : '网络暂不可用，已展示缓存资料'
    }
  }
}

/** 拉取远程文档二进制（优先 fetch，Android WebView 如遇 CORS 限制自动回退 CapacitorHttp） */
export async function fetchDocumentArrayBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (!/^https:\/\/files\.luoyangcampus\.cn\//i.test(url)) {
    throw new Error('不支持的文档来源地址')
  }
  try {
    const res = await fetch(url, { signal })
    if (res.ok) {
      return await res.arrayBuffer()
    }
    if (!Capacitor.isNativePlatform()) {
      throw new Error(`文件拉取失败（HTTP ${res.status}）`)
    }
  } catch (err) {
    if (signal?.aborted) throw err
    if (!Capacitor.isNativePlatform()) throw err
  }

  // Android 原生兜底：绕过 WebView CORS
  const nativeRes = await CapacitorHttp.get({
    url,
    responseType: 'arraybuffer',
    connectTimeout: 20000,
    readTimeout: 30000
  })
  if (nativeRes.status < 200 || nativeRes.status >= 300) {
    throw new Error(`文件拉取失败（HTTP ${nativeRes.status}）`)
  }
  const raw = nativeRes.data
  if (raw instanceof ArrayBuffer) return raw
  if (typeof raw === 'string') {
    const binary = atob(raw)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  }
  throw new Error('文档数据格式异常')
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知大小'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function readHekehuiFavorites(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function writeHekehuiFavorites(ids: string[]): string[] {
  const unique = [...new Set(ids)]
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(unique))
  } catch {
    // ignore
  }
  return unique
}

const DEFAULT_GPA_COURSES: GpaCourseEntry[] = [
  { id: 'gpa-1', name: '高等数学 A', credits: 5.5, score: 86 },
  { id: 'gpa-2', name: '大学英语', credits: 3.5, score: 84 },
  { id: 'gpa-3', name: '程序设计基础', credits: 3.0, score: 91 }
]

export function readGpaCourses(): GpaCourseEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GPA_COURSES_KEY) || 'null')
    if (Array.isArray(raw)) {
      return raw.filter(
        (c): c is GpaCourseEntry =>
          c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isFinite(c.credits) && Number.isFinite(c.score)
      )
    }
  } catch {
    // ignore
  }
  return DEFAULT_GPA_COURSES
}

export function writeGpaCourses(list: GpaCourseEntry[]): void {
  try {
    localStorage.setItem(GPA_COURSES_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

/** 河科大标准 5.0 绩点换算（60 分对应 1.0，每 +1 分 +0.1，最高 5.0；不及格 0）与 4.0 换算 */
export function scoreToGpa5(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  return Math.min(5, Math.max(1, (score - 50) / 10))
}

export function scoreToGpa4(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  if (score >= 90) return 4.0
  if (score >= 85) return 3.7
  if (score >= 82) return 3.3
  if (score >= 78) return 3.0
  if (score >= 75) return 2.7
  if (score >= 72) return 2.3
  if (score >= 68) return 2.0
  if (score >= 64) return 1.5
  return 1.0
}

export function summarizeGpa(courses: GpaCourseEntry[]) {
  let totalCredits = 0
  let weightedScore = 0
  let weightedGpa5 = 0
  let weightedGpa4 = 0
  for (const c of courses) {
    if (c.credits <= 0) continue
    totalCredits += c.credits
    weightedScore += c.score * c.credits
    weightedGpa5 += scoreToGpa5(c.score) * c.credits
    weightedGpa4 += scoreToGpa4(c.score) * c.credits
  }
  return {
    totalCredits,
    avgScore: totalCredits > 0 ? weightedScore / totalCredits : 0,
    gpa5: totalCredits > 0 ? weightedGpa5 / totalCredits : 0,
    gpa4: totalCredits > 0 ? weightedGpa4 / totalCredits : 0
  }
}
