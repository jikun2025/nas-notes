'use strict';
// UI 重构静态回归：两级设置、便签右键/长按菜单、应用内弹窗、字号与表格工具。
// 纯静态检查，零依赖。运行：node tools/test_ui_overhaul.js

const fs = require('fs');
const path = require('path');
const assert = require('node:assert');

const ROOT = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'static', name), 'utf8');
const html = read('index.html');
const css = read('style.css');
const app = read('app.js');
const html2md = read('html2md.js');
const mdjs = read('md.js');
const sw = read('sw.js');
const java = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/nasnotes/app/MainActivity.java'), 'utf8');

let pass = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  PASS ' + name); }
  catch (e) { console.error('  FAIL ' + name + ': ' + e.message); process.exitCode = 1; }
}

ok('设置为两级结构：卡片列表首页 + 六个子页', () => {
  const nav = html.match(/data-settings-panel="/g) || [];
  const panels = html.match(/class="settings-panel"/g) || [];
  // 首页 6 个入口 + 6 个子页面板（另有 home 面板本身，见下一断言）
  assert.strictEqual(nav.length, 6);
  assert.strictEqual(panels.length, 7);
  assert.match(html, /class="settings-group"/);
  assert.match(html, /class="settings-group-item"/);
  assert.match(html, /data-panel="home"/);
  assert.match(css, /\.settings-shell\s*\{[^}]*display:\s*flex/);
});

ok('设置面板默认显示首页列表，子页默认隐藏', () => {
  const panels = html.match(/<section class="settings-panel"[^>]*>/g) || [];
  assert.strictEqual(panels.length, 7);
  panels.forEach((tag, i) => {
    assert.strictEqual(/\shidden/.test(tag), i !== 0, 'panel ' + i + ' hidden 状态不对');
  });
  assert.match(app, /function showSettingsPanel\(name, moveFocus\)/);
  // 子页顶部有返回按钮，回到首页
  assert.match(app, /settingsBack\.addEventListener\('click'/);
});

ok('设置含「使用说明」面板：入口、标题与分组内容齐全', () => {
  // 首页入口：book 图标 + help 面板链接
  assert.match(html, /data-settings-panel="help"[\s\S]{0,200}data-icon="book"/);
  // 面板本体 + 五个分组卡片
  assert.match(html, /class="settings-panel" data-panel="help"/);
  const helpPanel = html.slice(html.indexOf('data-panel="help"'), html.indexOf('</section>', html.indexOf('data-panel="help"')));
  assert.strictEqual((helpPanel.match(/class="help-card"/g) || []).length, 5, 'help-card 应有 5 个分组');
  assert.ok(helpPanel.indexOf('快速上手') >= 0, '缺少「快速上手」');
  assert.ok(helpPanel.indexOf('加密与数据备份') >= 0, '缺少「加密与数据备份」');
  assert.ok(helpPanel.indexOf('同步与多端使用') >= 0, '缺少「同步与多端使用」');
  assert.ok(helpPanel.indexOf('附件与排版') >= 0, '缺少「附件与排版」');
  assert.ok(helpPanel.indexOf('常见问题') >= 0, '缺少「常见问题」');
  // 标题注册 + 图标定义 + 样式
  assert.match(app, /help:\s*'使用说明'/);
  assert.match(app, /book:\s*nnSvg\(/);
  assert.match(css, /\.help-card\s*\{/);
  assert.match(css, /\.help-list\s+li::before\s*\{/);
});

ok('外观设置含主题与编辑字号，保存写入本机', () => {
  assert.match(html, /id="themeSelect"[\s\S]{0,160}<option value="light"/);
  assert.match(html, /id="editorFontSelect"[\s\S]{0,220}<option value="xlarge"/);
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(app, /localStorage\.setItem\('nn-theme', theme\)/);
  assert.match(app, /localStorage\.setItem\('nn-editor-font', editorFont\)/);
  assert.match(css, /--editor-fs:/);
});

ok('编辑区字号只在「设置→外观」调整，工具栏不再放字号下拉', () => {
  // 字号入口收敛到设置页 editorFontSelect；工具栏不再有 fontSizeSelect
  assert.doesNotMatch(html, /id="fontSizeSelect"/);
  assert.match(html, /id="editorFontSelect"[\s\S]{0,220}<option value="xlarge"/);
  assert.doesNotMatch(app, /els\.fontSizeSelect/);
  assert.match(app, /els\.headingSelect\.addEventListener\('change'/);
  const block = app.slice(app.indexOf('function applyFontSize'), app.indexOf('// 插入表格'));
  assert.match(block, /applyEditorFont\(key\)/);
  assert.match(block, /localStorage\.setItem\('nn-editor-font'/);
  assert.doesNotMatch(block, /fsWrap/);
});

ok('工具栏按功能分行全部展示，常用栏含段落/代办/图片/录音/表格，含预设色块', () => {
  const toolbar = html.slice(html.indexOf('id="mdToolbar"'), html.indexOf('</main>'));
  // 4 行：常用工具行 + 3 个扩展行（斜体/删除线/列表、表格行列、颜色）
  assert.strictEqual((toolbar.match(/class="md-row(?: md-ext-row)?(?: md-color-row)?"/g) || []).length, 4);
  // 竖屏折叠：3 个扩展行带 md-ext-row，收起态隐藏
  assert.strictEqual((toolbar.match(/md-ext-row/g) || []).length, 3);
  assert.match(toolbar, /id="mdExpandBtn"/);
  // 常用固定栏：段落、代办、图片、录音、表格、加粗、撤销
  assert.match(toolbar, /id="headingSelect"/);
  assert.match(toolbar, /data-md="task"/);
  assert.match(toolbar, /id="imageBtn"/);
  assert.match(toolbar, /id="recordBtn"/);
  assert.match(toolbar, /data-md="table"/);
  assert.match(toolbar, /data-md="bold"/);
  assert.match(toolbar, /data-md="undo"/);
  // 斜体/删除线已移出常用栏（仍在扩展行）
  assert.match(toolbar, /data-md="italic"/);
  assert.match(toolbar, /data-md="strike"/);
  assert.match(toolbar, /data-md="hr"/);
  assert.match(toolbar, /data-text-color="#e03e3e"/);
  assert.match(toolbar, /data-hl-color="#fff3a3"/);
  assert.match(css, /\.md-toolbar\s*\{[^}]*flex-direction:\s*column/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.md-row\s*\{\s*flex-wrap:\s*wrap/);
  // 竖屏收起态隐藏扩展行
  assert.match(css, /\.md-toolbar:not\(\.expanded\) \.md-ext-row\s*\{\s*display:\s*none/);
  // 竖屏底边距走 --kb-gap：键盘弹出时贴近键盘顶（无键盘留 6px）
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.md-toolbar\s*\{[^}]*--kb-gap/);
  // 横屏：全部工具展开为一条横向可滑动工具条（整条横滑 + 隐藏展开按钮）
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: landscape\)[\s\S]*\.md-toolbar\s*\{[^}]*flex-direction:\s*row/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: landscape\)[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: landscape\)[\s\S]*\.md-toolbar \.md-ext-row\s*\{\s*display:\s*flex/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: landscape\)[\s\S]*\.md-expand\s*\{\s*display:\s*none/);
  // 横屏滑动提示（右缘渐隐）与键盘贴近
  assert.match(css, /\.md-toolbar\.can-scroll/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: landscape\)[\s\S]*--kb-gap/);
  // app.js：整条横滑状态 + 键盘贴近变量
  assert.match(app, /function updateToolbarScrollState/);
  assert.match(app, /el\.classList\.toggle\('can-scroll'/);
  assert.match(app, /function updateKeyboardGap/);
  assert.match(app, /--kb-gap/);
  assert.match(css, /body\.view-view \.md-toolbar\s*\{\s*display:\s*none/);
});

ok('标题区含字数计数与「保存」按钮，正文页脚显示字符数', () => {
  assert.match(html, /id="titleCount"[^>]*>0\/200</);
  assert.match(html, /id="bodyCount"[^>]*>0 字符</);
  assert.match(html, /id="saveNowBtn"/);
  assert.match(html, /class="title-field"/);
  assert.match(app, /function updateCounters\(\)/);
  assert.match(app, /async function saveNow\(\)/);
  assert.match(app, /els\.saveNowBtn\.addEventListener\('click', saveNow\)/);
});

ok('插入表格直接落到正文，不依赖 dialog/prompt（WebView 兼容）', () => {
  const start = app.indexOf('function insertTable(cols');
  const block = app.slice(start, app.indexOf('// 表格增删行列')).replace(/^\s*\/\/.*$/gm, '');
  // 点一下即插入：函数内直接改 textarea，并调用 Markdown 表格生成
  assert.match(block, /NN_MD\.insertTableMarkdown\(m, n\)/);
  assert.match(block, /ta\.setSelectionRange\(caret, caret\)/);
  // 不得再依赖任何弹窗或原生 prompt
  assert.doesNotMatch(block, /showModal|tableDialog|\bprompt\(/);
  assert.doesNotMatch(app, /id="tableDialog"/);
  assert.doesNotMatch(app, /window\.prompt\(|window\.confirm\(/);
  // 工具栏按钮仍绑定到 table
  assert.match(html, /data-md="table"/);
  // 所有 dialog.showModal 只能出现在 openDialog 内部，避免老 WebView 静默失败
  const directCalls = app.match(/els\.\w+Dialog\.showModal\(\)/g) || [];
  assert.equal(directCalls.length, 0);
  assert.match(app, /function openDialog\(dialog\)/);
  assert.match(app, /dialog\.classList\.add\('dialog-fallback'\)/);
});

ok('便签列表支持右键与长按，菜单含删除/分类', () => {
  assert.match(html, /id="noteContextMenu"[^>]*>/);
  ['open', 'folder', 'delete'].forEach((action) => {
    assert.match(html, new RegExp('data-action="' + action + '"'));
  });
  assert.match(app, /els\.noteList\.addEventListener\('contextmenu'/);
  assert.match(app, /els\.noteList\.addEventListener\('touchstart'/);
  assert.match(app, /function showContextMenu\(x, y, id\)/);
  assert.match(app, /function openFolderDialog\(id\)/);
  assert.match(app, /function deleteNoteById\(id\)/);
});

ok('三区布局：分类栏 + 便签列表 + 编辑预览区', () => {
  assert.match(html, /<aside class="sidebar" id="sidebar">/);
  assert.match(html, /id="folderRail" class="folder-rail"/);
  assert.match(html, /<section class="note-pane" id="notePane">/);
  assert.match(html, /id="noteList" class="note-list"/);
  assert.match(html, /<main class="editor" id="editor">/);
  assert.match(css, /\.writing-pane\s*\{[^}]*grid-template-columns[^}]*1fr[^}]*1fr/);
  assert.match(app, /function renderFolderRail\(\)/);
  assert.match(app, /function notesInActiveFolder\(\)/);
});

ok('手机端分类栏是「可收起的抽屉」，不再直接隐藏', () => {
  assert.match(html, /id="railToggleBtn"/);
  assert.match(html, /id="railCloseBtn"/);
  assert.match(html, /id="railScrim"/);
  assert.match(app, /function railIsDrawer\(\)/);
  assert.match(app, /function setRailOpen\(open\)/);
  assert.match(app, /classList\.toggle\('rail-open'/);
  assert.match(app, /els\.railToggleBtn\.addEventListener\('click'/);
  assert.match(app, /els\.railCloseBtn\.addEventListener\('click', closeRail\)/);
  assert.match(app, /els\.railScrim\.addEventListener\('click', closeRail\)/);
  // 点分类、进编辑、锁屏都要自动收起，否则抽屉会一直压着列表
  assert.match(app, /if \(railIsDrawer\(\)\) closeRail\(\);/);
  assert.match(app, /classList\.contains\('rail-open'\)\) closeRail\(\);/);

  const narrow = css.slice(css.indexOf('@media (max-width: 1180px)'), css.indexOf('@media (max-width: 860px)'));
  assert.doesNotMatch(narrow, /\.sidebar\s*\{[^}]*display:\s*none/);
  assert.match(narrow, /body\.rail-open \.sidebar\s*\{[^}]*translateX\(0\)/);
  assert.match(narrow, /\.rail-toggle\s*\{[^}]*display:\s*inline-flex/);
  // 侧栏底部还有同步/锁定/设置三个入口，手机上也必须能点到
  assert.match(html, /id="syncBtn"/);
  assert.match(html, /id="lockBtn"/);
  assert.match(html, /id="settingsBtn"/);
});

ok('系统栏安全区：状态栏不再压住顶部标题', () => {
  assert.match(css, /--safe-top:\s*var\(--nn-safe-top,\s*env\(safe-area-inset-top/);
  assert.match(css, /--safe-bottom:\s*var\(--nn-safe-bottom,\s*env\(safe-area-inset-bottom/);
  assert.match(css, /\.note-pane-head\s*\{[^}]*var\(--safe-top\)/);
  assert.match(css, /\.editor-head\s*\{[^}]*var\(--safe-top\)/);
  assert.match(css, /\.rail-brand\s*\{[^}]*var\(--safe-top\)/);
  assert.match(css, /\.lock-screen\s*\{[\s\S]*?var\(--safe-top\)/);
  assert.match(css, /\.note-list\s*\{[^}]*var\(--safe-bottom\)/);
  // 原生层把真实 insets 写成 CSS 变量；页面载入完成后补写一次
  assert.match(java, /private void installSafeInsets\(\)/);
  assert.match(java, /setProperty\('--nn-safe-top'/);
  assert.match(java, /public void onPageFinished[\s\S]{0,200}injectSafeInsets\(\)/);
});

ok('视图切换固定在编辑器顶部，不再藏在横向工具栏里', () => {
  const head = html.slice(html.indexOf('class="editor-head"'), html.indexOf('class="editor-bar"'));
  ['rich', 'source', 'split', 'view'].forEach((view) => {
    assert.match(head, new RegExp('data-view="' + view + '"'));
  });
  assert.doesNotMatch(head, /md-toolbar/);
  const toolbar = html.slice(html.indexOf('id="mdToolbar"'), html.indexOf('</main>'));
  // 工具栏区不得出现视图切换按钮；「预览区」只允许出现在搜索高亮层的说明注释里
  const toolbarNoComment = toolbar.replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(toolbarNoComment, /data-view|预览/);
  assert.match(app, /function applyViewMode\(next, persist = true\)/);
  assert.match(app, /localStorage\.setItem\('nn-view-mode', viewMode\)/);
});

ok('标题固定条与底部排版工具栏都在正文滚动区之外', () => {
  // 结构：editor-head → editor-bar（标题/分类）→ editor-scroll（只有正文）→ md-toolbar（底部）
  const bar = html.indexOf('class="editor-bar"');
  const scroll = html.indexOf('class="editor-scroll"');
  const toolbar = html.indexOf('id="mdToolbar"');
  const mainEnd = html.indexOf('</main>');
  assert.ok(bar > 0 && scroll > bar, 'editor-bar 必须在 editor-scroll 之前');
  assert.ok(toolbar > scroll && toolbar < mainEnd, 'md-toolbar 必须在正文滚动区之后、</main> 之前');
  const fixed = html.slice(bar, scroll);
  assert.match(fixed, /id="titleInput"/);
  assert.match(fixed, /id="folderSelect"/);
  const scrolled = html.slice(scroll, toolbar);
  assert.doesNotMatch(scrolled, /id="titleInput"|id="mdToolbar"/);
  assert.match(scrolled, /id="richEditor"/);
  // 样式：固定条与底部工具栏都不参与压缩，滚动容器自己滚
  assert.match(css, /\.editor-bar\s*\{[^}]*flex:\s*none/);
  assert.match(css, /\.editor-scroll\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.md-toolbar\s*\{[^}]*flex:\s*none/);
  assert.match(app, /els\.editorBar\.classList\.toggle\('is-stuck'/);
});

ok('设置长面板在对话框内滚动，标题栏与保存按钮不跑掉', () => {
  assert.match(css, /\.settings-dialog\s*\{[^}]*display:\s*flex/);
  assert.match(css, /\.settings-dialog\s*\{[^}]*max-height:\s*calc\(100dvh[^}]*--safe-top/);
  assert.match(css, /\.settings-shell\s*\{[^}]*flex:\s*1[^}]*min-height:\s*0/);
  assert.match(css, /\.settings-main\s*\{[^}]*min-height:\s*0/);
  assert.match(css, /\.settings-body\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.settings-foot\s*\{[^}]*flex:\s*none/);
  // 手机上不再给 shell 一个 88vh 的软上限（会算不出确定高度 → 内容被裁）
  const narrow = css.slice(css.indexOf('@media (max-width: 860px)'), css.indexOf('@media (max-width: 760px)'));
  assert.doesNotMatch(narrow, /max-height:\s*88vh/);
  assert.match(narrow, /\.settings-body\s*\{[^}]*var\(--safe-bottom\)/);
});

ok('分栏预览随输入实时更新，双栏滚动联动', () => {
  assert.match(app, /function schedulePreview\(\)/);
  assert.match(app, /schedulePreview\(\);/);
  assert.match(app, /function syncPaneScroll\(from, to\)/);
  assert.match(css, /body\.view-source \.preview-pane/);
  assert.match(css, /body\.view-view \.source-pane/);
});

ok('分类可同时存在多个：本机加密清单保住空分类', () => {
  assert.match(app, /const FOLDERS_META_KEY = 'folders'/);
  assert.match(app, /let folderRegistry = \[\]/);
  assert.match(app, /async function loadFolderRegistry\(\)/);
  assert.match(app, /async function persistFolderRegistry\(\)/);
  const all = app.slice(app.indexOf('function allFolders()'), app.indexOf('// 分类导航（三区布局的左栏）'));
  assert.match(all, /new Set\(folderRegistry\)/);
  // 解锁后读清单、锁屏时清内存
  assert.match(app, /await loadFolderRegistry\(\)/);
  assert.match(app, /plainCache\.clear\(\);\s*folderRegistry = \[\];/);
  // 新建分类只登记名字；当前便签已有分类时不把它搬走（否则旧分类会被"覆盖"）
  const create = app.slice(app.indexOf('els.newFolderBtn.addEventListener'),
    app.indexOf('els.renameFolderBtn.addEventListener'));
  assert.match(create, /registerFolder\(name\)/);
  assert.match(create, /await persistFolderRegistry\(\)/);
  assert.match(create, /if \(plain && !current\)/);
  assert.match(create, /moved\s*\?/);
  // 改名 / 删除同步清单
  assert.match(app, /async function renameFolder\(from\)/);
  assert.match(app, /async function deleteFolder\(from\)/);
  assert.match(app, /if \(unregisterFolder\(source\)\) await persistFolderRegistry\(\)/);
  // 空分类没有便签可以打开，给它右键/长按菜单
  assert.match(html, /id="folderContextMenu"/);
  assert.match(html, /data-action="rename">✏️ 重命名分类…/);
  assert.match(app, /els\.folderRail\.addEventListener\('contextmenu'/);
  // 清库时一并清掉清单
  assert.match(app, /await idbDelete\(STORE_META, FOLDERS_META_KEY\)/);
});

ok('分类改名/删除按钮不再永远隐藏', () => {
  const block = app.slice(app.indexOf('function renderFolderOptions()'),
    app.indexOf('// 打开弹窗：老版安卓 WebView'));
  assert.match(block, /els\.renameFolderBtn\.hidden = !hasCurrent/);
  assert.match(block, /els\.deleteFolderBtn\.hidden = !hasCurrent/);
  assert.doesNotMatch(block, /const custom =/);
});

ok('Service Worker 缓存已升版', () => {
  const cachedVer = Number((/const CACHE = 'nas-notes-v(\d+)'/.exec(sw) || [0, '0'])[1]);
  assert.ok(cachedVer >= 25, 'CACHE 版本需 >= 25，当前 ' + cachedVer);
});

ok('大列表分批渲染：只画前 200 条，其余按需展开', () => {
  assert.match(app, /const LIST_RENDER_LIMIT = 200;/);
  assert.match(app, /const shown = \(listShowAll \|\| items\.length <= LIST_RENDER_LIMIT\)/);
  assert.match(app, /const hiddenCount = items\.length - shown\.length;/);
  assert.match(app, /shown\.forEach\(\(item\) => \{/);
  assert.match(app, /id="listMoreBtn" class="list-more"/);
  assert.match(app, /event\.target\.closest\('#listMoreBtn'\)/);
  assert.match(app, /listShowAll = false;\s*\n\s*renderList\(\);/);
  assert.match(read('style.css'), /\.list-more\s*\{/);
});

ok('搜索输入防抖，连打字不逐字重建列表', () => {
  assert.match(app, /let searchRenderTimer = 0;/);
  assert.match(app, /clearTimeout\(searchRenderTimer\)/);
  // 防抖回调里同步处理搜索高亮清理（v3.2.2 起），再渲染列表
  assert.match(app, /searchRenderTimer = setTimeout\(\(\) => \{/);
  assert.match(app, /clearSearchHighlightState\(\)/);
  assert.match(app, /renderList\(\);/);
  assert.doesNotMatch(app, /searchInput\.addEventListener\('input', renderList\)/);
});

ok('搜索走全文索引候选集，正文只在精确校验时按需解析', () => {
  const block = app.slice(app.indexOf('function visibleNotes()'),
    app.indexOf('function noteItemHTML'));
  assert.match(block, /noteIndex\.query\(query\)/);
  assert.match(block, /!query \? true : matchesQuery\(item, query\)/);
  assert.match(app, /if \(!item\.text\) item\.text = bodyText\(plain\);/);
  assert.match(app, /item\.text \|\| bodyText\(item\.plain\)/);
  assert.match(app, /const total = query \? notesInActiveFolder\(\)\.length : items\.length;/);
});

ok('列表是层级结构：父级分类默认折叠，展开后才列子级便签', () => {
  assert.match(app, /const expandedFolders = new Set\(\)/);
  assert.match(app, /function expandFolder\(name\)/);
  // 默认折叠；搜索命中、当前筛选分类、用户展开过的分类才列出子级
  assert.match(app, /const open = Boolean\(query\) \|\| folder === activeFolder \|\| expandedFolders\.has\(folder\)/);
  assert.match(app, /if \(expandedFolders\.has\(folder\)\) expandedFolders\.delete\(folder\)/);
  assert.match(app, /aria-expanded=/);
  assert.match(app, /folder-group-head/);
  // 空分类也保留父级卡片
  assert.match(app, /该分类还没有便签/);
  assert.match(css, /\.folder-group\s*\{[^}]*border-radius/);
  assert.match(css, /\.folder-group\.open \.folder-caret \.nn-icon\s*\{[^}]*rotate\(90deg\)/);
  // 打开便签 / 新建便签自动展开所属分类，返回列表时可见
  assert.match(app, /expandFolder\(selPlain/);
  assert.match(app, /expandFolder\(keepFolder\)/);
  // 锁定 / 清库时展开状态一并清掉（仅内存，不落盘）
  assert.match(app, /expandedFolders\.clear\(\)/);
});

ok('图标全部内联 SVG：零图标字体 / CDN / 外链', () => {
  assert.match(app, /const NN_ICONS = \{/);
  assert.match(app, /function hydrateIcons\(/);
  assert.match(app, /hydrateIcons\(\);/);
  const used = html.match(/data-icon="[a-z]+"/g) || [];
  assert.ok(used.length >= 20, 'data-icon 占位数量 ' + used.length);
  used.forEach((m) => {
    const name = /data-icon="([a-z]+)"/.exec(m)[1];
    assert.ok(new RegExp('\\b' + name + ': nnSvg\\(').test(app), '缺少图标定义: ' + name);
  });
  assert.doesNotMatch(html, /cdn|fontawesome|iconfont/i);
});

ok('移动端底部导航：列表 / 新建 / 设置，编辑页隐藏', () => {
  assert.match(html, /class="mobile-tabbar"/);
  ['list', 'new', 'settings'].forEach((action) => {
    assert.match(html, new RegExp('data-mobile-action="' + action + '"'));
  });
  assert.match(app, /function updateMobileTabs\(\)/);
  assert.match(app, /\[data-mobile-action\]/);
  assert.match(css, /\.mobile-tabbar\s*\{\s*display:\s*none/);
  const mobile = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.match(mobile, /\.mobile-tabbar\s*\{[^}]*display:\s*flex/);
  assert.match(mobile, /body\.show-editor \.mobile-tabbar\s*\{\s*display:\s*none/);
  // 列表底部为导航胶囊让位
  assert.match(mobile, /\.note-list\s*\{[^}]*padding-bottom:\s*calc\(86px/);
});

ok('保存状态指示灯按 已保存/编辑中/失败 区分颜色', () => {
  assert.match(app, /els\.saveState\.setAttribute\('data-state', kind\)/);
  assert.match(css, /#saveState\[data-state="ok"\]::before/);
  assert.match(css, /#saveState\[data-state="busy"\]::before/);
  assert.match(css, /#saveState\[data-state="err"\]::before/);
});

ok('搜索命中导航：进入便签后可上一个/下一个跳转', () => {
  assert.match(html, /id="searchHitNav"/);
  assert.match(html, /id="searchHitPrev"/);
  assert.match(html, /id="searchHitNext"/);
  assert.match(html, /id="searchHitCount"/);
  assert.match(app, /function jumpSearchHit\(dir\)/);
  assert.match(app, /function updateSearchHitNav\(\)/);
  // F3 / Shift+F3 快捷键
  assert.match(app, /event\.key !== 'F3'/);
  assert.match(app, /jumpSearchHit\(event\.shiftKey \? -1 : 1\)/);
  // 命中收集：highlightTextInNode 返回 hits 数组
  assert.match(app, /searchState\.hits = result\.hits/);
  assert.match(app, /hits: hits/);
});

ok('搜索退出按钮：清空关键字并撤掉高亮', () => {
  assert.match(html, /id="searchClearBtn"/);
  assert.match(app, /function updateSearchClearBtn\(\)/);
  assert.match(app, /els\.searchClearBtn\.addEventListener\('click'/);
  assert.match(app, /els\.searchInput\.value = ''/);
});

ok('打开便签默认阅读模式（view），用户选择后记住', () => {
  assert.match(app, /nn-view-default-v3/);
  assert.match(app, /localStorage\.setItem\('nn-default-view', 'view'\)/);
});

ok('图片附件已插入正文后底部不再重复列出', () => {
  assert.match(app, /NN_MD\.extractImageIds\(plain\.body/);
  assert.match(app, /inlineIds\.has\(item\.id\)/);
});

ok('文字颜色与底色：富文本 execCommand + 源码 span 标记', () => {
  assert.match(html, /id="textColorInput"/);
  assert.match(html, /id="hlColorInput"/);
  assert.match(app, /function applyTextColor\(color\)/);
  assert.match(app, /function applyHlColor\(color\)/);
  assert.match(app, /execCommand\('foreColor'/);
  assert.match(app, /execCommand\('hiliteColor'/);
  // 序列化：span 带 data-color/data-hl 还原成源码标记
  assert.match(html2md, /function colorSpanOf\(el, attr\)/);
  assert.match(html2md, /data-color="' \+ color/);
  assert.match(html2md, /data-hl="' \+ hl/);
  // 渲染：白名单还原成带内联样式的 span
  assert.match(mdjs, /COLOR_RE/);
  assert.match(mdjs, /HL_RE/);
  assert.match(mdjs, /data-color="' \+ color\.toLowerCase\(\)/);
});

console.log('\nUI overhaul tests: ' + pass + ' pass');
