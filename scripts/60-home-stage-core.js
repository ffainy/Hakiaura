/*
 * Hakiaura Modular Home Stage Host & Registry (60-home-stage-core.js)
 *
 * Provides a theme-like pluggable architecture for .agy-home stages:
 * - Hakiaura.homeStages.register(descriptor) lets any self-registering script
 *   (e.g. 61-home-stage-star.js, 61-home-stage-ocean.js, ...) plug in a new
 *   home stage without touching core lifecycle, Hero quotes, or Settings UI.
 * - Guarantees at most ONE mounted stage (and its WebGL2 context) is active at
 *   any time; switching stages cleanly disposes the previous stage first.
 * - Owns the shared Editorial Hero (eyebrow + typewriter quote + emblem anchor),
 *   DOM event delegation (blank-click, emblem hit/click, focus, typing/send
 *   pulses), sleep/visibility gating, and Hakiaura.homeStageBridge for
 *   62-home-stats.js.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const STAGE_PREF_KEY = 'homeStage';
  const AUTO_STAGE_MODE = 'auto';
  const DEFAULT_STAGE_ID = 'star-hakimi';
  const OCEAN_THEME_IDS = new Set(['abyssal-coral', 'sea-salt-mist']);
  const STAGE_CLASS = 'hakiaura-home-stage';
  const STAGE_ATTR = 'data-hakiaura-home-stage';
  const STAGE_ID_ATTR = 'data-hakiaura-stage-id';
  const STAR_HOVER_ATTR = 'data-hakiaura-star-hover';
  const HERO_ATTR = 'data-hakiaura-hakimi-hero';

  const ACTIVE_FRAME_MS = 30.5;
  const TYPE_PULSE_THROTTLE_MS = 65;
  const MAX_PIXELS = 2_200_000;

  const HERO_HOLD_MS = 60_000;
  const HERO_PRE_BLINK_MS = 380;
  const HERO_CLEAR_MS = 240;

  const HOME_QUOTE_CATEGORIES = [
    'dev', 'dev', 'dev', 'humor', 'humor', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'hakimi', 'ai', 'ai', 'ai', 'hakimi', 'hakimi', 'hakimi', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor',
    'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'ai', 'ai', 'ai', 'ai',
    'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai',
  ];

  const getHomeQuotePoolSize = () => HOME_QUOTE_CATEGORIES.length;
  const getHomeQuotes = () =>
    HOME_QUOTE_CATEGORIES.map((category, idx) => ({
      text: t(`home.quote.${idx}.text`),
      author: t(`home.quote.${idx}.author`),
      category,
    }));

  let lastQuoteIdx = -1;
  const pickNextQuote = () => {
    const pool = getHomeQuotes();
    if (pool.length <= 1) return pool[0];
    let idx = Math.floor(Math.random() * pool.length);
    if (idx === lastQuoteIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    }
    lastQuoteIdx = idx;
    return pool[idx];
  };

  // ============================================================
  // Shared Utilities Exposed to All Registered Home Stage Modules
  // ============================================================
  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  const hashU32 = (n) => {
    let x = n >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) >>> 0;
  };
  const hashF = (n) => (hashU32(n) >>> 8) / 16777216;

  const parseCssColor01 = (str, fallback) =>
    Hakiaura.color?.parseRgb01?.(str, fallback) || fallback;

  const mixRgb01 = (a, b, f) => [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];

  const FULL_VS = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    gl_Position = vec4(p, 0.0, 1.0);
  }`;

  const compileShader = (ctx, type, src) => {
    const s = ctx.createShader(type);
    if (!s) throw new Error('createShader failed');
    ctx.shaderSource(s, src);
    ctx.compileShader(s);
    if (!ctx.getShaderParameter(s, ctx.COMPILE_STATUS)) {
      const info = ctx.getShaderInfoLog(s) || 'shader compile error';
      ctx.deleteShader(s);
      throw new Error(info);
    }
    return s;
  };

  const createProgram = (ctx, vsSrc, fsSrc) => {
    const vs = compileShader(ctx, ctx.VERTEX_SHADER, vsSrc);
    const fs = compileShader(ctx, ctx.FRAGMENT_SHADER, fsSrc);
    const p = ctx.createProgram();
    if (!p) {
      ctx.deleteShader(vs);
      ctx.deleteShader(fs);
      throw new Error('createProgram failed');
    }
    ctx.attachShader(p, vs);
    ctx.attachShader(p, fs);
    ctx.linkProgram(p);
    ctx.deleteShader(vs);
    ctx.deleteShader(fs);
    if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) {
      const info = ctx.getProgramInfoLog(p) || 'program link error';
      ctx.deleteProgram(p);
      throw new Error(info);
    }
    return p;
  };

  const sharedUtils = {
    ACTIVE_FRAME_MS,
    MAX_PIXELS,
    FULL_VS,
    compileShader,
    createProgram,
    clamp01,
    hashU32,
    hashF,
    parseCssColor01,
    mixRgb01,
    isMotionReduced: () => isMotionReduced,
  };

  // ============================================================
  // Home Stage Registry (Theme-like Pluggable Descriptor Store)
  // ============================================================
  const stageRegistry = new Map();
  const stageChangeListeners = new Set();

  const listStages = () =>
    Array.from(stageRegistry.values()).sort((a, b) => {
      const ao = Number.isFinite(a.order) ? a.order : 100;
      const bo = Number.isFinite(b.order) ? b.order : 100;
      if (ao !== bo) return ao - bo;
      return String(a.id).localeCompare(String(b.id));
    });

  const getStage = (id) => stageRegistry.get(String(id || '').trim()) || null;

  const getSelectedStageMode = () => {
    const raw = String(Hakiaura.getPref(STAGE_PREF_KEY, AUTO_STAGE_MODE) || '').trim();
    if (!raw || raw === AUTO_STAGE_MODE) return AUTO_STAGE_MODE;
    return raw;
  };

  const resolveThemeDefaultStageId = () => {
    const themeState = Hakiaura.getThemeState?.();
    const declared = typeof themeState?.activeHomeStage === 'string' ? themeState.activeHomeStage.trim() : '';
    if (declared && stageRegistry.has(declared)) return declared;
    const activeThemeId = String(themeState?.activeId || '').trim();
    if (OCEAN_THEME_IDS.has(activeThemeId) && stageRegistry.has('ocean-whale')) return 'ocean-whale';
    if (stageRegistry.has(DEFAULT_STAGE_ID)) return DEFAULT_STAGE_ID;
    const first = listStages()[0];
    return first ? first.id : DEFAULT_STAGE_ID;
  };

  const resolveActiveStageId = () => {
    const mode = getSelectedStageMode();
    if (mode === AUTO_STAGE_MODE) return resolveThemeDefaultStageId();
    if (stageRegistry.has(mode)) return mode;
    return resolveThemeDefaultStageId();
  };

  const resolveStageText = (desc, keyProp, fallbackProp) => {
    const key = desc?.[keyProp];
    if (key) {
      const translated = t(key);
      if (translated && translated !== key) return translated;
    }
    return String(desc?.[fallbackProp] || desc?.id || '');
  };

  const emitStageChange = (activeId, prevId) => {
    const activeDesc = getStage(activeId);
    for (const cb of Array.from(stageChangeListeners)) {
      try {
        cb(activeId, activeDesc, prevId);
      } catch (err) {
        console.warn('[hakiaura] homeStages listener error:', err);
      }
    }
  };

  // ============================================================
  // Editorial Home Hero (Upper Emblem Anchor + Dual-Rule Eyebrow + Quote)
  // ============================================================
  const createHomeHero = (homeRoot, onAnchorMounted, getHintText) => {
    let greetingEl = null;
    let heroEl = null;
    let anchorEl = null;
    let quoteEl = null;
    let quoteSizerEl = null;
    let quoteTextEl = null;
    let caretEl = null;
    let authorEl = null;
    let starHintEl = null;
    let eggBadgeEl = null;
    let revealTimer = 0;
    let typeTimer = 0;
    let holdTimer = 0;
    let clearTimer = 0;
    let currentQuote = pickNextQuote();
    let typedChars = [];
    let typedIndex = 0;
    let phase = 'idle';
    let holdStartedAt = 0;
    let holdRemainingMs = HERO_HOLD_MS;
    let stageActive = false;
    let eggActive = false;
    let heroPaused = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    let disposed = false;

    const PAUSE_PUNCT_RE = /^[，。！？；：、—.,!?;:…]$/;

    const resolveHint = () => {
      if (typeof getHintText === 'function') {
        const custom = getHintText();
        if (custom) return custom;
      }
      return t('home.starHint');
    };

    const clearTypeTimers = () => {
      if (typeTimer) { clearTimeout(typeTimer); typeTimer = 0; }
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (clearTimer) { clearTimeout(clearTimer); clearTimer = 0; }
    };

    const formatFullQuote = (q) => `“${q.text}”`;
    const setCaretTyping = (isTyping) => {
      if (caretEl) caretEl.setAttribute('data-typing', isTyping ? '1' : '0');
    };
    const setAuthorVisible = (visible) => {
      if (authorEl) authorEl.setAttribute('data-revealed', visible ? '1' : '0');
    };

    const canAnimateNow = () =>
      !disposed &&
      !heroPaused &&
      !stageActive &&
      !document.hidden &&
      Boolean(heroEl && heroEl.isConnected);

    const scheduleHoldTimer = (ms) => {
      if (holdTimer) clearTimeout(holdTimer);
      phase = 'holding';
      holdRemainingMs = Math.max(1000, ms);
      if (!canAnimateNow()) return;
      holdStartedAt = Date.now();
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (!canAnimateNow()) return;
        if (Hakiaura.homeStats?.isOpen?.()) {
          scheduleHoldTimer(4000);
          return;
        }
        rotateToNextQuote();
      }, holdRemainingMs);
    };

    const finishTypingCurrent = () => {
      if (!quoteTextEl || !authorEl) return;
      quoteTextEl.textContent = formatFullQuote(currentQuote);
      typedIndex = typedChars.length;
      setCaretTyping(false);
      setAuthorVisible(true);
      scheduleHoldTimer(HERO_HOLD_MS);
    };

    const stepTypeNext = () => {
      typeTimer = 0;
      if (!canAnimateNow() || !quoteTextEl) return;
      if (typedIndex >= typedChars.length) {
        finishTypingCurrent();
        return;
      }
      phase = 'typing';
      setCaretTyping(true);
      const ch = typedChars[typedIndex];
      typedIndex += 1;
      quoteTextEl.textContent = typedChars.slice(0, typedIndex).join('');

      if (typedIndex >= typedChars.length) {
        typeTimer = setTimeout(() => {
          typeTimer = 0;
          if (!disposed) finishTypingCurrent();
        }, 120);
        return;
      }

      const isAscii = ch.charCodeAt(0) < 128;
      let delay = isAscii ? 26 + Math.floor(Math.random() * 18) : 44 + Math.floor(Math.random() * 24);
      if (PAUSE_PUNCT_RE.test(ch)) delay += 115;
      typeTimer = setTimeout(stepTypeNext, delay);
    };

    const startTypingQuote = (quoteObj, { immediate = false } = {}) => {
      clearTypeTimers();
      currentQuote = quoteObj;
      const full = formatFullQuote(currentQuote);
      typedChars = Array.from(full);
      typedIndex = 0;
      holdRemainingMs = HERO_HOLD_MS;

      if (quoteSizerEl) quoteSizerEl.textContent = full;
      if (authorEl) authorEl.textContent = `— ${currentQuote.author}`;
      if (quoteEl) quoteEl.removeAttribute('data-clearing');

      if (immediate || isMotionReduced) {
        finishTypingCurrent();
        return;
      }

      if (quoteTextEl) quoteTextEl.textContent = '';
      setAuthorVisible(false);
      setCaretTyping(false);
      phase = 'preblink';

      if (!canAnimateNow()) return;
      typeTimer = setTimeout(() => {
        typeTimer = 0;
        if (canAnimateNow()) stepTypeNext();
      }, HERO_PRE_BLINK_MS);
    };

    const rotateToNextQuote = () => {
      clearTypeTimers();
      phase = 'clearing';
      setAuthorVisible(false);
      if (quoteEl) quoteEl.setAttribute('data-clearing', '1');
      clearTimer = setTimeout(() => {
        clearTimer = 0;
        if (disposed) return;
        startTypingQuote(pickNextQuote());
      }, HERO_CLEAR_MS);
    };

    const setPaused = (nextPaused) => {
      const val = Boolean(nextPaused);
      if (val === heroPaused) return;
      heroPaused = val;
      if (val) {
        if (phase === 'holding' && holdStartedAt > 0) {
          holdRemainingMs = Math.max(1000, holdRemainingMs - (Date.now() - holdStartedAt));
          holdStartedAt = 0;
        }
        clearTypeTimers();
        return;
      }
      if (!canAnimateNow()) return;
      if (phase === 'holding') scheduleHoldTimer(holdRemainingMs);
      else if (phase === 'typing') stepTypeNext();
      else if (phase === 'preblink') {
        typeTimer = setTimeout(() => {
          typeTimer = 0;
          if (canAnimateNow()) stepTypeNext();
        }, 220);
      } else if (phase === 'clearing') {
        startTypingQuote(pickNextQuote());
      }
    };

    const buildHeroDom = () => {
      const hero = document.createElement('div');
      hero.className = 'hakiaura-home-hero';
      hero.setAttribute('data-hakiaura-own', '1');
      hero.setAttribute('data-stage-active', stageActive ? '1' : '0');
      hero.setAttribute('data-egg-active', eggActive ? '1' : '0');

      const starAnchor = document.createElement('div');
      starAnchor.className = 'hakiaura-home-star-anchor';
      starAnchor.setAttribute('aria-hidden', 'true');

      const main = document.createElement('div');
      main.className = 'hakiaura-home-hero-main';

      // Approved dual-rule eyebrow (─── HAKIAURA ───)
      const eyebrow = document.createElement('span');
      eyebrow.className = 'hakiaura-home-hero-eyebrow';
      const ruleL = document.createElement('span');
      ruleL.className = 'hakiaura-home-eyebrow-rule';
      ruleL.setAttribute('aria-hidden', 'true');
      const eyeText = document.createElement('span');
      eyeText.textContent = 'HAKIAURA';
      const ruleR = document.createElement('span');
      ruleR.className = 'hakiaura-home-eyebrow-rule is-right';
      ruleR.setAttribute('aria-hidden', 'true');
      eyebrow.append(ruleL, eyeText, ruleR);

      const quote = document.createElement('blockquote');
      quote.className = 'hakiaura-home-hero-quote';

      const sizer = document.createElement('span');
      sizer.className = 'hakiaura-home-hero-quote-sizer';
      sizer.setAttribute('aria-hidden', 'true');

      const live = document.createElement('span');
      live.className = 'hakiaura-home-hero-quote-live';

      const textSpan = document.createElement('span');
      textSpan.className = 'hakiaura-home-hero-quote-text';

      const caret = document.createElement('span');
      caret.className = 'hakiaura-home-hero-caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.setAttribute('data-typing', '0');

      live.append(textSpan, caret);
      quote.append(sizer, live);

      const author = document.createElement('span');
      author.className = 'hakiaura-home-hero-author';
      author.setAttribute('data-revealed', '0');

      const starHint = document.createElement('span');
      starHint.className = 'hakiaura-home-star-hint';
      starHint.setAttribute('aria-hidden', 'true');
      starHint.textContent = resolveHint();

      main.append(eyebrow, quote, author, starHint);

      const eggBadge = document.createElement('div');
      eggBadge.className = 'hakiaura-home-hero-egg-badge';
      eggBadge.setAttribute('aria-hidden', 'true');
      eggBadge.textContent = t('home.eggBadge');

      hero.append(starAnchor, main, eggBadge);

      anchorEl = starAnchor;
      quoteEl = quote;
      quoteSizerEl = sizer;
      quoteTextEl = textSpan;
      caretEl = caret;
      authorEl = author;
      starHintEl = starHint;
      eggBadgeEl = eggBadge;
      return hero;
    };

    const clearStageLayoutTags = () => {
      homeRoot.querySelectorAll('[data-hakiaura-home-greeting-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-home-greeting-wrap'));
      homeRoot.querySelectorAll('[data-hakiaura-home-composer-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-home-composer-wrap'));
    };

    const syncStageLayoutTags = (target) => {
      for (let cur = target?.parentElement; cur && cur !== homeRoot; cur = cur.parentElement) {
        if (!cur.classList.contains('hakiaura-home-hero') && cur.getAttribute('data-hakiaura-home-greeting-wrap') !== '1') {
          cur.setAttribute('data-hakiaura-home-greeting-wrap', '1');
        }
      }
      const composer = homeRoot.querySelector('.surface-composer-card, #antigravity\\.agentSidePanelInputBox');
      if (composer) {
        for (let cur = composer.parentElement; cur && cur !== homeRoot; cur = cur.parentElement) {
          if (cur.hasAttribute('data-hakiaura-home-greeting-wrap')) break;
          if (cur.getAttribute('data-hakiaura-home-composer-wrap') !== '1') {
            cur.setAttribute('data-hakiaura-home-composer-wrap', '1');
          }
        }
      }
    };

    const detach = () => {
      clearTypeTimers();
      if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
      clearStageLayoutTags();
      heroEl?.remove();
      greetingEl?.removeAttribute(HERO_ATTR);
      heroEl = null;
      anchorEl = null;
      greetingEl = null;
      quoteEl = null;
      quoteSizerEl = null;
      quoteTextEl = null;
      caretEl = null;
      authorEl = null;
      starHintEl = null;
      eggBadgeEl = null;
    };

    const sync = () => {
      if (disposed) return;
      const target = homeRoot.querySelector('[data-testid="home-greeting"]');
      if (!target || !target.isConnected) {
        detach();
        return;
      }
      if (greetingEl !== target || !heroEl || !heroEl.isConnected || heroEl.parentElement !== target) {
        detach();
        greetingEl = target;
        greetingEl.setAttribute(HERO_ATTR, '1');
        heroEl = buildHeroDom();
        greetingEl.appendChild(heroEl);
        syncStageLayoutTags(target);
        startTypingQuote(currentQuote);
        if (typeof onAnchorMounted === 'function') onAnchorMounted();
      } else {
        syncStageLayoutTags(target);
      }
    };

    const refreshHint = () => {
      if (starHintEl) starHintEl.textContent = resolveHint();
    };

    const refreshLocale = () => {
      refreshHint();
      if (eggBadgeEl) eggBadgeEl.textContent = t('home.eggBadge');
      if (!heroEl) return;
      if (stageActive) {
        currentQuote = pickNextQuote();
        return;
      }
      startTypingQuote(pickNextQuote());
    };

    const setStageActive = (playing, meta) => {
      if (disposed) return;
      if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
      if (playing) {
        Hakiaura.homeStats?.close?.();
        clearTypeTimers();
        stageActive = true;
        eggActive = Boolean(meta?.goldenBoost);
        homeRoot.setAttribute('data-hakiaura-stage-active', '1');
        if (heroEl) {
          heroEl.setAttribute('data-stage-active', '1');
          heroEl.setAttribute('data-egg-active', eggActive ? '1' : '0');
        }
        return;
      }

      const next = pickNextQuote();
      currentQuote = next;
      if (quoteSizerEl) quoteSizerEl.textContent = formatFullQuote(next);
      if (quoteTextEl) quoteTextEl.textContent = '';
      if (authorEl) {
        authorEl.textContent = `— ${next.author}`;
        authorEl.setAttribute('data-revealed', '0');
      }
      revealTimer = setTimeout(() => {
        revealTimer = 0;
        if (disposed) return;
        stageActive = false;
        eggActive = false;
        homeRoot.removeAttribute('data-hakiaura-stage-active');
        if (heroEl) {
          heroEl.setAttribute('data-stage-active', '0');
          heroEl.setAttribute('data-egg-active', '0');
        }
        startTypingQuote(next);
        if (typeof onAnchorMounted === 'function') onAnchorMounted();
      }, 160);
    };

    sync();

    return {
      sync,
      getStarAnchor: () => anchorEl,
      setStageActive,
      setPaused,
      refreshHint,
      refreshLocale,
      getStatus: () => ({
        heroMounted: Boolean(heroEl && heroEl.isConnected),
        quote: currentQuote,
        phase,
        stageActive,
        eggActive,
      }),
      dispose() {
        disposed = true;
        detach();
      },
    };
  };

  // ============================================================
  // Active Home Stage Host Lifecycle & Event Delegation
  // ============================================================
  let mounted = null;

  const INTERACTIVE_UI_SEL =
    'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="listbox"], [role="dialog"], .surface-composer-card, .hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-ps-drawer, .hakiaura-ps-backdrop, .hakiaura-settings-drawer, .hakiaura-settings-backdrop, .hakiaura-dcard, .hakiaura-stats-nav-pill, .hakiaura-stats-empty, .hakiaura-aura-tuner, .hakiaura-ctx-menu';

  const isInteractiveTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest(INTERACTIVE_UI_SEL));
  };

  const isComposerTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('.surface-composer-card, #antigravity\\.agentSidePanelInputBox, [data-lexical-editor="true"]'));
  };

  const disposeActiveStageInstance = (m) => {
    if (!m) return;
    if (m.instance) {
      try { m.instance.dispose?.(); } catch (err) { console.warn('[hakiaura] stage dispose error:', err); }
      m.instance = null;
    }
    m.stageId = '';
    m.stageDesc = null;
    m.stageEl.replaceChildren();
    m.homeRoot.removeAttribute(STAR_HOVER_ATTR);
    m.homeRoot.removeAttribute('data-hakiaura-stage-active');
    m.stageEl.removeAttribute(STAGE_ID_ATTR);
    m.homeRoot.removeAttribute(STAGE_ID_ATTR);
    m.setEmblemHover(false);
  };

  const mountStageInstance = (m, targetId) => {
    const id = targetId || resolveActiveStageId();
    const desc = getStage(id);
    if (!desc || typeof desc.mount !== 'function') return false;

    if (m.stageId === desc.id && m.instance) return true;
    disposeActiveStageInstance(m);

    m.stageId = desc.id;
    m.stageDesc = desc;
    m.stageEl.setAttribute(STAGE_ID_ATTR, desc.id);
    m.homeRoot.setAttribute(STAGE_ID_ATTR, desc.id);
    m.hero.refreshHint();

    const host = {
      homeRoot: m.homeRoot,
      stageEl: m.stageEl,
      getHeroAnchorEl: () => m.hero?.getStarAnchor?.() || null,
      setHeroStageActive: (playing, meta) => m.hero?.setStageActive?.(playing, meta),
      setEmblemHover: (val) => m.setEmblemHover(val),
      isInteractiveTarget,
      isStatsEnabled: () => Boolean(Hakiaura.getPref('homeStatsCard', true)),
      isStatsOpen: () => Boolean(Hakiaura.homeStats?.isOpen?.()),
      closeStats: () => Hakiaura.homeStats?.close?.(),
      toggleStats: () => {
        if (!Hakiaura.getPref('homeStatsCard', true)) return false;
        m.setEmblemHover(false);
        if (Hakiaura.homeStats?.isOpen?.()) Hakiaura.homeStats.close();
        else Hakiaura.homeStats?.open?.();
        return true;
      },
      t,
      utils: sharedUtils,
    };

    try {
      m.instance = desc.mount(host) || null;
    } catch (err) {
      console.warn(`[hakiaura] failed to mount home stage "${desc.id}":`, err);
      m.instance = null;
      return false;
    }

    requestAnimationFrame(() => {
      if (mounted === m && m.instance) {
        m.instance.syncAnchorGeometry?.();
      }
    });
    return Boolean(m.instance);
  };

  const unmountHomeStage = () => {
    if (!mounted) return;
    try {
      const m = mounted;
      const { homeRoot } = m;
      homeRoot.removeEventListener('pointerenter', m.onPointerEnter);
      homeRoot.removeEventListener('pointermove', m.onPointerMove);
      homeRoot.removeEventListener('pointerleave', m.onPointerLeave);
      homeRoot.removeEventListener('pointerdown', m.onPointerDown);
      homeRoot.removeEventListener('click', m.onClick);
      homeRoot.removeEventListener('focusin', m.onFocusIn);
      homeRoot.removeEventListener('focusout', m.onFocusOut);
      homeRoot.removeEventListener('input', m.onInput, true);
      homeRoot.removeEventListener('keydown', m.onKeyDown, true);
      m.ro?.disconnect();
      disposeActiveStageInstance(m);
      m.hero.dispose();
      m.stageEl.remove();
      homeRoot.removeAttribute(STAGE_ATTR);
      homeRoot.removeAttribute(STAGE_ID_ATTR);
      homeRoot.removeAttribute(STAR_HOVER_ATTR);
      homeRoot.removeAttribute('data-hakiaura-stage-active');
    } catch {}
    mounted = null;
  };

  const mountHomeStage = (homeRoot) => {
    const stageEl = document.createElement('div');
    stageEl.className = STAGE_CLASS;
    stageEl.setAttribute('data-hakiaura-own', '1');
    stageEl.setAttribute('aria-hidden', 'true');
    homeRoot.setAttribute(STAGE_ATTR, '1');
    homeRoot.prepend(stageEl);

    let lastEmblemHover = false;
    let downX = 0;
    let downY = 0;
    let downValid = false;
    let downInEmblem = false;
    let lastTypePulseAt = 0;

    const m = {
      homeRoot,
      stageEl,
      stageId: '',
      stageDesc: null,
      instance: null,
      hero: null,
      ro: null,
      setEmblemHover(val) {
        const next = Boolean(val);
        if (next === lastEmblemHover) return;
        lastEmblemHover = next;
        if (next) homeRoot.setAttribute(STAR_HOVER_ATTR, '1');
        else homeRoot.removeAttribute(STAR_HOVER_ATTR);
      },
    };

    m.hero = createHomeHero(
      homeRoot,
      () => {
        requestAnimationFrame(() => m.instance?.syncAnchorGeometry?.());
      },
      () => {
        const hintKey = m.stageDesc?.hintKey;
        return hintKey ? t(hintKey) : t('home.starHint');
      },
    );

    const onPointerEnter = () => {
      m.instance?.syncAnchorGeometry?.();
      m.instance?.onPointerEnter?.();
    };

    const onPointerMove = (ev) => {
      m.instance?.onPointerMove?.(ev);
    };

    const onPointerLeave = () => {
      m.instance?.onPointerLeave?.();
      m.setEmblemHover(false);
    };

    const onPointerDown = (ev) => {
      if (ev.button !== 0 || isInteractiveTarget(ev.target)) {
        downValid = false;
        downInEmblem = false;
        return;
      }
      downX = ev.clientX;
      downY = ev.clientY;
      downValid = true;
      downInEmblem = Boolean(m.instance?.onEmblemHitTest?.(ev.clientX, ev.clientY));
    };

    const onClick = (ev) => {
      if (!downValid) return;
      const wasInEmblem = downInEmblem;
      downValid = false;
      downInEmblem = false;

      if (isInteractiveTarget(ev.target)) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 8) return;

      // Clicking canvas-rendered emblem toggles stats stage
      if (wasInEmblem && m.instance?.onEmblemHitTest?.(ev.clientX, ev.clientY)) {
        if (Hakiaura.getPref('homeStatsCard', true)) {
          m.instance?.triggerPulse?.(1.0);
          m.setEmblemHover(false);
          if (Hakiaura.homeStats?.isOpen?.()) Hakiaura.homeStats.close();
          else Hakiaura.homeStats?.open?.();
        }
        return;
      }

      if (Hakiaura.homeStats?.isOpen?.()) {
        Hakiaura.homeStats.close();
        return;
      }

      m.instance?.onBlankClick?.(ev);
    };

    const onFocusIn = (ev) => {
      if (isComposerTarget(ev.target)) m.instance?.onFocusChange?.(true);
    };

    const onFocusOut = (ev) => {
      if (!isComposerTarget(ev.relatedTarget)) m.instance?.onFocusChange?.(false);
    };

    const onInput = (ev) => {
      if (!isComposerTarget(ev.target)) return;
      const now = performance.now();
      if (now - lastTypePulseAt < TYPE_PULSE_THROTTLE_MS) return;
      lastTypePulseAt = now;
      m.instance?.triggerPulse?.(0.50);
    };

    const onKeyDown = (ev) => {
      if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      if (!isComposerTarget(ev.target)) return;
      m.instance?.triggerPulse?.(1.25);
    };

    homeRoot.addEventListener('pointerenter', onPointerEnter, { passive: true });
    homeRoot.addEventListener('pointermove', onPointerMove, { passive: true });
    homeRoot.addEventListener('pointerleave', onPointerLeave, { passive: true });
    homeRoot.addEventListener('pointerdown', onPointerDown, { passive: true });
    homeRoot.addEventListener('click', onClick);
    homeRoot.addEventListener('focusin', onFocusIn, { passive: true });
    homeRoot.addEventListener('focusout', onFocusOut, { passive: true });
    homeRoot.addEventListener('input', onInput, true);
    homeRoot.addEventListener('keydown', onKeyDown, true);

    if (typeof ResizeObserver === 'function') {
      m.ro = new ResizeObserver(() => {
        m.instance?.layout?.();
      });
      m.ro.observe(homeRoot);
    }

    m.onPointerEnter = onPointerEnter;
    m.onPointerMove = onPointerMove;
    m.onPointerLeave = onPointerLeave;
    m.onPointerDown = onPointerDown;
    m.onClick = onClick;
    m.onFocusIn = onFocusIn;
    m.onFocusOut = onFocusOut;
    m.onInput = onInput;
    m.onKeyDown = onKeyDown;

    mountStageInstance(m, resolveActiveStageId());
    return m;
  };

  const syncHomeStage = () => {
    if (Hakiaura.destroyed) return;
    const homeRoot = document.querySelector('.agy-home');
    if (!homeRoot || !homeRoot.isConnected) {
      unmountHomeStage();
      return;
    }
    if (mounted && (mounted.homeRoot !== homeRoot || !mounted.stageEl.isConnected)) {
      unmountHomeStage();
    }
    if (!mounted) {
      mounted = mountHomeStage(homeRoot);
    } else {
      mounted.hero.sync();
      const desiredId = resolveActiveStageId();
      if (!mounted.instance || mounted.stageId !== desiredId) {
        mountStageInstance(mounted, desiredId);
      } else {
        mounted.instance.syncAnchorGeometry?.();
        mounted.instance.syncModel?.();
      }
    }
  };

  // ============================================================
  // Public Modular Stage Registry API (Hakiaura.homeStages)
  // ============================================================
  const applyStageMode = (modeOrId) => {
    const nextMode = String(modeOrId || '').trim() || AUTO_STAGE_MODE;
    if (nextMode !== AUTO_STAGE_MODE && !stageRegistry.has(nextMode)) return false;
    const prevActiveId = mounted?.stageId || resolveActiveStageId();
    const prevMode = getSelectedStageMode();
    Hakiaura.setPref(STAGE_PREF_KEY, nextMode);
    const nextActiveId = resolveActiveStageId();
    if (prevActiveId !== nextActiveId && Hakiaura.homeStats?.isOpen?.()) {
      Hakiaura.homeStats.close();
    }
    if (mounted && (!mounted.instance || mounted.stageId !== nextActiveId)) {
      mountStageInstance(mounted, nextActiveId);
    }
    if (prevActiveId !== nextActiveId || prevMode !== nextMode) {
      emitStageChange(nextActiveId, prevActiveId);
    }
    return true;
  };

  const homeStagesApi = {
    PREF_KEY: STAGE_PREF_KEY,
    AUTO_MODE: AUTO_STAGE_MODE,
    DEFAULT_ID: DEFAULT_STAGE_ID,
    utils: sharedUtils,

    register(descriptor) {
      if (!descriptor || typeof descriptor.id !== 'string' || !descriptor.id.trim()) {
        console.warn('[hakiaura] homeStages.register requires a non-empty string id');
        return false;
      }
      const id = descriptor.id.trim();
      const normalized = {
        ...descriptor,
        id,
        order: Number.isFinite(descriptor.order) ? descriptor.order : 100,
        capabilities: {
          auraTuner: Boolean(descriptor.capabilities?.auraTuner),
          orbitalCore: Boolean(descriptor.capabilities?.orbitalCore),
          customTuner: Boolean(descriptor.capabilities?.customTuner),
        },
      };
      stageRegistry.set(id, normalized);

      // If home is already mounted and resolved active stage now points to this newly registered id, mount it
      if (mounted && resolveActiveStageId() === id && (!mounted.instance || mounted.stageId !== id)) {
        mountStageInstance(mounted, id);
      }
      return true;
    },

    unregister(id) {
      const key = String(id || '').trim();
      if (!key || !stageRegistry.has(key)) return false;
      stageRegistry.delete(key);
      if (mounted && mounted.stageId === key) {
        const fallback = resolveActiveStageId();
        if (stageRegistry.has(fallback)) mountStageInstance(mounted, fallback);
        else disposeActiveStageInstance(mounted);
      }
      return true;
    },

    list: listStages,
    get: getStage,
    getSelectedMode: getSelectedStageMode,
    isAutoMode: () => getSelectedStageMode() === AUTO_STAGE_MODE,
    getThemeDefaultId: resolveThemeDefaultStageId,
    getActiveId: resolveActiveStageId,
    getActive: () => getStage(resolveActiveStageId()),
    getLabel: (desc) => resolveStageText(desc, 'labelKey', 'label'),
    getDescription: (desc) => resolveStageText(desc, 'descKey', 'description'),

    setMode: applyStageMode,
    setActive: applyStageMode,

    onChange(cb) {
      if (typeof cb !== 'function') return () => {};
      stageChangeListeners.add(cb);
      return () => stageChangeListeners.delete(cb);
    },
  };

  Hakiaura.homeStages = homeStagesApi;

  // ============================================================
  // Event Subscriptions, Bridge & Diagnostics
  // ============================================================
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    mounted?.instance?.onMotionPrefChange?.();
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const onSleepChange = (sleeping) => {
    if (!mounted) return;
    mounted.instance?.setHidden?.(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping || document.hidden);
  };

  const onVisibilityChange = () => {
    if (!mounted) return;
    const sleeping = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    mounted.instance?.setHidden?.(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping);
  };

  // Bridge for 62-home-stats.js Orbital Stage synchronization (stage-agnostic)
  Hakiaura.homeStageBridge = {
    setStatsStage: (open, coreGeom) => mounted?.instance?.setStatsStage?.(open, coreGeom),
    setPlumeTelemetry: (angles4, boosts4, cols12) => mounted?.instance?.setPlumeTelemetry?.(angles4, boosts4, cols12),
    getLiveStarCss: () => mounted?.instance?.getLiveStarCss?.() || null,
    getLivePointerCss: () => mounted?.instance?.getLivePointerCss?.() || null,
    triggerPulse: (strength = 0.9) => mounted?.instance?.triggerPulse?.(strength),
    getActiveStageId: () => mounted?.stageId || resolveActiveStageId(),
    supportsOrbitalCore: () => Boolean(mounted?.stageDesc?.capabilities?.orbitalCore),
    supportsAuraTuner: () => Boolean(mounted?.stageDesc?.capabilities?.auraTuner),
    supportsCustomTuner: () => Boolean(mounted?.stageDesc?.capabilities?.customTuner),
    openCustomTuner: () => Boolean(mounted?.instance?.openTuner?.()),
    closeCustomTuner: () => { mounted?.instance?.closeTuner?.(); },
    isCustomTunerOpen: () => Boolean(mounted?.instance?.isTunerOpen?.()),
  };

  globalThis.__hakiauraHomeStage = {
    isMounted: () => Boolean(mounted && mounted.instance),
    listStages: () => listStages().map((d) => ({ id: d.id, label: homeStagesApi.getLabel(d), capabilities: d.capabilities })),
    getSelectedMode: getSelectedStageMode,
    getActiveStageId: () => mounted?.stageId || resolveActiveStageId(),
    setStage: (id) => homeStagesApi.setMode(id),
    triggerPulse: (strength = 0.9) => mounted?.instance?.triggerPulse?.(strength),
    triggerHakimi: (mode, assetId) => (mounted?.instance?.triggerSpecial ? mounted.instance.triggerSpecial(mode, assetId) : false),
    getState: () =>
      mounted
        ? {
            mounted: Boolean(mounted.instance),
            selectedMode: getSelectedStageMode(),
            activeStageId: mounted.stageId,
            registeredStages: listStages().map((d) => d.id),
            ...(mounted.instance?.getStatus?.() || {}),
            hero: mounted.hero.getStatus(),
          }
        : {
            mounted: false,
            selectedMode: getSelectedStageMode(),
            activeStageId: resolveActiveStageId(),
            registeredStages: listStages().map((d) => d.id),
            quotePoolSize: getHomeQuotePoolSize(),
          },
    smokeTestOffscreen: (stageId) => {
      const target = stageId ? getStage(stageId) : (mounted?.stageDesc || homeStagesApi.getActive());
      if (target && typeof target.smokeTestOffscreen === 'function') {
        return target.smokeTestOffscreen();
      }
      return { ok: false, reason: 'no_stage_smoke_test', stageId: target?.id || null };
    },
  };

  const unsubscribeTheme = Hakiaura.onThemeChange(() => {
    const nextActiveId = resolveActiveStageId();
    if (mounted) {
      if (mounted.stageId !== nextActiveId) {
        const prevId = mounted.stageId;
        if (Hakiaura.homeStats?.isOpen?.()) Hakiaura.homeStats.close();
        mountStageInstance(mounted, nextActiveId);
        emitStageChange(nextActiveId, prevId);
        return;
      }
      mounted.instance?.refreshTheme?.();
    } else if (getSelectedStageMode() === AUTO_STAGE_MODE) {
      emitStageChange(nextActiveId, nextActiveId);
    }
  });
  const unsubscribeDotGrid = Hakiaura.onPrefChange('dotGrid', (val) => {
    mounted?.instance?.setDotGridEnabled?.(Boolean(val));
  });
  const unsubscribeStagePref = Hakiaura.onPrefChange(STAGE_PREF_KEY, () => {
    const nextActiveId = resolveActiveStageId();
    if (mounted && mounted.stageId !== nextActiveId) {
      const prevId = mounted.stageId;
      if (Hakiaura.homeStats?.isOpen?.()) Hakiaura.homeStats.close();
      mountStageInstance(mounted, nextActiveId);
      emitStageChange(nextActiveId, prevId);
    }
  });
  const unsubscribeLocale = I18n?.onLocaleChange?.(() => {
    mounted?.hero?.refreshLocale?.();
    mounted?.instance?.refreshLocale?.();
  }) || null;
  const unsubscribeSleep = Hakiaura.onSleepChange(onSleepChange);

  document.addEventListener('visibilitychange', onVisibilityChange);
  Hakiaura.subscribeSync(syncHomeStage);
  Hakiaura.registerCleanup(() => {
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    unsubscribeTheme();
    unsubscribeDotGrid();
    unsubscribeStagePref();
    unsubscribeLocale?.();
    unsubscribeSleep();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unmountHomeStage();
    stageRegistry.clear();
    stageChangeListeners.clear();
    delete Hakiaura.homeStageBridge;
    delete Hakiaura.homeStages;
    delete globalThis.__hakiauraHomeStage;
  });
})();
