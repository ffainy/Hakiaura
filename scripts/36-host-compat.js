(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_MIDDLE_SCROLL = 'middleAutoscroll';
  const PREF_SIDEBAR_FLIP = 'sidebarFlip';
  const PREF_STRICT_FOCUS = 'strictFocusGuard';
  const PREF_IFRAME_BRIDGE = 'iframeThemeBridge';

  let middleScrollEnabled = Hakiaura.getPref(PREF_MIDDLE_SCROLL, true);
  let sidebarFlipEnabled = Hakiaura.getPref(PREF_SIDEBAR_FLIP, true);
  let strictFocusEnabled = Hakiaura.getPref(PREF_STRICT_FOCUS, true);
  let iframeBridgeEnabled = Hakiaura.getPref(PREF_IFRAME_BRIDGE, true);

  const motionReduced = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── 1. Windows Middle-Click Smooth Autoscroll ─────────────────────────────
  let scrollHost = null;
  let scrollOriginX = 0;
  let scrollOriginY = 0;
  let scrollCurX = 0;
  let scrollCurY = 0;
  let scrollRaf = 0;
  let scrollDot = null;

  const findScrollableAncestor = (el) => {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      const canY = /(auto|scroll)/.test(cs.overflowY) && cur.scrollHeight > cur.clientHeight + 4;
      const canX = /(auto|scroll)/.test(cs.overflowX) && cur.scrollWidth > cur.clientWidth + 4;
      if (canY || canX) return { el: cur, canX, canY };
      cur = cur.parentElement;
    }
    return null;
  };

  const stopMiddleScroll = () => {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    scrollHost = null;
    if (scrollDot) {
      scrollDot.remove();
      scrollDot = null;
    }
  };

  const tickMiddleScroll = () => {
    scrollRaf = 0;
    if (!scrollHost || !scrollHost.el.isConnected) {
      stopMiddleScroll();
      return;
    }
    const dx = scrollCurX - scrollOriginX;
    const dy = scrollCurY - scrollOriginY;
    const dead = 12;
    if (scrollHost.canY && Math.abs(dy) > dead) {
      const mag = (Math.abs(dy) - dead) * 0.22;
      scrollHost.el.scrollTop += Math.sign(dy) * Math.min(48, mag);
    }
    if (scrollHost.canX && Math.abs(dx) > dead) {
      const mag = (Math.abs(dx) - dead) * 0.22;
      scrollHost.el.scrollLeft += Math.sign(dx) * Math.min(48, mag);
    }
    scrollRaf = requestAnimationFrame(tickMiddleScroll);
  };

  const onMiddleMouseDown = (ev) => {
    if (!middleScrollEnabled || Hakiaura.destroyed) return;
    if (scrollHost) {
      stopMiddleScroll();
      if (ev.button === 1) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    if (ev.button !== 1) return;
    if (ev.target?.closest?.('a, button, input, textarea, [contenteditable="true"], iframe, webview')) return;
    const hit = findScrollableAncestor(ev.target);
    if (!hit) return;
    ev.preventDefault();
    scrollHost = hit;
    scrollOriginX = ev.clientX;
    scrollOriginY = ev.clientY;
    scrollCurX = ev.clientX;
    scrollCurY = ev.clientY;

    const dot = document.createElement('div');
    dot.className = 'hakiaura-autoscroll-dot';
    dot.setAttribute('data-hakiaura-own', '1');
    dot.style.left = `${ev.clientX}px`;
    dot.style.top = `${ev.clientY}px`;
    document.body.appendChild(dot);
    scrollDot = dot;
    scrollRaf = requestAnimationFrame(tickMiddleScroll);
  };

  const onMiddleMouseMove = (ev) => {
    if (!scrollHost) return;
    scrollCurX = ev.clientX;
    scrollCurY = ev.clientY;
  };

  const onMiddleKeyDown = (ev) => {
    if (scrollHost && ev.key === 'Escape') stopMiddleScroll();
  };

  // ── 2. Sidebar Ctrl+B FLIP Compositor Glide ───────────────────────────────
  const onSidebarToggleKey = (ev) => {
    if (!sidebarFlipEnabled || motionReduced() || Hakiaura.destroyed) return;
    if (!((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && (ev.key === 'b' || ev.key === 'B'))) {
      return;
    }
    const main = document.querySelector('[data-main-content-body]') || document.querySelector('[data-testid="sidebar-split"] > div:last-child');
    if (!main || typeof main.animate !== 'function') return;
    const beforeLeft = main.getBoundingClientRect().left;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!main.isConnected) return;
        const afterLeft = main.getBoundingClientRect().left;
        const dx = beforeLeft - afterLeft;
        if (Math.abs(dx) < 8 || Math.abs(dx) > 640) return;
        main.animate(
          [{ transform: `translate3d(${Math.round(dx)}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
          { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      });
    });
  };

  // ── 3. Composer Focus Guard (Click Outside to Blur, Manual Click to Refocus) ─
  const COMPOSER_CARD_SEL = '[data-testid="agent-input-box"], .surface-composer-card';
  const NAV_CONV_TRIGGER_SEL =
    '[data-testid="conversation-row-sidebar"], [data-testid="app-icon-new-conversation-button"], [data-testid*="new-conversation" i], [data-testid="new-conversation-button"]';

  let lastLegitFocusIntentAt = 0;
  let internalFocusAllowUntil = 0;
  let outsideBlurLocked = false;
  let lockedConvSig = '';
  let lockedEditorEl = null;
  const origFocus = HTMLElement.prototype.focus;
  let focusPatched = false;

  const isComposerEditor = (el) => Boolean(
    el &&
    el.getAttribute?.('contenteditable') === 'true' &&
    el.closest?.(COMPOSER_CARD_SEL),
  );

  const getConvFocusSig = () => {
    const isHome = Boolean(document.querySelector('.agy-home'));
    const path = String(location.pathname || '');
    const cid = typeof Hakiaura.resolveActiveCascadeId === 'function'
      ? Hakiaura.resolveActiveCascadeId()
      : '';
    return `${isHome ? 'home' : 'conv'}|${path}|${cid}`;
  };

  const unlockOutsideBlur = () => {
    outsideBlurLocked = false;
    lockedConvSig = '';
    lockedEditorEl = null;
  };

  const allowEditorFocus = (windowMs = 450) => {
    unlockOutsideBlur();
    const now = Date.now();
    lastLegitFocusIntentAt = now;
    internalFocusAllowUntil = Math.max(internalFocusAllowUntil, now + Math.max(100, windowMs));
  };
  Hakiaura.allowEditorFocus = allowEditorFocus;

  const hasConversationSwitched = (targetEditor) => {
    if (!outsideBlurLocked) return false;
    if (getConvFocusSig() !== lockedConvSig) return true;
    if (lockedEditorEl && !lockedEditorEl.isConnected && targetEditor && targetEditor !== lockedEditorEl) {
      return true;
    }
    return false;
  };

  const onFocusGuardPointerDown = (ev) => {
    if (!strictFocusEnabled || Hakiaura.destroyed) return;
    const rawTarget = ev.target;
    const target = rawTarget?.nodeType === 1 ? rawTarget : rawTarget?.parentElement;
    if (!target || typeof target.closest !== 'function') return;

    // Clicking inside the composer card explicitly grants focus intent.
    if (target.closest(COMPOSER_CARD_SEL)) {
      unlockOutsideBlur();
      lastLegitFocusIntentAt = Date.now();
      return;
    }

    // Switching / creating a conversation allows the host's auto-focus.
    if (target.closest(NAV_CONV_TRIGGER_SEL)) {
      unlockOutsideBlur();
      lastLegitFocusIntentAt = Date.now();
      return;
    }

    // Keep Hakiaura context menu / hover quick-link clicks neutral (items call allowEditorFocus).
    if (target.closest('.hakiaura-ctx-menu, .hakiaura-file-mention-hover-btn')) return;

    // Clicking anywhere outside the composer locks out programmatic refocus
    // until the user clicks back into the composer or switches conversations.
    const active = document.activeElement;
    const activeEditor = isComposerEditor(active) ? active : null;
    outsideBlurLocked = true;
    lockedConvSig = getConvFocusSig();
    lockedEditorEl = activeEditor || Hakiaura.queryHost('editor');
    lastLegitFocusIntentAt = 0;

    if (activeEditor) {
      try {
        activeEditor.blur();
      } catch {}
    }
  };

  const onFocusInGuard = (ev) => {
    if (!strictFocusEnabled || Hakiaura.destroyed) return;
    if (!outsideBlurLocked) return;
    const target = ev.target;
    if (!isComposerEditor(target)) return;
    const now = Date.now();
    if (now <= internalFocusAllowUntil || now - lastLegitFocusIntentAt < 450) return;
    if (hasConversationSwitched(target)) {
      unlockOutsideBlur();
      return;
    }
    // Fallback if host bypassed HTMLElement.prototype.focus or used autofocus.
    try {
      target.blur();
    } catch {}
  };

  let guardedFocusFn = null;

  const onFocusGuardKeyDown = (ev) => {
    if (!strictFocusEnabled || Hakiaura.destroyed) return;
    if (ev.key === 'Tab' || ev.key === 'Escape') {
      // Allow legitimate keyboard-only focus transitions without being trapped by outsideBlurLocked
      lastLegitFocusIntentAt = Date.now();
    }
  };

  const applyFocusPatch = () => {
    if (strictFocusEnabled && !focusPatched) {
      focusPatched = true;
      guardedFocusFn = function hakiauraGuardedFocus(...args) {
        if (strictFocusEnabled && !Hakiaura.destroyed && isComposerEditor(this)) {
          const now = Date.now();
          const isInternal = now <= internalFocusAllowUntil;
          const recentIntent = now - lastLegitFocusIntentAt < 450;
          if (!isInternal && !recentIntent) {
            if (outsideBlurLocked) {
              if (hasConversationSwitched(this)) {
                unlockOutsideBlur();
              } else {
                return;
              }
            } else {
              const selText = String(window.getSelection?.()?.toString() || '').trim();
              if (selText.length > 0) {
                return;
              }
            }
          }
        }
        return origFocus.apply(this, args);
      };
      HTMLElement.prototype.focus = guardedFocusFn;
    } else if (!strictFocusEnabled && focusPatched) {
      focusPatched = false;
      unlockOutsideBlur();
      if (HTMLElement.prototype.focus === guardedFocusFn) {
        HTMLElement.prototype.focus = origFocus;
      }
      guardedFocusFn = null;
    }
  };

  // ── 4. Plugin Sidecar & MCP App Iframe Theme Sync Bridge ──────────────────
  const PLUGIN_IFRAME_SELECTOR =
    'iframe[src^="plugin://"], iframe[data-testid="mcp-app-view"], iframe[src*="/antigravity-mcp-app/"]';

  const SYNC_VAR_NAMES = [
    '--background',
    '--foreground',
    '--card',
    '--card-foreground',
    '--card-border',
    '--popover',
    '--popover-foreground',
    '--primary',
    '--primary-foreground',
    '--secondary',
    '--secondary-foreground',
    '--muted',
    '--muted-foreground',
    '--placeholder',
    '--border',
    '--ring',
    '--error',
    '--hakiaura-canvas',
    '--hakiaura-sidebar-bg',
    '--hakiaura-recessed',
    '--hakiaura-surface',
    '--hakiaura-surface-raised',
    '--hakiaura-fg',
    '--hakiaura-fg-secondary',
    '--hakiaura-fg-muted',
    '--hakiaura-fg-placeholder',
    '--hakiaura-fg-on-primary-btn',
    '--hakiaura-accent',
    '--hakiaura-accent-bright',
    '--hakiaura-accent-deep',
    '--hakiaura-gold',
    '--hakiaura-border-subtle',
    '--hakiaura-border-strong',
    '--hakiaura-card-highlight',
    '--hakiaura-card-shadow-sm',
    '--hakiaura-item-hover-bg',
    '--hakiaura-row-hover-bg',
    '--hakiaura-primary-btn-bg',
    '--hakiaura-primary-btn-hover-bg',
    '--hakiaura-primary-btn-border',
    '--hakiaura-primary-btn-shadow',
    '--hakiaura-backdrop-focus-scrim',
    '--hakiaura-glass-modal-surface',
    '--hakiaura-glass-modal-border',
    '--hakiaura-glass-modal-shadow',
    '--hakiaura-scrollbar-thumb',
    '--hakiaura-scrollbar-thumb-hover',
    '--hakiaura-success',
    '--hakiaura-warning',
    '--hakiaura-danger',
    '--hakiaura-info',
    '--hakiaura-important',
    '--hakiaura-quota-gemini-ink',
    '--hakiaura-quota-gemini-bar-a',
    '--hakiaura-quota-gemini-bar-b',
    '--hakiaura-quota-claude-ink',
    '--hakiaura-quota-claude-bar-a',
    '--hakiaura-quota-claude-bar-b',
    '--chart-1',
    '--chart-2',
    '--chart-3',
    '--chart-4',
    '--chart-5',
    '--chart-6',
    '--hakiaura-typo-font-ui',
    '--hakiaura-typo-font-stats',
    '--hakiaura-typo-font-code',
    '--font-sans',
    '--font-mono',
    '--editor-font-family',
  ];

  const FONT_SYNC_VAR_SET = new Set([
    '--hakiaura-typo-font-ui',
    '--hakiaura-typo-font-stats',
    '--hakiaura-typo-font-code',
    '--font-sans',
    '--font-mono',
    '--editor-font-family',
  ]);

  const GENERIC_FONT_TOKENS = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-serif',
    'ui-sans-serif',
    'ui-monospace',
    'ui-rounded',
    'emoji',
    'math',
    'fangsong',
  ]);

  const boundIframeHandlers = new Map();
  const pushedSigByIframe = new WeakMap();
  let cachedThemePayloads = null;
  let cachedTypoText = '';
  let cachedHostFontAttr = '';

  const isMcpAppIframe = (iframe) => {
    if (!iframe) return false;
    if (iframe.getAttribute('data-testid') === 'mcp-app-view') return true;
    const src = iframe.getAttribute('src') || '';
    return src.includes('/antigravity-mcp-app/');
  };

  const splitCssFontList = (raw) => {
    const str = String(raw || '').trim();
    if (!str) return [];
    const parts = [];
    let cur = '';
    let quote = null;
    let escaped = false;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
        continue;
      }
      if (ch === ',') {
        if (cur.trim()) parts.push(cur.trim());
        cur = '';
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  };

  const unwrapFontToken = (token) => {
    const t = String(token || '').trim();
    if (
      t.length >= 2 &&
      ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
    ) {
      return t.slice(1, -1).replace(/\\(["'\\])/g, '$1');
    }
    return t;
  };

  const formatFontToken = (name) => {
    const clean = unwrapFontToken(name);
    if (!clean) return '';
    if (GENERIC_FONT_TOKENS.has(clean.toLowerCase()) || clean === '-apple-system' || clean === 'BlinkMacSystemFont') {
      return clean;
    }
    if (/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(clean)) return clean;
    return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  };

  // Parse local() families behind virtual Hakiaura-CJK-* / Hakiaura-Latin-* @font-face rules
  // so sandboxed iframes without host @font-face rules still resolve custom Latin + CJK fonts.
  const collectVirtualFontFaceMap = () => {
    const map = new Map();
    const css = document.getElementById('hakiaura-typography')?.textContent || '';
    if (!css || !css.includes('@font-face')) return map;
    const blockRe = /@font-face\s*\{([^}]*)\}/gi;
    let match;
    while ((match = blockRe.exec(css)) !== null) {
      const body = match[1] || '';
      const famMatch = body.match(/font-family\s*:\s*([^;]+);/i);
      if (!famMatch) continue;
      const famName = unwrapFontToken(famMatch[1]);
      if (!/^Hakiaura-(?:CJK|Latin)-/i.test(famName)) continue;
      const srcMatch = body.match(/src\s*:\s*([^;]+);/i);
      if (!srcMatch) continue;
      let locals = map.get(famName);
      if (!locals) {
        locals = [];
        map.set(famName, locals);
      }
      const localRe = /local\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]+))\s*\)/gi;
      let lm;
      while ((lm = localRe.exec(srcMatch[1])) !== null) {
        const rawLocal = (lm[1] ?? lm[2] ?? lm[3] ?? '').replace(/\\(["'\\])/g, '$1').trim();
        if (rawLocal && !locals.includes(rawLocal)) locals.push(rawLocal);
      }
    }
    return map;
  };

  const expandVirtualFontStack = (stack, virtualMap) => {
    if (!stack || !virtualMap || virtualMap.size === 0 || !stack.includes('Hakiaura-')) {
      return stack;
    }
    const tokens = splitCssFontList(stack);
    if (tokens.length === 0) return stack;

    const existingLower = new Set(tokens.map((t) => unwrapFontToken(t).toLowerCase()));
    const out = [];
    const deferredCjk = [];

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const name = unwrapFontToken(tok);
      const locals = virtualMap.get(name);
      if (locals && locals.length > 0) {
        out.push(tok);
        if (/^Hakiaura-CJK-/i.test(name)) {
          for (let j = 0; j < locals.length; j += 1) {
            const loc = locals[j];
            const lower = loc.toLowerCase();
            if (!existingLower.has(lower)) {
              existingLower.add(lower);
              deferredCjk.push(formatFontToken(loc));
            }
          }
        } else {
          for (let j = 0; j < locals.length; j += 1) {
            const loc = locals[j];
            const lower = loc.toLowerCase();
            if (!existingLower.has(lower)) {
              existingLower.add(lower);
              out.push(formatFontToken(loc));
            }
          }
        }
        continue;
      }
      if (deferredCjk.length > 0 && GENERIC_FONT_TOKENS.has(name.toLowerCase())) {
        out.push(...deferredCjk);
        deferredCjk.length = 0;
      }
      out.push(tok);
    }
    if (deferredCjk.length > 0) {
      out.push(...deferredCjk);
    }
    return out.filter(Boolean).join(', ');
  };

  const firstVar = (vars, keys) => {
    for (let i = 0; i < keys.length; i += 1) {
      const val = vars[keys[i]];
      if (val) return val;
    }
    return '';
  };

  const mixTint = (color) => (color ? `color-mix(in srgb, ${color} 15%, transparent)` : '');

  const buildMcpStyleVariables = (vars) => {
    const bgPrimary = firstVar(vars, ['--hakiaura-canvas', '--background']);
    const bgSecondary = firstVar(vars, ['--hakiaura-surface', '--card', '--background']);
    const bgTertiary = firstVar(vars, ['--hakiaura-surface-raised', '--secondary', '--muted']);
    const bgDisabled = firstVar(vars, ['--muted', '--hakiaura-recessed', '--hakiaura-surface']);
    const textPrimary = firstVar(vars, ['--hakiaura-fg', '--foreground']);
    const textSecondary = firstVar(vars, ['--hakiaura-fg-secondary', '--secondary-foreground', '--muted-foreground']);
    const textTertiary = firstVar(vars, ['--hakiaura-fg-muted', '--muted-foreground', '--hakiaura-fg-secondary']);
    const textDisabled = firstVar(vars, ['--hakiaura-fg-placeholder', '--placeholder', '--muted-foreground']);
    const borderPrimary = firstVar(vars, ['--card-border', '--hakiaura-border-subtle', '--border']);
    const borderSecondary = firstVar(vars, ['--border', '--hakiaura-border-strong', '--hakiaura-border-subtle']);
    const accent = firstVar(vars, ['--hakiaura-accent', '--primary']);
    const info = firstVar(vars, ['--hakiaura-info', '--hakiaura-accent', '--primary']);
    const danger = firstVar(vars, ['--hakiaura-danger', '--error']);
    const success = firstVar(vars, ['--hakiaura-success', '--hakiaura-accent']);
    const warning = firstVar(vars, ['--hakiaura-warning', '--hakiaura-gold']);
    const fontSans = firstVar(vars, ['--hakiaura-typo-font-ui', '--font-sans']);
    const fontMono = firstVar(vars, ['--hakiaura-typo-font-code', '--font-mono', '--editor-font-family']);

    const raw = {
      '--color-background-primary': bgPrimary,
      '--color-background-secondary': bgSecondary,
      '--color-background-tertiary': bgTertiary,
      '--color-background-inverse': textPrimary,
      '--color-background-info': mixTint(info),
      '--color-background-danger': mixTint(danger),
      '--color-background-success': mixTint(success),
      '--color-background-warning': mixTint(warning),
      '--color-background-disabled': bgDisabled,
      '--color-text-primary': textPrimary,
      '--color-text-secondary': textSecondary,
      '--color-text-tertiary': textTertiary,
      '--color-text-inverse': bgPrimary,
      '--color-text-info': info,
      '--color-text-danger': danger,
      '--color-text-success': success,
      '--color-text-warning': warning,
      '--color-text-disabled': textDisabled,
      '--color-border-primary': borderPrimary,
      '--color-border-secondary': borderSecondary,
      '--color-border-inverse': textPrimary,
      '--color-border-info': info,
      '--color-border-danger': danger,
      '--color-border-success': success,
      '--color-border-warning': warning,
      '--color-ring-primary': accent,
      '--color-ring-info': info,
      '--color-ring-danger': danger,
      '--color-ring-success': success,
      '--color-ring-warning': warning,
      '--font-sans': fontSans,
      '--font-mono': fontMono,
    };

    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v) out[k] = v;
    }
    return out;
  };

  const buildThemePayloads = () => {
    const cs = getComputedStyle(document.documentElement);
    const virtualFontMap = collectVirtualFontFaceMap();
    const vars = {};
    for (let i = 0; i < SYNC_VAR_NAMES.length; i += 1) {
      const name = SYNC_VAR_NAMES[i];
      let val = cs.getPropertyValue(name).trim();
      if (val && FONT_SYNC_VAR_SET.has(name)) {
        val = expandVirtualFontStack(val, virtualFontMap);
      }
      if (val) vars[name] = val;
    }
    const state = Hakiaura.getThemeState();
    const scheme = state.activeScheme === 'light' ? 'light' : 'dark';
    const themeVarsPayload = {
      type: 'hakiaura-theme-vars',
      themeId: state.activeId,
      scheme,
      vars,
    };
    const mcpContextPayload = {
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: {
        theme: scheme,
        styles: {
          variables: buildMcpStyleVariables(vars),
        },
      },
    };
    const sig = [
      state.activeId,
      scheme,
      vars['--hakiaura-canvas'] || vars['--background'] || '',
      vars['--hakiaura-accent'] || vars['--primary'] || '',
      vars['--hakiaura-fg'] || vars['--foreground'] || '',
      vars['--font-sans'] || '',
      vars['--hakiaura-typo-font-ui'] || '',
      vars['--hakiaura-typo-font-stats'] || '',
      vars['--hakiaura-typo-font-code'] || '',
    ].join('|');
    return { themeVarsPayload, mcpContextPayload, sig };
  };

  const pushThemeToIframe = (iframe, bundle, force = false) => {
    if (!iframe || !iframe.contentWindow) return;
    if (!force && pushedSigByIframe.get(iframe) === bundle.sig) return;
    pushedSigByIframe.set(iframe, bundle.sig);
    try {
      if (isMcpAppIframe(iframe)) {
        // Send standard MCP Apps SEP-1865 notification first (benefits all third-party MCP Apps),
        // then Hakiaura's rich token payload (for Hakiprism & Hakiaura-aware MCP Apps).
        iframe.contentWindow.postMessage(bundle.mcpContextPayload, '*');
      }
      iframe.contentWindow.postMessage(bundle.themeVarsPayload, '*');
    } catch {}
  };

  const getThemePayloads = (force = false) => {
    const curTypoText = document.getElementById('hakiaura-typography')?.textContent || '';
    const curHostFontAttr = document.body?.getAttribute?.('data-agy-font') || '';
    if (
      force ||
      !cachedThemePayloads ||
      curTypoText !== cachedTypoText ||
      curHostFontAttr !== cachedHostFontAttr
    ) {
      cachedTypoText = curTypoText;
      cachedHostFontAttr = curHostFontAttr;
      cachedThemePayloads = buildThemePayloads();
    }
    return cachedThemePayloads;
  };

  const syncPluginIframes = (force = false) => {
    if (force) cachedThemePayloads = null;
    if (!iframeBridgeEnabled || Hakiaura.destroyed) return;
    for (const [tracked, handler] of boundIframeHandlers.entries()) {
      if (!tracked.isConnected) {
        try { tracked.removeEventListener('load', handler); } catch {}
        boundIframeHandlers.delete(tracked);
      }
    }
    const iframes = document.querySelectorAll(PLUGIN_IFRAME_SELECTOR);
    if (iframes.length === 0) return;
    const bundle = getThemePayloads(force);
    for (let i = 0; i < iframes.length; i += 1) {
      const iframe = iframes[i];
      pushThemeToIframe(iframe, bundle, force);
      if (!boundIframeHandlers.has(iframe)) {
        const onLoad = () => {
          if (iframeBridgeEnabled && !Hakiaura.destroyed) {
            pushThemeToIframe(iframe, getThemePayloads(false), true);
          }
        };
        boundIframeHandlers.set(iframe, onLoad);
        iframe.addEventListener('load', onLoad);
      }
    }
  };

  document.addEventListener('mousedown', onMiddleMouseDown, true);
  document.addEventListener('mousemove', onMiddleMouseMove, { passive: true });
  document.addEventListener('keydown', onMiddleKeyDown, true);
  document.addEventListener('keydown', onSidebarToggleKey, true);
  document.addEventListener('pointerdown', onFocusGuardPointerDown, { passive: true, capture: true });
  document.addEventListener('keydown', onFocusGuardKeyDown, { passive: true, capture: true });
  document.addEventListener('focusin', onFocusInGuard, true);
  window.addEventListener('blur', stopMiddleScroll);

  applyFocusPatch();

  const unsubMid = Hakiaura.onPrefChange(PREF_MIDDLE_SCROLL, (v) => {
    middleScrollEnabled = Boolean(v);
    if (!middleScrollEnabled) stopMiddleScroll();
  });
  const unsubFlip = Hakiaura.onPrefChange(PREF_SIDEBAR_FLIP, (v) => {
    sidebarFlipEnabled = Boolean(v);
  });
  const unsubFocus = Hakiaura.onPrefChange(PREF_STRICT_FOCUS, (v) => {
    strictFocusEnabled = Boolean(v);
    applyFocusPatch();
  });
  const unsubBridge = Hakiaura.onPrefChange(PREF_IFRAME_BRIDGE, (v) => {
    iframeBridgeEnabled = Boolean(v);
    if (iframeBridgeEnabled) syncPluginIframes(true);
  });
  const unsubTheme = Hakiaura.onThemeChange(() => syncPluginIframes(true));

  Hakiaura.subscribeSync(() => syncPluginIframes(false));

  Hakiaura.registerCleanup(() => {
    unsubMid();
    unsubFlip();
    unsubFocus();
    unsubBridge();
    unsubTheme();
    for (const [tracked, handler] of boundIframeHandlers.entries()) {
      try { tracked.removeEventListener('load', handler); } catch {}
    }
    boundIframeHandlers.clear();
    cachedThemePayloads = null;
    cachedTypoText = '';
    cachedHostFontAttr = '';
    stopMiddleScroll();
    if (focusPatched) {
      focusPatched = false;
      if (HTMLElement.prototype.focus === guardedFocusFn) {
        HTMLElement.prototype.focus = origFocus;
      }
      guardedFocusFn = null;
    }
    unlockOutsideBlur();
    if (Hakiaura.allowEditorFocus === allowEditorFocus) {
      delete Hakiaura.allowEditorFocus;
    }
    document.removeEventListener('mousedown', onMiddleMouseDown, true);
    document.removeEventListener('mousemove', onMiddleMouseMove);
    document.removeEventListener('keydown', onMiddleKeyDown, true);
    document.removeEventListener('keydown', onSidebarToggleKey, true);
    document.removeEventListener('pointerdown', onFocusGuardPointerDown, true);
    document.removeEventListener('keydown', onFocusGuardKeyDown, true);
    document.removeEventListener('focusin', onFocusInGuard, true);
    window.removeEventListener('blur', stopMiddleScroll);
  });
})();
