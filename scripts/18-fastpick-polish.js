/*
 * Hakiaura Fastpick Polish
 * - 5-mode semantic color routing (Commands / Files / Conversations / Projects / Settings)
 * - React-safe split accent shortcut keycaps, tabular timestamps & project parent paths
 * - Pointer-following radial spotlight (rAF-throttled, zero idle work)
 * - Compact 30px keyboard-hint footer bar with live item count
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const FASTPICK_SEL = '[data-testid="fastpick"]';
  const PREFIX_SEL = '[data-testid="fastpick-prefix-trigger"]';
  const INPUT_SEL = '[data-testid="fastpick-input"]';
  const OPTION_SEL = '[role="option"]';
  const MODE_ATTR = 'data-hakiaura-fp-mode';
  const PTR_ATTR = 'data-hakiaura-fp-ptr';
  const KBD_SRC_ATTR = 'data-hakiaura-kbd-src';
  const KBD_GROUP_CLS = 'hakiaura-fp-kbd-group';
  const PROJ_DIR_CLS = 'hakiaura-fp-project-dir';
  const HAS_DIR_ATTR = 'data-hakiaura-fp-has-dir';
  const FOOTER_CLS = 'hakiaura-fp-footer';

  const FALLBACK_EN = {
    'fastpick.footer.move': 'Move',
    'fastpick.footer.select': 'Select',
    'fastpick.footer.close': 'Close',
    'fastpick.footer.items': '{count} items',
  };
  const FALLBACK_ZH = {
    'fastpick.footer.move': '移动',
    'fastpick.footer.select': '选择',
    'fastpick.footer.close': '关闭',
    'fastpick.footer.items': '{count} 项',
  };

  const t = (key, vars) => {
    const res = typeof Hakiaura.i18n?.t === 'function' ? Hakiaura.i18n.t(key, vars) : key;
    if (res && res !== key) return res;
    const isZh = /^zh/i.test(String(document.documentElement.getAttribute('data-hakiaura-locale') || navigator.language || ''));
    const tmpl = (isZh ? FALLBACK_ZH[key] : FALLBACK_EN[key]) || key;
    return vars ? tmpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : tmpl;
  };

  const attached = new Map(); // fastpickEl -> controller
  let cachedProjectsRef = null;
  let cachedProjectDirs = { byId: new Map(), byUniqueName: new Map() };

  const decodeUriPath = (rawUri) => {
    const raw = String(rawUri || '').trim();
    if (!raw) return '';
    let path = '';
    if (/^file:\/\//i.test(raw)) {
      let rest = raw.slice('file://'.length).replace(/[?#].*$/, '');
      try { rest = decodeURIComponent(rest); } catch {}
      rest = rest.replace(/\\/g, '/');
      if (/^\/[a-zA-Z]:(?:\/|$)/.test(rest)) {
        rest = rest.slice(1);
      } else if (!rest.startsWith('/')) {
        rest = `//${rest}`;
      }
      path = rest;
    } else {
      try {
        const u = new URL(raw);
        let p = u.pathname || '';
        try { p = decodeURIComponent(p); } catch {}
        p = p.replace(/\\/g, '/');
        if (/^\/[a-zA-Z]:(?:\/|$)/.test(p)) p = p.slice(1);
        path = p;
      } catch {
        return '';
      }
    }
    if (/^[a-z]:(?:\/|$)/.test(path)) {
      path = path[0].toUpperCase() + path.slice(1);
    }
    if (path.length > 1 && !/^[A-Za-z]:\/$/.test(path)) {
      path = path.replace(/\/+$/, '');
    }
    return path;
  };

  const formatParentDir = (fullPath) => {
    if (!fullPath) return '';
    if (fullPath === '/' || /^[A-Za-z]:\/?$/.test(fullPath)) return '';
    const idx = fullPath.lastIndexOf('/');
    if (idx < 0) return '';
    let parent = idx === 0 ? '/' : fullPath.slice(0, idx);
    if (/^[A-Za-z]:$/.test(parent)) parent += '/';
    parent = parent
      .replace(/^[A-Za-z]:\/Users\/[^/]+(?=\/|$)/i, '~')
      .replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
    return parent;
  };

  const getProjectDirMap = () => {
    try {
      const store = Hakiaura.findHostReduxStore?.();
      const projects = store?.getState?.()?.sidebarProjects?.projects;
      if (!Array.isArray(projects)) {
        cachedProjectsRef = null;
        cachedProjectDirs = { byId: new Map(), byUniqueName: new Map() };
        return cachedProjectDirs;
      }
      if (projects === cachedProjectsRef) return cachedProjectDirs;

      const byId = new Map();
      const nameBuckets = new Map();
      for (let i = 0; i < projects.length; i += 1) {
        const proj = projects[i];
        if (!proj || !Array.isArray(proj.folderUris) || proj.folderUris.length === 0) continue;
        const decoded = [];
        for (let j = 0; j < proj.folderUris.length; j += 1) {
          const p = decodeUriPath(proj.folderUris[j]);
          if (p) decoded.push(p);
        }
        if (decoded.length === 0) continue;
        const primaryParent = formatParentDir(decoded[0]);
        if (!primaryParent) continue;
        const parentDir = decoded.length > 1 ? `${primaryParent} (+${decoded.length - 1})` : primaryParent;
        const entry = {
          parentDir,
          fullPath: decoded.join('\n'),
        };
        if (typeof proj.id === 'string' && proj.id) {
          byId.set(proj.id, entry);
        }
        const name = typeof proj.name === 'string' ? proj.name.trim() : '';
        if (name) {
          const prev = nameBuckets.get(name);
          if (prev === undefined) nameBuckets.set(name, entry);
          else nameBuckets.set(name, null);
        }
      }
      const byUniqueName = new Map();
      for (const [name, entry] of nameBuckets.entries()) {
        if (entry) byUniqueName.set(name, entry);
      }
      cachedProjectsRef = projects;
      cachedProjectDirs = { byId, byUniqueName };
      return cachedProjectDirs;
    } catch {
      return cachedProjectDirs;
    }
  };

  const RELATIVE_TIME_RE = /^(\d+\s*[smhdwMy]|now|just\s+now|today|yesterday|\d+\s*(sec|min|hr|hour|day|wk|week|mo|month|yr|year)s?(\s+ago)?|刚刚|\d+\s*[秒分时天周月年]前?)$/i;
  const SINGLE_KEY_RE = /^(Enter|Return|Esc|Escape|Tab|Backspace|Delete|Del|Space|Home|End|PgUp|PgDn|PageUp|PageDown|Insert|Ins|F[1-9]|F1[0-2]|[↑↓←→⌘⌥⇧⌃⏎⌫⎋])$/i;
  const MODIFIER_RE = /^(Ctrl|Control|Alt|Option|Opt|Shift|Cmd|Command|Meta|Win|Super|Mod)$/i;

  const resolveMode = (fp) => {
    const triggerText = String(fp.querySelector(PREFIX_SEL)?.textContent || '').trim().toLowerCase();
    const ph = String(fp.querySelector(INPUT_SEL)?.getAttribute('placeholder') || '').trim().toLowerCase();
    const probe = `${triggerText} ${ph}`;
    if (/(^|\b)(command|commands|命令)/.test(probe)) return 'commands';
    if (/(^|\b)(file|files|文件)/.test(probe)) return 'files';
    if (/(^|\b)(conversation|conversations|对话)/.test(probe)) return 'conversations';
    if (/(^|\b)(project|projects|项目)/.test(probe)) return 'projects';
    if (/(^|\b)(setting|settings|设置)/.test(probe)) return 'settings';
    return 'commands';
  };

  const splitShortcutTokens = (raw) => {
    const s = String(raw || '').trim();
    if (!s || s.length > 36) return null;
    if (RELATIVE_TIME_RE.test(s)) return null;

    if (s.includes('+')) {
      // Handle trailing "+" key like "Ctrl++" or "Ctrl+Shift++"
      const trailingPlus = s.endsWith('++');
      const body = trailingPlus ? s.slice(0, -1) : s;
      const parts = body.split('+').map((p) => p.trim()).filter(Boolean);
      if (trailingPlus) parts.push('+');
      if (parts.length < 2 || parts.length > 6) return null;
      // At least one part must look like a modifier or known key
      if (!parts.some((p) => MODIFIER_RE.test(p) || SINGLE_KEY_RE.test(p))) return null;
      return parts;
    }

    if (SINGLE_KEY_RE.test(s)) return [s];

    // Compact macOS modifier glyph sequences like "⌘⇧P" or "⌥↓"
    if (/^[⌘⌥⇧⌃]+.{1,4}$/.test(s)) {
      const glyphs = Array.from(s);
      if (glyphs.length >= 2 && glyphs.length <= 5) return glyphs;
    }

    return null;
  };

  const clearSplitKeycaps = (srcSpan) => {
    if (srcSpan.hasAttribute(KBD_SRC_ATTR)) {
      srcSpan.removeAttribute(KBD_SRC_ATTR);
    }
    const next = srcSpan.nextElementSibling;
    if (next && next.classList.contains(KBD_GROUP_CLS)) {
      next.remove();
    }
  };

  const syncOptionMeta = (opt) => {
    // Trailing container in AGY fastpick options holds shortcuts (Commands) or relative timestamps (Conversations)
    const trail = opt.children.length >= 2 ? opt.lastElementChild : null;
    if (!trail) return;
    const spans = trail.querySelectorAll(':scope > span:not([data-hakiaura-own])');
    for (let i = 0; i < spans.length; i += 1) {
      const span = spans[i];
      if (span.children.length > 0) continue;
      const raw = String(span.textContent || '').trim();
      if (!raw) {
        clearSplitKeycaps(span);
        if (span.hasAttribute('data-hakiaura-fp-meta')) span.removeAttribute('data-hakiaura-fp-meta');
        continue;
      }

      const tokens = splitShortcutTokens(raw);
      if (tokens) {
        if (span.hasAttribute('data-hakiaura-fp-meta')) span.removeAttribute('data-hakiaura-fp-meta');
        const sig = tokens.join('|');
        const existing = span.nextElementSibling;
        if (span.getAttribute(KBD_SRC_ATTR) !== '1') {
          span.setAttribute(KBD_SRC_ATTR, '1');
        }
        if (existing && existing.classList.contains(KBD_GROUP_CLS) && existing.getAttribute('data-hakiaura-kbd-sig') === sig) {
          continue;
        }
        if (existing && existing.classList.contains(KBD_GROUP_CLS)) {
          existing.remove();
        }
        const group = document.createElement('span');
        group.className = KBD_GROUP_CLS;
        group.setAttribute('data-hakiaura-own', '1');
        group.setAttribute('data-hakiaura-kbd-sig', sig);
        group.setAttribute('aria-hidden', 'true');
        for (let k = 0; k < tokens.length; k += 1) {
          const kbd = document.createElement('kbd');
          kbd.className = 'hakiaura-fp-kbd';
          kbd.textContent = tokens[k];
          group.appendChild(kbd);
        }
        span.insertAdjacentElement('afterend', group);
      } else {
        clearSplitKeycaps(span);
        if (RELATIVE_TIME_RE.test(raw)) {
          if (span.getAttribute('data-hakiaura-fp-meta') !== 'time') {
            span.setAttribute('data-hakiaura-fp-meta', 'time');
          }
        } else if (span.hasAttribute('data-hakiaura-fp-meta')) {
          span.removeAttribute('data-hakiaura-fp-meta');
        }
      }
    }
  };

  const ensureFooter = (fp, ctrl) => {
    let footer = fp.querySelector(`:scope > .${FOOTER_CLS}`);
    if (!footer) {
      footer = document.createElement('div');
      footer.className = FOOTER_CLS;
      footer.setAttribute('data-hakiaura-own', '1');
      footer.setAttribute('aria-hidden', 'true');

      const hints = document.createElement('div');
      hints.className = 'hakiaura-fp-foot-hints';

      const mkGroup = (keys) => {
        const g = document.createElement('span');
        g.className = 'hakiaura-fp-foot-group';
        for (let i = 0; i < keys.length; i += 1) {
          const k = document.createElement('kbd');
          k.className = 'hakiaura-fp-foot-kbd';
          k.textContent = keys[i];
          g.appendChild(k);
        }
        const lbl = document.createElement('span');
        g.appendChild(lbl);
        hints.appendChild(g);
        return lbl;
      };

      const lblMove = mkGroup(['↑', '↓']);
      const lblSelect = mkGroup(['Enter']);
      const lblClose = mkGroup(['Esc']);

      const status = document.createElement('div');
      status.className = 'hakiaura-fp-foot-status';
      const dot = document.createElement('span');
      dot.className = 'hakiaura-fp-foot-dot';
      const countEl = document.createElement('span');
      status.append(dot, countEl);

      footer.append(hints, status);
      fp.appendChild(footer);
      ctrl.footerRefs = { footer, lblMove, lblSelect, lblClose, countEl };
    }

    const refs = ctrl.footerRefs;
    if (!refs) return;

    const moveText = t('fastpick.footer.move');
    const selectText = t('fastpick.footer.select');
    const closeText = t('fastpick.footer.close');
    if (refs.lblMove.textContent !== moveText) refs.lblMove.textContent = moveText;
    if (refs.lblSelect.textContent !== selectText) refs.lblSelect.textContent = selectText;
    if (refs.lblClose.textContent !== closeText) refs.lblClose.textContent = closeText;

    // Count real option rows (exclude "Show N more..." plain text rows without child div)
    const opts = fp.querySelectorAll(OPTION_SEL);
    let count = 0;
    for (let i = 0; i < opts.length; i += 1) {
      if (opts[i].firstElementChild) count += 1;
    }
    const itemsText = count > 0 ? t('fastpick.footer.items', { count }) : '';
    if (refs.countEl.textContent !== itemsText) refs.countEl.textContent = itemsText;
    refs.countEl.parentElement.style.display = count > 0 ? '' : 'none';
  };

  const syncOptionProjectDir = (opt, mode, projectDirs) => {
    const row = opt.querySelector(':scope > div:first-child > div > div');
    if (!row) {
      const stale = opt.querySelector(`.${PROJ_DIR_CLS}`);
      if (stale) stale.remove();
      return;
    }

    let projDirEl = null;
    let hasNativeSub = false;
    const kids = row.children;
    for (let i = 0; i < kids.length; i += 1) {
      const el = kids[i];
      if (el.classList.contains(PROJ_DIR_CLS)) {
        projDirEl = el;
      } else if (i > 0 && el.tagName === 'SPAN' && el.getAttribute('data-hakiaura-own') !== '1') {
        hasNativeSub = true;
      }
    }

    if (mode !== 'projects' || hasNativeSub || !projectDirs) {
      if (projDirEl) projDirEl.remove();
      if (row.hasAttribute(HAS_DIR_ATTR)) row.removeAttribute(HAS_DIR_ATTR);
      return;
    }

    const itemId = opt.getAttribute('data-item-id') || '';
    let entry = itemId ? projectDirs.byId.get(itemId) : null;
    if (!entry && kids[0]) {
      const labelText = String(kids[0].textContent || '').trim();
      if (labelText) entry = projectDirs.byUniqueName.get(labelText) || null;
    }

    if (entry && entry.parentDir) {
      if (!projDirEl) {
        projDirEl = document.createElement('span');
        projDirEl.className = PROJ_DIR_CLS;
        projDirEl.setAttribute('data-hakiaura-own', '1');
        const bdi = document.createElement('bdi');
        bdi.setAttribute('dir', 'ltr');
        projDirEl.appendChild(bdi);
        row.appendChild(projDirEl);
      }
      const bdi = projDirEl.firstElementChild;
      if (bdi && bdi.textContent !== entry.parentDir) {
        bdi.textContent = entry.parentDir;
      }
      if (projDirEl.getAttribute('title') !== entry.fullPath) {
        projDirEl.setAttribute('title', entry.fullPath);
      }
      if (row.getAttribute(HAS_DIR_ATTR) !== '1') {
        row.setAttribute(HAS_DIR_ATTR, '1');
      }
      return;
    }

    if (projDirEl) projDirEl.remove();
    if (row.hasAttribute(HAS_DIR_ATTR)) row.removeAttribute(HAS_DIR_ATTR);
  };

  const syncFastpickInstance = (fp, ctrl) => {
    if (!fp || !fp.isConnected) return;

    const mode = resolveMode(fp);
    if (fp.getAttribute(MODE_ATTR) !== mode) {
      fp.setAttribute(MODE_ATTR, mode);
    }

    const projectDirs = mode === 'projects' ? getProjectDirMap() : null;
    const opts = fp.querySelectorAll(OPTION_SEL);
    for (let i = 0; i < opts.length; i += 1) {
      syncOptionProjectDir(opts[i], mode, projectDirs);
      syncOptionMeta(opts[i]);
    }

    ensureFooter(fp, ctrl);
  };

  const detachInstance = (fp, ctrl) => {
    if (!ctrl) return;
    if (ctrl.rafId) {
      cancelAnimationFrame(ctrl.rafId);
      ctrl.rafId = 0;
    }
    if (ctrl.syncRafId) {
      cancelAnimationFrame(ctrl.syncRafId);
      ctrl.syncRafId = 0;
    }
    try { ctrl.mo?.disconnect(); } catch {}
    try { ctrl.shell?.removeEventListener('animationend', ctrl.onAnimEnd); } catch {}
    try { fp.removeEventListener('pointermove', ctrl.onPointerMove); } catch {}
    try { fp.removeEventListener('pointerleave', ctrl.onPointerLeave); } catch {}
    if (ctrl.activeRow && ctrl.activeRow.isConnected) {
      ctrl.activeRow.removeAttribute(PTR_ATTR);
    }
    ctrl.activeRow = null;
    if (ctrl.mutatedScrollbars) {
      for (const [sb, prev] of ctrl.mutatedScrollbars.entries()) {
        if (sb && sb.isConnected) {
          sb.style.left = prev.left;
          sb.style.top = prev.top;
          sb.style.height = prev.height;
        }
      }
      ctrl.mutatedScrollbars.clear();
    }
  };

  const attachInstance = (fp) => {
    const ctrl = {
      mo: null,
      rafId: 0,
      syncRafId: 0,
      lastEvent: null,
      activeRow: null,
      footerRefs: null,
      shell: null,
      onAnimEnd: null,
      onPointerMove: null,
      onPointerLeave: null,
      mutatedScrollbars: new Map(),
    };

    // Realign AGY's fixed portal overlay-scrollbar once the shell entrance animation settles
    const realignOverlayScrollbar = () => {
      if (!fp.isConnected) return;
      const lb = fp.querySelector('[role="listbox"]');
      if (!lb) return;
      const r = lb.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const sbs = document.querySelectorAll('[data-testid="overlay-scrollbar"]');
      for (let i = 0; i < sbs.length; i += 1) {
        const sb = sbs[i];
        const cs = getComputedStyle(sb);
        if (cs.position !== 'fixed') continue;
        const z = parseInt(cs.zIndex, 10) || 0;
        if (z < 5000) continue;
        const sbR = sb.getBoundingClientRect();
        if (Math.abs(sbR.top - r.top) < 40 && Math.abs(sbR.right - r.right) < 40) {
          if (!ctrl.mutatedScrollbars.has(sb)) {
            ctrl.mutatedScrollbars.set(sb, {
              left: sb.style.left,
              top: sb.style.top,
              height: sb.style.height,
            });
          }
          const targetLeft = Math.round((r.right - sbR.width - 2) * 100) / 100;
          const targetTop = Math.round((r.top + 2) * 100) / 100;
          const targetH = Math.max(0, Math.round(r.height - 4));
          sb.style.left = `${targetLeft}px`;
          sb.style.top = `${targetTop}px`;
          sb.style.height = `${targetH}px`;
        }
      }
    };

    ctrl.shell = fp.closest('[data-modal-shell]');
    ctrl.onAnimEnd = () => {
      realignOverlayScrollbar();
    };
    if (ctrl.shell) {
      ctrl.shell.addEventListener('animationend', ctrl.onAnimEnd, { passive: true });
    }

    const scheduleLocalSync = () => {
      if (ctrl.syncRafId || Hakiaura.destroyed) return;
      ctrl.syncRafId = requestAnimationFrame(() => {
        ctrl.syncRafId = 0;
        if (!Hakiaura.destroyed && fp.isConnected) {
          syncFastpickInstance(fp, ctrl);
        }
      });
    };

    ctrl.onPointerMove = (e) => {
      ctrl.lastEvent = e;
      if (ctrl.rafId) return;
      ctrl.rafId = requestAnimationFrame(() => {
        ctrl.rafId = 0;
        const ev = ctrl.lastEvent;
        if (!ev || !fp.isConnected) return;
        const row = ev.target?.closest?.(OPTION_SEL);
        if (!row || !fp.contains(row)) {
          if (ctrl.activeRow) {
            ctrl.activeRow.removeAttribute(PTR_ATTR);
            ctrl.activeRow = null;
          }
          return;
        }
        if (ctrl.activeRow && ctrl.activeRow !== row) {
          ctrl.activeRow.removeAttribute(PTR_ATTR);
        }
        ctrl.activeRow = row;
        const r = row.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          row.style.setProperty('--fp-row-x', `${Math.round(ev.clientX - r.left)}px`);
          row.style.setProperty('--fp-row-y', `${Math.round(ev.clientY - r.top)}px`);
          if (row.getAttribute(PTR_ATTR) !== '1') row.setAttribute(PTR_ATTR, '1');
        }
      });
    };

    ctrl.onPointerLeave = () => {
      ctrl.lastEvent = null;
      if (ctrl.rafId) {
        cancelAnimationFrame(ctrl.rafId);
        ctrl.rafId = 0;
      }
      if (ctrl.activeRow) {
        ctrl.activeRow.removeAttribute(PTR_ATTR);
        ctrl.activeRow = null;
      }
    };

    fp.addEventListener('pointermove', ctrl.onPointerMove, { passive: true });
    fp.addEventListener('pointerleave', ctrl.onPointerLeave, { passive: true });

    if (typeof MutationObserver === 'function') {
      ctrl.mo = new MutationObserver((records) => {
        for (let i = 0; i < records.length; i += 1) {
          const tNode = records[i].target;
          if (tNode && tNode.nodeType === 1 && tNode.closest?.('[data-hakiaura-own="1"]')) {
            continue;
          }
          scheduleLocalSync();
          return;
        }
      });
      ctrl.mo.observe(fp, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    attached.set(fp, ctrl);
    syncFastpickInstance(fp, ctrl);
  };

  const syncAll = () => {
    if (Hakiaura.destroyed) return;

    for (const [fp, ctrl] of attached.entries()) {
      if (!fp.isConnected) {
        detachInstance(fp, ctrl);
        attached.delete(fp);
      }
    }

    const list = document.querySelectorAll(FASTPICK_SEL);
    for (let i = 0; i < list.length; i += 1) {
      const fp = list[i];
      const existing = attached.get(fp);
      if (!existing) attachInstance(fp);
      else syncFastpickInstance(fp, existing);
    }
  };

  Hakiaura.subscribeSync(syncAll);
  const offLocale = typeof Hakiaura.i18n?.onLocaleChange === 'function' ? Hakiaura.i18n.onLocaleChange(syncAll) : null;

  Hakiaura.registerCleanup(() => {
    try { offLocale?.(); } catch {}
    for (const [fp, ctrl] of attached.entries()) {
      detachInstance(fp, ctrl);
      fp.removeAttribute(MODE_ATTR);
      fp.querySelectorAll(`.${KBD_GROUP_CLS}, .${PROJ_DIR_CLS}, .${FOOTER_CLS}`).forEach((el) => {
        try { el.remove(); } catch {}
      });
      fp.querySelectorAll(`[${KBD_SRC_ATTR}]`).forEach((el) => {
        el.removeAttribute(KBD_SRC_ATTR);
      });
      fp.querySelectorAll(`[${HAS_DIR_ATTR}]`).forEach((el) => {
        el.removeAttribute(HAS_DIR_ATTR);
      });
      fp.querySelectorAll('[data-hakiaura-fp-meta]').forEach((el) => {
        el.removeAttribute('data-hakiaura-fp-meta');
      });
    }
    attached.clear();
    cachedProjectsRef = null;
    cachedProjectDirs = { byId: new Map(), byUniqueName: new Map() };
  });

  syncAll();
})();
