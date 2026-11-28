/*
 * Verse Ink · 纵横墨稿 —— 运行时
 * 负责：挂载样式表（CSSOM，不受 CSP 的 style-src 限制）、加载漫画字体、同步宿主亮暗主题、
 * 发送消息时弹出拟声词、Ctrl+Alt+Shift+L「信念之跃」彩蛋，以及卸载时连同汉化一起还原。
 * 全程只用 createElement / textContent，不使用 innerHTML。
 *
 * 用法：VerseInkInstall({ css, version, theme, halftone, fx, motion,
 *                         fontData | fontUrl, cjkFontData | cjkFontUrl, cjkRange })
 *       VerseInkRemove()       卸载皮肤和汉化
 *       VerseInkRemoveI18n()   只卸载汉化
 */
(function () {
  'use strict';

  var NS = '__verseInk';
  var ATTRS = ['data-verse-ink', 'data-verse-ink-theme', 'data-verse-ink-halftone', 'data-verse-ink-motion', 'data-verse-ink-leap'];
  var WORDS = ['THWIP!', 'BAM!', 'ZAP!', 'POW!', 'WHOOSH!', 'KRAK!', 'SNAP!', '嗖！', '砰！', '咻！'];
  var LATIN_RANGE = 'U+0000-024F, U+1E00-1EFF, U+2000-206F, U+20A0-20CF, U+2100-214F, U+2190-21FF';
  var CJK_RANGE = 'U+2E80-2FDF, U+3000-303F, U+3040-30FF, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, U+FE30-FE4F, U+FF00-FFEF';
  var CJK_LOCAL = 'local("Microsoft YaHei UI Bold"), local("MicrosoftYaHeiUI-Bold"), local("Microsoft YaHei Bold"), ' +
    'local("PingFang SC Semibold"), local("PingFangSC-Semibold"), local("Noto Sans CJK SC Bold"), local("Source Han Sans SC Bold")';

  function b64ToBuffer(b64) {
    var bin = atob(b64);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  function has(el, name) {
    return !!(el && el.classList && el.classList.contains(name));
  }

  function attr(el, name) {
    return (el && el.getAttribute && el.getAttribute(name)) || '';
  }

  // 读宿主的亮暗：data-agy-theme → body/html 上的 dark/light 类 → prism 的属性 → 系统偏好
  function detectTheme() {
    var html = document.documentElement;
    var body = document.body;
    var t = (attr(body, 'data-agy-theme') || attr(html, 'data-agy-theme')).toLowerCase();
    if (t.indexOf('light') !== -1) return 'light';
    if (t.indexOf('dark') !== -1) return 'dark';
    if (has(body, 'dark') || has(html, 'dark') || has(body, 'theme-dark') || has(body, 'dark-theme')) return 'dark';
    if (has(body, 'light') || has(html, 'light') || has(body, 'theme-light') || has(body, 'light-theme')) return 'light';
    var cs = attr(html, 'data-ag-cs-theme');
    if (cs === 'light' || cs === 'dark') return cs;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  function install(cfg) {
    cfg = cfg || {};
    var prev = window[NS];
    if (prev && typeof prev.teardown === 'function') {
      try { prev.teardown(); } catch (e) { /* ignore */ }
    }

    var html = document.documentElement;
    var state = { version: String(cfg.version || 'dev'), cleanups: [] };

    // 1) 样式表
    var sheet = new CSSStyleSheet();
    sheet.replaceSync(String(cfg.css || ''));
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
    state.cleanups.push(function () {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(function (s) { return s !== sheet; });
    });

    // 2) 字体：拉丁字母用 Bangers，中文用站酷庆科黄油体子集（均为 OFL），子集外的字回落到系统粗黑体。
    //    同一字体族里后注册的字形优先匹配，所以先注册系统粗黑体，再注册漫画字。
    var faces = [];
    try {
      faces.push(new FontFace('Verse Ink Display', CJK_LOCAL, { unicodeRange: CJK_RANGE, display: 'swap' }));
      var cjk = null;
      if (cfg.cjkFontData) cjk = b64ToBuffer(cfg.cjkFontData);
      else if (cfg.cjkFontUrl) cjk = 'url(' + JSON.stringify(String(cfg.cjkFontUrl)) + ')';
      // 黄油体字面偏小，放大 8% 与 Bangers 的视觉大小对齐
      if (cjk && cfg.cjkRange) faces.push(new FontFace('Verse Ink Display', cjk, { unicodeRange: cfg.cjkRange, display: 'swap', sizeAdjust: '108%' }));
      var src = null;
      if (cfg.fontData) src = b64ToBuffer(cfg.fontData);
      else if (cfg.fontUrl) src = 'url(' + JSON.stringify(String(cfg.fontUrl)) + ')';
      if (src) faces.push(new FontFace('Verse Ink Display', src, { unicodeRange: LATIN_RANGE, display: 'swap' }));
      faces.forEach(function (f) {
        document.fonts.add(f);
        f.load().catch(function () { /* 缺字体时自动回落到字体栈 */ });
      });
    } catch (e) { /* ignore */ }
    state.cleanups.push(function () {
      faces.forEach(function (f) { try { document.fonts.delete(f); } catch (e) { /* ignore */ } });
    });

    // 3) 属性开关
    html.setAttribute('data-verse-ink', state.version);
    if (cfg.halftone === false) html.setAttribute('data-verse-ink-halftone', 'off');
    if (cfg.motion === false) html.setAttribute('data-verse-ink-motion', 'off');

    var fixedTheme = cfg.theme === 'light' || cfg.theme === 'dark' ? cfg.theme : null;
    function applyTheme() {
      var mode = fixedTheme || detectTheme();
      if (attr(html, 'data-verse-ink-theme') !== mode) html.setAttribute('data-verse-ink-theme', mode);
    }
    applyTheme();

    if (!fixedTheme) {
      var mo = new MutationObserver(applyTheme);
      var moOpts = { attributes: true, attributeFilter: ['class', 'data-agy-theme', 'data-ag-cs-theme'] };
      mo.observe(html, moOpts);
      var watchBody = function () {
        if (document.body) mo.observe(document.body, moOpts);
        applyTheme();
      };
      if (document.body) watchBody();
      else document.addEventListener('DOMContentLoaded', watchBody, { once: true });
      var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
      if (mq) mq.addEventListener('change', applyTheme);
      state.cleanups.push(function () {
        mo.disconnect();
        if (mq) mq.removeEventListener('change', applyTheme);
      });
    }

    // 4) 拟声词 + 彩蛋
    if (cfg.fx !== false) {
      var last = 0;
      var motionOff = function () {
        return attr(html, 'data-verse-ink-motion') === 'off' ||
          (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      };
      var burstAt = function (el) {
        var now = Date.now();
        if (now - last < 250 || motionOff()) return;
        last = now;
        var r = el.getBoundingClientRect();
        var b = document.createElement('div');
        b.className = 'vi-burst';
        b.setAttribute('aria-hidden', 'true');
        var s = document.createElement('span');
        s.textContent = WORDS[Math.floor(Math.random() * WORDS.length)];
        b.appendChild(s);
        b.style.left = Math.round(r.left + r.width / 2) + 'px';
        b.style.top = Math.round(r.top - 6) + 'px';
        b.style.setProperty('--vi-rot', (Math.random() * 22 - 11).toFixed(1) + 'deg');
        (document.body || html).appendChild(b);
        setTimeout(function () { b.remove(); }, 900);
      };
      var onClick = function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-testid="send-button"]') : null;
        if (t && !t.disabled) burstAt(t);
      };
      var onKey = function (e) {
        if (e.key === 'L' && e.ctrlKey && e.altKey && e.shiftKey) {
          html.setAttribute('data-verse-ink-leap', '');
          setTimeout(function () { html.removeAttribute('data-verse-ink-leap'); }, 2500);
          return;
        }
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
        var box = e.target && e.target.closest ? e.target.closest('[data-testid="agent-input-box"], .surface-composer-card') : null;
        if (!box) return;
        // 斜杠命令或 @ 提及菜单打开时，回车是选择而不是发送
        if (document.querySelector('[data-testid="slash-command-menu"], [role="listbox"]')) return;
        var btn = box.querySelector('[data-testid="send-button"]') || document.querySelector('[data-testid="send-button"]');
        if (btn && !btn.disabled) burstAt(btn);
      };
      document.addEventListener('click', onClick, true);
      document.addEventListener('keydown', onKey, true);
      state.cleanups.push(function () {
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('keydown', onKey, true);
      });
    }

    state.teardown = function () {
      state.cleanups.splice(0).reverse().forEach(function (fn) {
        try { fn(); } catch (e) { /* ignore */ }
      });
      ATTRS.forEach(function (a) { html.removeAttribute(a); });
      document.querySelectorAll('.vi-burst').forEach(function (n) { n.remove(); });
      if (window[NS] === state) delete window[NS];
    };

    window[NS] = state;
    return {
      ok: true,
      version: state.version,
      theme: attr(html, 'data-verse-ink-theme'),
      i18n: window.__verseInkOwnsI18n ? 'zh-CN' : (window.__AGY_I18N_INITIALIZED__ ? 'external' : 'off'),
    };
  }

  // 汉化引擎（skin/i18n/agy-i18n-runtime.js）由注入器在 install 之前启动；这里只负责卸载自己启动的那份，
  // 如果汉化是别处（例如 antigravity-chinese 的安装包补丁）启动的，就不去动它。
  function teardownI18n() {
    if (window.__verseInkOwnsI18n && typeof window.__AGY_TEARDOWN__ === 'function') {
      try { window.__AGY_TEARDOWN__(); } catch (e) { /* ignore */ }
    }
    window.__verseInkOwnsI18n = false;
  }

  window.VerseInkInstall = install;
  window.VerseInkRemove = function () {
    var s = window[NS];
    var had = !!(s && typeof s.teardown === 'function');
    if (had) s.teardown();
    if (window.__verseInkOwnsI18n) had = true;
    teardownI18n();
    return had;
  };
  window.VerseInkRemoveI18n = teardownI18n;
})();
