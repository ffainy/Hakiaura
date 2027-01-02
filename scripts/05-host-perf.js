(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const OFFSCREEN_ATTR = 'data-hakiaura-offscreen';
  const DECODED_ATTR = 'data-hakiaura-async-img';
  const REINDEX_PREF = 'perfTailwindReindex';
  const FREEZE_PREF = 'perfOffscreenFreeze';
  const MOTION_FPS_PREF = 'perfMotionFps';
  const VALID_MOTION_FPS = new Set([0, 15, 24, 30, 45, 60]);
  const FRAME_REQUEST_LEAD_MS = 4;

  // ── 1. Tailwind `&:is(:where(.group...) *)` / `peer ... ~ *` Re-indexing ──
  // Rewrites Blink-unindexable `&:is(:where(.group...) ... *)` and
  // `&:is(:where(.peer...) ... ~ *)` rules into `:where(...) &` / `~ &`
  // while preserving specificity (0 for :where) and cascade order.
  const processedSheets = new WeakSet();

  const rewriteGroupIsSelector = (selectorText) => {
    if (!selectorText || !selectorText.includes(':is(:where(')) return null;
    if (!selectorText.includes(' *)') && !selectorText.includes(' ~ *)')) return null;
    // Only touch simple single-selector nested rules without top-level commas
    if (selectorText.includes(',')) return null;
    const prefix = '&:is(';
    if (!selectorText.startsWith(prefix) || !selectorText.endsWith(')')) return null;

    // Verify balanced parens inside &:is(...)
    let depth = 0;
    for (let i = prefix.length - 1; i < selectorText.length; i += 1) {
      const ch = selectorText[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0 && i !== selectorText.length - 1) return null;
      }
    }
    if (depth !== 0) return null;

    const inner = selectorText.slice(prefix.length, -1).trim();
    if (!inner.startsWith(':where(.group') && !inner.startsWith(':where(.peer')) return null;

    if (inner.endsWith(' ~ *')) {
      const head = inner.slice(0, -4).trim();
      if (!head) return null;
      return `${head} ~ &`;
    }
    if (inner.endsWith(' *')) {
      const head = inner.slice(0, -2).trim();
      if (!head) return null;
      return `${head} &`;
    }
    return null;
  };

  const walkRuleList = (rules) => {
    if (!rules || !rules.length) return 0;
    let rewritten = 0;
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (!rule) continue;
      if (typeof rule.selectorText === 'string') {
        const next = rewriteGroupIsSelector(rule.selectorText.trim());
        if (next) {
          try {
            rule.selectorText = next;
            rewritten += 1;
          } catch {}
        }
      }
      if (rule.cssRules && rule.cssRules.length > 0) {
        rewritten += walkRuleList(rule.cssRules);
      }
    }
    return rewritten;
  };

  const reindexHostStylesheets = () => {
    if (Hakiaura.destroyed || !Hakiaura.getPref(REINDEX_PREF, true)) return;
    const sheets = document.styleSheets;
    if (!sheets) return;
    for (let i = 0; i < sheets.length; i += 1) {
      const sheet = sheets[i];
      if (!sheet || processedSheets.has(sheet)) continue;
      const ownerId = sheet.ownerNode?.id || '';
      if (ownerId.startsWith('hakiaura-')) {
        processedSheets.add(sheet);
        continue;
      }
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        processedSheets.add(sheet);
        continue;
      }
      processedSheets.add(sheet);
      if (rules && rules.length > 0) {
        walkRuleList(rules);
      }
    }
  };

  // ── 2. Offscreen Historical Turn Animation Freeze ─────────────────────────
  const TURN_SEL = '[data-testid="agent-response"], [data-testid="user-message"]';
  const ACTIVE_MARKER_SEL = '[data-testid="input-cancel-button"], [data-testid="thinking-collapsible-trigger"] .shimmer-active';
  const observedTurns = new Map();
  let offscreenEnabled = Hakiaura.getPref(FREEZE_PREF, true);
  let lastTurns = [];
  let lastActiveTurns = new Set();
  let lastTurnsValid = false;

  const isActiveTurn = (el) => Boolean(el.querySelector?.(ACTIVE_MARKER_SEL));

  const collectActiveTurns = () => {
    const active = new Set();
    const markers = document.querySelectorAll(ACTIVE_MARKER_SEL);
    for (let i = 0; i < markers.length; i += 1) {
      const turn = markers[i].closest?.(TURN_SEL);
      if (turn) active.add(turn);
    }
    return active;
  };

  const unobserveAllTurns = () => {
    for (const [el, unsub] of observedTurns.entries()) {
      try { unsub(); } catch {}
      if (el.isConnected) el.removeAttribute(OFFSCREEN_ATTR);
    }
    observedTurns.clear();
    lastTurns = [];
    lastActiveTurns = new Set();
    lastTurnsValid = false;
  };

  const sameTurns = (a, b) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  };

  const sameSet = (a, b) => {
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  };

  const syncOffscreenTurns = () => {
    if (Hakiaura.destroyed) return;
    if (!offscreenEnabled) {
      if (observedTurns.size > 0 || lastTurnsValid) unobserveAllTurns();
      return;
    }

    const turns = Array.from(document.querySelectorAll(TURN_SEL));
    const activeTurns = collectActiveTurns();
    // Skip the reconcile pass only when both the turn list and the active-turn
    // set (which can toggle on non-tail turns in multi-pane layouts) are unchanged.
    if (lastTurnsValid && sameTurns(lastTurns, turns) && sameSet(lastActiveTurns, activeTurns)) return;
    const liveSet = new Set(turns);
    const exemptStart = Math.max(0, turns.length - 2);
    const exemptSet = new Set(turns.slice(exemptStart));

    for (const [el, unsub] of observedTurns.entries()) {
      if (!liveSet.has(el) || !el.isConnected) {
        try { unsub(); } catch {}
        observedTurns.delete(el);
      }
    }

    for (let i = 0; i < turns.length; i += 1) {
      const turn = turns[i];
      if (Hakiaura.isOwnNode(turn)) continue;
      if (exemptSet.has(turn) || activeTurns.has(turn)) {
        if (turn.hasAttribute(OFFSCREEN_ATTR)) turn.removeAttribute(OFFSCREEN_ATTR);
        if (observedTurns.has(turn)) {
          try { observedTurns.get(turn)(); } catch {}
          observedTurns.delete(turn);
        }
        continue;
      }
      if (!observedTurns.has(turn)) {
        const unsub = Hakiaura.observeIntersection(
          turn,
          (entry) => {
            if (!offscreenEnabled || Hakiaura.destroyed) return;
            if (entry.isIntersecting || isActiveTurn(turn)) {
              if (turn.hasAttribute(OFFSCREEN_ATTR)) turn.removeAttribute(OFFSCREEN_ATTR);
            } else if (turn.getAttribute(OFFSCREEN_ATTR) !== '1') {
              turn.setAttribute(OFFSCREEN_ATTR, '1');
            }
          },
          { rootMargin: '240px 0px', threshold: 0 },
        );
        observedTurns.set(turn, unsub);
      }
    }
    lastTurns = turns;
    lastActiveTurns = activeTurns;
    lastTurnsValid = true;
  };

  // ── 3. Async Decoding for Static Host Conversation Images ─────────────────
  const syncHostImages = () => {
    if (Hakiaura.destroyed) return;
    const imgs = document.querySelectorAll(
      `[data-testid="agent-response"] img:not([${DECODED_ATTR}]), [data-testid="user-message"] img:not([${DECODED_ATTR}])`,
    );
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      if (Hakiaura.isOwnNode(img)) continue;
      img.setAttribute(DECODED_ATTR, '1');
      const src = String(img.getAttribute('src') || '');
      if (/\.gif(?:[?#]|$)/i.test(src) || /^data:image\/gif/i.test(src)) continue;
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if ((w > 0 && w < 48) && (h > 0 && h < 48)) continue;
      if (img.decoding !== 'async') img.decoding = 'async';
    }
  };

  // ── 4. Shared Motion Clock & WAAPI Infinite Status Animation Throttler ────
  const normalizeMotionFps = (raw) => {
    const n = Number(raw);
    return VALID_MOTION_FPS.has(n) ? n : 0;
  };

  // Verified whitelist of infinite status / ambient animations only.
  // Never whitelist short UI transitions (modals, popups, dropdowns, caret blinks, one-shot reactions).
  const THROTTLED_ANIM_NAMES = new Set([
    // Host animations
    'agentStateDot',
    'agentStateCaret',
    'shimmer-text-mask',
    'shimmer-text-content',
    'spin',
    'pulse',
    'bounce',
    'ping',
    // Hakiaura infinite animations
    'hakiauraConvAuraBreathe',
    'hakiauraAvatarRingPulse',
    'hakiauraThinkingBarPulse',
    'hakiauraThinkingSpinnerGlow',
    'hakiauraOrchSheen',
    'hakiauraStopOrbitSpin',
    'hakiauraPhSpin',
    'hakiauraMicWaveA',
    'hakiauraMicWaveB',
    'hakiauraMicWaveC',
    'hakiauraMicRecDot',
    'hakiauraMicRingBreathe',
    'hakiauraOrbitSpin',
    'hakiauraStatsSpin',
    'hakiauraPsOrbitSpin',
    'hakiauraPsNucleusBreath',
    'hakiauraPsSheen',
    'hakiauraMascotPxBreathe',
    'hakiauraMascotPxSway',
    'hakiauraMascotPxDoze',
    'hakiauraMascotPxType',
    'hakiauraMascotPxBounce',
    'hakiauraMascotPxCheer',
    'hakiauraMascotPxSquish',
    'hakiauraMascotPxShake',
    'hakiauraMascotPxNom',
    'hakiauraMascotPxDangle',
    'hakiauraMascotClonePxLoaf',
    'hakiauraMascotPxOrbitStar',
    'hakiauraBcSpin',
    'hakiauraBcStarBreath',
  ]);

  let motionFps = normalizeMotionFps(Hakiaura.getPref(MOTION_FPS_PREF, 0));
  const managedAnims = new Map();
  let sleepTimer = 0;
  let rafId = 0;
  let lastTickAt = 0;
  let nextHandleId = 1;
  const nativeHandles = new Map();
  const throttledCallbacks = new Map();
  const motionListeners = new Set();

  const isOffscreenFrozen = (anim) => {
    const target = anim?.effect?.target;
    return Boolean(
      target &&
      typeof target.closest === 'function' &&
      target.closest(`[${OFFSCREEN_ATTR}="1"]`),
    );
  };

  const isEligibleAnimation = (anim) => {
    if (!anim || typeof anim.pause !== 'function' || typeof anim.play !== 'function') return false;
    if (anim.playState !== 'running') return false;
    if (!THROTTLED_ANIM_NAMES.has(anim.animationName)) return false;
    const timing = anim.effect?.getComputedTiming?.() || anim.effect?.getTiming?.();
    if (timing?.iterations !== Infinity) return false;
    if (anim.effect?.target?.isConnected === false || isOffscreenFrozen(anim)) return false;
    return true;
  };

  const isPausedClock = () =>
    Boolean(Hakiaura.destroyed || document.hidden || Hakiaura.isWindowSleeping?.());

  let clockWasPaused = isPausedClock();

  const stopClock = () => {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = 0;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const releaseAnimation = (anim, shouldPlay = true) => {
    if (!anim) return;
    managedAnims.delete(anim);
    if (shouldPlay) {
      const target = anim.effect?.target;
      if (target?.isConnected !== false && !isOffscreenFrozen(anim)) {
        try { anim.play(); } catch {}
      }
    }
  };

  const releaseAllAnimations = (shouldPlay = true) => {
    const anims = Array.from(managedAnims.keys());
    for (let i = 0; i < anims.length; i += 1) {
      releaseAnimation(anims[i], shouldPlay);
    }
  };

  const reanchorManagedAnimations = (now) => {
    for (const [anim, entry] of managedAnims.entries()) {
      const cur = Number(anim.currentTime);
      if (Number.isFinite(cur)) entry.baseTime = cur;
      entry.baseNow = now;
    }
  };

  const scheduleNextTick = () => {
    if (
      isPausedClock() ||
      motionFps <= 0 ||
      (managedAnims.size === 0 && throttledCallbacks.size === 0)
    ) {
      stopClock();
      return;
    }
    if (sleepTimer || rafId) return;
    const intervalMs = 1000 / motionFps;
    const now = performance.now();
    const elapsed = lastTickAt > 0 ? Math.max(0, now - lastTickAt) : intervalMs;
    const remaining = intervalMs - elapsed;
    if (remaining > FRAME_REQUEST_LEAD_MS) {
      sleepTimer = setTimeout(() => {
        sleepTimer = 0;
        if (
          !isPausedClock() &&
          motionFps > 0 &&
          (managedAnims.size > 0 || throttledCallbacks.size > 0)
        ) {
          rafId = requestAnimationFrame(onClockTick);
        }
      }, Math.max(1, Math.floor(remaining - FRAME_REQUEST_LEAD_MS)));
    } else {
      rafId = requestAnimationFrame(onClockTick);
    }
  };

  function onClockTick(now) {
    rafId = 0;
    if (isPausedClock() || motionFps <= 0) return;
    lastTickAt = now;

    // Phase A: batch read & prune disconnected/frozen/finished/ineligible animations
    const toRelease = [];
    const toWrite = [];
    for (const [anim, entry] of managedAnims.entries()) {
      const target = anim.effect?.target;
      const playState = anim.playState;
      if (
        target?.isConnected === false ||
        isOffscreenFrozen(anim) ||
        playState === 'finished' ||
        playState === 'idle'
      ) {
        toRelease.push(anim);
        continue;
      }
      if (playState === 'running') {
        if (!isEligibleAnimation(anim)) {
          toRelease.push(anim);
          continue;
        }
        try {
          anim.pause();
        } catch {
          toRelease.push(anim);
          continue;
        }
        const cur = Number(anim.currentTime);
        if (Number.isFinite(cur)) entry.baseTime = cur;
        entry.baseNow = now;
      }
      const nextTime = entry.baseTime + Math.max(0, now - entry.baseNow) * entry.playbackRate;
      toWrite.push({ anim, nextTime });
    }
    for (let i = 0; i < toRelease.length; i += 1) {
      releaseAnimation(toRelease[i], false);
    }

    // Phase B: batch write stepped animation times
    for (let i = 0; i < toWrite.length; i += 1) {
      const { anim, nextTime } = toWrite[i];
      try {
        anim.currentTime = nextTime;
      } catch {
        releaseAnimation(anim, false);
      }
    }

    // Phase C: invoke subscribed throttled frame callbacks
    if (throttledCallbacks.size > 0) {
      const cbs = Array.from(throttledCallbacks.values());
      throttledCallbacks.clear();
      for (let i = 0; i < cbs.length; i += 1) {
        try {
          cbs[i](now);
        } catch (err) {
          console.warn('[hakiaura] motion frame callback error:', err);
        }
      }
    }

    scheduleNextTick();
  }

  const adoptAnimation = (anim, now) => {
    if (motionFps <= 0 || managedAnims.has(anim) || !isEligibleAnimation(anim)) return;
    const rawTime = Number(anim.currentTime);
    const baseTime = Number.isFinite(rawTime) ? rawTime : 0;
    const rawRate = Number(anim.playbackRate);
    const playbackRate = Number.isFinite(rawRate) && rawRate !== 0 ? rawRate : 1;
    try {
      anim.pause();
    } catch {
      return;
    }
    managedAnims.set(anim, { baseTime, baseNow: now, playbackRate });
    scheduleNextTick();
  };

  const scanAnimations = () => {
    if (motionFps <= 0 || Hakiaura.destroyed) return;
    let anims;
    try {
      anims = document.getAnimations?.();
    } catch {
      return;
    }
    if (!Array.isArray(anims) || anims.length === 0) return;
    const now = performance.now();
    for (let i = 0; i < anims.length; i += 1) {
      adoptAnimation(anims[i], now);
    }
  };

  const onAnimationStart = (ev) => {
    if (motionFps <= 0 || Hakiaura.destroyed || !ev) return;
    if (!THROTTLED_ANIM_NAMES.has(ev.animationName)) return;
    let anims;
    try {
      anims = ev.target?.getAnimations?.();
    } catch {
      return;
    }
    if (!Array.isArray(anims) || anims.length === 0) return;
    const now = performance.now();
    for (let i = 0; i < anims.length; i += 1) {
      adoptAnimation(anims[i], now);
    }
  };

  const requestFrame = (cb) => {
    if (typeof cb !== 'function' || Hakiaura.destroyed) return 0;
    const handle = nextHandleId++;
    if (motionFps <= 0) {
      const nativeId = requestAnimationFrame((ts) => {
        nativeHandles.delete(handle);
        if (Hakiaura.destroyed) return;
        try {
          cb(ts);
        } catch (err) {
          console.warn('[hakiaura] motion frame callback error:', err);
        }
      });
      nativeHandles.set(handle, nativeId);
    } else {
      throttledCallbacks.set(handle, cb);
      scheduleNextTick();
    }
    return handle;
  };

  const cancelFrame = (handle) => {
    if (!handle) return;
    if (nativeHandles.has(handle)) {
      cancelAnimationFrame(nativeHandles.get(handle));
      nativeHandles.delete(handle);
      return;
    }
    throttledCallbacks.delete(handle);
    if (managedAnims.size === 0 && throttledCallbacks.size === 0) {
      stopClock();
    }
  };

  const applyMotionFps = (rawFps) => {
    const next = normalizeMotionFps(rawFps);
    if (next === motionFps) return;
    const prev = motionFps;
    motionFps = next;
    if (next === 0) {
      stopClock();
      releaseAllAnimations(true);
      const pending = Array.from(throttledCallbacks.entries());
      throttledCallbacks.clear();
      for (let i = 0; i < pending.length; i += 1) {
        const [handle, cb] = pending[i];
        const nativeId = requestAnimationFrame((ts) => {
          nativeHandles.delete(handle);
          if (Hakiaura.destroyed) return;
          try {
            cb(ts);
          } catch (err) {
            console.warn('[hakiaura] motion frame callback error:', err);
          }
        });
        nativeHandles.set(handle, nativeId);
      }
    } else {
      stopClock();
      if (prev > 0) reanchorManagedAnimations(performance.now());
      lastTickAt = 0;
      scanAnimations();
      scheduleNextTick();
    }
    for (const cb of Array.from(motionListeners)) {
      try {
        cb(motionFps);
      } catch (err) {
        console.warn('[hakiaura] motion listener error:', err);
      }
    }
  };

  const onVisibilityOrSleep = () => {
    const paused = isPausedClock();
    if (paused) {
      clockWasPaused = true;
      stopClock();
      return;
    }
    if (!clockWasPaused && (sleepTimer || rafId)) return;
    clockWasPaused = false;
    if (motionFps <= 0) return;
    reanchorManagedAnimations(performance.now());
    lastTickAt = 0;
    scanAnimations();
    scheduleNextTick();
  };

  Hakiaura.motion = {
    VALID_FPS: Object.freeze([0, 60, 45, 30, 24, 15]),
    getFps: () => motionFps,
    setFps: (fps) => Hakiaura.setPref(MOTION_FPS_PREF, normalizeMotionFps(fps)),
    getFrameIntervalMs: () => (motionFps > 0 ? 1000 / motionFps : 0),
    onChange: (cb) => {
      if (typeof cb !== 'function') return () => {};
      motionListeners.add(cb);
      return () => {
        motionListeners.delete(cb);
      };
    },
    requestFrame,
    cancelFrame,
    scan: scanAnimations,
    getManagedCount: () => managedAnims.size,
    isWhitelistedName: (name) => THROTTLED_ANIM_NAMES.has(name),
  };

  const unsubFreezePref = Hakiaura.onPrefChange(FREEZE_PREF, (val) => {
    offscreenEnabled = Boolean(val);
    syncOffscreenTurns();
  });

  const unsubReindexPref = Hakiaura.onPrefChange(REINDEX_PREF, (val) => {
    if (val) reindexHostStylesheets();
  });

  const unsubMotionPref = Hakiaura.onPrefChange(MOTION_FPS_PREF, applyMotionFps);

  const unsubSleep =
    typeof Hakiaura.onSleepChange === 'function'
      ? Hakiaura.onSleepChange(onVisibilityOrSleep)
      : () => {};

  document.addEventListener('visibilitychange', onVisibilityOrSleep);
  document.addEventListener('animationstart', onAnimationStart, true);

  Hakiaura.subscribeSync(() => {
    reindexHostStylesheets();
    syncOffscreenTurns();
    syncHostImages();
    if (motionFps > 0) scanAnimations();
  });

  if (motionFps > 0) {
    try { scanAnimations(); } catch {}
  }

  Hakiaura.registerCleanup(() => {
    unsubFreezePref();
    unsubReindexPref();
    unsubMotionPref();
    unsubSleep();
    document.removeEventListener('visibilitychange', onVisibilityOrSleep);
    document.removeEventListener('animationstart', onAnimationStart, true);
    for (const nativeId of nativeHandles.values()) {
      cancelAnimationFrame(nativeId);
    }
    nativeHandles.clear();
    throttledCallbacks.clear();
    motionListeners.clear();
    stopClock();
    releaseAllAnimations(true);
    delete Hakiaura.motion;
    unobserveAllTurns();
    document.querySelectorAll(`[${OFFSCREEN_ATTR}]`).forEach((el) => el.removeAttribute(OFFSCREEN_ATTR));
    document.querySelectorAll(`[${DECODED_ATTR}]`).forEach((el) => el.removeAttribute(DECODED_ATTR));
  });
})();
