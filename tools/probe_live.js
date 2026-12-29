'use strict';
// 线上实例体检：用干净配置的真实浏览器加载给定地址，抓启动异常 + 关键 DOM/运行时状态。
// 零依赖：node 内置 http/child_process + 全局 WebSocket。
// 运行：node tools/probe_live.js <url>
// 例：node tools/probe_live.js http://127.0.0.1:18767/

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const URL_TO_TEST = process.argv[2];
if (!/^https?:\/\/\S+/.test(URL_TO_TEST || '')) {
  console.error('用法: node tools/probe_live.js <http(s)://host:port/>');
  process.exit(2);
}

function findBrowser() {
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
    }).on('error', reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = findBrowser();
  if (!browser) { console.error('未找到 Edge/Chrome'); process.exit(2); }
  const dbg = 19400 + Math.floor(Math.random() * 80);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nn-probe-'));
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions',
    '--remote-debugging-port=' + dbg, '--user-data-dir=' + profile,
    URL_TO_TEST], { stdio: 'ignore' });

  const logs = [];
  const exceptions = [];
  let ws = null;
  const cleanup = () => {
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else child.kill();
    } catch (error) { /* ignore */ }
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) { /* ignore */ } }, 300);
  };

  try {
    let target = null;
    for (let i = 0; i < 100 && !target; i += 1) {
      await sleep(200);
      try {
        const list = await httpJson('http://127.0.0.1:' + dbg + '/json/list');
        const pages = (list || []).filter((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        target = pages[0] || null;
      } catch (error) { /* 未就绪 */ }
    }
    if (!target) throw new Error('CDP 目标未就绪');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', () => reject(new Error('CDP 连接失败')));
    });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch (error) { return; }
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      else if (msg.method === 'Log.entryAdded') logs.push(msg.params.entry);
      else if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails);
    });
    const send = (method, params) => new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    await send('Log.enable');
    await send('Runtime.enable');
    await send('Page.enable');

    const evaluate = async (label, expression) => {
      const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      const r = out.result || {};
      if (r.exceptionDetails) {
        console.log('  [异常] ' + label + ': ' + JSON.stringify((r.exceptionDetails.exception || {}).message || r.exceptionDetails.text));
        return undefined;
      }
      return r.result ? r.result.value : undefined;
    };

    // 给应用足够启动时间
    await sleep(4000);

    const state = await evaluate('state', `(() => {
      const g = (id) => document.getElementById(id);
      const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.offsetParent !== null;
      const bodyClass = document.body.className;
      const views = ['lockView','editorView','connectPanel','settingsPanel','firstRunDialog','listView'];
      const shown = {};
      views.forEach((v) => { const el = g(v); if (el) shown[v] = { hidden: !!el.hidden, visible: vis(el) }; });
      const dialogs = Array.from(document.querySelectorAll('dialog')).map((d) => ({
        id: d.id, open: !!d.open, visible: vis(d), cls: d.className,
      }));
      return {
        href: location.href,
        readyState: document.readyState,
        bodyClass,
        hasAppApi: typeof window.__NN_TEST__ === 'object' || typeof window.nnDebugState === 'function',
        cryptoSubtle: typeof (window.crypto && window.crypto.subtle),
        cryptofbLoaded: typeof window.__cryptofb || typeof window.cryptofb,
        swController: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
        lsKeys: Object.keys(localStorage).sort(),
        swCache: (window.caches && caches.keys) ? null : 'no-caches',
        toolbar: (() => { const t = g('mdToolbar'); return t ? { hidden: !!t.hidden, visible: vis(t), buttons: t.querySelectorAll('button,[data-md]').length } : null; })(),
        saveBtn: (() => { const s = g('saveNowBtn'); return s ? { hidden: !!s.hidden, disabled: !!s.disabled, visible: vis(s) } : null; })(),
        richEditor: (() => { const r = g('richEditor'); return r ? { visible: vis(r), childCount: r.childNodes.length } : null; })(),
        titleInput: (() => { const t = g('titleInput'); return t ? { value: t.value, visible: vis(t) } : null; })(),
        shown, dialogs,
        noteCount: (document.querySelectorAll('.note-item, li[data-id], .note-row').length),
        editorScrollExists: !!g('editorScroll'),
        viewModeChip: (() => { const el = document.querySelector('[data-view].active, .view-btn.active'); return el ? el.getAttribute('data-view') : null; })(),
      };
    })()`);
    console.log('== 页面状态 ==');
    console.log(JSON.stringify(state, null, 2));

    const cachesInfo = await evaluate('caches', `(caches.keys().then((ks) => ({ keys: ks })))`);
    console.log('== CacheStorage ==');
    console.log(JSON.stringify(cachesInfo, null, 2));

    console.log('== 控制台/日志 (' + logs.length + ') ==');
    logs.slice(0, 40).forEach((e) => console.log('  [' + e.level + '] ' + (e.text || '') + ' ' + (e.url || '') + ':' + (e.lineNumber || '')));
    console.log('== 未捕获异常 (' + exceptions.length + ') ==');
    exceptions.slice(0, 20).forEach((e) => {
      const ex = e.exception || {};
      console.log('  ' + (ex.description || ex.message || e.text || 'unknown'));
    });
  } catch (error) {
    console.error('探针失败: ' + (error && error.message ? error.message : error));
    process.exitCode = 1;
  } finally {
    if (ws) { try { ws.close(); } catch (error) { /* ignore */ } }
    cleanup();
  }
  // 必须显式退出，否则 Edge 子进程/连接会让进程挂住
  setTimeout(() => process.exit(process.exitCode || 0), 500);
}

main();
