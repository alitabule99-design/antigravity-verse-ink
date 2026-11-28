#!/usr/bin/env node
// 从 antigravity-chinese（MIT）导入汉化引擎与词库，生成 skin/i18n/ 下的文件。
//
//   node tools/vendor-i18n.mjs <antigravity-chinese 仓库目录>
//
// 生成：
//   skin/i18n/agy-i18n-runtime.js         上游 core/i18n-runtime.js + Verse Ink 的卸载补丁
//   skin/i18n/zh-CN.json                  上游词库（exact + patterns + 官方插件简介）+ skin/i18n/verse-ink-extra.json
//   skin/i18n/LICENSE-antigravity-chinese.txt
//
// 上游更新后重新运行本脚本即可同步；补丁锚点对不上时会报错退出，不会生成半成品。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'skin', 'i18n');
const src = process.argv[2];
if (!src) {
  console.error('用法：node tools/vendor-i18n.mjs <antigravity-chinese 仓库目录>');
  process.exit(1);
}

const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

// ---------- 引擎 + 补丁 ----------

let runtime = read('core/i18n-runtime.js').replace(/\r\n/g, '\n');

const PATCHES = [
  // 状态变量
  ['  var observer = null;\n  var observing = false;\n',
   '  var observer = null;\n  var observing = false;\n  var i18nDisabled = false; // [Verse Ink]\n  var idleTimer = null; // [Verse Ink]\n  var hoverHandler = null; // [Verse Ink]\n'],
  // 卸载后不再重连 Observer
  ['    if (observer && !observing && doc && doc.documentElement) {',
   '    if (observer && !observing && doc && doc.documentElement && !i18nDisabled) {'],
  ['  function safeFullScan() {\n    if (!doc || !doc.documentElement) return;',
   '  function safeFullScan() {\n    if (!doc || !doc.documentElement || i18nDisabled) return;'],
  ['  function flushPendingNodes() {\n    rafScheduled = false;',
   '  function flushPendingNodes() {\n    rafScheduled = false;\n    if (i18nDisabled) return;'],
  ['  function scheduleFlush() {\n    if (!rafScheduled) {',
   '  function scheduleFlush() {\n    if (i18nDisabled) return;\n    if (!rafScheduled) {'],
  ['  function startObserver() {\n    if (!doc || !doc.documentElement) return;',
   '  function startObserver() {\n    if (!doc || !doc.documentElement || i18nDisabled) return;'],
  // 记住定时器和悬停监听，卸载时清掉
  ['    setInterval(scheduleIdleScan, 15000);',
   '    idleTimer = setInterval(scheduleIdleScan, 15000);'],
  ["      doc.addEventListener('pointerenter', onHoverAction, { capture: true, passive: true });",
   "      hoverHandler = onHoverAction; // [Verse Ink]\n      doc.addEventListener('pointerenter', onHoverAction, { capture: true, passive: true });"],
  // 导出卸载函数
  ['    root.__AGY_IS_FLOATING__ = isFloatingElement;\n',
   '    root.__AGY_IS_FLOATING__ = isFloatingElement;\n    root.__AGY_TEARDOWN__ = teardownI18n; // [Verse Ink]\n'],
  ['  if (root) {\n    root.__AGY_CREATE_ENGINE__ = createI18nEngine;',
   `  // [Verse Ink] 卸载：停止观察、清除定时器与监听，把所有译文还原成原文，并清掉节点上的扫描标记，
  // 这样之后可以干净地重新安装。
  function teardownI18n() {
    if (i18nDisabled) return;
    i18nDisabled = true;
    if (observer) { observer.disconnect(); observing = false; }
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    if (doc && hoverHandler) {
      doc.removeEventListener('pointerenter', hoverHandler, { capture: true });
      doc.removeEventListener('contextmenu', hoverHandler, { capture: true });
      hoverHandler = null;
    }
    pendingNodes = [];
    scanJobs = [];
    if (pendingNodeSet) pendingNodeSet.clear();
    if (doc && doc.documentElement) {
      var walker = doc.createTreeWalker(doc.documentElement, root.NodeFilter.SHOW_ELEMENT | root.NodeFilter.SHOW_TEXT);
      var node = doc.documentElement;
      while (node) {
        if (node.nodeType === 3) {
          restoreLocalizedText(node);
          node._agyOriginal = undefined;
        } else {
          restoreLocalizedAttributes(node);
          node._agyScanId = undefined;
          for (var ai = 0; ai < TRANSLATABLE_ATTRS.length; ai++) node[MARK_ATTR + '_' + TRANSLATABLE_ATTRS[ai]] = undefined;
        }
        node = walker.nextNode();
      }
    }
    root.__AGY_I18N_INITIALIZED__ = false;
  }

  if (root) {
    root.__AGY_CREATE_ENGINE__ = createI18nEngine;`],
];

for (const [from, to] of PATCHES) {
  const n = runtime.split(from).length - 1;
  if (n !== 1) {
    console.error(`补丁锚点匹配到 ${n} 处（应为 1 处），上游代码可能已改动：\n${from}`);
    process.exit(2);
  }
  runtime = runtime.replace(from, to);
}

const header = `/*
 * 本文件来自 antigravity-chinese v${pkg.version}（https://github.com/yiheng8023/antigravity-chinese）
 * 原文件：core/i18n-runtime.js
 * Copyright (c) 2026 Antigravity Chinese Localization Contributors，MIT License（全文见 LICENSE-antigravity-chinese.txt）
 *
 * Verse Ink 的修改（${new Date().toISOString().slice(0, 10)}，由 tools/vendor-i18n.mjs 自动生成，标注为 [Verse Ink]）：
 *   - 新增 window.__AGY_TEARDOWN__：停止翻译并把界面文字还原成英文原文，支持热更新与一键卸载。
 * 请勿手改本文件，改 tools/vendor-i18n.mjs 后重新生成。
 */
`;

// ---------- 词库 ----------

const bundle = JSON.parse(read('dist/zh-CN.bundle.json'));
const officialPluginDescriptions = JSON.parse(read('dict/scoped/official-plugin-descriptions.json'));
let extra = { exact: {}, patterns: [] };
const extraPath = path.join(OUT, 'verse-ink-extra.json');
if (fs.existsSync(extraPath)) extra = JSON.parse(fs.readFileSync(extraPath, 'utf8'));

for (const p of extra.patterns || []) new RegExp(p.regex); // 语法检查

const dict = {
  source: `antigravity-chinese v${bundle.version || pkg.version} + verse-ink-extra`,
  exact: { ...bundle.exact, ...(extra.exact || {}) },
  // Verse Ink 的规则放前面，优先匹配
  patterns: [...(extra.patterns || []), ...bundle.patterns],
  officialPluginDescriptions,
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'agy-i18n-runtime.js'), header + runtime, 'utf8');
fs.writeFileSync(path.join(OUT, 'zh-CN.json'), JSON.stringify(dict), 'utf8');
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(OUT, 'LICENSE-antigravity-chinese.txt'));

console.log(`引擎：antigravity-chinese v${pkg.version}，已打 ${PATCHES.length} 处补丁`);
console.log(`词库：精确词条 ${Object.keys(dict.exact).length}（其中 Verse Ink 补充 ${Object.keys(extra.exact || {}).length}），规则 ${dict.patterns.length}，插件简介 ${Object.keys(officialPluginDescriptions).length}`);
