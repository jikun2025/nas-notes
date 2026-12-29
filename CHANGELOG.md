# 版本记录

轻签（NasNotes）的本地版本史。每个版本对应一次提交，并在 git 里打了同名附注标签（`git tag -n` 可看摘要）。
APK 的 `versionCode` / `versionName` 与此处版本号同步；PWA 只需强刷让 Service Worker 换缓存。

## v3.3.0 — 2026-12-27

三端 UI 重构（方案 A「Notion 卡片风」）：列表改为「父级分类 → 展开后子级便签」层级，全套内联 SVG 图标，手机端底部导航与底部排版工具栏。

- **层级列表（本次核心需求）**：列表不再把分类与便签混排，而是**先显示父级分类卡片（名称 + 便签数）**，点击分类头部才展开其下便签列表；折叠/展开状态仅内存记录，锁定即清。搜索命中与当前筛选分类自动展开，搜索结果不受折叠影响；侧栏分类清单加文件夹图标，与列表层级呼应。
- **内联 SVG 图标系统（零依赖硬约束）**：新增 `NN_ICONS` 字符串表（约 30 个 24×24 线性图标），静态 HTML 用 `<span data-icon="…">` 占位、启动 `hydrateIcons()` 填充，动态列表直接 `icon('…')` 拼接；`stroke=currentColor` 跟随 CSS 变量，浅深双主题自动适配。原 emoji 图标（☰/↻/🔒/⚙/＋/✍/🖼/🎤 等）全部替换为 SVG，列表项附件提示同步换 SVG。
- **设计令牌与视觉**：`style.css` 重写为方案 A——奶油底 `#F7F6F3`、白卡片、鼠尾草青 `#6BA8A0` 强调色、圆角卡片与柔和阴影；双主题（浅色/深色）CSS 变量完整覆盖；不引任何第三方依赖/CDN/图标字体。
- **设置页改为卡片列表布局（iOS 设置页风格）**：去掉原来的左侧竖排分类导航，改为「设置首页 = 五张分组卡片（图标 + 标题 + 说明 + 箭头），点条目进入子页，子页顶部出现「< 设置」返回按钮」的两级结构。标题栏不再常驻分隔线，首页无返回按钮；同步/外观/数据/关于等子页内容不变。窄屏下原横向滚动导航条一并移除。
- **手机端底部导航与工具栏**：新增 `mobile-nav` 底部导航（便签/搜索/新建/设置）；排版工具栏移到底部（`editor-bar` 结构保留标题/分类在滚动区外）；保存状态改为带指示灯的胶囊（`data-state` 按 忙/错/闲/成 四态上色）。
- **鸿蒙壳 safe-area（P0）**：`EntryAbility` 全屏沉浸（`setWindowLayoutFullScreen(true)`）；`Index.ets` 用 `window.getWindowAvoidArea()` 取系统避让区并注入 `--nn-safe-top/bottom/left/right` CSS 变量（与安卓壳同名）；新增桥方法 `setBarStyle(theme)` 同步状态栏图标颜色（网页主题切换时通知原生层），`methodList` 13→14 项，`NasBridge` 新增实现。
- **版本**：SW `nas-notes-v39`；APK `versionCode 34 / 3.3.0`；鸿蒙 HAP `3000005 / 3.3.0`；安卓壳内联页与鸿蒙 rawfile 已同步（`sync-assets.js` 校验通过，14 文件 377.4 KB）。

### v3.3.0 后续：富文本编辑体验四项修复（2026-12-28）

- **表格单元格可选中**：`.rich-editor table td/th` 补 `min-width:72px` 与 `cursor:text`，单元格内边距/行高微调，鼠标指针完整落在格内，点选不再偏移。
- **便签元信息标签**：编辑区顶部 `editor-meta` 从「已加密 · N 字」扩展为「已加密 · N 字 · 创建 YYYY/MM/DD HH:mm · 修改 … · 设备 …」，`formatTime()` 支持完整日期输出；切换便签时同步刷新。
- **撤销/重做工具键**：工具栏新增 `data-md="undo"` / `data-md="redo"` 按钮；富文本走 `execCommand undo/redo` 历史栈，Markdown 源码模式走自维护快照栈（`snapshotSource`，上限 100 步，输入防抖合并）；快捷键 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` 双模式通用；切换便签重置撤销栈。
- **有序列表回车续编号（方案 A）**：`richListEnter()` 统一接管列表内回车——有序列表末尾非空项回车保留自动编号续行（浏览器默认），末尾空项回车退出列表；无序列表末尾回车同样退出，避免连按刷出一串空 bullet；文字中间回车不受影响。

### v3.3.0 后续：搜索定位与阅读体验五项改进（2026-12-28）

- **搜索命中导航（上一个 / 下一个）**：正文命中覆盖层 `renderSearchHighlight()` 收集全部命中位置，编辑区顶部新增命中导航条（`searchHitNav`），显示 `n/m` 计数并提供上一个 / 下一个按钮；跳转循环遍历，当前命中以 `search-hit-first` 强调；支持 `F3`（下一个）/ `Shift+F3`（上一个）全局快捷键。
- **退出搜索按钮 + 正文停留**：搜索框右侧新增「退出搜索」按钮，清空关键字、高亮与导航条，回到完整列表；点击搜索结果进入便签后，正文自动滚动并停留在首个命中位置（视口 35% 处），不再跳回顶部。
- **图片附件不再重复显示**：`renderAttachments()` 用 `NN_MD.extractImageIds()` 提取正文中已插入的图片占位符，附件列表自动过滤这些图片，只保留录音与未插入的图片；编辑保存时同步刷新附件区。
- **默认阅读模式**：首次启动写入 `nn-default-view=view`（一次性迁移键 `nn-view-default-v3`），进入便签默认阅读模式而非编辑模式；用户手动切换后记忆选择。
- **文字颜色与底色**：排版工具栏新增文字颜色 / 底色两个取色器；富文本模式走 `execCommand foreColor/hiliteColor`；源码模式写入 `<span data-color>` / `<span data-hl>` 标记；`md.js` 白名单还原为带色 span（内联样式），`html2md.js` 统一归一化 `#rgb` / `#rrggbb` / `rgb()` 为 `#rrggbb`，保证编辑 ↔ 源码 ↔ 阅读三态往返不丢色。
- **版本**：SW `nas-notes-v41`；APK / 鸿蒙 HAP 版本号保持 3.3.0 不变（待全量功能测试通过后再统一升级）。

### v3.3.0 后续：默认阅读模式修复（2026-12-28 鸿蒙模拟器冒烟测试）

- **进入便签真正应用「默认编辑视图」设置**：此前 `selectNote()` 沿用全局 `viewMode`（上次会话/锁定后的值），设置页的「默认编辑视图」形同虚设。新增 `viewUserChosen` 会话标记——用户本次会话主动切过视图就沿用当前视图（连续编辑多条便签不被打回），否则进入便签应用 `nn-default-view`（出厂阅读模式 view）。
- **锁定不再强制 rich**：`lockApp()` 此前 `applyViewMode('rich')` 把视图写死成富文本，与默认阅读模式冲突；改为锁定后重置 `viewUserChosen` 并回到 `nn-default-view`。
- **冒烟测试结论**（鸿蒙模拟器 127.0.0.1:5555）：强制改密门禁、新建/四视图/保存、搜索高亮、命中导航条、退出搜索按钮、分类侧栏、设置页均正常；颜色选择器位于工具栏横滑末端（已有右缘渐隐提示）。
- **版本**：SW `nas-notes-v42`。

### v3.3.0 后续：富文本五项修复（2026-12-28 用户复测反馈）

- **表格插入静默失效（连带修复）**：`richInsertBlock()` 内局部变量 `top` 遮蔽了 `window.top`，导致 `insertAdjacentHTML` 等元素方法丢失，点「表格」毫无反应；改名 `blockEl` 并加固——选区不可用时（点工具栏/调色板后焦点丢失）兜底用 `savedRichRange` 定位，再不行才追加到末尾，块级元素绝不插进 `<li>` 等非法位置。
- **表格行高**：空单元格用 `::before` 撑出「一行文字」高度（编辑区行高 1.85em + 余量），不再依赖对表格单元格不可靠的 `min-height`；实测单元格高约 43px。
- **工具栏分行全部展示**：手机端工具栏由「合并成一条横滑长带」改回「分行全部展开」——每行内部超宽才横滑，右缘渐隐提示按**行**计算（`updateToolbarScrollState` 逐行切换 `can-scroll/at-end`），不再让用户横滑好几屏找按钮。
- **颜色不生效**：取色器只在 `change`（调色板关闭、选定颜色）时应用，去掉 `input` 实时连发——富文本下 `execCommand` 打在半截选区上颜色反而丢；同时工具栏 `mousedown` 对 `.md-color` 也阻止默认失焦，保证调色板弹出后选区仍在。
- **阅读模式不再聚焦标题框**：`selectNote()` 只在富文本态聚焦光标；阅读模式不聚焦任何输入框，软键盘不再盖住正文（进入即读）。
- **新建便签例外**：无内容的空白便签仍直接进富文本，方便立刻输入；点回已有便签恢复「默认编辑视图」。
- **验证**：CDP 专项断言 23/23 通过（格式保存往返、颜色三态往返、表格行高、工具栏分行、默认阅读模式）；18 套回归全绿。
- **版本**：SW `nas-notes-v43`；APK / 鸿蒙 HAP 版本号保持 3.3.0 不变。

### v3.3.0 后续：便签页退出搜索按钮（2026-12-28 用户复测反馈）

- **问题**：「退出搜索」× 只在列表页搜索框里，进入便签正文后搜索框不可见，正文页没有任何退出搜索的按键——用户定位到命中位置后无法退出搜索模式。
- **修复**：命中导航条（`searchHitNav`）上新增「退出搜索」按钮（`searchHitExit`）：手机端只显图标，宽屏（≥560px）显示文字；点击清空关键字、撤掉列表筛选、撤掉正文高亮与导航条，**停留在当前便签不跳转**。列表页 × 按钮与它共用同一份 `exitSearch()` 逻辑。
- **验证**：CDP 专项 13/13 通过（导航条含退出按钮、可见、有图标、点击后清词/撤导航/撤高亮/留在当前便签、可重复搜索）；鸿蒙模拟器实机验证：搜索「哈哈」进入便签 → 导航条出现「1/1 + 上一个/下一个 + 退出搜索」→ 点退出 → 高亮与导航条消失、正文停留、状态恢复「已存本机」。
- **版本**：SW `nas-notes-v44`；APK / 鸿蒙 HAP 版本号保持 3.3.0 不变。

### v3.3.0 后续：数据继承硬保障（2026-12-28 事故复盘）

- **事故**：28443 库 8 条便签在客户端登录后被批量写成空内容（132 字节空密文）。根因：客户端 `queueUpsert()` 在 `plainCache` 取不到明文时**兜底空对象**继续加密上行；`rebuildPlainCache()` 解密失败只弹 toast 不阻断，`afterUnlock()` 照常自动同步——解密失败的便签一旦进入编辑态，空内容就会以「更新的 updated_at」覆盖服务端已有数据。
- **恢复结论**：用账户口令派生 wrapKey 解出 wkey，从 SQLite 页残留中恢复 8 条旧版本并解密验证——**8 条在 12-03 创建时本就是空便签（误点新建留下的空壳），非空内容零丢失**；银行卡/身份证/常用账户/坚果云 4 条有内容便签全程完好。
- **客户端三层阻断（static/app.js）**：
  - `queueUpsert()`：`plainCache` 无该便签明文时**直接拒绝入队**（不再兜底空对象），状态栏显示「未解密 · 已阻止上行」；
  - `selectNote()`：解密失败便签（`decryptFailures`）**禁止进入编辑态**，提示后停留列表；
  - `handleEdit()` / `flushRich()`：无明文时绝不写 `plainCache`、不触发保存；
  - `rebuildPlainCache()` 记录失败清单，`afterUnlock()` 有失败项时**暂停自动同步**并提示，锁定后重置清单。
- **服务端护栏（server.py）**：`PUT /api/notes/<id>` 新增 `is_empty_payload()` 长度启发式（空便签密文 ≤160B 明文，实测 132B；非空便签远超）；**空内容覆盖非空内容默认拒绝（`blocked: empty_overwrite`）**，用户真要清空必须带 `allow_empty: true`。
- **回归**：新增 `tools/test_data_inheritance.js` 15 项专项（客户端断言 + 服务端断言 + Node crypto 加密往返空判定），全量 18 套回归全绿。
- **版本**：SW `nas-notes-v49`；APK / 鸿蒙 HAP 版本号保持 3.3.0 不变（版本号不升级是硬约束）。

### v3.3.0 后续：修订历史与每日备份（2026-12-28 数据丢失隐患加固）

- **背景**：用户指出「docker 持久化文件夹没有存档」——此前只有 11-26 前人工打的一次性 `.bak` 文件，之后近一个月无任何自动备份；且 `notes` 表是 UPDATE 就地覆盖，服务端不保留任何旧版本，一旦误覆盖/误删只能靠 SQLite 页残留碰运气。
- **修订历史（server.py）**：新增 `note_revisions` 表，**每次 PUT 覆盖前、DELETE 删除前**把旧版本（密文同构 + `replaced_at`）完整存档；每便签保留最近 50 版；新增 `GET /api/notes/<id>/history?limit=N` 查询接口（需登录，返回新→旧版本列表）。误覆盖/误删后可离线用口令解密还原。
- **每日备份（NAS cron）**：`~/backup_notes.sh` 用 sqlite3 backup API（WAL 安全）把 compose 库（`~/nas-notes/data/notes.db`）与应用中心库（`/var/apps/nasnotes/var/notes.db`）各备份到 `~/nas-notes-backups/`，保留 14 份滚动；cron 每日 03:10 执行。
- **回归**：`test_data_inheritance.js` 扩至 20 项（新增修订历史 5 项断言）；全量 17 套 Node + 2 套 Python 回归全绿；端到端验证：空覆盖拦截 → `allow_empty` 清空时旧版本进历史 → 删除也进历史 → `/history` 可查。
- **版本**：SW 不变 `nas-notes-v49`；APK / 鸿蒙 HAP 版本号保持 3.3.0。

## 新增：飞牛应用包（deploy/fnos）— 2026-11-29

给 NAS 端加了一条「飞牛应用商城」交付形态，不改动应用自身的版本与代码。

- **包结构**：`deploy/fnos/package/` 是 `fnpack` 的标准 Docker 应用骨架（`manifest`、`config/{privilege,resource}`、`cmd/*`、`wizard/{install,uninstall}`、`app/ui`、`app/docker`）；`build-fpk.sh` 在打包时把仓库的 `server.py` 与 `static/` 复制进 `app/docker/src/`，包内代码与仓库同版本，不重复入库。
- **运行形态**：`app/docker/docker-compose.yaml` 单服务、`build: .` + 版本化镜像标签（`nasnotes:<version>`，打包时注入，保证升级一定重建）、宿主端口取 `TRIM_SERVICE_PORT`（18080）、数据挂 `TRIM_PKGVAR`（`/var/apps/nasnotes/var`）。`cmd/main` 只做 `docker inspect nasnotes` 的运行状态判断，启停交给应用中心。
- **入口**：`type=url` + `protocol=http` + `port=18080`。不用 `iframe`——飞牛桌面本身走 HTTPS，内嵌 http 页面会被判混合内容；设备上现装的第三方 Docker 应用（FlatNas）同样是这套写法。
- **实测**（设备 x86_64 / fnOS，`appcenter-cli install-fpk` + `start/stop`）：安装成功、容器 `nasnotes:3.2.1` healthy、`/api/health` 与首页 200、数据落在 `/vol1/@appdata/nasnotes/notes.db`、启停与状态显示均正常。
- **签名**：`fnpack` 1.3.3 起强制开发者证书（自签会被判 `Invalid certificate`），本包当前用 1.2.3 打包；上架前需换成飞牛开发者平台签发的证书重打，脚本用 `FNPACK=` 切换即可。
- 构建脚本内含必填文件、JSON、shell 语法与「包内不得含内网地址」四道自检。

## v3.2.1 — 2026-11-28

线上事故修复：NAS 网页版把设置面板排到了正文末尾，要滚到最下面才看得见，且像是「关不掉」。

- **根因不在当前代码，而在 NAS 上跑着 v2.8 时期的旧镜像**（`sw.js` 的 `CACHE` 还是 `nas-notes-v28`）。那一版 `openDialog()` 走的是原生 `dialog.show()`：非模态 `show()` 既不进 top layer，也不加 `.dialog-fallback`，`<dialog>` 于是退回 UA 的 `position: absolute`，按静态位置排在 `</body>` 之前的正文之后 —— 实测 `top = 760`（正好等于视口高度，即首屏下沿），遮罩（`body.dialog-open::before`）也不会出现。已在 NAS 上重新同步源码并 `docker compose build && up -d`，现网 `sw.js` 为 `nas-notes-v34`、`style.css` 含兜底规则、`/api/health` 正常、`notes.db` 未被触碰。
- **顺手补两条防线**（当前 v3.2 代码理论上走不到坏状态，但这两处漏一个就复发）：
  - `openDialog()` 去掉「已经 open 就直接 return」的短路——`open` 在、类不在时，原实现会停在坏状态；现在每次都补齐 `open` 属性、`.dialog-fallback` 与 `body.dialog-open`。
  - `style.css` 新增 `dialog[open] { position: fixed; inset: 0; margin: auto; height: fit-content; max-height: 88vh; z-index: 420 }` 兜底：只要带 `open` 就一定是固定层，任何漏加类的路径都不会再掉到页面底部。
- **回归**：`test_mobile_layout.js` 新增 1 项（静态钉住 `dialog[open]` 的 fixed 兜底 + 禁止 `openDialog` 提前返回），全套 17 套 327 项通过。
- **线上取证方法**（可复用）：headless Edge + `--ignore-certificate-errors` + CDP，在真实 NAS 页面上分三步读 `getComputedStyle`——`initial`（无 open，`display:none`）、`after-open-attr`（只有 open，修复前 `absolute/top 760`，修复后 `fixed/top 78`）、`after-class`（`fixed/z 420`），并用 `elementFromPoint` + `click()` 验证「×」确实能关（`afterOpen:false`、`body.dialog-open` 已移除）。
- 版本：SW `nas-notes-v34`；APK `32 / 3.2.1`；鸿蒙 HAP `3000003 / 3.2.1`。

## v3.2 — 2026-11-28

本机密码门禁回归：v3.0/v3.1 把开门禁完全交给系统锁屏（壳内免密直入），应用内的本机账户密码因此形同虚设。v3.2 改为**每次启动都要输本机口令**，首个口令是公开的默认值 `admin`，进去后**强制修改**。

- **门禁形态**：`shellBoot()` 取代 `shellAutoUnlock()`；本机库的 wkey 包裹层重新由 `PBKDF2(口令, salt, 310k)` 保护，不再由原生设备密钥包裹。
  - 没有库 → 用默认口令 `admin` 建库并直接进入，随即弹出**不可跳过**的改密对话框（`mustChange: true`，无「稍后」、Esc 关不掉）：新口令 ≥ 8 位、不得等于 `admin`、两次输入一致。
  - 有库 → 停在锁屏，输本机账户密码解锁；`lockApp()` 与会话过期一律回锁屏（不再有「清明文后自动用设备密钥重解」的暗道）。
- **静默迁移（v3.0/v3.1 老库不丢数据）**：启动时若 `vaultMeta.dev` 为真，用设备密钥解出 wkey → 立刻用口令重包裹 → 删除 `dev` 标记。已连过服务器的沿用原生沙箱里保管的 NAS 口令（用户无需重输，也不触发改密）；纯本机库退到 `admin` 并触发强制改密。
- **vaultMeta 新增字段**：`mustChange`（待强制改密）、`localAccount`（本机账户名，取代原来无意义的「本机」占位）。
- **「设置 → 账户」不再依赖 `sessionToken`**：未登录时只重包裹本机层，已登录则本机层与服务器层（`wrapped` / `serverWrapped`）在同一事务里一起换；改密前先本地验证当前口令，且拒绝把口令改回 `admin`。
- **文案**：「账户」与「连接服务器」两处说明改为——同一个口令既解锁本机库，也作为 NAS 账户口令；锁屏提示写明默认账户 `admin`。
- **真机验证**（VOL-AL00 / HarmonyOS 7.0.0.115，`3000002 / 3.2.0`）：升级后首次启动完成静默迁移并直接进入；此后 `aa force-stop` + 重启，控件树稳定停在锁屏（标题「轻签 · 本机便签」、提示「输入本机账户密码解锁（账户默认 admin）」、账户名 `jikun2002`、密码框、「解锁」），不再是便签列表。
- **排查记录：截图纯黑不是渲染缺陷**。`snapshot_display` 在这台设备上采不到应用窗口内容——系统「健康」App 的截图同样纯黑，而系统锁屏（含音乐控件）能正常截到。判定渲染正常的三条独立证据：ArkWeb `getComputedStyle` 报告 `.lock-screen` 占满视口、`opacity:1`、`visibility:visible`、背景 `rgb(23,27,38)`、`z-index:200`；`elementFromPoint` 命中卡片内的段落；控件树能读到全部锁屏文本与按钮。
- **测试**：`test_offline_mode.js` 的壳内流程重写为「默认口令建库 → 强制改密 → 拒绝 `admin` → 不可跳过 → 改密关闭 → 建便签 → 密文落盘 → 无 `dev` 标记 → `mustChange` 已清 → 锁定回锁屏 → 错误口令被拒 → 正确口令解锁且数据在位」（20 项）；`test_shell_page.js` 与 `test_rich_editor.js` 的浏览器探测从 `--dump-dom` 改为 CDP（本机 Edge 的 `--dump-dom` 恒返回空输出），后者顺带修掉长期失败的「浏览器往返」用例；三个浏览器测试补 `taskkill /T /F` 与跑完强制退出（残留的 headless 进程会占着调试端口，让下一次跑连到旧实例、带旧 profile 的 IndexedDB）。全套 17 套 326 项断言通过。
- 版本：SW `nas-notes-v33`；APK `versionCode 31 / 3.2`；鸿蒙 HAP `3000002 / 3.2.0`。

## v3.1 — 2026-11-28

鸿蒙壳录音权限修复：v3.0 首版把 `onPermissionRequest` 的放行名单写错了资源名，真机/模拟器上点录音仍会立刻失败。

- **根因**：ArkWeb 的 `event.request.getAccessibleResource()` 在 API 26 返回 `["TYPE_AUDIO_CAPTURE"]`，而代码按 `ohos.permission.MICROPHONE` 比对，永远不匹配 → 走 `deny()` → `getUserMedia` 抛 `NotAllowedError`（界面提示「无法录音：Permission denied」）。系统层权限其实是给了的：桥 `requestMic()` 实测已返回 `granted`，`checkAccessTokenSync` 为 0。
- **修法**：`MIC` 常量改为 `TYPE_AUDIO_CAPTURE`，判断同时接受包含 `AUDIO_CAPTURE` 的资源名；`methodList`、桥方法、前端手势时窗逻辑均不变。
- **模拟器实测**（Pura X View / HarmonyOS 7.0.0.107 / API 26）：修前 `permission allow=0` + `getUserMedia` 立即失败；修后录 4 s 生成 13 KB 加密音频附件、可内联播放、强杀重启后仍在（便签列表显示 🎤 2）。
- **回归**：`tools/test_harmony_shell.js` 新增断言——必须在 `onPermissionRequest` 里出现 `TYPE_AUDIO_CAPTURE`，防止再退回按权限名比对。
- **产物级复验**（版本号已升到 `3000001 / 3.1.0` 后的测试签名包，卸载重装 = 审核员首次使用场景）：启动即免密直入空库 → 新建 → 点录音弹出系统「允许"轻签"访问你的麦克风？」并附引导提示 → 点允许后**自动开始录音**（按钮变「⏹ 停止 Ns」）→ 停止生成 `录音-…webm`，`12s · 43 KB`，底部「1 段录音 / 已存本机」→ 内联播放走到 0:08 → 保存后列表显示 `🎤1` → 强杀重启仍免密直入且数据在位。
- **签名两套并存（勿混）**：提审用 DevEco 自动签名（p7b 绑真机 UDID，模拟器装不上，`9568332/9568257`）；模拟器验证用 `tools/build-hap.ps1` 的 OpenHarmony 测试证书自签。两者签名不同**不能互相覆盖安装**，换签必须 `hdc uninstall` 后重装（会清空应用数据）。
- 版本：鸿蒙 HAP `3000001 / 3.1.0`；APK 与 SW 无改动（仍 `30 / 3.0`、`nas-notes-v32`）。

## v3.0 — 2026-11-28

应用内不再有密码（门禁交给系统锁屏/指纹/人脸）、连接服务器集中到设置、随包零内网 IP；并修复华为上架审核报的「录音失败」「设置弹窗关不掉」。

- **壳内免密直入**：判据只看原生桥有没有设备密钥能力（`DEVICE_KEY_OK` = `NasNative.getDeviceSecret`）。boot 直接走 `shellAutoUnlock()`——首次启动用设备密钥现建本机加密库（`createLocalVault('', { dev: true })`，标记 `dev: true`），之后每次启动自动解库，应用内不出现任何密码输入；开门禁完全由手机锁屏/指纹/人脸（鸿蒙可再叠加「应用锁」）负责。PWA 与旧壳（没有该桥方法）仍是密码锁屏。
- **旧库一次性迁移**：v2.9 及以前用密码包裹的本机库，兜底面板输一次旧密码 → `migrateLocalVaultToDevice()` 把本机包裹层换成设备密钥包裹，其余字段不动；解不开（清过数据/换机）只能清空重建，NAS 上的数据不受影响。
- **设备密钥只在原生侧**：安卓 `SecureRandom` 32 字节→64 hex 存 SharedPreferences，鸿蒙 `cryptoFramework.createRandom().generateRandomSync(32)` 存 Preferences；网页侧只在内存 `devSecretMemo` 缓存一次，绝不写 IndexedDB / localStorage（回归里有逐字节检查）。
- **「设置 → 连接服务器」集中四项**：服务器地址、账户、密码、CA 证书。`window.NnConnectServer({server,username,password})` → 登录 → 对齐加密库（远端空 / 同 salt / 异 salt 三条路径）→ 首轮同步；账户与密码只存原生沙箱，网页存储不落密码。上行的只有「账户密码包裹层」（`serverWrapped`），设备密钥那层永不上行——推上去等于挂一把谁都打不开的锁。
- **随包不再内置证书与内网地址**：删除 `static/ca.crt`、鸿蒙 `rawfile/ca.crt`，退场内置 pin / `OWN_HOST` / `buildPinnedTrust` / 旧地址迁移；HTTPS 只剩两条路——用户导入自家 CA（叠加系统根）或系统默认信任。新增 `tools/test_no_private_ip.js`（随包文件里不含任何内网地址、三处证书均不存在、`sync-assets.js` 不再同步 `ca.crt`）。**注意：git 历史与已推送的远程仍含旧地址，彻底清除需重写历史后强推。**
- **修复审核问题①「点击录音提示无法录音」**：鸿蒙的 `ohos.permission.MICROPHONE` 是 user_grant——`module.json5` 声明只是「允许申请」，ArkWeb 的 `onPermissionRequest` 也只放行网页层，缺系统层授权时 `getUserMedia` 直接 NotAllowedError。新增桥方法 `requestMic()` / `micState()`（Native 侧 `checkAccessTokenSync` + `requestPermissionsFromUser`），网页 `ensureMicPermission()` 在录音前调用并等用户点「允许」（最多 15 秒）；被拒时明确提示去「设置 → 应用和元服务 → 轻签 → 权限」开启麦克风。`methodList` 扩到 13 项。
- **修复审核问题②「设置里取消/保存无响应、关不掉弹窗」**：ArkWeb 把 `<dialog>` 放进 top layer（模态层）后，弹窗能画出来但内部按钮命中测试失效——弹窗外的按钮（☰/新建/设置入口）全部正常。`openDialog()` 改为**只用 `open` 属性 + 普通 fixed 层**（z-index 420，遮罩 410），不再调用 `showModal()` / `show()`；CSS 补 `dialog:not([open]) { display: none !important; }`（`.settings-dialog` 的 `display:flex` 会盖掉 UA 规则），提示条 z-index 提到 460 以免被遮罩压住。所有弹窗（设置/分类/输入/确认/连接 NAS）同时受益。
- 测试：新增审核回归 6 项（`test_mobile_layout.js`：弹窗不进模态层、取消/保存/× 三个出口都在命中测试最上层且真能关掉）、鸿蒙壳新增 2 项（麦克风三道齐备、弹窗不走 top layer）、离线流程重写为双流程（A 旧壳密码建库 17 项 / B 新壳免密直入 13 项）；全套 18 套桩测通过（离线 44、手机版式 36、鸿蒙壳 10、客户端端到端 28、富文本 11、壳页面 6…）。
- SW 缓存 v32；APK `versionCode 30 / 3.0`；鸿蒙 HAP `3000000 / 3.0.0`（DevEco 自动签名，真机直装）。

## v2.9 — 2026-11-28

本机优先的上架形态 + 「设置 → 同步」里连接 NAS 与导入自家 CA 证书。

- **壳内首次启动 = 纯本机**：上架包不再有任何 NAS 概念——首次锁屏只让设「本机密码」（至少 8 位），全程零联网、不出现地址行与账户名；本机库照常随机 wkey + PBKDF2 + AES-GCM 加密。已配过 NAS 地址的老装机升级后仍保留「解锁 / 在线登录」两条路（`LOCAL_FIRST` 按原生 `getServer()` 是否为空判定）。
- **NAS 连接挪进「设置 → 同步」**：壳内 `_bridge.js` 在同步面板注入「NAS 地址」行（保存进原生 Preferences，可测试连接）；`app.js` 每次打开设置派发 `nn:settings-open`，桥按原生真值回填，别处改过配置打开即见当前值。同步默认手动，点列表顶部状态胶囊才连。
- **导入本地 CA 证书**（安卓 `MainActivity.setCa/getCa/clearCa` + 鸿蒙 `NasBridge` 同名桥方法，语义与中文提示逐字一致）：同步面板出现文件选择行（.crt/.pem/.cer，≤256KB，须含 `-----BEGIN CERTIFICATE-----`），PEM 文本存原生 Preferences（鸿蒙再落盘沙箱文件供 `caPath`），只存本机、绝不上行；带「清除」与已导入张数状态。
- **HTTPS 信任按主机三分**（双端对齐，修复「内置 pin 独占 caPath 导致别人连不上自家 NAS」）：连作者自家 NAS（按主机名判定）仍用内置 pin（与用户导入证书并存时合并 bundle）；他人 NAS 用导入的 CA（叠加系统根）；没导入则走系统信任（Let's Encrypt 等公开证书直接可用）。鸿蒙侧 `CaBundle.pathFor(host)` + `NasHttp.hostOf(url)` 实现；安卓侧 `applyNasTls` 同款分支。（该 pin 已在 v3.0 整体移除，见下。）
- **原生桥缺地址不出网**：`apiAsync` 空 server 直接回 `{"error":"no server configured"}`，本机模式下任何 `/api/` 都不会拨号。
- 双壳共用一份 `_bridge.js`（安卓 assets 为母本，`E:\HarmonyOS\nas-notes-harmony\tools\sync-assets.js` 同步到鸿蒙 rawfile）；鸿蒙桥方法须登记在 `Index.ets` 的 `javaScriptProxy.methodList`。
- 测试：新增 `tools/test_harmony_shell.js`（7 项静态回归：桥三方法/methodList/NasPrefs CA 存取清/OWN_HOST 三分/caPath 按 host/版本下限）；`test_harmony_compat` SW 断言改下限（≥28）免每次升版改测试；全套 17 套桩测通过。
- SW 缓存 v31；APK `versionCode 29 / 2.9`；鸿蒙 HAP `2900000 / 2.9.0`（DevEco 自动签名，真机直装）。

## v2.8 — 2026-11-27

自签场景浏览体验修复。

- 自签证书下撤销 HSTS（浏览器对自签证书启用 HSTS 会硬拒站点）；旧默认 `http://…:28080` 自动升级 `https://…:28443`；地址缺协议时默认补 https；caddy 开访问日志。
- SW 缓存 v30；APK `versionCode 28 / 2.8`。

## v2.7 — 2026-11-27

NAS HTTPS 反代 + 壳内 pin：免装手机证书直连自签 NAS。

- `deploy/caddy/` 新增 HTTPS 反代（28443，自签 CA 链签发服务器证书），`docker-compose.yml` 挂载证书并把 28080 明文端口收紧为仅回环。
- 原生桥内置 NAS 自签 `ca.crt`（assets），HTTPS 转发注入 trust manager，只信任这条 CA 链；手机不需要安装证书即可连 `https://…:28443`。
- 默认地址切 `https://…:28443`；登录页 NAS 地址块仅壳内显示、可只填 IP:端口自动补协议、「测试连接」走 `/api/health`。
- SW 缓存 v29；APK `versionCode 27 / 2.7`。

## v2.6 — 2026-11-26

增量同步、内存全文索引、鸿蒙 7.0 / 卓易通兼容加固。

- **增量同步**：服务端给每次写入/删除分配单调递增 `rev`（`sync_state.notes_rev`），`GET /api/notes?since=<rev>` 只回变更并按 `rev` 分页（400 条 / 约 4 MB 一页）；删除以墓碑保留，增量也能拉到。`GET /api/meta` 附 `epoch` 代际，RESET 后客户端自动强制全量。客户端把 `{rev, epoch, salt}` 游标存本机 IndexedDB，salt/epoch 变化即全量；老服务端无 `rev` 时自动退化为一次全量不写游标。冲突裁决仍是 LWW + device 字典序，`rev` 不参与裁决（双端一致）。
- 实测 416 条便签：全量响应 89,402 B，无变更增量响应 **115 B**；5000 条库的日常同步不再搬运 10.7 MB。
- **全文索引**：新增 `static/nn-index.js`（零依赖 ES5），解锁后在内存构建中文 bigram + 单字倒排表与分类倒排表；搜索先取候选集再按原字段 `includes()` 精确校验，语义与全量扫描完全一致（1000 条 / 200 组随机查询对照零漏检）。索引随单条增删改增量维护，锁定/清库立即销毁，**明文绝不落盘**；`idbPutMany()` 用单事务批量写优化导入与拉取。
- **鸿蒙 7.0 / 卓易通**：新增 `static/compat.js` ES5 能力垫片（TextEncoder/TextDecoder、closest、NodeList.forEach、Object.assign、Array.from、Blob.text 等）与 `window.__NN_CAPS__` 诊断；WebView 新旧两版 `shouldInterceptRequest` 都转发同一判定，安全区 insets 不回调时用系统 dimen 兜底；`_bridge.js` 补 fetch/Response/FileReader 降级；CSS 对 dvh/env 做双降级；清理 `globalThis`。原生鸿蒙（ArkWeb）版可直接复用 `static/`，只需重写壳层。
- 测试：新增 `test_incremental_sync.py`(31) / `test_search_index.js`(13) / `test_harmony_compat.js`(17) / `test_client_sync.js`(28，真实浏览器端到端)；旧测试 `test_ui_overhaul` 断言随搜索实现更新，全套 18 套回归全绿。
- 新增 `tools/verify_deploy.py`（部署后冒烟 25 项）：对着真实实例验证登录→写入→`since` 增量→墓碑→LWW 拒绝→游标边界→流量比→静态资源版本；用于确认「镜像里跑的确实是这份代码」。
- 已部署到飞牛 NAS 实机验证：升级前备份 `data/notes.db.bak-preincremental-*`，重建镜像后容器 healthy；线上密文与 `vault` 与备份逐字节一致，`rev` 回填 1–3，`epoch=1`。临时实例实测：41 条库全量 15,073 B、空增量 113 B（0.7%）。
- SW 缓存 v28；APK `versionCode 26 / 2.6`。

## v2.5 — 2026-11-26

大规模数据性能：压测、分批渲染与搜索防抖。

- 新增 `tools/test_scale.js`：真实 Chromium（CDP）+ 真实 `server.py`，造 100/500/1000/3000 条密文便签，量化启动解密、列表渲染、搜索、单条保存、全量同步拉取的耗时；同时跑 5 项回归断言。
- 实测发现瓶颈不在加密/存储，而在**列表全量重建 DOM + 搜索每敲一字重渲染**：3000 条时列表 136 ms、搜索 173 ms、DOM 12018 节点。
- 优化：列表默认只渲染前 200 条（底部「显示全部」可展开，数据一条不少）；搜索输入 120 ms 防抖；正文→纯文本延迟解析并在搜索时缓存；无搜索时不再遍历 `notesInActiveFolder()` 两遍。3000 条列表 136→9 ms、搜索 173→30 ms、DOM 12018→819、连打 10 字只渲染 1 次；单条保存仍恒定 0.5 ms。
- 文档新增「容量与性能边界（实测）」；`test_ui_overhaul` 18→21 项。
- SW 缓存 v27；APK `versionCode 25 / 2.5`。

## v2.4 — 2026-11-26

编辑区固定头 + 设置长面板可滚动。

- 标题、分类、排版工具栏移出滚动容器，做成固定条：正文滚到中段仍能直接点加粗/标题/表格；只有正文滚动区在滚，滚动时固定条浮起一层淡投影。
- 修复设置对话框内容被裁：之前只给 shell 一个 `max-height`，列的 flex 子项按内容撑开，超出部分被 `overflow:hidden` 直接切掉。现在对话框按可视区（含安全区）限制高度、`display:flex` 收紧，内容区独立滚动，标题栏与「保存设置」常驻。
- 手机端设置底部留出手势条安全区；面板切换回到顶部。
- 测试：`test_ui_overhaul` 16→18 项（固定条结构、设置滚动链路），`test_mobile_layout` 21→30 项（390×844 真实浏览器：长正文下滑后工具栏仍在视口内、设置面板滚到底且保存条不被顶走）。
- SW 缓存 v26；APK `versionCode 24 / 2.4`。

## v2.3 — 2026-11-26

手机端 UI 修正（`a3b303b`）。

- 分类栏在 ≤1180px 不再是 `display:none`，改为可滑出抽屉：列表头「☰」打开，点遮罩/×/Esc/选中分类/进入便签收起；抽屉保留分类清单与底部同步、锁定、设置三个入口。
- 安卓 `targetSdk 35` 强制 edge-to-edge 导致顶部被状态栏压住：原生把真实 insets 写成 CSS 变量 `--nn-safe-*`，页面在各自头部/底部消费，浏览器直连退化为 `env(safe-area-inset-*)`。
- 新增 `test_mobile_layout.js`（真实浏览器出图）；SW v25；APK `versionCode 23 / 2.3`。

## v2.2 — 2026-11-26

修复壳内 502（`ec35ab7`）。

- 根因：虚拟域加载路径的首页由 `assetResponse()` 原样返回，没有注入 `__NN_SHELL__` 与 `_bridge.js`，`fetch('/api/*')` 落到拦截器得到 `502 Bridge Unavailable`，且 `IS_SHELL=false` 使同步退回「自动」。
- 抽出 `injectShellScripts()`，两条加载路径共用；前端对「桥接缺失 / 502」给出可操作提示。
- `test_shell_page` 改为虚拟域 + 内联降级双路径（6 项）；SW v24；APK `versionCode 22 / 2.2`。

## v2.1 — 2026-11-26

离线优先与登录页填地址（`a279ad3`）。

- APK 变成本机为主库：断网可建库、读写、搜索、离线解锁；同步默认「手动」，点列表顶部状态胶囊才连 NAS。
- 登录页新增「NAS 地址」（仅壳内显示，可只填 `IP:端口`，带 `/api/health` 测试按钮）；点登录先落盘再发请求，留空沿用上次地址。
- 新增「仅在本机使用」（`local_only` 本机库）；同步前校验两端 salt，不一致就停手，绝不覆盖。
- 新增 `test_offline_mode`(29) / `test_offline_sync`(10) / `test_login_server`(8)；SW v23；APK `versionCode 21 / 2.1`。

## v2.0 — 2026-11-26

修复 APK 白屏（`752012c`）。

- `WebResourceResponse` 第二参应为字符编码，之前误传 MIME 子类型，首页被当纯文本 → 白屏。
- 加载分两层：虚拟域 `loadUrl`，主文档失败或首屏 2.2s 仍空白则降级为全内联页 + `loadDataWithBaseURL`；真白屏时屏幕上摊开诊断信息（WebView 包名版本、UA、控制台错误）。
- 原生桥 headers 需 `JSON.parse`；`/api/` 一律走桥；壳内不注册 Service Worker。
- 新增 `test_shell_assets`(6) / `test_shell_page`(3)；APK `versionCode 20 / 2.0`。

## v1.7 — 2026-11-26

富文本与界面重构（`24bdf2e`、`456f739`、`39fb334`、`ab50eaf`、`2971493`）。

- 新增零依赖富文本（WYSIWYG）模式：`contenteditable` 承载 `md.js` 渲染的 DOM，保存时由 `html2md.js` 序列化回 Markdown；四视图 = 富文本 / 源码 / 分栏 / 预览。
- Joplin 三区布局；编辑器头部重做（标题框内嵌 `n/200` 计数、「✓ 保存」、分类胶囊）；工具栏桌面两行、手机一行横滑。
- 分类清单 `folderRegistry`（wkey 加密存 IndexedDB），修复「新建分类会覆盖旧分类」；空分类可改名/删除。
- 表格直接插入不依赖弹窗；所有 `confirm`/`prompt` 换成应用内 dialog 并带老 WebView 降级。

## v1.0 — 2026-11-25

首个可部署版本（`6950fca` 打标签）。

- 单容器 Python 标准库后端 + 零依赖 PWA；端到端加密（PBKDF2 310k + AES-256-GCM，wkey 包裹）；离线优先 + outbox 队列 + 确定性冲突裁决；图片/录音附件；加密备份导入导出；安卓 WebView 壳。
