/*
 * Hakiaura Composer Model Capsule & Footer Instrument Enhancements
 * - Strips redundant "Gemini" / "Claude" prefixes to surface clean element names
 * - Preserves host brand logo SVG while rendering 4-pip Starlight Micro-Gems for Effort
 * - Renders compact gilded "ORCH" orbital emblem + dual-tone rim when Orchestrator is active
 * - Syncs active model tone & orchestrator state onto .surface-composer-card for footer linkage
 * - Enhances the footer mic button with live 5-bar audio waveform pill while recording
 * - Groups right auxiliary buttons (Permissions / Context Ring / Mic) into a non-invasive tray
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const localizeEffortDisplay = (display) => {
    const raw = String(display || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!raw) return '';
    const id = raw === 'extra high' ? 'extraHigh' : raw;
    const key = `periodic.effort.${id}`;
    const val = I18n ? I18n.t(key) : key;
    return val === key ? display : val;
  };

  const TRIGGER_SELECTOR = '[data-testid="model-selector-trigger"]';
  const MIC_SELECTOR = '.agy-composer-footer button[data-tooltip-id="input-send-button-record-tooltip"]';
  const AUX_SELECTORS = [
    '[data-testid="permissions-selector-trigger"]',
    '[data-testid="context-usage-indicator"]',
    'button[data-tooltip-id="input-send-button-record-tooltip"]',
  ];
  const PRIMARY_ACTION_SEL = '[data-testid="send-button"], .agy-send-button, [data-testid="voice-live-pill"], [data-testid="input-cancel-button"]';

  const DISPLAY_CLASS = 'hakiaura-model-display';
  const ORCH_CLASS = 'hakiaura-model-orch-pill';
  const MIC_WAVE_CLASS = 'hakiaura-mic-wave-wrap';
  const AUX_TRAY_BG_CLASS = 'hakiaura-aux-tray-bg';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const triggerObservers = new Map();
  const micObservers = new Map();
  const trayResizeCleanups = new Map(); // hostEl -> unsubFn
  const trayAuxBtnsMap = new WeakMap(); // hostEl -> auxBtns[]
  const trayGeomCache = new WeakMap();  // hostEl -> { left, top, width, height }
  const trayPendingMeasure = new WeakSet();

  const GEMINI4_ELEMENT_NAMES = {
    neon: 'Neon',
    carbon: 'Carbon',
    hydrogen: 'Hydrogen',
    helium: 'Helium',
    argon: 'Argon',
  };

  const EFFORT_META = {
    'extra high': { display: 'Extra High', tier: 'peak', lit: 4 },
    xhigh: { display: 'XHigh', tier: 'peak', lit: 4 },
    max: { display: 'Max', tier: 'peak', lit: 4 },
    ultra: { display: 'Ultra', tier: 'peak', lit: 4 },
    high: { display: 'High', tier: 'high', lit: 3 },
    medium: { display: 'Medium', tier: 'medium', lit: 2 },
    low: { display: 'Low', tier: 'low', lit: 1 },
    light: { display: 'Light', tier: 'low', lit: 1 },
    minimal: { display: 'Minimal', tier: 'low', lit: 1 },
    none: { display: 'None', tier: 'low', lit: 1 },
    off: { display: 'Off', tier: 'low', lit: 1 },
  };

  const classifyTone = (text) => {
    const lower = String(text || '').toLowerCase();
    if (/\bneon\b/.test(lower)) return 'neon';
    if (/\bcarbon\b/.test(lower)) return 'carbon';
    if (/\bhelium\b/.test(lower)) return 'helium';
    if (/\bhydrogen\b/.test(lower)) return 'hydrogen';
    if (/\bargon\b/.test(lower)) return 'argon';
    if (/\bopus\b/.test(lower)) return 'opus';
    if (/\bsonnet\b/.test(lower)) return 'sonnet';
    if (/\bhaiku\b/.test(lower)) return 'haiku';
    if (/\bgemini\b/.test(lower)) return 'gemini';
    return 'default';
  };

  const stripBrandPrefix = (name) => {
    const s = String(name || '').trim();
    if (!s) return '';
    // Strip "Gemini" / "Gemini 4" / "Gemini 4.0" prefix when followed by an element or variant name
    const gemStripped = s.replace(/^gemini(?:\s+\d+(?:\.\d+)?)?\s+/i, '').trim();
    if (gemStripped && gemStripped !== s) {
      return GEMINI4_ELEMENT_NAMES[gemStripped.toLowerCase()] || gemStripped;
    }
    // Strip "Claude" prefix when followed by Opus / Sonnet / Haiku
    const claudeStripped = s.replace(/^claude\s+/i, '').trim();
    if (claudeStripped && claudeStripped !== s && /\b(opus|sonnet|haiku)\b/i.test(claudeStripped)) {
      return claudeStripped;
    }
    return GEMINI4_ELEMENT_NAMES[s.toLowerCase()] || s;
  };

  const parseModelTriggerLabel = (raw) => {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      return {
        raw: '',
        isOrchestrator: false,
        modelName: '',
        effortDisplay: '',
        effortTier: '',
        effortLit: 0,
        contextLabel: '',
        tone: 'default',
      };
    }

    let working = cleaned;
    let contextLabel = '';
    const ctxMatch = working.match(/\s*·\s*([^·]+)$/);
    if (ctxMatch) {
      contextLabel = ctxMatch[1].trim();
      working = working.slice(0, ctxMatch.index).trim();
    }

    let isOrchestrator = false;
    const orchMatch = working.match(/^orchestrator(?:\s+|$)/i);
    if (orchMatch) {
      isOrchestrator = true;
      working = working.slice(orchMatch[0].length).trim();
      if (working.startsWith('(') && working.endsWith(')')) {
        const inner = working.slice(1, -1).trim();
        if (inner && !/[()]/.test(inner)) {
          working = GEMINI4_ELEMENT_NAMES[inner.toLowerCase()] || inner;
        }
      }
    }

    let effortDisplay = '';
    let effortTier = '';
    let effortLit = 0;
    const effortMatch = working.match(
      /\s*(?:\((Extra\s+High|XHigh|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off)\)|\b(Extra\s+High|XHigh|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off))$/i,
    );
    if (effortMatch) {
      const rawEff = (effortMatch[1] || effortMatch[2] || '').toLowerCase().replace(/\s+/g, ' ');
      const meta = EFFORT_META[rawEff];
      effortDisplay = meta?.display || effortMatch[1] || effortMatch[2] || '';
      effortTier = meta?.tier || '';
      effortLit = meta?.lit || 0;
      working = working.slice(0, effortMatch.index).trim();
    }

    const modelName = stripBrandPrefix(working);
    const tone = classifyTone(`${working} ${cleaned}`);

    return {
      raw: cleaned,
      isOrchestrator,
      modelName,
      effortDisplay,
      effortTier,
      effortLit,
      contextLabel,
      tone,
    };
  };

  const getRawLabel = (btn) => {
    const attr = btn.getAttribute('data-model-label');
    if (attr && attr.trim()) return attr.trim();
    const nativeSpan = btn.querySelector(':scope > span.min-w-0');
    return String(nativeSpan?.textContent || '').trim();
  };

  const createOrchPill = () => {
    const pill = document.createElement('span');
    pill.className = ORCH_CLASS;
    pill.setAttribute('data-hakiaura-own', '1');
    pill.setAttribute('aria-hidden', 'true');

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'hakiaura-model-orch-svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');

    const e1 = document.createElementNS(SVG_NS, 'ellipse');
    e1.setAttribute('cx', '8');
    e1.setAttribute('cy', '8');
    e1.setAttribute('rx', '6.4');
    e1.setAttribute('ry', '2.7');
    e1.setAttribute('stroke', 'currentColor');
    e1.setAttribute('stroke-width', '1.25');
    e1.setAttribute('transform', 'rotate(-30 8 8)');
    e1.setAttribute('opacity', '0.84');

    const e2 = document.createElementNS(SVG_NS, 'ellipse');
    e2.setAttribute('cx', '8');
    e2.setAttribute('cy', '8');
    e2.setAttribute('rx', '6.4');
    e2.setAttribute('ry', '2.7');
    e2.setAttribute('stroke', 'currentColor');
    e2.setAttribute('stroke-width', '1.25');
    e2.setAttribute('transform', 'rotate(30 8 8)');
    e2.setAttribute('opacity', '0.52');

    const core = document.createElementNS(SVG_NS, 'circle');
    core.setAttribute('cx', '8');
    core.setAttribute('cy', '8');
    core.setAttribute('r', '2.1');
    core.setAttribute('fill', 'currentColor');

    svg.append(e1, e2, core);

    const lbl = document.createElement('span');
    lbl.textContent = t('modelBadge.orchestrator');

    pill.append(svg, lbl);
    return pill;
  };

  const buildDisplayNodes = (parsed) => {
    const frag = document.createDocumentFragment();

    if (parsed.modelName) {
      const nameEl = document.createElement('span');
      nameEl.className = 'hakiaura-model-name';

      const textEl = document.createElement('span');
      textEl.className = 'hakiaura-model-text';
      textEl.textContent = parsed.modelName;
      nameEl.appendChild(textEl);

      frag.appendChild(nameEl);
    }

    if (parsed.effortLit > 0) {
      const sep = document.createElement('span');
      sep.className = 'hakiaura-model-eff-sep';
      sep.setAttribute('aria-hidden', 'true');
      frag.appendChild(sep);

      const gems = document.createElement('span');
      gems.className = 'hakiaura-model-gems';
      if (parsed.effortTier) {
        gems.setAttribute('data-effort-tier', parsed.effortTier);
      }
      gems.setAttribute('title', t('modelBadge.effortTitle', { level: localizeEffortDisplay(parsed.effortDisplay) }));
      for (let i = 0; i < 4; i += 1) {
        const pip = document.createElement('i');
        if (i < parsed.effortLit) pip.className = 'is-lit';
        gems.appendChild(pip);
      }
      frag.appendChild(gems);
    }

    if (parsed.contextLabel) {
      const ctxEl = document.createElement('span');
      ctxEl.className = 'hakiaura-model-ctx';
      ctxEl.textContent = parsed.contextLabel;
      frag.appendChild(ctxEl);
    }

    return frag;
  };

  const parseColorToRgbStr = (str) => {
    const s = String(str || '').trim();
    if (!s) return '';
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) return `${Math.round(parseFloat(rgb[1]))}, ${Math.round(parseFloat(rgb[2]))}, ${Math.round(parseFloat(rgb[3]))}`;
    return '';
  };

  const mirroredCards = new WeakMap();
  const mirroredBtns = new WeakMap();
  let themeEpoch = 0;

  const syncCardToneAttrs = (btn, parsed, force = false) => {
    const card = btn.closest('.surface-composer-card');
    if (!card) return;
    if (card.getAttribute('data-hakiaura-model-tone') !== parsed.tone) {
      card.setAttribute('data-hakiaura-model-tone', parsed.tone);
    }
    if (parsed.isOrchestrator) {
      if (card.getAttribute('data-hakiaura-orchestrator') !== '1') {
        card.setAttribute('data-hakiaura-orchestrator', '1');
      }
    } else if (card.hasAttribute('data-hakiaura-orchestrator')) {
      card.removeAttribute('data-hakiaura-orchestrator');
    }
    const mirrorKey = `${parsed.tone}|${parsed.isOrchestrator ? 1 : 0}|${themeEpoch}`;
    if (!force && mirroredCards.get(card) === mirrorKey && mirroredBtns.get(btn) === mirrorKey) return;
    mirroredCards.set(card, mirrorKey);
    mirroredBtns.set(btn, mirrorKey);
    // Live bridge: mirror trigger's compiled --hakiaura-model-dot onto the card & trigger RGB var
    // so hot-reload works immediately even before the sidecar process restarts
    queueMicrotask(() => {
      if (!btn.isConnected || !card.isConnected) return;
      const cs = getComputedStyle(btn);
      const dot = cs.getPropertyValue('--hakiaura-model-dot').trim();
      const ink = cs.getPropertyValue('--hakiaura-model-ink').trim();
      const rgb = parseColorToRgbStr(dot);
      if (dot) card.style.setProperty('--hakiaura-model-dot', dot);
      if (ink) card.style.setProperty('--hakiaura-model-ink', ink);
      if (rgb) {
        btn.style.setProperty('--hakiaura-model-dot-rgb', rgb);
        card.style.setProperty('--hakiaura-model-dot-rgb', rgb);
      }
    });
  };

  const renderTrigger = (btn) => {
    if (!btn || !btn.isConnected) return;
    const raw = getRawLabel(btn);
    if (!raw) return;

    const existingDisplay = btn.querySelector(`:scope > .${DISPLAY_CLASS}`);
    const existingOrch = btn.querySelector(`:scope > .${ORCH_CLASS}`);
    const parsed = parseModelTriggerLabel(raw);

    if (btn.dataset.hakiauraModelSig === raw && existingDisplay && Boolean(existingOrch) === parsed.isOrchestrator) {
      syncCardToneAttrs(btn, parsed);
      return;
    }

    // Orchestrator emblem sits before the host brand logo SVG
    if (parsed.isOrchestrator) {
      if (!existingOrch) {
        const orch = createOrchPill();
        btn.insertBefore(orch, btn.firstChild);
      } else if (existingOrch !== btn.firstChild) {
        btn.insertBefore(existingOrch, btn.firstChild);
      }
    } else if (existingOrch) {
      existingOrch.remove();
    }

    const display = existingDisplay || document.createElement('span');
    display.className = DISPLAY_CLASS;
    display.setAttribute('data-hakiaura-own', '1');
    display.setAttribute('aria-hidden', 'true');
    display.replaceChildren(buildDisplayNodes(parsed));

    const chevron = btn.querySelector(':scope > svg:last-of-type');
    if (chevron) {
      if (display.parentNode !== btn || display.nextElementSibling !== chevron) {
        btn.insertBefore(display, chevron);
      }
    } else if (display.parentNode !== btn) {
      btn.appendChild(display);
    }

    btn.setAttribute('data-hakiaura-model-styled', '1');
    btn.setAttribute('data-hakiaura-model-tone', parsed.tone);
    btn.setAttribute('data-hakiaura-model-sig', raw);
    if (parsed.isOrchestrator) {
      btn.setAttribute('data-hakiaura-orchestrator', '1');
    } else {
      btn.removeAttribute('data-hakiaura-orchestrator');
    }
    syncCardToneAttrs(btn, parsed);
  };

  const ensureTriggerObserved = (btn) => {
    if (!btn || triggerObservers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (Hakiaura.destroyed) return;
      renderTrigger(btn);
    });
    obs.observe(btn, { attributes: true, attributeFilter: ['data-model-label'] });
    triggerObservers.set(btn, obs);
  };

  // ── Live Recording Audio Waveform Enhancement for Mic Button ───────────────
  const isMicRecording = (btn) => {
    if (!btn || !btn.isConnected) return false;
    if (btn.getAttribute('aria-pressed') === 'true') return true;
    const ds = (btn.getAttribute('data-state') || '').toLowerCase();
    if (ds === 'recording' || ds === 'active' || ds === 'on') return true;
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`.toLowerCase();
    if (/\b(stop|cancel|recording|listening)\b/.test(label)) return true;
    const cls = typeof btn.className === 'string' ? btn.className : '';
    if (/\b(text-red-|bg-red-|text-destructive|animate-pulse)\b/.test(cls)) return true;
    const innerSvg = btn.querySelector(':scope > svg');
    const svgCls = innerSvg && typeof innerSvg.className?.baseVal === 'string' ? innerSvg.className.baseVal : '';
    if (/\b(text-red-|fill-red-|animate-pulse)\b/.test(svgCls)) return true;
    return false;
  };

  const syncMicButton = (btn) => {
    if (!btn || !btn.isConnected) return;
    let waveWrap = btn.querySelector(`:scope > .${MIC_WAVE_CLASS}`);
    if (!waveWrap) {
      waveWrap = document.createElement('span');
      waveWrap.className = MIC_WAVE_CLASS;
      waveWrap.setAttribute('data-hakiaura-own', '1');
      waveWrap.setAttribute('aria-hidden', 'true');

      const dot = document.createElement('span');
      dot.className = 'hakiaura-mic-rec-dot';

      const bars = document.createElement('span');
      bars.className = 'hakiaura-mic-wave';
      for (let i = 0; i < 5; i += 1) {
        bars.appendChild(document.createElement('i'));
      }

      waveWrap.append(dot, bars);
      btn.appendChild(waveWrap);
    }

    const rec = isMicRecording(btn);
    let changed = false;
    if (rec) {
      if (btn.getAttribute('data-hakiaura-recording') !== '1') {
        btn.setAttribute('data-hakiaura-recording', '1');
        changed = true;
      }
    } else if (btn.hasAttribute('data-hakiaura-recording')) {
      btn.removeAttribute('data-hakiaura-recording');
      changed = true;
    }
    if (changed) {
      requestAnimationFrame(() => syncFooterInstruments());
      setTimeout(() => syncFooterInstruments(), 240);
    }
  };

  const ensureMicObserved = (btn) => {
    if (!btn || micObservers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (Hakiaura.destroyed) return;
      syncMicButton(btn);
    });
    obs.observe(btn, {
      attributes: true,
      attributeFilter: ['aria-pressed', 'data-state', 'aria-label', 'title', 'class'],
      childList: true,
      subtree: true,
    });
    micObservers.set(btn, obs);
  };

  // ── Non-Invasive Footer Tagging: Left "+" Attach Key & Right Aux Tray Bg ───
  const findCommonAncestor = (els, stopAt) => {
    if (!els.length) return null;
    let node = els[0].parentElement;
    while (node && node !== document.body) {
      if (els.every((el) => node.contains(el))) return node;
      if (node === stopAt) return stopAt;
      node = node.parentElement;
    }
    return stopAt || els[0].parentElement;
  };

  const findAttachButton = (footer) => {
    const byLabel = footer.querySelector('button[aria-label="Add context"], button[aria-label*="Attach" i], button[aria-label*="Add " i]');
    if (byLabel && !byLabel.matches(PRIMARY_ACTION_SEL) && !byLabel.matches(TRIGGER_SELECTOR)) {
      return byLabel;
    }
    const modelBtn = footer.querySelector(TRIGGER_SELECTOR);
    const allBtns = Array.from(footer.querySelectorAll('button'));
    for (let i = 0; i < allBtns.length; i += 1) {
      const b = allBtns[i];
      if (b === modelBtn) break;
      if (b.matches(PRIMARY_ACTION_SEL)) continue;
      if (b.matches(AUX_SELECTORS.join(', '))) continue;
      return b;
    }
    return null;
  };

  const schedulePositionTrayBg = (host) => {
    if (!host || !host.isConnected || trayPendingMeasure.has(host)) return;
    trayPendingMeasure.add(host);
    Hakiaura.measure(() => {
      trayPendingMeasure.delete(host);
      if (Hakiaura.destroyed || !host.isConnected) return;
      const auxBtns = (trayAuxBtnsMap.get(host) || []).filter((b) => b.isConnected);
      if (!auxBtns.length) return;
      const hr = host.getBoundingClientRect();
      if (hr.width < 10 || hr.height < 10) return;

      let minL = Infinity;
      let maxR = -Infinity;
      let minT = Infinity;
      let maxB = -Infinity;
      for (let i = 0; i < auxBtns.length; i += 1) {
        const r = auxBtns[i].getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.left < minL) minL = r.left;
        if (r.right > maxR) maxR = r.right;
        if (r.top < minT) minT = r.top;
        if (r.bottom > maxB) maxB = r.bottom;
      }
      if (!Number.isFinite(minL) || maxR <= minL) return;

      const padX = 4;
      const padY = 2;
      const left = Math.round((minL - hr.left - padX) * 10) / 10;
      const top = Math.round((minT - hr.top - padY) * 10) / 10;
      const width = Math.round((maxR - minL + padX * 2) * 10) / 10;
      const height = Math.round((maxB - minT + padY * 2) * 10) / 10;
      const prev = trayGeomCache.get(host);
      if (prev && prev.left === left && prev.top === top && prev.width === width && prev.height === height) return;
      trayGeomCache.set(host, { left, top, width, height });

      Hakiaura.mutate(() => {
        if (Hakiaura.destroyed || !host.isConnected) return;
        let bg = host.querySelector(`:scope > .${AUX_TRAY_BG_CLASS}`);
        if (!bg) {
          bg = document.createElement('span');
          bg.className = AUX_TRAY_BG_CLASS;
          bg.setAttribute('data-hakiaura-own', '1');
          bg.setAttribute('aria-hidden', 'true');
          host.insertBefore(bg, host.firstChild);
        }
        bg.style.left = `${left}px`;
        bg.style.top = `${top}px`;
        bg.style.width = `${width}px`;
        bg.style.height = `${height}px`;
      });
    });
  };

  const sameBtnList = (a, b) => {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  };

  const syncFooterInstruments = () => {
    const footers = document.querySelectorAll('.agy-composer-footer');
    const activeHosts = new Set();

    for (let f = 0; f < footers.length; f += 1) {
      const footer = footers[f];

      // 1. Tag left "+" attachment button reliably regardless of aria-label wording
      const attachBtn = findAttachButton(footer);
      footer.querySelectorAll('[data-hakiaura-attach-btn]').forEach((el) => {
        if (el !== attachBtn) el.removeAttribute('data-hakiaura-attach-btn');
      });
      if (attachBtn && attachBtn.getAttribute('data-hakiaura-attach-btn') !== '1') {
        attachBtn.setAttribute('data-hakiaura-attach-btn', '1');
      }

      // 2. Collect visible right auxiliary buttons (Permissions / Context Ring / Mic)
      const auxBtns = [];
      for (let i = 0; i < AUX_SELECTORS.length; i += 1) {
        const el = footer.querySelector(AUX_SELECTORS[i]);
        if (!el || !el.isConnected) continue;
        if (
          footer.getAttribute('data-hakiaura-prism-hud') === '1' &&
          AUX_SELECTORS[i] === '[data-testid="context-usage-indicator"]'
        ) {
          continue;
        }
        auxBtns.push(el);
      }
      if (auxBtns.length === 0) continue;

      auxBtns.forEach((b) => {
        if (b.getAttribute('data-hakiaura-aux-btn') !== '1') {
          b.setAttribute('data-hakiaura-aux-btn', '1');
        }
      });

      const host = findCommonAncestor(auxBtns, footer);
      if (!host) continue;
      activeHosts.add(host);
      if (host.getAttribute('data-hakiaura-aux-host') !== '1') {
        host.setAttribute('data-hakiaura-aux-host', '1');
      }

      // Ensure direct child wrappers containing aux buttons stay above z-index: 0 tray backdrop
      auxBtns.forEach((btn) => {
        let child = btn;
        while (child && child.parentElement && child.parentElement !== host) {
          child = child.parentElement;
        }
        if (child && child.parentElement === host && child.getAttribute('data-hakiaura-aux-layer') !== '1') {
          child.setAttribute('data-hakiaura-aux-layer', '1');
        }
      });

      const prevBtns = trayAuxBtnsMap.get(host);
      const btnsChanged = !sameBtnList(prevBtns, auxBtns);
      trayAuxBtnsMap.set(host, auxBtns);

      const isNewHost = !trayResizeCleanups.has(host);
      if (isNewHost || btnsChanged) {
        schedulePositionTrayBg(host);
      }

      if (isNewHost && typeof Hakiaura.observeResize === 'function') {
        const unsub = Hakiaura.observeResize(host, () => {
          if (!Hakiaura.destroyed) schedulePositionTrayBg(host);
        });
        trayResizeCleanups.set(host, unsub);
      }
    }

    // Clean up detached tray hosts
    for (const [host, unsub] of trayResizeCleanups.entries()) {
      if (!host.isConnected || !activeHosts.has(host)) {
        try { unsub?.(); } catch {}
        trayResizeCleanups.delete(host);
        try { host.querySelector(`:scope > .${AUX_TRAY_BG_CLASS}`)?.remove(); } catch {}
        try { host.removeAttribute('data-hakiaura-aux-host'); } catch {}
      }
    }
  };

  const syncAll = () => {
    if (Hakiaura.destroyed) return;

    const initialTriggers = document.querySelectorAll(TRIGGER_SELECTOR);
    const freshTriggers =
      initialTriggers.length > 0 &&
      !Array.from(initialTriggers).some((btn) => btn.hasAttribute('data-hakiaura-model-styled') || !getRawLabel(btn));
    if (freshTriggers && Hakiaura.shouldDeferMount?.('modelBadge')) return;

    for (const [btn, obs] of triggerObservers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        triggerObservers.delete(btn);
      }
    }
    for (const [btn, obs] of micObservers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        micObservers.delete(btn);
      }
    }

    const triggers = document.querySelectorAll(TRIGGER_SELECTOR);
    for (let i = 0; i < triggers.length; i += 1) {
      const btn = triggers[i];
      ensureTriggerObserved(btn);
      renderTrigger(btn);
    }

    const mics = document.querySelectorAll(MIC_SELECTOR);
    for (let i = 0; i < mics.length; i += 1) {
      const btn = mics[i];
      ensureMicObserved(btn);
      syncMicButton(btn);
    }

    syncFooterInstruments();
  };

  const unsubTheme = Hakiaura.onThemeChange?.(() => {
    themeEpoch += 1;
    const triggers = document.querySelectorAll(TRIGGER_SELECTOR);
    for (let i = 0; i < triggers.length; i += 1) {
      const btn = triggers[i];
      const raw = getRawLabel(btn);
      if (raw) syncCardToneAttrs(btn, parseModelTriggerLabel(raw), true);
    }
  });

  const unsubLocale = I18n?.onLocaleChange?.(() => {
    themeEpoch += 1;
    document.querySelectorAll(`.${ORCH_CLASS} > span`).forEach((el) => {
      el.textContent = t('modelBadge.orchestrator');
    });
    document.querySelectorAll(TRIGGER_SELECTOR).forEach((btn) => {
      btn.removeAttribute('data-hakiaura-model-sig');
      renderTrigger(btn);
    });
  }) || null;

  Hakiaura.subscribeSync(syncAll);
  Hakiaura.registerCleanup(() => {
    try { unsubTheme?.(); } catch {}
    unsubLocale?.();
    for (const obs of triggerObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    triggerObservers.clear();
    for (const obs of micObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    micObservers.clear();
    for (const unsub of trayResizeCleanups.values()) {
      try { unsub?.(); } catch {}
    }
    trayResizeCleanups.clear();

    document.querySelectorAll(`.${DISPLAY_CLASS}, .${ORCH_CLASS}, .${MIC_WAVE_CLASS}, .${AUX_TRAY_BG_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(TRIGGER_SELECTOR).forEach((btn) => {
      btn.removeAttribute('data-hakiaura-model-styled');
      btn.removeAttribute('data-hakiaura-model-tone');
      btn.removeAttribute('data-hakiaura-model-sig');
      btn.removeAttribute('data-hakiaura-orchestrator');
      btn.style.removeProperty('--hakiaura-model-dot-rgb');
    });
    document.querySelectorAll('.surface-composer-card').forEach((card) => {
      card.removeAttribute('data-hakiaura-model-tone');
      card.removeAttribute('data-hakiaura-orchestrator');
      card.style.removeProperty('--hakiaura-model-dot');
      card.style.removeProperty('--hakiaura-model-ink');
      card.style.removeProperty('--hakiaura-model-dot-rgb');
    });
    document.querySelectorAll('[data-hakiaura-recording]').forEach((el) => el.removeAttribute('data-hakiaura-recording'));
    document.querySelectorAll('[data-hakiaura-attach-btn]').forEach((el) => el.removeAttribute('data-hakiaura-attach-btn'));
    document.querySelectorAll('[data-hakiaura-aux-btn]').forEach((el) => el.removeAttribute('data-hakiaura-aux-btn'));
    document.querySelectorAll('[data-hakiaura-aux-host]').forEach((el) => el.removeAttribute('data-hakiaura-aux-host'));
    document.querySelectorAll('[data-hakiaura-aux-layer]').forEach((el) => el.removeAttribute('data-hakiaura-aux-layer'));
  });

  syncAll();
})();
