import type { ChangelogEntry } from '../updater.ts'

/** 打包内置的历史发布日志快照（用于离线兜底与首屏秒开，在线时由 update-manifest.json 覆盖刷新） */
export const BUNDLED_CHANGELOG: ChangelogEntry[] = [
  {
    channel: 'stable',
    versionCode: 59,
    versionName: '1.1.3',
    notes:
      '1. 修复首次进入 NCT 水控偶发 404 的问题：进入前自动校验并静默续签一卡通会话，原生浏览器同步透传 Referer 并支持首跳 404 自动单次自愈\n2. 统一底层架构与隐藏 WebView 全局串行队列，解决一卡通、宿舍电费与学习通并发续签冲突，严格分离清理缓存与登录态 Cookie\n3. 切断冷启动与「我的」页历史遗留外连请求，优化快照防抖与路由按需分包加载，首屏 JS 解析体积大幅缩减'
  },
  {
    channel: 'stable',
    versionCode: 58,
    versionName: '1.1.2',
    notes:
      '1. 修复应用内「检查更新」无法检出新版本的问题，同步优化历史发布日志与 GitHub Releases 归档跳转\n2. 完善版本发布流程，后续版本发布后自动同步云端更新清单与安装包校验信息'
  },
  {
    channel: 'stable',
    versionCode: 57,
    versionName: '1.1.1',
    notes:
      '1. 优化校园一卡通余额缓存提示，会话过期时保留上次余额并可直接打开 NCT 水控\n2. 校园页面下拉刷新与教务通知检查解耦，不再弹出「教务会话已过期」，教务通知改为按需手动刷新\n3. 增强统一身份认证（CAS）静默续签机制，提升一卡通与宿舍电费会话稳定性'
  },
  {
    channel: 'stable',
    versionCode: 56,
    versionName: '1.1.0',
    notes:
      '1. 拼多多取件身份码支持一键直达拼多多 App 取件页面，告别浏览器拦截\n2. 修复智慧用电等校园门户登录滑块验证码缩放异常或无法显示的问题\n3. 修复学习通考试页内嵌框架高度塌陷、无法滑动及课程资料页排版显示问题'
  },
  {
    channel: 'stable',
    versionCode: 55,
    versionName: '1.0.0',
    notes:
      '1. 洛理派首个正式版本发布，面向洛阳理工学院定制打造全新洛理青瓷视觉主题\n2. 完整适配洛阳理工教务课表、成绩查询、考试安排、校园一卡通（NCT 水控）与宿舍电费查询\n3. 集成学习通待办与课程资料、校园通知阅读及快递取件码快捷入口'
  }
]
