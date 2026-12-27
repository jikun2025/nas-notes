'use strict';
// 应用市场提审截图：在干净浏览器里走真实首启流程，逐屏截图（1366×900）。
// 流程：首启登录页 → admin/admin 登录并同步 → 富文本编辑（输入+保存）
//       → 分栏视图 → 列表+搜索 → 设置·连接服务器 → 设置·关于。
// 运行：node tools/shoot_store.js <http://host:port/> <outDir>
// 注意：不内置任何地址；截图内容全部来自真实 DOM 操作，非占位图。
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const URL_TO_SHOOT = process.argv[2];
const OUT_DIR = process.argv[3];
if (!/^https?:\/\/\S+/.test(URL_TO_SHOOT || '') || !OUT_DIR) {
  console.error('用法: node tools/shoot_store.js <http(s)://host:port/> <outDir>');
  process.exit(2);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

function findBrowser() {
  const c = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'];
  return c.find((p) => fs.existsSync(p)) || null;
}
function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => { let b = ''; res.setEncoding('utf8'); res.on('data', (d) => b += d); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } }); }).on('error', reject);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = findBrowser();
  if (!browser) { console.error('no browser'); process.exit(2); }
  const dbg = 19600 + Math.floor(Math.random() * 80);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nn-shoot-'));
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions',
    // 直接用窗口尺寸定视口（1366×900），2 倍缩放保证提审截图清晰度；
    // 不用 Emulation.setDeviceMetricsOverride——它和 headless 窗口不同步，会在底部截出黑边。
    '--window-size=1366,900', '--force-device-scale-factor=2',
    '--remote-debugging-port=' + dbg, '--user-data-dir=' + profile, URL_TO_SHOOT + '/'], { stdio: 'ignore' });

  let ws = null;
  let shotSeq = 0;
  const shotNames = [];
  const cleanup = () => {
    try { if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }, 300);
  };

  try {
    let target = null;
    for (let i = 0; i < 100 && !target; i += 1) { await sleep(200); try { const l = await httpJson('http://127.0.0.1:' + dbg + '/json/list'); const p = (l || []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl); target = p[0] || null; } catch (e) {} }
    if (!target) throw new Error('CDP 目标未就绪');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('CDP 连接失败'))); });
    let seq = 0; const pending = new Map();
    ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    await send('Runtime.enable');
    const ev = async (label, expression) => {
      const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      const r = out.result || {};
      if (r.exceptionDetails) { const ex = r.exceptionDetails.exception || {}; console.log('  [ERR@' + label + '] ' + (ex.description || ex.value || r.exceptionDetails.text)); return { __err: true }; }
      return r.result ? r.result.value : undefined;
    };
    const shot = async (name) => {
      // 按真实视口裁剪，避免 headless 窗口可视区 > 视口时截出黑色空白条
      const vp = await ev('vp', 'JSON.stringify({w: window.innerWidth, h: window.innerHeight})');
      const d = JSON.parse(vp);
      const out = await send('Page.captureScreenshot', { format: 'png',
        clip: { x: 0, y: 0, width: d.w, height: d.h, scale: 1 } });
      const img = out && out.result && out.result.data;
      if (!img) throw new Error('截图失败: ' + name);
      const file = path.join(OUT_DIR, name + '.png');
      fs.writeFileSync(file, Buffer.from(img, 'base64'));
      shotSeq += 1; shotNames.push(name + '.png');
      console.log('  [shot ' + shotSeq + '] ' + name + '.png');
    };
    await sleep(3000);

    console.log('== 1. 首启登录页 ==');
    const gate = await ev('gate', `(() => {
      const g=(id)=>document.getElementById(id);
      return { lockVisible: g('lockScreen') && !g('lockScreen').hidden,
        title: (g('lockTitle')||{}).textContent, unlockBtn: (g('unlockBtn')||{}).textContent,
        hint: ((g('lockHint')||{}).textContent||'').slice(0,40) };
    })()`);
    console.log('  ' + JSON.stringify(gate));
    await shot('01-lock-first-run');

    console.log('== 2. admin/admin 登录并同步（真实 Web 路径）==');
    await ev('login', `(() => {
      const g=(id)=>document.getElementById(id);
      g('usernameInput').value='admin'; g('passphraseInput').value='admin';
      g('unlockBtn').click(); return 'clicked ' + g('unlockBtn').textContent;
    })()`);
    // PBKDF2 310k 次 + 登录限速余量：轮询直到锁屏消失
    let unlocked = false;
    for (let i = 0; i < 60 && !unlocked; i += 1) {
      await sleep(500);
      unlocked = await ev('waitUnlock', `(() => { const s=document.getElementById('lockScreen'); return !s || s.hidden; })()`);
    }
    console.log('  unlocked=' + unlocked);
    if (!unlocked) { console.log('  ' + JSON.stringify(await ev('lockErr', `((document.getElementById('lockError')||{}).textContent)||''`))); throw new Error('登录未完成，中止'); }
    await sleep(1200);

    console.log('== 3. 新建便签 → 富文本输入 ==');
    await ev('clickNew', `document.getElementById('newBtn').click()`);
    await sleep(700);
    await ev('typeRich', `(() => {
      const t=document.getElementById('titleInput'); const r=document.getElementById('richEditor');
      t.value='轻签使用示例'; t.dispatchEvent(new Event('input',{bubbles:true}));
      r.focus();
      r.innerHTML = '<h2>欢迎使用轻签</h2>'
        + '<p>这是一条<strong>端到端加密</strong>便签：服务器与本机数据库里只有密文，明文只在解锁后的内存中存在。</p>'
        + '<ul><li>密码即密钥：忘记密码无法找回</li><li>离线可读写，点「保存」自动同步到 NAS</li><li>支持富文本、Markdown 源码、分栏与预览四种视图</li></ul>'
        + '<p>把鼠标停在工具栏按钮上可以看到每个功能的名字。</p>';
      r.dispatchEvent(new Event('input',{bubbles:true}));
      return 'typed';
    })()`);
    await sleep(400);
    await shot('02-editor-rich');

    console.log('== 4. 新建分类「使用指南」==');
    await ev('newFolder', `document.getElementById('newFolderBtn').click()`);
    await sleep(500);
    await ev('folderName', `(() => {
      const i=document.getElementById('textDialogInput'); if(!i) return 'no-input';
      i.value='使用指南'; i.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('textDialogOk').click(); return 'ok';
    })()`);
    await sleep(1200);
    console.log('  folder=' + JSON.stringify(await ev('folderState', `(() => {
      const s=document.getElementById('folderSelect');
      return { value: s ? s.value : null, toast: (document.getElementById('toast')||{}).textContent || '' };
    })()`)));
    await shot('03-editor-folder-assigned');

    console.log('== 5. 保存（加密 + 同步）==');
    await ev('save', `document.getElementById('saveNowBtn').click()`);
    await sleep(2500);
    console.log('  saveState=' + JSON.stringify(await ev('saveState', `(() => ({
      save: (document.getElementById('saveState')||{}).textContent||'',
      badge: (document.getElementById('syncBadge')||{}).textContent||'' }))()`)));
    await shot('04-saved-sync-state');

    console.log('== 6. 分栏视图（源码 + 实时预览）==');
    await ev('split', `(() => { const b=document.querySelector('[data-view="split"]'); if(b) b.click(); return b?'clicked':'none'; })()`);
    await sleep(900);
    await shot('05-view-split');

    console.log('== 7. 预览视图 ==');
    await ev('view', `(() => { const b=document.querySelector('[data-view="view"]'); if(b) b.click(); return b?'clicked':'none'; })()`);
    await sleep(700);
    await shot('06-view-preview');

    console.log('== 8. 列表 + 搜索 ==');
    await ev('back', `document.getElementById('backBtn').click()`);
    await sleep(600);
    await ev('search', `(() => { const s=document.getElementById('searchInput'); s.value='加密'; s.dispatchEvent(new Event('input',{bubbles:true})); return 'typed'; })()`);
    await sleep(700);
    await shot('07-list-search');
    await ev('clearSearch', `(() => { const s=document.getElementById('searchInput'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); return 'cleared'; })()`);
    await sleep(400);

    console.log('== 8.5 搜索定位高亮（点击命中便签 → 正文定位并高亮）==');
    await ev('searchAgain', `(() => { const s=document.getElementById('searchInput'); s.value='加密'; s.dispatchEvent(new Event('input',{bubbles:true})); return 'typed'; })()`);
    await sleep(700);
    await ev('openHit', `(() => { const it=document.querySelector('#noteList .note-item'); if(it) it.click(); return it?'clicked':'none'; })()`);
    await sleep(900);
    const hl = await ev('hlState', `(() => {
      const layer=document.getElementById('searchHighlight');
      const hits=layer?layer.querySelectorAll('mark.search-hit').length:0;
      return JSON.stringify({ display: layer?getComputedStyle(layer).display:'none', hits });
    })()`);
    console.log('  ' + hl);
    await shot('08-search-highlight');
    await ev('clearSearch2', `(() => { const s=document.getElementById('searchInput'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true})); return 'cleared'; })()`);
    await sleep(300);

    console.log('== 9. 设置 · 连接服务器 ==');
    await ev('openSettings', `document.getElementById('settingsBtn').click()`);
    await sleep(600);
    await ev('settingsSync', `(() => { const b=document.querySelector('[data-settings-panel="sync"]'); if(b) b.click(); return b?'clicked':'none'; })()`);
    await sleep(600);
    await shot('09-settings-sync');

    console.log('== 10. 设置 · 关于 ==');
    await ev('settingsAbout', `(() => { const b=document.querySelector('[data-settings-panel="about"]'); if(b) b.click(); return b?'clicked':'none'; })()`);
    await sleep(500);
    await shot('10-settings-about');
    await ev('closeSettings', `(() => { const b=document.getElementById('cancelSettings'); if(b) b.click(); return b?'clicked':'none'; })()`);
    await sleep(400);

    console.log('== 终态 ==');
    console.log('  ' + JSON.stringify(await ev('final', `(() => ({
      notes: document.querySelectorAll('#noteList [data-id]').length,
      badge: (document.getElementById('syncBadge')||{}).textContent||'',
      save: (document.getElementById('saveState')||{}).textContent||'' }))()`)));
    console.log('共 ' + shotSeq + ' 张: ' + shotNames.join(', '));
  } catch (error) {
    console.error('SHOOT 失败: ' + (error && error.message ? error.message : error));
    process.exitCode = 1;
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    cleanup();
  }
  setTimeout(() => process.exit(process.exitCode || 0), 400);
}
main();
