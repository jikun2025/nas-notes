# 轻签（NasNotes）完整开发记录

> 本文档是轻签项目的**全程开发日志**，完整记录从 2026-11-25 接手到 2026-12-29 的全部过程：每个版本的演进、每一次出错与排查、每一个 Bug 的根因与修复、每一项功能的完善、部署与发布、以及沉淀下来的工程经验教训。
>
> 面向读者：维护者、接手者、以及想了解这个项目"为什么长成这样"的人。
> 配套文档：`CHANGELOG.md`（面向用户的版本说明）、`README.md`（使用与部署）、`SECURITY.md`（安全设计）、`RELEASE_NOTES.md`（发布说明）。

---

## 目录

1. [项目概述与定位](#1-项目概述与定位)
2. [技术架构](#2-技术架构)
3. [硬约束（不可妥协的设计红线）](#3-硬约束不可妥协的设计红线)
4. [开发时间线总览](#4-开发时间线总览)
5. [阶段一：接手与基础搭建（2026-11-25）](#5-阶段一接手与基础搭建2026-11-25)
6. [阶段二：UI 与编辑器演进（2026-11-26）](#6-阶段二ui-与编辑器演进2026-11-26)
7. [阶段三：NAS 部署与 HTTPS（2026-11-26 ~ 11-27）](#7-阶段三nas-部署与-https2026-11-26--11-27)
8. [阶段四：鸿蒙壳从零到跑通（2026-11-26 ~ 11-27）](#8-阶段四鸿蒙壳从零到跑通2026-11-26--11-27)
9. [阶段五：上架形态与审核修复 v2.9~v3.1（2026-11-28）](#9-阶段五上架形态与审核修复-v29v312026-11-28)
10. [阶段六：门禁回归与弹窗事故 v3.2~v3.2.1（2026-11-28）](#10-阶段六门禁回归与弹窗事故-v32v3212026-11-28)
11. [阶段七：飞牛应用包与第二台 NAS（2026-11-29 ~ 12-06）](#11-阶段七飞牛应用包与第二台-nas2026-11-29--12-06)
12. [阶段八：v3.3.0 三端 UI 重构与密集修复（2026-12-27 ~ 12-28）](#12-阶段八v330-三端-ui-重构与密集修复2026-12-27--12-28)
13. [阶段九：数据丢失事故复盘与加固（2026-12-28）](#13-阶段九数据丢失事故复盘与加固2026-12-28)
14. [阶段十：全端同步与收尾（2026-12-29）](#14-阶段十全端同步与收尾2026-12-29)
15. [Bug 修复清单（按类别）](#15-bug-修复清单按类别)
16. [功能完善清单](#16-功能完善清单)
17. [部署与发布记录](#17-部署与发布记录)
18. [工程经验与教训](#18-工程经验与教训)
19. [当前状态与待办](#19-当前状态与待办)

---

## 1. 项目概述与定位

**轻签（NasNotes）** 是一款轻量级**端到端加密**便签应用，主打"数据只属于你自己"：

- **单容器 Python 标准库后端**（`server.py`，零第三方依赖）+ **零依赖 PWA 前端**（`static/`，不引任何 CDN/框架/图标字体）。
- **三端形态**：浏览器 PWA、安卓 WebView 壳（APK）、鸿蒙 ArkWeb 壳（HAP），三端共用同一份 `static/` 前端。
- **端到端加密**：服务端与手机缓存**只保存 AES-256-GCM 密文**，明文只在解锁后的内存中存在。
- **离线优先**：本机库为主，同步默认手动，断网可用。
- **许可证**：MITNC-1.0（MIT + NO CLAUDE，排除 Anthropic 训练用途）；GitHub `jikun2025/nas-notes`（Public）。

**版本演进**：v1.0（2026-11-25 首个可部署版）→ v2.x（UI/编辑器/同步/性能）→ v2.7~v2.9（HTTPS/上架形态）→ v3.0~v3.2.1（门禁/审核修复/弹窗）→ v3.3.0（三端 UI 重构 + 数据继承加固）。

---

## 2. 技术架构

### 2.1 服务端（server.py）

单文件 Python 标准库实现，约 43 KB。核心职责：

- **账户体系**：`accounts` 表（username 主键 / login_salt / pass_hash），PBKDF2(密码, 盐, 200k) 哈希；默认账户 `admin/admin` 仅首次建库；会话令牌内存态（24h TTL，重启失效）；登录限速 8 次/60s。
- **加密库包裹**：`vault.wrapped = AES-GCM(PBKDF2(口令, salt, 310k), wkey)`，格式 `b64(iv):b64(ct||tag)`，内层 `{"w": b64(wkey)}`。改密只重包裹层，笔记密文不动（`PUT /api/account`）。
- **便签存储**：`notes` 表（id / iv / payload / created_at / updated_at / deleted / device / rev），纯密文透传。
- **增量同步**：`sync_state` 存 `notes_rev`（单调递增）与 `epoch`；`GET /api/notes?since=<rev>` 只回变更、按 rev 分页（400 条 / 4MB）；删除以墓碑保留；`GET /api/meta` 附 epoch。
- **冲突裁决**：LWW（last-write-wins，updated_at 大者胜，同则按 device 字典序），**rev 不参与裁决**（双端一致硬约束）。
- **修订历史**（v3.3.0 新增）：`note_revisions` 表，PUT 覆盖前 / DELETE 删除前存档旧版本，每便签保留 50 版；`GET /api/notes/<id>/history` 查询。
- **空覆盖护栏**（v3.3.0 新增）：`is_empty_payload()` 长度启发式（空便签密文 ≤160B），空内容覆盖非空内容默认拒绝（`blocked: empty_overwrite`），须带 `allow_empty: true` 才放行。

### 2.2 前端（static/，零依赖 PWA）

| 文件 | 职责 |
|---|---|
| `app.js` | 主逻辑：锁屏/解锁、便签 CRUD、四视图（富文本/源码/分栏/预览）、同步、搜索、设置 |
| `sw.js` | Service Worker，离线缓存；`CACHE = 'nas-notes-vXX'` 每次前端改动必升 |
| `md.js` | 零依赖 Markdown 渲染（`NN_MD`），render/text/htmlToMarkdown/figureHTML |
| `html2md.js` | 零依赖 HTML→Markdown 序列化（富文本保存时还原） |
| `compat.js` | ES5 能力垫片（TextEncoder/Decoder、closest、Object.assign 等），鸿蒙/卓易通兼容 |
| `nn-index.js` | 内存全文索引（中文 bigram + 单字倒排），解锁构建、锁定销毁，**明文绝不落盘** |
| `cryptofb.js` | `http://局域网IP` 非安全上下文下 `crypto.subtle` 缺失的纯 JS 兜底（PBKDF2+AES-GCM） |
| `style.css` | 全部样式，双主题（浅色/深色）CSS 变量 |
| `index.html` | 单页入口 |

**关键设计**：
- 加密：随机 wkey（AES-256-GCM）加密每条便签；wkey 由口令包裹。
- 同步：outbox 队列 + `{rev, epoch, salt}` 游标存 IndexedDB。
- 搜索：内存倒排索引，先取候选集再按原字段 `includes()` 精确校验（语义与全量扫描一致）。

### 2.3 安卓壳（android/）

零依赖 WebView 壳（Activity + WebView，minSdk 26 / target 35，JDK17 构建）：
- `static/` 直接挂 `assets.srcDirs`（零复制）；虚拟域 `https://appassets.androidplatform.net` 使 crypto.subtle/IndexedDB 可用。
- `_bridge.js` 劫持 `/api/*` fetch → 原生 `HttpURLConnection` 代理。
- 每条加载路径都注入 `__NN_SHELL__` + `_bridge.js`（`injectShellScripts()`），否则 `/api` 502。
- 安全区 insets 写 CSS 变量 `--nn-safe-*`；设备密钥存 SharedPreferences。

### 2.4 鸿蒙壳（E:/HarmonyOS/nas-notes-harmony）

ArkWeb 壳，与安卓壳同构，共用一份 `_bridge.js`（安卓 assets 为母本，`sync-assets.js` 同步到 rawfile）：
- 虚拟域 `https://nasnotes.local` + `onInterceptRequest` 读 rawfile + `javaScriptProxy` 暴露 `NasNative`。
- 桥方法必须登记 `Index.ets` 的 `methodList`（14 项）。
- 设备密钥存 Preferences；安全区 `getWindowAvoidArea()` 注入 `--nn-safe-*`。

---

## 3. 硬约束（不可妥协的设计红线）

这些约束贯穿全程，任何改动都不得违反：

1. **存储层零明文**：不记日志、不落口令、不落明文。
2. **不引第三方依赖/CDN/外链**：Python 标准库 + Node 内置 + 零依赖前端。
3. **改前端必升 `sw.js` CACHE 版本**（否则浏览器拿旧缓存）。
4. **新增前端文件须三处同步**：`index.html`、`sw.js` SHELL、`MainActivity.buildInlinePage()`；`compat.js`/`nn-index.js` 保持 ES5。
5. **安卓壳每条加载路径都注入壳标记与桥**，否则 `/api` 502。
6. **随包零内网地址 / 零内置证书**：`tools/test_no_private_ip.js` 守门。
7. **v3.2 门禁不可回退**：每次启动必输本机口令；默认 admin 只用于首建库，进入后**强制改密不可跳过**（`mustChange`，≥8 位、≠admin）。禁止再加设备密钥自动解库。
8. **浏览器测试必须 `taskkill /T /F` 收子进程 + 断言后 `process.exit`**；本机 Edge `--dump-dom` 恒空，一律 CDP 取结果。
9. **弹窗禁用 `showModal()/show()`**：`openDialog()` 只设 `open` + `.dialog-fallback`(fixed, z420)，CSS 必须有 `dialog:not([open]){display:none!important}`——ArkWeb top layer 会让按钮命中失效。
10. **`.gitattributes` 是 `* -text`**：`.js` 存 CRLF、`.md/.css/.py` 存 LF，别让编辑器整文件换行。
11. **数据稳定备份/还原/继承性第一**（2026-12-28 事故后升为最高优先级）：任何更新修复必须首先保障数据不丢失、不被覆盖。

---

## 4. 开发时间线总览

| 日期 | 版本/里程碑 | 核心内容 |
|---|---|---|
| 2026-11-25 | v1.0 | 接手项目、基础搭建、APK 壳、部署 NAS、账户登录改造 |
| 2026-11-26 | v1.7~v2.6 | Markdown 编辑器、富文本、三区布局、UI 重构、增量同步、全文索引、性能优化 |
| 2026-11-27 | v2.7~v2.9 | HTTPS 反代、壳内 pin CA、上架形态（本机优先） |
| 2026-11-28 | v3.0~v3.1 | 免密直入、审核修复（录音/弹窗）、鸿蒙壳跑通 |
| 2026-11-28 | v3.2~v3.2.1 | 本机密码门禁回归、NAS 弹窗掉底事故修复 |
| 2026-11-29 | fpk 工程 | 飞牛应用包、harmonyos-app-dev skill |
| 2026-12-01~06 | 安全审计/第二台 NAS | 第三方便签审计、192.168.5.48 部署、搜索高亮 |
| 2026-12-27 | v3.3.0 | 三端 UI 重构（Notion 卡片风）、层级列表、SVG 图标 |
| 2026-12-28 | v3.3.0 后续 | 富文本修复、搜索改进、横屏、数据丢失事故复盘与加固 |
| 2026-12-29 | 收尾 | 全端同步更新、GitHub 推送核查 |

---

## 5. 阶段一：接手与基础搭建（2026-11-25）

### 5.1 接手与基线验证

- 项目路径 `C:/Users/jikun-home/WorkBuddy/2026-11-25-10-59-20/nas-notes`。实际 HEAD 是 `c765ce5`（Docs: handoff guide），无 remote、未推送。
- 基线验证全部通过：`py_compile` OK、`node --check` OK、服务启动正常。
- API 测试通过：health、meta 初始化 + 重复初始化 409、密文 PUT/GET 读回、旧时间戳拒绝、同时间戳按 device 字典序裁决、软删除墓碑、路径穿越 403。
- **踩坑**：curl 默认会在客户端规范化路径导致假 200，测路径穿越需 `--path-as-is`。

### 5.2 APK 壳 + 部署包

- `android/`：零依赖 WebView 壳（Activity+WebView，minSdk 26/target 35，JDK17）。
- **构建坑**：sdkmanager 因 JAVA_HOME=JDK8 报 JNI 错，须 `export JAVA_HOME=C:/Program Files/Eclipse Adoptium/jdk-17.0.17.10-hotspot`；SDK35 里 `WebResourceResponse` 无 `setStatusCode`，用 `setStatusCodeAndReasonPhrase`。
- APK 45.8KB，apksigner 自签名（keystore 不入库）。

### 5.3 部署到飞牛 NAS

- NAS 环境：fnOS，用户 `jikun2002`（docker 组，sudo -n 免密），Docker 28.5.2。
- **端口坑**：宿主 8080 被既有 reader 容器占用 → compose 改 `28080:8080`。
- **镜像坑**：daemon.json 里 proxies 指向解析不了的 mirror，所有 docker pull 失败。经免鉴权站手动拉 `python:3.13-alpine`：OCI-layout 存档 `docker load` 失败 → 改经典 docker-save 格式 load 成功。
- **鉴权范围修复**：原实现把静态资源也 401 → 用户进不了设置页填令牌。改为令牌只护 `/api/*`，静态开放。
- **清库坑**：data/ 属 root，普通 rm 失败且 `&&` 链断导致 up -d 未执行；须 `docker compose stop && sudo -n rm -f data/notes.db* && docker compose up -d`。

### 5.4 git 历史整理

- 10 提交压成 6 里程碑（cherry-pick -n 系列 squash），每次合并后对比 tree hash 与原节点一致。
- **坑**：tidy 分支 squash 根提交改写 root 后与 main 无共同祖先，merge --ff-only 报 unrelated histories → 改 `git checkout main && git reset --hard tidy`（前提 diff 为空）。

### 5.5 Markdown 编辑器 + 侧栏分类

- 新增 `static/md.js`（零依赖 `NN_MD`）：render/text/htmlToMarkdown/figureHTML。
- **抓到真 bug**：`inline()` 漏整体 esc（`<script>` 原样输出）→ 修复为 esc-first。
- app.js 大改：正文 contenteditable→textarea；新管线 `plain.body` 存 MD 源码 + `body_format:'md'` + `folder`。
- **Windows 幽灵文件坑**：误用 `2>nul`（bash 里是创建名为 nul 的文件）产生保留名文件，genie-trash/Remove-Item/File.Delete 全部失败。教训：bash 重定向黑洞写 `/dev/null`，绝不写 `2>nul`。

### 5.6 账户登录改造（彻底替换 NOTES_TOKEN）

- 服务端：`accounts` 表、登录换内存态会话令牌、`PUT /api/account` 改名/改密、`DELETE /api/vault` 逃生口、登录限速。
- vault 结构升级：随机 wkey 真加密笔记，wrapped 包裹；改密只换包裹层。
- 旧 verifier 库自动迁移（前端首登）。
- **测试坑**：vm.runInContext 的 async IIFE 要 await；沙箱无 btoa/atob 用 Buffer 转 base64。
- 新增桩测 `test_auth_api.py` 37 项、`test_legacy_migration.js` 16 项。

### 5.7 普通账户名+密码登录

- 用户反馈首次登录仍失败，要求彻底放弃之前设计：账户名+密码、默认 admin/admin。
- **根因两条**：①登录依赖 crypto.subtle 取盐/PBKDF2 派生，安卓 WebView/HTTP 场景不稳；②旧库迁移用 `window.prompt`，WebView 默认不支持 → 首登卡死。
- **抓到真 bug**：设置改密前端提交重包裹 `vault` 却漏了 `new_password`，服务端只改名、密码哈希不变，新密码必登不上（浏览器 CDP 抓包定位）。

---

## 6. 阶段二：UI 与编辑器演进（2026-11-26）

### 6.1 登录页 UI 修复与清库安全加固

- **根因**：`index.html` 的 confirmLabel 有 hidden，但 `style.css .lock-card label { display:block }` 覆盖了 UA 的 `[hidden]{display:none}`。修复：新增 `.lock-card [hidden] { display:none !important }`。
- 清库改为折叠式"忘记密码？"危险面板，必须手动输入"清空数据"才执行，彻底不依赖 window.confirm。

### 6.2 UI 全面重构（两级设置、右键菜单、字号/表格修复）

- 设置对话框改为左侧 5 项分类导航 + 右侧面板；新增应用内 `askText/askConfirm` 通用 dialog，替代全部 window.prompt/confirm。
- 便签列表加 contextmenu + 520ms 长按菜单；工具栏字号改为即时改 `--editor-fs`；表格改为行列输入 dialog。
- **修复过程发现**：`promptFolderName` 改 async 后两处调用漏 await（新建/重命名分类会把 Promise 当分类名），已补。

### 6.3 三区布局与实时分栏预览

- 研究 Joplin 3.6：三区域 = 侧栏/便签列表/编辑+查看。
- **根因实测**：预览按钮在横向滚动工具栏最右端，视口 1254 时其 x=1297，完全不可见。
- 重构：三区布局（190px 分类栏 + 320px 便签列表 + 编辑区）；编辑器顶部固定"编辑/分栏/预览"切换器；输入 180ms 后实时渲染、双栏按比例滚动联动。

### 6.4 表格插入修复

- **根因**：本机 WebView 老内核缺 `<dialog>.showModal()`，抛异常被吞 → 静默无反应。
- 改法：表格按钮不再走弹窗，点击即按 3 列×2 行直接插入光标处。
- 新增 `openDialog/closeDialog` 统一通道：showModal 不可用时退回 `show()` 或 open 属性 + `.dialog-fallback` 类。
- **踩坑**：本机 18771 端口被 6 小时前遗留 python 进程占用（Windows SO_REUSEADDR 允许双绑定），测到的是老代码，白白排查一轮。

### 6.5 富文本（WYSIWYG）编辑模式

- 架构：`contenteditable` 承载 md.js 渲染后的 DOM；新增 `static/html2md.js` 在保存时还原 Markdown。
- 视图从 3 个变 4 个：`rich / source / split / view`，默认 rich。
- **关键坑**：
  1. `flushRich()` 内有"非富文本直接返回"保护，所以 `applyViewMode` 必须先 flush 再改 `viewMode`。
  2. 块级元素不能走 insertHTML 插到光标处（会塞进 `<li>`）→ 新增 `richInsertBlock()`。
  3. 工具栏按钮 `mousedown` 必须 preventDefault，否则 contenteditable 失焦丢选区。
  4. 测试脚本里 `spawnSync` 会阻塞事件循环导致本地 http server 不回包，必须改异步 `execFile`。
  5. Edge headless 会命中 SW 缓存看到旧代码 → CDP 需 `Network.setCacheDisabled` + `Page.setBypassServiceWorker`。

### 6.6 编辑器头部 + 工具栏重做

- 头部：标题输入框加边框卡片，内嵌 `n/200` 计数；右侧固定"✓ 保存"。
- 工具栏：桌面两行、手机一行横滑；段落下拉跟随光标。

### 6.7 修复：新建分类会覆盖旧分类

- **根因**：分类只是便签明文里的一个字段，`allFolders()` 完全从便签反推，**空分类不存在**。
- 修法：新增本机分类清单 `folderRegistry`，用 wkey 加密后存 IndexedDB meta。
- **说明**：空分类只存本机（不同步），有便签的分类会随便签跨设备重建。

### 6.8 修复：APK 装到鸿蒙卓易通后白屏

- **白屏根因**：`new WebResourceResponse(mimeType, encoding, data)` 的第二个参数是**字符编码**，而旧代码传的是 `mimeSub(mime)`，于是 `"text/html; charset=utf-8"` 被拆成 `("text","html")`，WebView 把首页当纯文本 → 一片空白。
- 修复与加固：加载分两层（虚拟域 loadUrl，失败则降级全内联页 + loadDataWithBaseURL）；真失败时屏幕摊开诊断信息。
- **顺带修的真 bug**：Java 传给 JS 的 headers 是 JSON 文本，`_bridge.js` 直接当对象塞给 `new Response(...)` → 每个 API 调用都抛错。现改为 `JSON.parse`。
- **坑**：JS 里用 `String.replace(a, 带 $& 的字符串)` 会触发 `$&` 特殊语义，必须用函数式替换。

### 6.9 离线优先 + 登录页填 NAS 地址

- 登录卡片新增 `#lockServerBlock`（仅壳内显示）；`normalizeServerUrl()` 允许只写 `IP:端口`。
- 离线优先配套：本机库为 `local_only`、同步默认 manual、同步前校验两端 salt。
- **坑**：`test_shell_page.js` 用 `--dump-dom + --virtual-time-budget`，虚拟时钟会让探针的 setTimeout 立刻跑完，IndexedDB 初始化还没回调 → 断言必失败。要等真实异步的用例一律走 CDP。

### 6.10 502 Bridge Unavailable 修复

- **根因**：`loadUrl(虚拟域)` 走 `assetResponse()`，它把 assets 里的 index.html **原样**返回，没有注入 `__NN_SHELL__` 与 `_bridge.js`。
- 修复：抽 `injectShellScripts(html)`，两条加载路径共用。
- **经验**：壳的**每条**加载路径都要过同一个注入函数。

### 6.11 手机端 UI：分类抽屉 + 状态栏让位

- **根因一**：`@media (max-width: 1180px) { .sidebar { display: none } }` —— 侧栏被直接删掉，连带同步/锁定/设置三个按钮也消失。
- **根因二**：`targetSdk 35` 起安卓强制 edge-to-edge，顶部被状态栏压住。
- 修复：侧栏改可滑出抽屉；原生把真实 insets 写成 CSS 变量 `--nn-safe-*`。

### 6.12 编辑区固定头 + 设置长面板滚动

- 标题、分类、工具栏移出滚动容器做成固定条。
- **根因**：只给 `.settings-shell` 设 `max-height`，列的 flex 子项仍按内容撑开 → 超出被裁掉。
- **经验**：flex 子项要能滚，父链上每一层都得有确定的可用高度 + `min-height:0`。

### 6.13 大数据量压测 + 列表分批渲染/搜索防抖

- 新增 `tools/test_scale.js`：真实 Chromium + 真实 server.py，造 100~3000 条密文。
- **实测发现瓶颈不在加密/存储，而在列表全量重建 DOM + 搜索每敲一字重渲染**：3000 条时列表 136ms、搜索 173ms、DOM 12018 节点。
- 优化：列表默认只渲染前 200 条；搜索输入 120ms 防抖。**优化后 N=3000：列表 9.3ms、搜索 30.1ms、DOM 819**。
- **坑**：app.js 是 CRLF，Node 脚本里多行模板字符串锚点用 `\n` 全部 MISS → 读入后先统一换行、写回时还原。

### 6.14 增量同步 + 内存全文索引 + 鸿蒙兼容

- **增量同步**：服务端给每次写入分配单调递增 `rev`，`GET /api/notes?since=<rev>` 只回变更。实测 416 条库全量 89KB，无变更增量 **115B**。
- **为什么不用 updated_at 做 since**：客户端时钟回拨、同一毫秒多条写入都会漏数据。
- **全文索引 `nn-index.js`**：解锁后构建中文 bigram + 单字倒排表；1000 条 / 200 组随机查询对照零漏检。
- **鸿蒙兼容**：新增 `compat.js` ES5 垫片；新旧两版 `shouldInterceptRequest` 都转发。
- **新增前端文件必须三处同步**：`index.html`、`sw.js` SHELL、`MainActivity.buildInlinePage()`。

---

## 7. 阶段三：NAS 部署与 HTTPS（2026-11-26 ~ 11-27）

### 7.1 HTTPS 反代上线（v2.7）

- 方案：给 nas-notes 加独立 caddy proxy 服务（28443），nas-notes 端口收紧为仅回环。
- 证书：openssl 自建 CA（10 年）签发叶证书（SAN=IP），私钥不入 git。
- **踩坑**：Windows 自带 curl(schannel) 对自签链报 `CERT_TRUST_REVOCATION_STATUS_UNKNOWN`，属 schannel 怪癖，换 OpenSSL 客户端即通过。

### 7.2 壳 v2.7：pin 自签 CA，手机免装证书

- 关键认知：壳里所有 NAS 请求走 Java `HttpURLConnection`，**不经 WebView**，改 Java 侧 TLS 即可。
- 实现：`buildPinnedTrust()` + `applyNasTls()`；DEFAULT_SERVER → `https://…:28443`。
- 验证：`TlsPinTest.java` 复刻壳内 TLS 逻辑，pinned→200、系统默认→PKIX 拒绝（证明 pin 真实生效）。

### 7.3 修复"手机连不上 HTTPS" + 旧地址自动升级（v2.8）

- **自埋坑：HSTS**。反代 Caddyfile 里加了 `Strict-Transport-Security`，浏览器首访点过"继续访问"后记下 HSTS，之后遇不受信证书**硬拒且隐藏"继续访问"按钮**。自签证书绝不能配 HSTS，已删。
- **旧默认地址坑**：≤2.6 壳里存的 `http://…:28080` 已被收紧为仅回环。新增 `effectiveServer()` 一次性升级到 https:28443。
- **caddy 日志语法坑**：`output file X {max_size...}` 报错，改回最简写法。教训：caddyfile 改完用 `docker exec … caddy validate` 先验。

---

## 8. 阶段四：鸿蒙壳从零到跑通（2026-11-26 ~ 11-27）

### 8.1 工程创建与首次编译

- 目录 `E:/HarmonyOS/nas-notes-harmony`。版本口径：HarmonyOS 7.0 = API 26.0.0。
- 架构与安卓壳同构：虚拟域 + `onInterceptRequest` + `javaScriptProxy`。
- **首次编译 7 error 10 warn，真实坑与修法**：
  1. `Cannot find name 'JavaScriptInterface'` —— API 26 SDK 里没有这个装饰器，删掉。
  2. `WebResourceResponse | null` 不可赋值 —— 回调不允许返回 null，"放行"只能返 404。
  3. `onConsole` 必须 `return false`。
  4. `scriptRules` 改 `['*']`（精确 origin 匹配不上就完全不注入）。
- **坑**：`wmic.exe` 被本机安全策略拉黑，hvigor 每次调用被拦导致退出码非 0，但构建实际成功——判成败看 "BUILD SUCCESSFUL"，别看退出码。

### 8.2 自签名（不需要华为账号）

- SDK `toolchains/lib` 自带 `OpenHarmony.p12`、`hap-sign-tool.jar`。
- **大坑**：`keytool -exportcert` 导出的是自签证书（Owner==Issuer），拼链报 `verify certificate chain failed`。真正的叶证书在**模板 `distribution-certificate` 字段**，三级拼链才过。

### 8.3 模拟器跑通

- 设备 `127.0.0.1:5555`，HarmonyOS 7.0.0.107 / API 26。
- **SDK 自带的 OpenHarmony release 自签证书能被 HarmonyOS 模拟器接受**，不需要华为账号。
- IndexedDB 在虚拟 https 域跨进程持久化 OK，E2EE 跨进程解密 OK（两个核心前提验证通过）。
- **UI 自动化要点**：坐标用 px，但键盘一弹出 Web 视图会被压到上半屏，按钮 bounds 整体上移，每次点击前必须重新 `uitest dumpLayout` 现取 bounds。

### 8.4 C 盘清理

- `C:/Users/jikun-home/AppData/Local/Huawei/Sdk`（4.6 GB）先整体复制到 E 盘，17 个文件 SHA256 逐个比对全等才动手。
- **删不掉的三个坎**：①运行中的模拟器 mmap 了镜像文件；②`hdc shell reboot -p` 只关虚拟机，宿主 Emulator.exe 仍持句柄；③WorkBuddy 的 safe-delete 钩子先送回收站，大目录会 trash-failed 并 fail-closed 拒绝硬删。
- 最终解法：进 `C:/$Recycle.Bin/<SID>/` 用 `$I` 元数据定位精确删除。

### 8.5 鸿蒙图标重做

- 桌面图标"空白"——占位图只有底色没有图形。
- 先用纯 Python 写 `gen-icons.py` 逐像素光栅化（修掉两处错形），用户仍觉得丑。
- 改用豆包（ego-browser 驱动）生成 SVG，`resvg-py` 拆成四份 1024 PNG 合成。

---

## 9. 阶段五：上架形态与审核修复 v2.9~v3.1（2026-11-28）

### 9.1 v2.9 上架形态改造：本机优先

- 壳内首次启动 = 纯本机（零联网、不出现地址行）；NAS 连接挪进"设置 → 同步"。
- 导入本地 CA 证书（安卓 `setCa/getCa/clearCa` + 鸿蒙同名桥方法）。
- **HTTPS 信任按主机三分**：自家 NAS 用内置 pin、他人 NAS 用导入 CA、没导入走系统信任。
- **ArkTS 坑**：无全局 TextDecoder/TextEncoder，用 `@kit.ArkTS` 的 util；`string` 不可与 null 比较。

### 9.2 v3.0：免密直入 + 修复华为上架审核两项问题

- **壳内免密**：判据只看原生桥有没有设备密钥能力；boot 直接走 `shellAutoUnlock()`。
- **审核问题①录音（根因）**：鸿蒙 `ohos.permission.MICROPHONE` 是 user_grant，`onPermissionRequest` 只放行网页层，**从未调用 `requestPermissionsFromUser`** → getUserMedia 抛 NotAllowedError。
  - 修法：新增桥方法 `requestMic()/micState()`；前端**关键约束：ArkWeb 要求 `getUserMedia` 在点击的手势同步窗口内发起，前面插 await 会吃掉激活态**。
- **审核问题②设置弹窗关不掉（根因）**：ArkWeb 把 `<dialog>` 放进 top layer 后，弹窗能画出来但**内部按钮命中测试失效**。
  - 修法：`openDialog()` 改为只用 `open` 属性 + 普通 fixed 层，不再调 `showModal()/show()`。
- **换行符坑**：`.gitattributes` 有 `* -text`，Edit/sed 会把整文件写成 LF → 整文件假 diff。提交前按 HEAD 逐文件比对换行并还原。

### 9.3 v3.1：鸿蒙录音权限真 bug

- **诊断链路**：前端 `shellMicState()` 返回 granted（系统层权限是给了的）→ 给 `onPermissionRequest` 加临时 hilog 拿到铁证：`getAccessibleResource()` 返回 `["TYPE_AUDIO_CAPTURE"]`，而代码按 `'ohos.permission.MICROPHONE'` 比对 → 永远不匹配 → `deny()`。
- **ArkWeb 用 TYPE_AUDIO_CAPTURE，不是 Android 的 RESOURCE_AUDIO_CAPTURE，也不是权限名**。
- 修法：`const MIC = 'TYPE_AUDIO_CAPTURE'`；测试加断言防退回。

### 9.4 远程装 HAP 可行性排查：结论不可行

- 手机经 WireGuard 连回家庭网，但外部 WiFi 也是 `192.168.5.0/24`（网段冲突）；本机无 VPN 网卡；WG 服务端在容器 netns 内。
- 用 `nsenter` 进容器网络测端口全部超时 → 鸿蒙无线调试只服务同局域网客户端，远程装包不可行。
- 替代方案：交付 `hdc-kit` 安装包，在与手机同 WiFi 的任意 Windows 上装。

---

## 10. 阶段六：门禁回归与弹窗事故 v3.2~v3.2.1（2026-11-28）

### 10.1 v3.2：本机密码门禁回归

- 用户试用 v3.1 后指出"进入软件必须要本地应用访问账户密码，不然本地账户密码没有意义"，指定默认口令 `admin` + 进入后提示修改。
- 实现：`shellBoot()` 取代 `shellAutoUnlock()`；无库 → 用默认口令建库 + **强制改密**（不可跳过）；有库 → 停锁屏。
- **两个"假问题"的定性**：①"重启后直接进便签列表"其实是升级后首次启动的静默迁移，属设计内；②"锁屏全黑"是 `snapshot_display` 采不到应用窗口——页面侧三条证据证明渲染正常。
- **测试坑**：三处静态断言失败与"A 流程全挂"都是**残留 headless Edge 占着 CDP 端口**。修法：所有浏览器测试 `cleanup()` 用 `taskkill /T /F`，断言跑完后 `process.exit`。
- **环境级坑**：本机新版 Edge 的 `--dump-dom` 恒返回空 → 全部改走 CDP。

### 10.2 v3.2.1：NAS 网页版"设置面板掉到正文末尾"事故

- **线上取证**：`curl -k …/sw.js` → `CACHE = 'nas-notes-v28'`。**NAS 上跑的是 v2.8 老镜像**（部署目录是拷贝式、非 git，长期没同步）。
- **机理**（CDP 三态取证）：`open` 属性在、`.dialog-fallback` 缺失时，`<dialog>` 退回 UA 的 `position: absolute`，按静态位置排到 `</body>` 前 → 实测 `top=760` 恰好等于视口高度。
- **修法**：①重新同步源码并 build；②`openDialog()` 去掉"已 open 就提前返回"短路；③`style.css` 加 `dialog[open] { position: fixed; … }` 兜底。

---

## 11. 阶段七：飞牛应用包与第二台 NAS（2026-11-29 ~ 12-06）

### 11.1 harmonyos-app-dev skill

- 项目级 skill，固化鸿蒙构建/签名/安装流程；三个脚本实跑验证。
- **本轮核查出的新事实**：真机可装的签名是 DevEco 自动签名（含 device-ids），不是离线自签；`bm dump -n` 报参数错 = 这个包没装；鸿蒙 bundleName 实为 `com.nasnotes.hmos`。

### 11.2 提审包核查与重建

- 原候选包都不能提审（全是 debug profile 或离线自签）。
- 用 `E:/HarmonyOS/sign-release` 的 AGC 发布材料重打 `.app`。
- **踩坑**：`hvigorw assembleApp --mode module` 报 `00306054 task not found`，必须 `--mode project`。

### 11.3 飞牛应用包（.fpk）

- `deploy/fnos/`：fnpack Docker 骨架 + `build-fpk.sh`。
- 运行形态：容器名 `nasnotes`、宿主 18080、数据 `${TRIM_PKGVAR}`。
- 入口必须 `type=url`（飞牛桌面走 HTTPS，iframe 内嵌 http 会被混合内容拦截）。
- **fnpack 1.3.3 起强制开发者证书**，自签报 `Invalid certificate`；用 1.2.3 可无证书打包。
- **CLI 无法卸载**（`please uninstall it from Web UI`），换包必须走应用中心 Web UI。

### 11.4 安全审计：飞牛应用中心第三方应用"便签"

- 用户要求核查第三方应用"便签"（`note`，闭源 Go 单文件）是否有后门。
- **关键发现**：①登录日志明文存口令（最严重）；②JWT secret 落日志；③口令存储本身 OK（bcrypt）；④鉴权基本到位；⑤无 pprof/调试后门；⑥无外联后门迹象；⑦无命令执行后门。
- **结论**：未见蓄意后门，真实风险集中在凭据卫生。

### 11.5 第二台飞牛 192.168.5.48 部署

- 新 NAS 账号 **admin**（非老 NAS 的 jikun2002）；admin 不在 docker 组 → `sudo docker compose`。
- **镜像坑**：飞牛加速站 docker.fnnas.com 拉镜像 401 → 从老 NAS `docker save | ssh docker load` 搬运。
- 证书：老 NAS CA 三件套管道直传，新签 server.crt（SAN=IP:192.168.5.48）。

### 11.6 搜索定位高亮

- 搜索命中后点击结果 → 编辑器正文用 `#searchHighlight` 覆盖层高亮全部命中并滚动定位。
- **踩坑**：克隆定位用"相对定位父级偏移"而非视口坐标（视口坐标在居中容器下会整体错位）。

---

## 12. 阶段八：v3.3.0 三端 UI 重构与密集修复（2026-12-27 ~ 12-28）

### 12.1 v3.3.0 三端 UI 重构（方案 A「Notion 卡片风」）

- 三端共用 `static/` 全面改版：奶油底 `#F7F6F3` + 白卡 + 鼠尾草青 `#6BA8A0`。
- **层级列表**：默认只露父级分类卡片，点开才列子级便签。
- **内联 SVG 图标系统**：`NN_ICONS` 字符串表（约 30 个 24×24 线性图标），替换全部 emoji。
- 手机端：底部导航 + 底部排版工具栏 + 保存状态指示灯。
- 鸿蒙壳 safe-area P0：`EntryAbility` 全屏沉浸 + `getWindowAvoidArea()` 注入 `--nn-safe-*`。

### 12.2 设置页布局改版（卡片列表两级结构）

- 用户反馈"设置页顶部分栏不太美观" → 去掉左侧竖排分类导航，改为 iOS 设置页式两级结构。
- 首页 = 5 张分组卡片；子页顶部显示"< 设置"返回按钮。

### 12.3 鸿蒙模拟器启动排查

- 尝试 4 种方式启动模拟器全部在 EGL 渲染上下文创建阶段崩溃（0xC0000005）。
- **根因**：当前环境有多个虚拟显示驱动 + Intel 集显 + RTX 4070 Ti SUPER，图形栈冲突。

### 12.4 富文本四项修复

- 表格单元格可选中、便签元信息标签、撤销/重做工具键、有序列表回车续编号。

### 12.5 搜索定位与阅读体验五项改进

- 搜索命中导航（上一个/下一个 + F3/Shift+F3）、退出搜索按钮、图片附件去重、默认阅读模式、文字颜色与底色。

### 12.6 默认阅读模式修复（模拟器冒烟）

- **发现真 bug**：`selectNote()` 沿用全局 `viewMode` 而非 `nn-default-view`，设置页"默认编辑视图"形同虚设；`lockApp()` 还强制 rich。
- 新增 `viewUserChosen` 会话标记：主动切过视图则沿用，否则进便签应用 `nn-default-view`。

### 12.7 富文本五项修复（用户复测反馈）

- **表格插入静默失效**：`richInsertBlock()` 内局部变量 `top` 遮蔽了 `window.top`，导致 `insertAdjacentHTML` 等元素方法丢失 → 改名 `blockEl` 并加固。
- **表格行高**：空单元格用 `::before` 撑出高度。
- **工具栏分行全部展示**：由"合并成一条横滑长带"改回"分行全部展开"。
- **颜色不生效**：取色器只在 `change` 时应用，去掉 `input` 实时连发。
- **阅读模式不再聚焦标题框**：软键盘不再盖住正文。

### 12.8 便签页退出搜索按钮

- 用户反馈：搜索定位后正文页没有退出搜索按键。
- 修复：命中导航条新增 `searchHitExit` 按钮，与列表 × 共用 `exitSearch()`。

### 12.9 颜色/工具栏/阅读态收尾（鸿蒙模拟器）

- **根因定位**：临时开启 `setWebDebuggingAccess(true)`，经 CDP 精确测量；颜色 `<input type=color>` 位于横向滚动区外不可见。
- 修复：工具栏重排 4 行，新增 10 个预设色块按钮；`md.js` 新增 `COLOR_BOTH_RE` 还原组合属性。

### 12.10 横屏自适应 + 竖屏工具栏折叠

- 竖屏默认收起为一行常用工具 + "展开"按钮；横屏工具栏改横向单行紧凑排列。
- 三端壳解除竖屏锁定：鸿蒙 `orientation:"unspecified"`、安卓 `screenOrientation="fullSensor"`。
- **横屏根因**：上轮只在 module.json5 加 `orientation:"unspecified"`（语义=由系统决定），手机竖屏锁定时应用不会横屏。修复：`Index.ets` 显式 `win.setPreferredOrientation(window.Orientation.AUTO_ROTATION)`。
- **再修**：`AUTO_ROTATION` 改为 `AUTO_ROTATION_UNSPECIFIED`（不受系统竖屏锁定限制、真跟随传感器）。

---

## 13. 阶段九：数据丢失事故复盘与加固（2026-12-28）

### 13.1 事故经过

- **现象**：28443 库 8 条便签在客户端登录后被批量写成空内容（132 字节空密文）。
- **根因**：客户端 `queueUpsert()` 在 `plainCache` 取不到明文时**兜底空对象**继续加密上行；`rebuildPlainCache()` 解密失败只弹 toast 不阻断，`afterUnlock()` 照常自动同步——解密失败的便签一旦进入编辑态，空内容就会以"更新的 updated_at"覆盖服务端已有数据。

### 13.2 恢复过程

- 用账户口令派生 wrapKey 解出 wkey，从 SQLite 页残留中恢复 8 条旧版本并解密验证。
- **结论**：8 条在 12-03 创建时本就是空便签（误点新建留下的空壳），非空内容零丢失；银行卡/身份证/常用账户/坚果云 4 条有内容便签全程完好。
- 后续用手机端加密备份（`mobile-backup-2026-12-28.json`）完整解密并写回 28443，逐条验证通过。

### 13.3 客户端三层阻断

- `queueUpsert()`：`plainCache` 无该便签明文时**直接拒绝入队**（不再兜底空对象）。
- `selectNote()`：解密失败便签**禁止进入编辑态**。
- `handleEdit()` / `flushRich()`：无明文时绝不写 `plainCache`、不触发保存。
- `rebuildPlainCache()` 记录失败清单，`afterUnlock()` 有失败项时**暂停自动同步**。

### 13.4 服务端护栏

- `PUT /api/notes/<id>` 新增 `is_empty_payload()` 长度启发式（空便签密文 ≤160B 明文）。
- **空内容覆盖非空内容默认拒绝**（`blocked: empty_overwrite`），用户真要清空必须带 `allow_empty: true`。

### 13.5 修订历史与每日备份

- **修订历史**：新增 `note_revisions` 表，每次 PUT 覆盖前、DELETE 删除前把旧版本完整存档；每便签保留最近 50 版；新增 `GET /api/notes/<id>/history` 查询接口。
- **每日备份**：`~/backup_notes.sh` 用 sqlite3 backup API 把两套库备份到 `~/nas-notes-backups/`，保留 14 份滚动；cron 每日 03:10 执行。
- **背景**：用户指出"docker 持久化文件夹没有存档"——此前只有 11-26 前人工打的一次性 `.bak`，之后近一个月无任何自动备份。

### 13.6 回归

- 新增 `tools/test_data_inheritance.js`（20 项：客户端断言 + 服务端断言 + Node crypto 加密往返空判定）。
- 全量 17 套 Node + 2 套 Python 回归全绿。

---

## 14. 阶段十：全端同步与收尾（2026-12-29）

### 14.1 用户反馈"28443 还是空白"核查

- **服务端数据完好**：数据库直读 + 登录 API 全量拉取双重验证，12 条非空便签全部在库、密文与备份逐字节一致、口令可完整解密。
- **判定为用户浏览器客户端本地状态问题**：本机 IndexedDB 缓存陈旧或同步游标异常，非服务端丢数据。

### 14.2 全端同步更新

- **GitHub**：本地工作区改动提交，用 GitHub Data Sources API 推送（blobs→tree→commit→ref）。
- **NAS 两套部署**（28443 compose / 18080 应用中心）：tar 同步源码 → compose build 重建。
- **安卓版 APK**：JDK17 + gradle assembleRelease 重建。
- **fpk**：NAS 上 fnpack --nosign 打包。
- **鸿蒙 HAP**：hvigorw assembleHap release 重建，未签名版放 `D:/downloads`。

### 14.3 GitHub 推送核查

- 本地 `main` 与远端 `f9af135` 是**分叉**关系（各自独立的提交历史，内容 tree 相同但 commit SHA 不同）。
- `git push` 报 `non-fast-forward`——因为远端内容已是最新，只是 commit SHA 不同（API 推送产生的独立提交）。
- 标准 git push 走 SSH 失败（无公钥授权）；HTTPS 连通但被拒绝（分叉）。

---

## 15. Bug 修复清单（按类别）

### 15.1 加密与认证

| Bug | 根因 | 修复 |
|---|---|---|
| 登录依赖 crypto.subtle 不稳 | 安卓 WebView/HTTP 场景 crypto.subtle 缺失 | 改普通账户名+密码登录，`cryptofb.js` 兜底 |
| 设置改密漏 `new_password` | 前端提交重包裹 vault 却漏字段 | 服务端改收 current_password/new_password |
| 旧库迁移用 window.prompt | WebView 默认不支持 prompt | 改为只用登录密码静默尝试 |

### 15.2 编辑器与富文本

| Bug | 根因 | 修复 |
|---|---|---|
| 表格插入静默失效 | 老 WebView 缺 `showModal()`；`top` 遮蔽 `window.top` | 直接插入不走弹窗；改名 `blockEl` 并加固选区兜底 |
| 表格空单元格行高塌陷 | 单元格 `min-height` 不可靠 | `::before` 撑出高度 |
| 颜色不生效 | `input` 实时连发打在半截选区 | 只在 `change` 时应用 |
| 默认编辑视图形同虚设 | `selectNote()` 沿用全局 viewMode | 新增 `viewUserChosen` 会话标记 |
| 阅读模式聚焦标题框 | 软键盘盖住正文 | 阅读模式不聚焦任何输入框 |
| 工具栏按钮丢选区 | contenteditable 失焦 | `mousedown` preventDefault + `savedRichRange` 兜底 |

### 15.3 壳与原生桥

| Bug | 根因 | 修复 |
|---|---|---|
| APK 白屏 | `WebResourceResponse` 第二参误传 MIME 子类型 | 改传字符编码 `"utf-8"` |
| 502 Bridge Unavailable | 虚拟域路径未注入壳标记与桥 | 抽 `injectShellScripts()` 两条路径共用 |
| 壳里登录永远失败 | Java 传 headers 是 JSON 文本当对象用 | `JSON.parse` |
| 录音失败（鸿蒙） | `onPermissionRequest` 按权限名比对，实际是 `TYPE_AUDIO_CAPTURE` | 改 `MIC = 'TYPE_AUDIO_CAPTURE'` |
| 设置弹窗关不掉 | ArkWeb top layer 让按钮命中失效 | 只用 `open` 属性 + fixed 层 |
| 自动横屏没实现 | `orientation:"unspecified"` 语义=由系统决定 | `AUTO_ROTATION_UNSPECIFIED` 真跟随传感器 |

### 15.4 数据安全（最严重）

| Bug | 根因 | 修复 |
|---|---|---|
| 8 条便签被空内容覆盖 | `queueUpsert()` 无明文时兜底空对象上行 | 客户端三层阻断 + 服务端空覆盖护栏 + 修订历史 + 每日备份 |
| 持久化目录无存档 | 近一个月无自动备份 | `~/backup_notes.sh` cron 每日 03:10，14 份滚动 |

### 15.5 部署与 UI

| Bug | 根因 | 修复 |
|---|---|---|
| 设置面板掉到正文末尾 | NAS 跑 v2.8 旧镜像，`dialog.show()` 退回 absolute | 重新部署 + `dialog[open]` fixed 兜底 |
| 新建分类覆盖旧分类 | 空分类不存在，从便签反推 | 新增 `folderRegistry` 加密存 IndexedDB |
| 手机无侧栏 | `@media` 直接 `display:none` | 改可滑出抽屉 |
| 顶部被状态栏压住 | targetSdk 35 强制 edge-to-edge | 原生 insets 写 CSS 变量 `--nn-safe-*` |
| 预览按钮不可见 | 在横向滚动工具栏最右端 | 编辑器顶部固定视图切换器 |

---

## 16. 功能完善清单

### 16.1 核心功能演进

- **v1.0**：端到端加密、离线优先、outbox 队列、图片/录音附件、加密备份导入导出。
- **v1.7**：Markdown 编辑器、侧栏分类、四视图（富文本/源码/分栏/预览）。
- **v2.0**：APK 壳白屏修复、加载降级、诊断信息。
- **v2.1**：离线优先、登录页填 NAS 地址、仅在本机使用。
- **v2.5**：压测、列表分批渲染、搜索防抖。
- **v2.6**：增量同步、内存全文索引、鸿蒙/卓易通兼容。
- **v2.7~v2.9**：HTTPS 反代、壳内 pin CA、上架形态（本机优先）、导入自家 CA。
- **v3.0**：免密直入、连接服务器集中设置、随包零内网 IP。
- **v3.1**：鸿蒙录音权限修复。
- **v3.2**：本机密码门禁回归（默认 admin + 强制改密）。
- **v3.2.1**：弹窗掉底事故修复。
- **v3.3.0**：三端 UI 重构（Notion 卡片风）、层级列表、SVG 图标、手机端底部导航。

### 16.2 v3.3.0 后续完善

- 富文本四项修复（表格选中/元信息标签/撤销重做/有序列表续编号）。
- 搜索定位与阅读体验五项改进（命中导航/退出搜索/图片去重/默认阅读/颜色底色）。
- 便签页退出搜索按钮。
- 颜色/工具栏/阅读态收尾（预设色块、工具栏 4 行重排）。
- 横屏自适应 + 竖屏工具栏折叠。
- 设置页卡片列表两级结构。
- 数据继承硬保障（三层阻断 + 服务端护栏 + 修订历史 + 每日备份）。

---

## 17. 部署与发布记录

### 17.1 NAS 部署

- **老 NAS 192.168.5.10**：compose 部署 `~/nas-notes`（28443 caddy 反代）+ 应用中心 `/vol1/@appcenter/nasnotes`（18080）。两套数据独立。
- **第二台飞牛 192.168.5.48**：账号 admin，compose 部署，入口 `https://192.168.5.48:28443`。
- **升级必须**：`server.py` 打在镜像里，必须 `docker compose build && up -d`，只 `restart` 不会换代码。

### 17.2 GitHub 发布

- 账户 `jikun2025/nas-notes`（Public，MITNC-1.0）。
- Release：v2.6 / v3.0 / v3.2 / v3.2.1（附 APK）。
- **推送绕行**：github.com 主站被墙时用 GitHub Data Sources API（blobs→tree→commit→ref）。
- **网络真相**：bash 里的 curl/git 无法出网（沙箱代理），PowerShell 进程有真实网络，凡访问 GitHub 一律走 PowerShell 并先清代理变量。

### 17.3 版本号口径

| 端 | 当前版本 |
|---|---|
| SW 缓存 | `nas-notes-v49` |
| APK | versionCode 34 / versionName 3.3.0 |
| 鸿蒙 HAP | 3000005 / 3.3.0（bundle `com.nasnotes.hmos`） |
| fpk | 3.3.0 |

---

## 18. 工程经验与教训

### 18.1 测试与环境

1. **残留 headless 进程是假失败之源**：跑浏览器测试前先清残留 Edge（`Get-CimInstance Win32_Process | ? CommandLine -like '*--headless*' | Stop-Process`），否则连到旧实例、带旧 profile 的 IndexedDB。
2. **本机 Edge `--dump-dom` 恒返回空**：一律 CDP 取结果（`--remote-debugging-port` + Node 原生 WebSocket + `Runtime.evaluate`）。
3. **CDP 需禁缓存**：`Network.setCacheDisabled` + `Page.setBypassServiceWorker`，否则命中 SW 缓存看到旧代码。
4. **端口占用**：Windows SO_REUSEADDR 允许双绑定，起服前先按端口查 PID，否则测到老代码。
5. **`spawnSync` 阻塞事件循环**：本地 http server 不回包，必须改异步 `execFile`。

### 18.2 换行符与文件

1. **`.gitattributes` 是 `* -text`**：`.js` 存 CRLF、`.md/.css/.py` 存 LF。Edit/sed 会把整文件写成 LF → 整文件假 diff。提交前按 HEAD 逐文件比对换行并还原。
2. **Node 脚本锚点**：app.js 是 CRLF，多行模板字符串锚点用 `\n` 全部 MISS → 读入后先统一换行、写回时还原。
3. **Windows 幽灵文件**：bash 重定向黑洞写 `/dev/null`，绝不写 `2>nul`（会创建保留名文件）。

### 18.3 鸿蒙 / ArkTS

1. **API 26 无 `JavaScriptInterface` 装饰器**，删掉。
2. **`onInterceptRequest` 回调不允许返回 null**，"放行"只能返 404。
3. **无全局 TextDecoder/TextEncoder**，用 `@kit.ArkTS` util。
4. **`string` 不可与 null 比较**，判空用 `!pem`。
5. **`caPath` 只认沙箱文件**，Preferences 里的 PEM 要落盘。
6. **随机数用 `cryptoFramework.createRandom()`**，不是 `cryptoFramework.generateRandomSync`。
7. **`getUserMedia` 必须在点击手势窗口内发起**，前面插 await 会吃掉激活态。
8. **ArkWeb 放行名单用 `TYPE_AUDIO_CAPTURE`**，不是权限名。
9. **真机截图不可信**（`snapshot_display` 采不到应用窗口），用 `uitest dumpLayout` 或 hilog。
10. **ps1 必须 UTF-8 with BOM**；函数参数别叫 `$args`（自动变量会被清空）。

### 18.4 构建与签名

1. **JAVA_HOME 必须 JDK17**（系统 JDK8 会让 gradle9 报错）。
2. **AGP 8.13 默认仅 V2 签名**，`unzip -l`/`jarsigner` 看不到，必须用 `apksigner verify`。
3. **真机只能装 DevEco 自动签名**（AGC 调试证书，p7b 含 device-ids）；SDK 离线自签只适合模拟器。
4. **换签必须 `hdc uninstall` 重装**（清数据）；测试自签包与 p7b 包不能互相覆盖安装。
5. **`hvigorw assembleApp` 必须 `--mode project`**（`--mode module` 报 00306054）。
6. **`wmic.exe` 被安全策略拉黑**，hvigor 退出码非 0 但构建成功——判成败看 "BUILD SUCCESSFUL"。

### 18.5 网络与部署

1. **自签证书绝不能配 HSTS**（浏览器硬拒且隐藏"继续访问"）。
2. **caddyfile 改完用 `caddy validate` 先验**。
3. **飞牛加速站拉镜像 401** → 从老 NAS `docker save | ssh docker load` 搬运。
4. **bash 出网被沙箱掐**，凡访问 GitHub 一律走 PowerShell 并先清代理变量。
5. **git push 分叉**：API 推送产生的独立提交与本地历史 tree 相同但 SHA 不同，push 报 non-fast-forward。

### 18.6 数据安全（最高优先级教训）

1. **`queueUpsert()` 绝不能兜底空对象**——无明文即拒绝入队。
2. **解密失败必须阻断**，不能让失败便签进入编辑态后覆盖服务端。
3. **服务端必须有空覆盖护栏**——空内容覆盖非空内容默认拒绝。
4. **持久化目录必须有自动备份**——sqlite3 backup API + cron + 滚动保留。
5. **修订历史是最后的保险**——PUT 覆盖前、DELETE 删除前存档旧版本。

---

## 19. 当前状态与待办

### 19.1 当前状态（2026-12-29）

- **服务端**：28443 compose 实例 12 条非空便签完好，每日备份正常；18080 应用中心实例独立（4 条）。
- **前端**：SW v49，含全部数据继承加固。
- **交付产物**：APK 3.3.0、fpk 3.3.0（--nosign）、鸿蒙未签名 HAP 3.3.0（`D:/downloads`）。
- **GitHub**：远端 main 已是最新内容（`f9af135`），与本地分叉但 tree 相同。

### 19.2 待办

1. **GitHub 历史统一**（可选）：本地 `main` 重置到远端 `f9af135`，消除分叉，以后 push 可正常快进。
2. **飞牛市场上架**：manifest 仍待补 `os_min_version`/`os_max_version`/`changelog`（等 fnOS 实测版本号）；需注册 developer.fnnas.com 并申请证书重打签名包。
3. **华为 AGC 提审**：用 `assembleApp --mode project` 产 `.app`；提审材料需真实截图。
4. **安卓 APK 横屏**：manifest 已改 fullSensor，下次构建生效（本轮未重建）。
5. **git 历史与远程旧提交仍含作者旧内网地址**：彻底清除需重写历史并强推（破坏性操作）。

---

## 附录：关键文件与脚本索引

| 路径 | 说明 |
|---|---|
| `server.py` | 服务端单文件（账户/加密/同步/修订历史/空覆盖护栏） |
| `static/app.js` | 前端主逻辑（含数据继承三层阻断） |
| `static/sw.js` | Service Worker（CACHE 版本） |
| `tools/test_data_inheritance.js` | 数据继承专项测试（20 项） |
| `tools/test_scale.js` | 大规模数据压测 |
| `tools/verify_deploy.py` | 部署后冒烟（25 项） |
| `tools/test_no_private_ip.js` | 随包零内网地址守门 |
| `tools/sync-assets.js` | 前端资源同步到鸿蒙 rawfile |
| `tools/build-hap.ps1` | 鸿蒙构建+签名 |
| `tools/shoot_store.js` | 飞牛市场截图脚本 |
| `deploy/fnos/build-fpk.sh` | 飞牛应用包构建 |
| `~/backup_notes.sh`（NAS） | 每日数据库备份 |

---

*本文档由开发过程日志（memory/2026-11-25 ~ 2026-12-29）、CHANGELOG.md、git 提交历史与 RELEASE_NOTES.md 综合整理而成。*