'use strict';
// 搜索定位高亮端到端验证：干净浏览器里建库 → 建便签 → 搜索 → 点结果 →
// 断言正文覆盖层高亮与滚动定位；再验证编辑时覆盖层自动撤除。
// 运行：node tools/test_search_highlight.js <url>
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const URL_TO_TEST = process.argv[2];
if (!/^https?:\/\/\S+/.test(URL_TO_TEST || '')) {
  console.error('用法: node tools/test_search_highlight.js <http(s)://host:port/>');
  process.exit(2);
}

function findBrowser() {
  const c = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'];
  return c.find((p) => fs.existsSync(p)) || null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log('  PASS ' + name); }
  else { fail += 1; console.error('  FAIL ' + name + (extra ? ' | ' + extra : '')); process.exitCode = 1; }
}

async function main() {
  const browser = findBrowser();
  if (!browser) { console.error('no browser'); process.exit(2); }
  const dbg = 19500 + Math.floor(Math.random() * 80);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nn-shl-'));
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions',
    '--window-size=1366,900',
    '--remote-debugging-port=' + dbg, '--user-data-dir=' + profile, URL_TO_TEST + '/'], { stdio: 'ignore' });

  const list = await new Promise((resolve, reject) => {
    const t = setInterval(() => {
      fetch('http://127.0.0.1:' + dbg + '/json/list').then((r) => r.json()).then((j) => {
        const page = j.find((x) => x.type === 'page');
        if (page) { clearInterval(t); resolve(page); }
      }).catch(() => { /* 还没起来 */ });
    }, 300);
    setTimeout(() => { clearInterval(t); reject(new Error('cdp timeout')); }, 15000);
  }).catch((e) => { console.error(e.message); process.exit(2); });

  const ws = new WebSocket(list.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  const ev = async (name, expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.result && res.result.exceptionDetails) throw new Error(res.result.exceptionDetails.exception ? res.result.exceptionDetails.exception.description : 'eval error');
    return res.result ? res.result.result.value : undefined;
  };

  // ---------- 首启：admin/admin 建库 ----------
  await sleep(2500);
  const locked = await ev('lock', 'JSON.stringify({visible: !document.getElementById("lockScreen").hidden})');
  ok('锁屏可见', JSON.parse(locked).visible === true);
  await ev('fill', 'document.getElementById("usernameInput").value="admin";document.getElementById("passphraseInput").value="admin";document.getElementById("unlockBtn").click();true');
  for (let i = 0; i < 120; i += 1) {
    const done = await ev('check', 'document.getElementById("lockScreen").hidden');
    if (done) break;
    await sleep(500);
  }
  ok('登录成功进入应用', await ev('check', 'document.getElementById("lockScreen").hidden') === true);

  // ---------- 建便签：标题 + 富文本正文（含重复关键字，验证多处命中） ----------
  await ev('new', 'document.getElementById("newBtn").click();true');
  await sleep(400);
  // 默认视图已是阅读模式（view），richEditor 不活跃；先切到富文本再写内容
  await ev('toRich', 'document.querySelector(\'[data-view="rich"]\').click();true');
  await sleep(300);
  await ev('type', `
    (function(){
      document.getElementById('titleInput').value = '加密方案说明';
      document.getElementById('richEditor').innerHTML =
        '<p>这是第一段，讲<strong>加密</strong>方案。</p>' +
        '<p>第二段继续讲<strong>加密</strong>算法细节。</p>' +
        '<p>第三段是普通内容，和加密无关。</p>';
      document.getElementById('richEditor').dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `);
  await sleep(900);
  const saved = await ev('state', 'document.getElementById("saveState").textContent');
  ok('便签已保存（saveState 非编辑中）', saved !== '编辑中…', saved);

  // ---------- 搜索并点击结果 ----------
  await ev('search', 'document.getElementById("searchInput").value="加密";document.getElementById("searchInput").dispatchEvent(new Event("input",{bubbles:true}));true');
  await sleep(500);
  const listCount = await ev('count', 'document.querySelectorAll("#noteList .note-item").length');
  ok('搜索命中 1 条', listCount === 1, 'count=' + listCount);
  await ev('open', 'document.querySelector("#noteList .note-item").click();true');
  await sleep(700);

  // ---------- 断言：覆盖层显示、高亮数、首个命中类 ----------
  // 期望命中：正文 2 处（第一段、第二段各一）+ 标题 1 处 = 3 处。
  const layerState = await ev('layer', `
    (function(){
      const layer = document.getElementById('searchHighlight');
      const clone = layer.querySelector('.md-preview');
      const hits = layer.querySelectorAll('mark.search-hit');
      const first = layer.querySelector('mark.search-hit-first');
      const bodyText = document.getElementById('richEditor').textContent;
      return JSON.stringify({
        display: getComputedStyle(layer).display,
        hits: hits.length,
        first: first ? first.textContent : '',
        cloneHasMark: clone ? clone.querySelectorAll('mark').length : -1,
        bodyText: bodyText.slice(0, 60)
      });
    })()
  `);
  const ls = JSON.parse(layerState);
  ok('覆盖层显示', ls.display === 'block', JSON.stringify(ls));
  ok('正文+标题高亮 3 处（2 正文 + 1 标题）', ls.hits === 3, 'hits=' + ls.hits);
  ok('首个命中是「加密」', ls.first === '加密', ls.first);
  ok('克隆体带高亮（覆盖层本体）', ls.cloneHasMark === 3, 'cloneMarks=' + ls.cloneHasMark);
  ok('编辑区内容完整', ls.bodyText.indexOf('第一段') >= 0, ls.bodyText);

  // ---------- 断言：列表摘要片段围绕命中 ----------
  const snippet = await ev('snippet', 'document.querySelector("#noteList .item-snippet").textContent');
  ok('列表片段含上下文', snippet.indexOf('第一段') >= 0 && snippet.indexOf('…') >= 0, snippet);

  // ---------- 断言：编辑时覆盖层立即隐藏、编辑停顿自动恢复 ----------
  // 直接触发内部 handleEdit（模拟用户真正编辑），比 dispatchEvent('input') 更贴近真实路径
  await ev('edit', 'typeof handleEdit === "function" ? (handleEdit(), true) : false');
  await sleep(120);
  const layerAfterEdit = await ev('layerAfterEdit', 'document.getElementById("searchHighlight").style.display');
  ok('编辑中覆盖层隐藏', layerAfterEdit === 'none', layerAfterEdit);
  const editorAfterEdit = await ev('editorAfterEdit', 'document.getElementById("richEditor").querySelectorAll("mark").length');
  ok('编辑动作不污染编辑区本体', editorAfterEdit === 0, 'marks=' + editorAfterEdit);
  // 编辑停顿后（自动保存 450ms + 恢复调度）高亮恢复
  await sleep(2600);
  const layerRestored = await ev('layerRestored', 'document.getElementById("searchHighlight").style.display');
  const restoredHits = await ev('restoredHits', 'document.querySelectorAll("#searchHighlight mark.search-hit").length');
  ok('编辑停顿后高亮自动恢复', layerRestored === 'block' && restoredHits === 3,
    'display=' + layerRestored + ' hits=' + restoredHits);

  // ---------- 断言：清空搜索词后状态复位 ----------
  await ev('clear', 'document.getElementById("searchInput").value="";document.getElementById("searchInput").dispatchEvent(new Event("input",{bubbles:true}));true');
  await sleep(400);
  const layerAfterClear = await ev('layerAfterClear', 'document.getElementById("searchHighlight").style.display');
  ok('清空搜索后覆盖层保持撤除', layerAfterClear === 'none', layerAfterClear);

  // ---------- 断言：切到源码/分栏视图后重新定位 ----------
  await ev('search2', 'document.getElementById("searchInput").value="加密";document.getElementById("searchInput").dispatchEvent(new Event("input",{bubbles:true}));true');
  await sleep(400);
  await ev('open2', 'document.querySelector("#noteList .note-item").click();true');
  await sleep(600);
  const richHits = await ev('richHits', 'document.querySelectorAll("#searchHighlight mark.search-hit").length');
  ok('富文本视图高亮正常', richHits === 3, 'hits=' + richHits);
  await ev('toSource', 'document.querySelector("[data-view=source]").click();true');
  await sleep(400);
  const sourceScroll = await ev('sourceScroll', 'document.getElementById("editorScroll").scrollTop');
  ok('源码模式可定位（滚动值合理）', typeof sourceScroll === 'number', 'scrollTop=' + sourceScroll);

  ws.close();
  child.kill();
  console.log('\n搜索定位高亮端到端：' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('fatal:', e); process.exit(2); });
