'use strict';
// 线上实例端到端体检：干净浏览器里走完 登录并同步 → 新建 → 输入 → 保存 → 重开校验。
// 用页面自带的 window.NnConnectServer 直接登录，绕开 UI 打字，减少噪声。
// 运行：node tools/e2e_live.js <url> [user] [pass]
// 例：node tools/e2e_live.js http://127.0.0.1:18767 admin admin
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const URL_TO_TEST = process.argv[2];
if (!/^https?:\/\/\S+/.test(URL_TO_TEST || '')) {
  console.error('用法: node tools/e2e_live.js <http(s)://host:port/> [user] [pass]');
  process.exit(2);
}
const USER = process.argv[3] || 'admin';
const PASS = process.argv[4] || 'admin';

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
  const dbg = 19500 + Math.floor(Math.random() * 80);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nn-e2e-'));
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions',
    '--remote-debugging-port=' + dbg, '--user-data-dir=' + profile, URL_TO_TEST + '/'], { stdio: 'ignore' });

  const exceptions = [];
  const consoleWarns = [];
  let ws = null;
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
    ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails); else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'warning' || m.params.type === 'error')) consoleWarns.push((m.params.args || []).map((a) => a.value || a.description || a.type).join(' ')); });
    const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    await send('Runtime.enable');
    const ev = async (label, expression) => {
      const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      const r = out.result || {};
      if (r.exceptionDetails) { const ex = r.exceptionDetails.exception || {}; console.log('  [ERR@' + label + '] ' + (ex.description || ex.value || r.exceptionDetails.text)); return { __err: true }; }
      return r.result ? r.result.value : undefined;
    };
    await sleep(3000);

    console.log('== 环境 ==');
    console.log(JSON.stringify(await ev('env', `({
      href: location.href,
      isSecureContext: window.isSecureContext,
      subtleType: typeof (window.crypto && window.crypto.subtle),
      cryptofbActive: !!(window.__cryptofb_subtle__) && !(window.crypto && window.crypto.subtle && window.crypto.subtle.importKey),
      hasNnConnectServer: typeof window.NnConnectServer,
      swController: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
    })`), null, 2));

    console.log('== 登录并同步 ==');
    const loginRes = await ev('login', `(window.NnConnectServer({server: ${JSON.stringify(URL_TO_TEST)}, username: ${JSON.stringify(USER)}, password: ${JSON.stringify(PASS)}}).then((r)=>({ok:true, r})).catch((e)=>({ok:false, err: String(e && e.message || e), code: e && e.code})) )`);
    console.log(JSON.stringify(loginRes, null, 2));
    await sleep(1500);

    console.log('== 登录后界面 ==');
    console.log(JSON.stringify(await ev('after', `(() => {
      const g=(id)=>document.getElementById(id);
      const vis=(el)=>!!el && !el.hidden && el.offsetParent!==null && getComputedStyle(el).display!=='none';
      return {
        lockHidden: g('lockScreen') ? !!g('lockScreen').hidden : null,
        firstRunOpen: g('firstRunDialog') ? !!g('firstRunDialog').open : null,
        noteItems: document.querySelectorAll('#noteList [data-id]').length,
        toolbarHidden: g('mdToolbar') ? !!g('mdToolbar').hidden : null,
        saveDisabled: g('saveNowBtn') ? !!g('saveNowBtn').disabled : null,
        syncState: (g('saveState')||{}).textContent,
        bodyCount: (g('bodyCount')||{}).textContent,
      };
    })()`), null, 2));

    // 新建便签（点 newBtn），走真实 DOM
    console.log('== 新建 → 输入 → 保存 ==');
    await ev('clickNew', `(() => { const b=document.getElementById('newBtn'); if(b){b.click(); return 'clicked';} return 'no-newBtn'; })()`);
    await sleep(700);
    console.log('after new:', JSON.stringify(await ev('afterNew', `(() => {
      const g=(id)=>document.getElementById(id);
      return { toolbarHidden: g('mdToolbar')?!!g('mdToolbar').hidden:null, toolbarVisible: (function(){const t=g('mdToolbar');return t?getComputedStyle(t).display!=='none'&&!t.hidden:false;})(),
        richVisible: (function(){const r=g('richEditor');return r?getComputedStyle(r).display!=='none'&&!r.hidden:false;})(),
        saveDisabled: g('saveNowBtn')?!!g('saveNowBtn').disabled:null,
        editorMeta: (g('editorMeta')||{}).textContent };
    })()`)));

    // 富文本输入：把标题写进 titleInput，正文写进 richEditor 并派发 input
    await ev('type', `(() => {
      const t=document.getElementById('titleInput'); const r=document.getElementById('richEditor');
      if(t){ t.value='体检便签 '+Date.now(); t.dispatchEvent(new Event('input',{bubbles:true})); }
      if(r){ r.focus(); r.innerHTML='<div>这是一条自动化体检正文</div>'; r.dispatchEvent(new Event('input',{bubbles:true})); }
      return { titleSet: t?t.value:null, richSet: r?r.textContent.slice(0,20):null };
    })()`);
    await sleep(400);
    const saveRes = await ev('save', `(() => {
      const b=document.getElementById('saveNowBtn');
      if(!b) return 'no-saveNowBtn';
      const st=b.disabled; b.click();
      return 'clicked disabled=' + st;
    })()`);
    console.log('save:', saveRes);
    await sleep(2000);
    console.log('after save:', JSON.stringify(await ev('afterSave', `(() => {
      const g=(id)=>document.getElementById(id);
      return { saveState:(g('saveState')||{}).textContent, noteItems: document.querySelectorAll('#noteList [data-id]').length,
        syncBadge:(g('syncBadge')||{}).textContent, toast:(g('toast')||{}).textContent };
    })()`)));

    console.log('== 未捕获异常 (' + exceptions.length + ') ==');
    exceptions.slice(0, 15).forEach((e) => { const ex = e.exception || {}; console.log('  ' + (ex.description || ex.message || e.text)); });
    console.log('== console warn/error (' + consoleWarns.length + ') ==');
    consoleWarns.slice(0, 20).forEach((w) => console.log('  ' + w));
  } catch (error) {
    console.error('E2E 失败: ' + (error && error.message ? error.message : error));
    process.exitCode = 1;
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    cleanup();
  }
  setTimeout(() => process.exit(process.exitCode || 0), 400);
}
main();
