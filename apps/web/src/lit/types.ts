/**
 * 洛阳理工学院教务管理系统（广州乘方科技 / 乘方教务）原始接口契约类型定义
 * Base URL: https://lljw.lit.edu.cn
 */

/** 乘方教务通用 JSON 响应包裹 */
export interface LitApiEnvelope<T = unknown> {
  code: number
  data?: T
  message?: string
  msg?: string
}

/** EasyUI DataGrid 分页响应 */
export interface LitEasyUiResponse<T = Record<string, unknown>> {
  total: number
  rows: T[]
}

/** 账密登录响应 data */
export interface LitLoginData {
  url?: string
  [key: string]: unknown
}

/** 学期与教学周日历单日条目（POST /new/curMonthXnxq） */
export interface LitCalendarDay {
  /** 日期 YYYY-MM-DD */
  rq: string
  /** 学年学期代码，如 "202601" */
  xnxqdm: string
  /** 教学周次（从 1 开始） */
  zc: number | string
  /** 星期序号（1=周一 ~ 7=周日） */
  xqxh: number | string
  /** 星期名称，如 "星期一" */
  xqmc?: string
  /** 状态标记 */
  zt?: string | number
}

/** 个人周课表单条记录（POST /new/student/xsgrkb/getCalendarWeekDatas） */
export interface LitWeekCourseRow {
  /** 课程名称 */
  kcmc?: string
  /** 课程编号 / 代码 / 任务代码 */
  kcbh?: string
  kcdm?: string
  kcrwdm?: string
  jxbmc?: string
  bjmc?: string
  /** 任课教师 */
  teaxms?: string
  jsmc?: string
  xm?: string
  /** 星期（1=周一 ~ 7=周日）；严禁使用 qsxq（1=周日 ~ 7=周六） */
  xq: number | string
  /** 注意：保留字段声明仅供防误用提示，业务代码禁止读取 qsxq */
  qsxq?: number | string
  /** 逗号分隔且可能乱序的周次字符串，如 "3,1,5,7" */
  zc?: string
  /** 起始节次，如 "01" ~ "08" */
  ps?: string | number
  /** 结束节次，如 "02" ~ "08" */
  pe?: string | number
  /** 起始时间，可能为 "HH:mm"、"HH:mm:ss" 或 "YYYY-MM-DD HH:mm:ss" */
  qssj?: string
  /** 结束时间 */
  jssj?: string
  /** 默认教学场地名称 */
  jxcdmc?: string
  jxcdmcs?: string
  /** 逐周教室明细，如 "XC110-7,XB109-11" */
  jxcdmc2?: string
  /** 是否不安排教学场地："1" 时场地可能为空（如体育/实验课） */
  bapjxcd?: string | number
  /** 学分、学时、分类、考核方式 */
  xf?: string | number
  zxs?: string | number
  kclbmc?: string
  kcdlmc?: string
  khfsmc?: string
  sknrjj?: string
  bz?: string
  [key: string]: unknown
}

/** 整周/实践环节课表记录（POST /new/student/xsgrkb/zthbDatas） */
export interface LitPracticeRow {
  kcdm?: string
  kcbh?: string
  kcrwdm?: string
  kcmc?: string
  /** 指导教师 / 任课教师 */
  teaxms?: string
  zdjs?: string
  jsmc?: string
  /** 地点 */
  jxcdmc?: string
  dd?: string
  /** 单位类型："周"（qsrq/jsrq 为周次）或 "天"（qsrq/jsrq 为 YYYY-MM-DD 日期） */
  xslxmc?: string
  qsrq?: string | number
  jsrq?: string | number
  xnxqdm?: string
  xf?: string | number
  zxs?: string | number
  bz?: string
  sm?: string
  [key: string]: unknown
}

/** 课程成绩单条记录（POST /new/student/xskccj/kccjDatas） */
export interface LitGradeRow {
  /** 成绩记录 ID */
  cjdm: string | number
  /** 学年学期代码，如 "202502" */
  xnxqdm?: string
  /** 学年学期名称，如 "2025-2026-2" */
  xnxqmc?: string
  /** 课程名称 */
  kcmc?: string
  /** 课程分类 */
  kcdlmc?: string
  /** 修读方式（必修/任选等） */
  xdfsmc?: string
  /** 学分 */
  xf?: string | number
  /** 展示总成绩（如 "91" 或 "良好"） */
  zcj?: string | number
  /** 折算数值分 */
  zcjfs?: string | number
  /** 绩点 */
  cjjd?: string | number
  /** 成绩方式（百分制/五级制等） */
  cjfsmc?: string
  /** 是否有效："1" 表示有效 */
  isactive?: string | number
  [key: string]: unknown
}

export interface LitExamRow {
  kcmc?: string
  kcbh?: string
  kcdm?: string
  ksrq?: string
  kssj?: string
  kssd?: string
  ksjcsj?: string
  jxcdmc?: string
  ksdd?: string
  cdmc?: string
  zwh?: string | number
  kszw?: string | number
  zw?: string | number
  ksfs?: string
  kslx?: string
  kszt?: string
  xnxqdm?: string
  xqmc?: string
  bz?: string
  [key: string]: unknown
}

/** 未读通知单条记录（POST /new/notice/getNotRead） */
export interface LitNoticeRow {
  id?: string | number
  ggdm?: string | number
  tzdm?: string | number
  xxdm?: string | number
  bt?: string
  ggbt?: string
  xxbt?: string
  title?: string
  fbsj?: string
  cjsj?: string
  fssj?: string
  createTime?: string
  date?: string
  fbdw?: string
  fbr?: string
  dept?: string
  ggnr?: string
  xxnr?: string
  nr?: string
  content?: string
  url?: string
  [key: string]: unknown
}
