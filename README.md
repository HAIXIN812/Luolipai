# 洛理派（LuoLiPai）· 洛阳理工学院校园助手

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

一款面向**洛阳理工学院**学生的轻量级校园日常助手，采用 **React + TypeScript + Capacitor Android** 架构，纯本地直连洛阳理工学院官方教务、智慧用电、校园一卡通与超星学习通，**无任何第三方中转服务器**，默认关闭云端统计与多余后台上报。

## 应用预览

> 预览图位置已预留，后续可将真机截图放至 `docs/gallery/` 并替换下方占位。

| 课表首页 | 成绩查询 | 校园服务（电费 / 一卡通 / 水控） | 超星学习通 |
| :---: | :---: | :---: | :---: |
| *（预留截图位 1）* | *（预留截图位 2）* | *（预留截图位 3）* | *（预留截图位 4）* |

## 核心功能

- **洛理课表与实践课**：直连洛阳理工乘方教务（`https://lljw.lit.edu.cn`），内置洛阳理工真实作息时间，自动识别跨周换教室、无场地课程与整周实践安排，支持桌面课表小组件与课前提醒。
- **全历史成绩与绩点查询**：自动分页并支持合并查询以往全部学期课程成绩，提供分学期筛选、搜索、明细展开及加权平均绩点（GPA）统计。
- **教务通知**：同步乘方教务未读通知并离线缓存。
- **超星学习通**：聚合未交作业、考试与课程待办，直观展示剩余天数倒计时，支持忽略指定课程与一键跳转学习通 App。
- **宿舍电费、校园一卡通与 NCT 水控**：直连洛理智慧用电（`zhyd.sec.lit.edu.cn`）与校园一卡通（`ecard.lit.edu.cn`），共享统一身份认证（`ids.lit.edu.cn`），一次扫码自动同步宿舍电量/金额/补助、校园卡余额，并支持应用内直达自助购电、用电明细、一卡通服务页与 NCT 水控。

## 技术栈

- **前端 UI**：React 18、TypeScript、Vite、原生 CSS 变量（浅色 / 深色 / 跟随系统）
- **移动端**：Capacitor 8 + 原生 Android 插件（`SchoolBrowserPlugin`、`SchoolCredentialsPlugin`、`AppUpdaterPlugin`）
- **本地存储**：本机加密存储（学习通凭据）、IndexedDB（通知缓存）、`localStorage`（首帧快照与偏好设置）

## 目录结构

```text
.
├── apps/
│   ├── web/                # React + TypeScript 主界面、洛阳理工适配层（src/lit/）与离线单测
│   └── desktop/            # Electron 桌面端适配
├── mobile/
│   └── android/            # Capacitor Android 工程与原生 Java 插件
├── .github/workflows/
│   └── android-apk.yml     # GitHub Actions 云端自动构建 Android APK
└── docs/                   # 文档与预览图目录
```

## 本地开发与构建

### 1. 安装依赖与运行 Web 本地联调

```bash
pnpm install
pnpm dev:web
```

- 浏览器打开 `http://localhost:5183` 即可联调洛阳理工学院教务管理系统（`https://lljw.lit.edu.cn`）。`apps/web/vite.config.ts` 已配置 `/lit-api` 反向代理与 `Set-Cookie` 重写，保障本地 `JSESSIONID` 会话正常维护。
- 打开 `http://localhost:5183/?preview=1` 可离线预览界面。
- Capacitor 真机运行时自动切换为基于 `CapacitorHttp` + `MemoryCookieJar` 的原生请求链路。

### 2. 类型检查与离线单元测试

```bash
pnpm typecheck
pnpm test
```

### 3. 构建 Android APK

- **云端自动打包（推荐）**：推送到 GitHub `main` 分支，或在仓库 **Actions → Build Android APK (洛理派)** 手动触发，构建完成后在底部 **Artifacts** 下载 `luolipai-debug-v1.0.apk`。
- **本地打包（需 JDK 21 + Android SDK 36）**：

```bash
pnpm build:web
cd mobile && npm ci && npm run sync
cd android && ./gradlew assembleDebug
```

## 隐私与免责声明

- 本项目为基于开源项目二次适配的非官方第三方校园工具，免费无广告，与洛阳理工学院官方及超星官方无隶属关系。
- 所有业务请求均由本机直接发往洛阳理工学院官方域名或超星官方接口，**不经过任何第三方中转服务器**，默认关闭外部统计与自动更新上报。
- 教务登录密码仅用于当次加密认证，不明文落盘保存；随时可在「我的 → 存储与账号安全」一键清除所有本地缓存与登录状态。

## License

[MIT](./LICENSE)
