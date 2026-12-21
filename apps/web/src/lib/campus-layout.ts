/**
 * 校园栏目模块配置与自定义持久化
 * - 一级菜单（校园主页）默认放置：宿舍电费、一卡通 · 水控
 * - 其余已有模块默认收纳在二级菜单（更多校园服务），用户可自由增删与调整顺序
 */

export type CampusModuleId = 'dorm' | 'card' | 'taobao-pickup' | 'pdd-pickup' | 'notices' | 'grades' | 'exams' | 'calendar'

export type CampusModuleTone = 'teal' | 'amber' | 'rose' | 'indigo' | 'violet' | 'sky'

export type CampusModuleMeta = {
  id: CampusModuleId
  title: string
  shortDesc: string
  icon: string
  tone: CampusModuleTone
}

export const ALL_CAMPUS_MODULES: readonly CampusModuleMeta[] = [
  { id: 'dorm', title: '宿舍电费', shortDesc: '洛理智慧用电余量与购电', icon: 'bolt', tone: 'teal' },
  { id: 'card', title: '一卡通 · 水控', shortDesc: '校园卡余额与 NCT 水控', icon: 'card', tone: 'amber' },
  { id: 'taobao-pickup', title: '淘宝取件码', shortDesc: '一键直达淘宝菜鸟身份码', icon: 'package', tone: 'amber' },
  { id: 'pdd-pickup', title: '拼多多取件码', shortDesc: '一键直达拼多多取件身份码', icon: 'package', tone: 'rose' },
  { id: 'notices', title: '教务通知', shortDesc: '校内教务公告与正文离线读', icon: 'bell', tone: 'rose' },
  { id: 'grades', title: '成绩查询', shortDesc: '历年课程成绩与加权绩点', icon: 'cap', tone: 'indigo' },
  { id: 'exams', title: '考试安排', shortDesc: '期末考场、时间与座位号', icon: 'clock', tone: 'violet' },
  { id: 'calendar', title: '校历查询', shortDesc: '学期教学周、月历与作息表', icon: 'calendar', tone: 'sky' }
] as const

export const DEFAULT_CAMPUS_HOME_MODULES: readonly CampusModuleId[] = ['dorm', 'card', 'taobao-pickup', 'pdd-pickup'] as const

const STORAGE_KEY = 'llp_campus_home_modules_v2'
const VALID_IDS = new Set<string>(ALL_CAMPUS_MODULES.map((m) => m.id))

export function getCampusModuleMeta(id: CampusModuleId): CampusModuleMeta {
  return ALL_CAMPUS_MODULES.find((m) => m.id === id) || ALL_CAMPUS_MODULES[0]
}

export function normalizeCampusHomeModules(raw: unknown): CampusModuleId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_CAMPUS_HOME_MODULES]
  const seen = new Set<CampusModuleId>()
  const out: CampusModuleId[] = []
  for (const item of raw) {
    if (typeof item === 'string' && VALID_IDS.has(item)) {
      const id = item as CampusModuleId
      if (!seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
  }
  return out
}

export function readCampusHomeModules(): CampusModuleId[] {
  try {
    if (typeof localStorage === 'undefined') return [...DEFAULT_CAMPUS_HOME_MODULES]
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return [...DEFAULT_CAMPUS_HOME_MODULES]
    return normalizeCampusHomeModules(JSON.parse(raw))
  } catch {
    return [...DEFAULT_CAMPUS_HOME_MODULES]
  }
}

export function writeCampusHomeModules(ids: CampusModuleId[]): CampusModuleId[] {
  const normalized = normalizeCampusHomeModules(ids)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    }
  } catch {
    /* ignore storage quota */
  }
  return normalized
}

export function getSecondaryCampusModules(homeIds: readonly CampusModuleId[]): CampusModuleId[] {
  const pinned = new Set(homeIds)
  return ALL_CAMPUS_MODULES.map((m) => m.id).filter((id) => !pinned.has(id))
}

export function toggleCampusModule(homeIds: readonly CampusModuleId[], id: CampusModuleId): CampusModuleId[] {
  if (homeIds.includes(id)) {
    return homeIds.filter((item) => item !== id)
  }
  return [...homeIds, id]
}

export function moveCampusModule(
  homeIds: readonly CampusModuleId[],
  id: CampusModuleId,
  direction: -1 | 1
): CampusModuleId[] {
  const idx = homeIds.indexOf(id)
  if (idx < 0) return [...homeIds]
  const nextIdx = idx + direction
  if (nextIdx < 0 || nextIdx >= homeIds.length) return [...homeIds]
  const next = [...homeIds]
  const [picked] = next.splice(idx, 1)
  next.splice(nextIdx, 0, picked)
  return next
}
