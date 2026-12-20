# 洛理派（LuoLiPai）· 洛阳理工学院校园助手

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

一款面向**洛阳理工学院**学生的轻量级校园日常助手，基于开源项目 [**科小喵（kexiaomiao）**](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao) Fork 并深度适配构建。采用 **React + TypeScript + Capacitor Android** 架构，纯本地直连洛阳理工学院官方教务、智慧用电、校园一卡通与超星学习通，**无任何第三方中转服务器**，默认关闭云端统计与多余后台上报。

## 写在前面

> 起初是在抖音上刷到了「科小喵」这个开源项目，一眼就非常喜欢。作为一个并没有系统学过编程的普通同学，我抱着试试看的心态，借助 AI 一步步完成了洛阳理工学院教务、电费、一卡通等功能的移植与打磨。非常感谢「科小喵」项目作者大方开源并同意基于原项目适配本校，让更多洛阳理工的同学也能用上这样顺手的校园工具！

## 应用预览

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/gallery/chaoxing.jpg" alt="超星学习通待办与考试" width="220" /><br />
      <sub><b>超星学习通待办</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/gallery/grades.jpg" alt="历年成绩与加权绩点" width="220" /><br />
      <sub><b>历年成绩与绩点</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/gallery/ecard.jpg" alt="校园一卡通与 NCT 水控" width="220" /><br />
      <sub><b>校园一卡通 · NCT 水控</b></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/gallery/dorm-power.jpg" alt="宿舍电费 · 洛理智慧用电" width="220" /><br />
      <sub><b>宿舍电费 · 智慧用电</b></sub>
    </td>
  </tr>
</table>

## 核心功能

- **洛理课表与实践课**：直连洛阳理工乘方教务（`https://lljw.lit.edu.cn`），内置洛阳理工真实作息时间，自动识别跨周换教室、无场地课程与整周实践安排，支持桌面课表小组件与课前提醒。
- **全历史成绩与绩点查询**：自动分页并支持合并查询以往全部学期课程成绩，提供分学期筛选、搜索、明细展开及加权平均绩点（GPA）统计。
- **考试安排与校历查询**：支持本学期考场、时间与座位号查询，以及交互式月历、全学期 1–20 周速览与洛理作息时间表。
- **教务通知**：同步乘方教务未读通知并离线缓存，支持应用内查看原文。
- **超星学习通**：聚合未交作业、考试与课程待办，直观展示截止提醒，支持忽略指定课程与一键跳转学习通 App。
- **宿舍电费、校园一卡通与 NCT 水控**：直连洛理智慧用电（`zhyd.sec.lit.edu.cn`）与校园一卡通（`ecard.lit.edu.cn`），共享统一身份认证（`ids.lit.edu.cn`），一次扫码自动同步宿舍电量/金额/补助、校园卡余额，并支持应用内直达自助购电、用电明细、一卡通服务页与 NCT 水控。
- **自定义校园主页与取件快捷入口**：校园一级主页默认展示宿舍电费、一卡通及快递取件码入口，支持自由勾选与排序，未置顶服务自动收纳到「更多校园服务」二级菜单。

## 技术栈

- **前端 UI**：React 19、TypeScript、Vite、洛理青瓷视觉体系（浅色 / 深色 / 跟随系统）
- **移动端**：Capacitor 8 + 原生 Android 插件（`cn.edu.lit.campusassistant`）
- **本地存储**：本机加密存储（学习通凭据）、IndexedDB（通知缓存）、`localStorage`（首帧快照与偏好设置，支持一键清除缓存）

## 目录结构

```text
.
├── apps/
│   ├── web/                # React + TypeScript 主界面、洛阳理工适配层（src/lit/）与离线单测
│   └── desktop/            # Electron 桌面端适配
├── mobile/
│   └── android/            # Capacitor Android 工程与原生 Java 插件（cn.edu.lit.campusassistant）
├── .github/workflows/
│   └── android-apk.yml     # GitHub Actions 云端自动构建 Android APK
└── docs/                   # 文档与真机预览图目录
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

## 开源鸣谢与合规声明

- 本项目基于开源项目 [**科小喵（kexiaomiao）**](https://github.com/asweopqvcbmbko-cmyk/kexiaomiao) 通过 Fork 二次开发并适配洛阳理工学院。
- 严格遵照原项目作者要求：**完整保留原仓库的 [MIT 开源协议](./LICENSE) 与原始版权署名（`Copyright (c) 2026 KeXiaoMiao Contributors`）**，且**已彻底移除全部原版赞赏码与交流群二维码**。
- 最后，再次衷心感谢 **「科小喵」原项目作者** 的慷慨开源与出色设计，同时也特别感谢 **Gemini 4 Neon** 在本项目改造、排错与打磨过程中的倾力协助！

## 隐私与免责声明

- 本项目为基于开源项目二次适配的非官方第三方校园工具，免费无广告，与洛阳理工学院官方及超星官方无隶属关系。
- 所有业务请求均由本机直接发往洛阳理工学院官方域名或超星官方接口，**不经过任何第三方中转服务器**，默认关闭外部统计与自动更新上报。
- 教务登录密码仅用于当次加密认证，不明文落盘保存；随时可在「我的 → 设置 → 存储与账号安全」或「关于应用」一键清除本地业务缓存与登录状态。

## License

[MIT](./LICENSE) — Copyright (c) 2026 KeXiaoMiao Contributors（原始项目）& LuoLiPai 适配贡献者
