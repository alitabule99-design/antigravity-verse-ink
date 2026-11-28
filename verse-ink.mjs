#!/usr/bin/env node
// Verse Ink · 纵横墨稿 —— Antigravity 皮肤注入器（零依赖，Node >= 22）
//
//   node verse-ink.mjs              注入一次（窗口刷新或重启后失效）
//   node verse-ink.mjs --watch      常驻：自动处理刷新、新窗口；改 skin/ 下文件会热更新
//   node verse-ink.mjs --remove     卸载，立即还原原生界面
//   node verse-ink.mjs --probe      只读检查：皮肤用到的界面锚点在当前版本里是否存在
//   node verse-ink.mjs --auto       给快捷方式用：后台常驻，Antigravity 关闭后自动退出，日志写到
//                                   %LOCALAPPDATA%\verse-ink\auto.log；同一时间只跑一份
//
// 选项：--theme auto|dark|light   --no-i18n（保留英文界面）   --no-halftone   --no-fx   --no-motion   --port <端口>
//
// 前提：Antigravity 以 --remote-debugging-port=0 启动（只监听 127.0.0.1）。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SKIN_DIR = path.join(ROOT, 'skin');
const VERSION = '0.1.0';

// ---------- 参数 ----------

function parseArgs(argv) {
  const o = { mode: 'inject', theme: 'auto', i18n: true, halftone: true, fx: true, motion: true, port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--watch') o.mode = 'watch';
    else if (a === '--auto') { o.mode = 'watch'; o.auto = true; }
    else if (a === '--remove') o.mode = 'remove';
    else if (a === '--probe') o.mode = 'probe';
    else if (a === '--no-i18n') o.i18n = false;
    else if (a === '--no-halftone') o.halftone = false;
    else if (a === '--no-fx') o.fx = false;
    else if (a === '--no-motion') o.motion = false;
    else if (a === '--theme') o.theme = String(argv[++i] || 'auto');
    else if (a === '--port') o.port = Number(argv[++i] || 0);
    else if (a === '-h' || a === '--help') o.mode = 'help';
    else throw new Error(`未知参数：${a}`);
  }
  if (!['auto', 'dark', 'light'].includes(o.theme)) throw new Error('--theme 只能是 auto / dark / light');
  return o;
}

// ---------- 发现 Antigravity ----------

function portFileCandidates() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [path.join(appData, 'Antigravity', 'DevToolsActivePort')];
  }
  if (process.platform === 'darwin') {
    return [path.join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')];
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return [path.join(xdg, 'Antigravity', 'DevToolsActivePort')];
}

function readPort(explicit) {
  if (explicit > 0) return explicit;
  for (const f of portFileCandidates()) {
    try {
      const port = Number(fs.readFileSync(f, 'utf8').split(/\r?\n/)[0]);
      if (Number.isInteger(port) && port > 0 && port < 65536) return port;
    } catch { /* 文件不存在 */ }
  }
  return 0;
}

async function getJson(port, p) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, { signal: AbortSignal.timeout(2000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const LOOPBACK_WS = /^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//i;

function isAppPage(t) {
  if (!t || t.type !== 'page' || !t.webSocketDebuggerUrl || !LOOPBACK_WS.test(t.webSocketDebuggerUrl)) return false;
  const url = String(t.url || '');
  const title = String(t.title || '');
  if (!url || /^(devtools|chrome|chrome-extension|edge|about|data|blob|plugin):/i.test(url)) return false;
  if (/^(untitled|launchpad)$/i.test(title)) return false;
  if (/^(app|vscode-file):/i.test(url)) return true;
  if (/^file:/i.test(url)) return /antigravity|workbench/i.test(url + ' ' + title);
  const m = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/[^?#]*)?/i.exec(url);
  if (!m) return false;
  if (/^\/(viewer|sandbox|stream|api)(\/|$)/i.test(m[3] || '/')) return false;
  return true;
}

async function listAppPages(port) {
  const targets = await getJson(port, '/json/list');
  return Array.isArray(targets) ? targets.filter(isAppPage) : [];
}

// ---------- 极简 CDP 客户端 ----------

class Cdp {
  static open(wsUrl, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('连接超时')); }, timeoutMs);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(new Cdp(ws)); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('连接失败')); }, { once: true });
    });
  }

  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.pending = new Map();
    this.closed = false;
    this.onClose = null;
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
      else p.resolve(msg.result);
    });
    const done = () => {
      if (this.closed) return;
      this.closed = true;
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('连接已关闭')); }
      this.pending.clear();
      if (this.onClose) this.onClose();
    };
    ws.addEventListener('close', done);
    ws.addEventListener('error', done);
  }

  send(method, params = {}, timeoutMs = 8000) {
    if (this.closed) return Promise.reject(new Error('连接已关闭'));
    const id = this.id++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} 超时`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }

  close() {
    if (!this.closed) { try { this.ws.close(); } catch {} }
  }
}

// ---------- 注入内容 ----------

function readOptional(rel, encoding) {
  try { return fs.readFileSync(path.join(SKIN_DIR, rel), encoding); } catch { return null; }
}

function buildPayload(opts) {
  const css = fs.readFileSync(path.join(SKIN_DIR, 'verse-ink.css'), 'utf8');
  const fx = fs.readFileSync(path.join(SKIN_DIR, 'verse-ink-fx.js'), 'utf8');
  const fontData = readOptional('fonts/Bangers-Regular.ttf')?.toString('base64') || '';
  const cjkFontData = readOptional('fonts/VerseInkCJK.woff')?.toString('base64') || '';
  const cjkMeta = JSON.parse(readOptional('fonts/VerseInkCJK.json', 'utf8') || '{}');
  const cfg = {
    css, version: VERSION, theme: opts.theme, halftone: opts.halftone, fx: opts.fx, motion: opts.motion,
    fontData, cjkFontData: cjkMeta.unicodeRange ? cjkFontData : '', cjkRange: cjkMeta.unicodeRange || '',
  };

  // 汉化：先放词库，再跑引擎（引擎自己会等到 DOMContentLoaded 才开始扫描）
  let i18n = '';
  if (opts.i18n) {
    const dict = readOptional('i18n/zh-CN.json', 'utf8');
    const runtime = readOptional('i18n/agy-i18n-runtime.js', 'utf8');
    if (dict && runtime) {
      i18n = `
;window.__AGY_I18N_DATA__ = ${dict.trim()};
;window.__verseInkOwnsI18n = !window.__AGY_I18N_INITIALIZED__;
${runtime}
;window.__AGY_I18N_DATA__ = undefined;`;
    }
  }

  // 1) 先卸掉旧版本（热更新时），2) 启动汉化，3) 装皮肤；页面还在加载时等 DOMContentLoaded 再装皮肤
  return `;(function () { if (typeof window.VerseInkRemove === 'function') window.VerseInkRemove(); })();
${i18n}
${fx}
;(function () {
  var cfg = ${JSON.stringify(cfg)};
  var run = function () { return window.VerseInkInstall(cfg); };
  if (!document.documentElement || document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
    return { ok: true, deferred: true };
  }
  return run();
})()`;
}

const REMOVE_EXPR = `(function () { return typeof window.VerseInkRemove === 'function' ? window.VerseInkRemove() : false; })()`;

const PROBE_SELECTORS = [
  ['标题栏', '[data-testid="title-menu-bar"]'],
  ['侧栏', '[data-testid="sidebar-split"]'],
  ['侧栏分组标题', '[data-testid="section-header"], [data-testid="pinned-section-header"]'],
  ['会话行', '[data-testid="conversation-row-sidebar"], .agy-sidebar-row'],
  ['新建会话按钮', '[data-testid="new-conversation-button"], [data-testid="app-icon-new-conversation-button"]'],
  ['输入框卡片', '.surface-composer-card'],
  ['输入框', '[data-testid="agent-input-box"]'],
  ['发送按钮', '[data-testid="send-button"]'],
  ['模型选择', '[data-testid="model-selector-trigger"]'],
  ['权限选择', '[data-testid="permissions-selector-trigger"]'],
  ['对话区', '[data-testid="conversation-view"]'],
  ['用户气泡', '[data-testid="user-message-bubble"], .agy-user-bubble'],
  ['回答正文', '[data-testid="planner-response-text"], [data-testid="agent-response"]'],
  ['代码块', '.code-block, [data-testid="planner-response-text"] pre'],
  ['思考折叠', '[data-testid="thinking-collapsible-trigger"]'],
  ['产物卡片', '[data-testid="artifact-card"], [data-testid="bubble-artifact-card"]'],
  ['改动文件卡片', '[data-testid="changed-files-card"]'],
  ['首页', '.agy-home'],
  ['首页问候', '[data-testid="home-greeting"]'],
];

const PROBE_EXPR = `(function () {
  var sels = ${JSON.stringify(PROBE_SELECTORS)};
  var rows = sels.map(function (s) {
    var n = 0, vis = 0;
    try {
      var list = document.querySelectorAll(s[1]);
      n = list.length;
      for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(); if (r.width > 0 && r.height > 0) vis++; }
    } catch (e) { n = -1; }
    return [s[0], n, vis];
  });
  var ids = {};
  document.querySelectorAll('[data-testid]').forEach(function (el) { var k = el.getAttribute('data-testid'); ids[k] = (ids[k] || 0) + 1; });
  var html = document.documentElement, body = document.body;
  return {
    title: document.title,
    htmlClass: html.className, bodyClass: body ? body.className : '',
    agyTheme: (body && body.getAttribute('data-agy-theme')) || html.getAttribute('data-agy-theme') || '',
    skin: html.getAttribute('data-verse-ink') || '', skinTheme: html.getAttribute('data-verse-ink-theme') || '',
    prism: html.getAttribute('data-ag-prism') || '',
    i18n: window.__verseInkOwnsI18n ? 'Verse Ink 汉化' : (window.__AGY_I18N_INITIALIZED__ ? '其他汉化' : '未汉化'),
    rows: rows,
    testids: Object.keys(ids).sort()
  };
})()`;

// ---------- 模式 ----------

function describe(r) {
  if (!r || r.deferred) return '页面加载完成后生效';
  const lang = { 'zh-CN': '中文', external: '中文（其他汉化）', off: '英文' }[r.i18n] || '英文';
  return `主题 ${r.theme}，界面 ${lang}`;
}

function needPort(opts) {
  const port = readPort(opts.port);
  if (!port) {
    console.error('找不到 Antigravity 的调试端口。');
    console.error('请先完全退出 Antigravity，再用下面的命令启动它：');
    console.error(process.platform === 'win32'
      ? '  & "$env:LOCALAPPDATA\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0'
      : '  open -a Antigravity --args --remote-debugging-port=0');
    process.exit(2);
  }
  return port;
}

const STALE_PORT_HINT = '端口文件存在但连不上：Antigravity 可能没有带 --remote-debugging-port=0 启动（或已退出）。请完全退出后用调试参数重新打开。';

async function forEachPage(port, fn) {
  let pages;
  try {
    pages = await listAppPages(port);
  } catch {
    console.error(STALE_PORT_HINT);
    process.exitCode = 2;
    return;
  }
  if (!pages.length) {
    console.error('调试端口已打开，但没有找到 Antigravity 主窗口。');
    process.exitCode = 3;
    return;
  }
  for (const page of pages) {
    let cdp;
    try {
      cdp = await Cdp.open(page.webSocketDebuggerUrl);
      await fn(cdp, page);
    } catch (e) {
      console.error(`  × ${page.title || page.url}: ${e.message}`);
      process.exitCode = 1;
    } finally {
      if (cdp) cdp.close();
    }
  }
}

async function runOnce(opts) {
  const port = needPort(opts);
  const expr = buildPayload(opts);
  await forEachPage(port, async (cdp, page) => {
    const r = await cdp.evaluate(expr);
    console.log(`  ✓ 已注入：${page.title || page.url}（${describe(r)}）`);
  });
  console.log('窗口刷新或重启后需要重新注入；想一直生效请用 --watch。');
}

async function runRemove(opts) {
  const port = needPort(opts);
  await forEachPage(port, async (cdp, page) => {
    const removed = await cdp.evaluate(REMOVE_EXPR);
    console.log(`  ${removed ? '✓ 已卸载' : '· 未安装'}：${page.title || page.url}`);
  });
}

async function runProbe(opts) {
  const port = needPort(opts);
  await forEachPage(port, async (cdp, page) => {
    const r = await cdp.evaluate(PROBE_EXPR);
    console.log(`\n== ${r.title}  (皮肤: ${r.skin || '未装'} ${r.skinTheme}  ${r.i18n}  prism: ${r.prism || '无'})`);
    console.log(`html.class="${r.htmlClass}"  body.class="${r.bodyClass}"  data-agy-theme="${r.agyTheme}"`);
    for (const [name, n, vis] of r.rows) {
      const mark = n > 0 ? '✓' : (n === 0 ? '·' : '!');
      console.log(`  ${mark} ${name.padEnd(8, '　')} 匹配 ${String(n).padStart(3)}  可见 ${String(vis).padStart(3)}`);
    }
    if (process.env.VERSE_INK_PROBE_ALL) console.log('\n当前页面的 data-testid：\n' + r.testids.join(', '));
  });
}

// ---------- 自动模式：日志与单实例 ----------

function stateDir() {
  const base = process.platform === 'win32'
    ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'))
    : path.join(os.homedir(), '.cache');
  const dir = path.join(base, 'verse-ink');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function setupAutoLog() {
  const logFile = path.join(stateDir(), 'auto.log');
  fs.writeFileSync(logFile, `[${new Date().toLocaleString()}] Verse Ink ${VERSION} 自动模式启动（pid ${process.pid}）\n`);
  const write = (...args) => {
    try { fs.appendFileSync(logFile, `[${new Date().toLocaleTimeString()}] ${args.join(' ')}\n`); } catch {}
  };
  console.log = write;
  console.error = write;
}

// 已有一份自动模式在跑就退出，避免重复注入
function acquireAutoLock() {
  const lock = path.join(stateDir(), 'auto.pid');
  try {
    const pid = Number(fs.readFileSync(lock, 'utf8'));
    if (pid && pid !== process.pid) {
      try { process.kill(pid, 0); return false; } catch { /* 旧进程已不在 */ }
    }
  } catch { /* 没有锁文件 */ }
  fs.writeFileSync(lock, String(process.pid));
  process.on('exit', () => {
    try { if (Number(fs.readFileSync(lock, 'utf8')) === process.pid) fs.unlinkSync(lock); } catch {}
  });
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => process.exit(0));
  return true;
}

async function runWatch(opts) {
  if (opts.auto) {
    if (!acquireAutoLock()) {
      try { fs.appendFileSync(path.join(stateDir(), 'auto.log'), `[${new Date().toLocaleTimeString()}] 已有一个 Verse Ink 后台进程在运行，新启动的这份直接退出。\n`); } catch {}
      process.exit(0);
    }
    setupAutoLog();
  }
  let expr = buildPayload(opts);
  const sessions = new Map(); // targetId -> { cdp, scriptId, title }
  let waitingShown = false;
  const startedAt = Date.now();
  let everConnected = false;
  let misses = 0;

  // 自动模式下：连上过之后端口连续 3 次连不上 = Antigravity 已关闭；90 秒都没连上 = 这次没带调试参数启动
  function missed(reason) {
    if (!opts.auto) return;
    misses++;
    if (everConnected && misses >= 3) {
      console.log('Antigravity 已关闭，后台进程退出。');
      process.exit(0);
    }
    if (!everConnected && Date.now() - startedAt > 90000) {
      console.log(`90 秒内没有连上 Antigravity，后台进程退出。${reason}`);
      process.exit(0);
    }
  }

  async function attach(page) {
    const cdp = await Cdp.open(page.webSocketDebuggerUrl);
    const entry = { cdp, scriptId: null, title: page.title || page.url };
    sessions.set(page.id, entry);
    cdp.onClose = () => sessions.delete(page.id);
    await cdp.send('Page.enable');
    entry.scriptId = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: expr })).identifier;
    const r = await cdp.evaluate(expr);
    console.log(`  ✓ 已注入：${entry.title}（${describe(r)}）`);
  }

  async function reapplyAll() {
    try { expr = buildPayload(opts); } catch (e) { console.error(`  × 读取皮肤文件失败：${e.message}`); return; }
    for (const entry of sessions.values()) {
      try {
        if (entry.scriptId) await entry.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.scriptId });
        entry.scriptId = (await entry.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: expr })).identifier;
        await entry.cdp.evaluate(expr);
        console.log(`  ↻ 已热更新：${entry.title}`);
      } catch (e) {
        console.error(`  × 热更新失败：${e.message}`);
      }
    }
  }

  async function tick() {
    const port = readPort(opts.port);
    if (!port) {
      if (!waitingShown) { console.log('等待 Antigravity 以 --remote-debugging-port=0 启动……'); waitingShown = true; }
      missed('原因：没有找到调试端口。如果 Antigravity 之前已经开着，请完全退出后再从图标打开。');
      return;
    }
    let pages;
    try {
      pages = await listAppPages(port);
    } catch {
      if (!waitingShown && !everConnected) { console.log(STALE_PORT_HINT + '（会继续等待）'); waitingShown = true; }
      missed('原因：调试端口连不上。如果 Antigravity 之前已经开着，请完全退出后再从图标打开。');
      return;
    }
    waitingShown = false;
    misses = 0;
    const live = new Set(pages.map((p) => p.id));
    for (const [id, entry] of sessions) {
      if (!live.has(id)) { entry.cdp.close(); sessions.delete(id); }
    }
    for (const page of pages) {
      if (sessions.has(page.id)) continue;
      try { await attach(page); everConnected = true; } catch (e) { console.error(`  × ${page.title || page.url}: ${e.message}`); }
    }
  }

  let debounce = null;
  fs.watch(SKIN_DIR, { recursive: true }, () => {
    clearTimeout(debounce);
    debounce = setTimeout(reapplyAll, 200);
  });

  if (!opts.auto) console.log(`Verse Ink ${VERSION} 常驻中（Ctrl+C 退出；退出后皮肤保留到下次刷新）`);
  await tick();
  setInterval(tick, 2500);
}

function printHelp() {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 13).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}

const opts = parseArgs(process.argv.slice(2));
const modes = { inject: runOnce, watch: runWatch, remove: runRemove, probe: runProbe, help: async () => printHelp() };
modes[opts.mode](opts).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
