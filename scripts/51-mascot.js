/*
 * State machine derived from dsh-claude-style / eosglyph/agy-claude-studio (MIT License)
 * Pluggable composer top-right mascot widget for agy-ui-tweaks.
 */
(() => {
  const AgyTweaks = globalThis.__agyUiTweaks;
  const Skins = globalThis.__agyUiTweaksMascotSkins;
  if (!AgyTweaks || !Skins) return;

  const activeName = Skins.active || 'crab';
  const skin = Skins.skins?.[activeName] || Skins.skins?.crab;
  if (!skin) return;

  const skinScale = Number.isFinite(skin.scale) ? skin.scale : 2;
  const skinGutter = Number.isFinite(skin.gutter) ? skin.gutter : 0;
  const skinMode = skin.mode || 'duotone';

  const MIN_SHOW_MS = 1000;
  const SLEEP_AFTER_MS = 60000;
  const EXTRA_MIN_MS = 20000;
  const EXTRA_SPAN_MS = 20000;
  const REACTION_PRIORITY = 10;

  const MOMENTS = {
    error: { state: 'error', animation: 'error', priority: 8, holdMs: 4800 },
    attention: { state: 'attention', animation: 'happy', priority: 5, holdMs: 4500 },
  };

  const motionReduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const freshStage = (now) => ({
    level: { state: 'idle', animation: 'idle', priority: 1 },
    moment: null,
    queued: null,
    reaction: null,
    extra: null,
    waking: false,
    asleep: false,
    quietSince: now,
    nextExtraAt: 0,
    current: null,
    animation: null,
    timer: null,
    clicks: [],
    press: null,
  });

  const state = {
    root: null,
    sprite: null,
    strip: null,
    img: null,
    anchor: null,
    wasRunning: false,
    stage: freshStage(Date.now()),
  };

  const cellSize = (sheet, gutter = skinGutter) => [sheet.box[2] + gutter * 2, sheet.box[3] + gutter * 2];
  const frameOffset = (sheet, frame, gutter = skinGutter) => {
    const [cw, ch] = cellSize(sheet, gutter);
    const cols = sheet.columns || 8;
    return `translate(${-((frame % cols) * cw + gutter) * skinScale}px, ${-(Math.floor(frame / cols) * ch + gutter) * skinScale}px)`;
  };

  const sheetDurationMs = (sheet) => {
    if (!sheet) return (skin.frameMs || 80) * 12;
    if (Array.isArray(sheet.durs) && sheet.durs.length === sheet.frames) {
      let total = 0;
      for (let i = 0; i < sheet.durs.length; i += 1) total += sheet.durs[i];
      if (total > 0) return total;
    }
    return Math.max(1, sheet.frames || 1) * (skin.frameMs || 80);
  };

  const pickCelebrationAnimation = () => {
    const list = Array.isArray(skin.celebrations)
      ? skin.celebrations.filter((k) => Boolean(skin.sheets?.[k]))
      : [];
    if (list.length > 0) return list[Math.floor(Math.random() * list.length)];
    return 'happy';
  };

  const startMoment = (stage, name, now) => {
    const next = MOMENTS[name];
    const animKey = name === 'attention' ? pickCelebrationAnimation() : next.animation;
    stage.moment = { state: next.state, animation: animKey, priority: next.priority, until: now + next.holdMs };
  };

  const takeMoment = (stage, name, now) => {
    if (!MOMENTS[name]) return false;
    if (stage.moment !== null && now < stage.moment.until && stage.moment.priority > MOMENTS[name].priority) {
      stage.queued = name;
      return false;
    }
    startMoment(stage, name, now);
    return true;
  };

  const decideStage = (stage, now, level, extrasAllowed) => {
    if (stage.moment !== null && now >= stage.moment.until) {
      stage.moment = null;
      if (stage.queued !== null) startMoment(stage, stage.queued, now);
      stage.queued = null;
    }
    if (stage.reaction !== null) {
      return { key: stage.reaction.key, mode: stage.reaction.mode, priority: REACTION_PRIORITY };
    }
    const held = stage.moment;
    const pick = held !== null && held.priority >= level.priority ? held : level;
    if (pick.state !== 'idle') {
      stage.asleep = false;
      stage.waking = false;
      stage.extra = null;
      stage.nextExtraAt = 0;
      stage.quietSince = now;
      return { key: pick.animation, mode: 'loop', priority: pick.priority };
    }
    if (!stage.asleep && now - stage.quietSince >= SLEEP_AFTER_MS) {
      stage.asleep = true;
      stage.extra = null;
    }
    if (stage.asleep) return { key: 'sleeping', mode: 'loop', priority: 1 };
    if (stage.waking) return { key: 'waking', mode: 'once', priority: 1 };
    const extras = skin.extras || [];
    if (stage.extra === null && extrasAllowed && extras.length > 0) {
      if (stage.nextExtraAt === 0) {
        stage.nextExtraAt = now + EXTRA_MIN_MS + Math.random() * EXTRA_SPAN_MS;
      } else if (now >= stage.nextExtraAt) {
        stage.extra = extras[Math.floor(Math.random() * extras.length)];
      }
    }
    if (stage.extra !== null) return { key: stage.extra, mode: 'once', priority: 1 };
    return { key: 'idle', mode: 'loop', priority: 1 };
  };

  const finishStage = (stage, key, now) => {
    if (stage.reaction !== null && stage.reaction.key === key && !stage.reaction.fresh) stage.reaction = null;
    if (stage.extra === key) {
      stage.extra = null;
      stage.nextExtraAt = now + EXTRA_MIN_MS + Math.random() * EXTRA_SPAN_MS;
    }
    if (key === 'waking') stage.waking = false;
  };

  const switchSettles = (stage, next, now) => {
    const current = stage.current;
    return (
      current === null ||
      current.mode !== 'loop' ||
      current.priority === REACTION_PRIORITY ||
      next.priority > current.priority ||
      now - current.start >= MIN_SHOW_MS
    );
  };

  const nextDecisionAt = (stage, now, waitSettle, playMs) => {
    let at = Infinity;
    if (stage.moment !== null) at = Math.min(at, stage.moment.until);
    if (waitSettle && stage.current !== null) at = Math.min(at, stage.current.start + MIN_SHOW_MS);
    if (stage.current !== null && stage.current.mode === 'once' && stage.current.done !== true) {
      at = Math.min(at, stage.current.start + playMs(stage.current.key));
    }
    if (!stage.asleep && stage.level?.state === 'idle') {
      at = Math.min(at, stage.quietSince + SLEEP_AFTER_MS);
    }
    if (stage.extra === null && stage.nextExtraAt > now) at = Math.min(at, stage.nextExtraAt);
    return at;
  };

  const playAnimation = (key, mode) => {
    if (state.stage.animation) {
      state.stage.animation.cancel();
      state.stage.animation = null;
    }
    if (skin.type === 'image') {
      if (state.img) {
        const src = skin.states?.[key] || skin.states?.idle || '';
        if (src && state.img.src !== src) state.img.src = src;
      }
      return;
    }

    const sheet = skin.sheets?.[key];
    const strip = state.strip;
    if (!sheet || !strip) return;

    if (motionReduced() && !state.stage.reaction) {
      strip.style.transform = frameOffset(sheet, sheet.still, skinGutter);
      return;
    }
    strip.style.transform = '';
    const keyframes = [];
    const hasDurs = Array.isArray(sheet.durs) && sheet.durs.length === sheet.frames;
    const duration = sheetDurationMs(sheet);
    let elapsed = 0;
    for (let f = 0; f < sheet.frames; f += 1) {
      const offset = hasDurs ? elapsed / duration : f / sheet.frames;
      keyframes.push({
        offset: Math.min(0.999999, Math.max(0, offset)),
        transform: frameOffset(sheet, f, skinGutter),
        easing: 'steps(1)',
      });
      if (hasDurs) elapsed += sheet.durs[f];
    }
    keyframes.push({
      offset: 1,
      transform: frameOffset(sheet, mode === 'loop' ? 0 : sheet.frames - 1, skinGutter),
    });
    const anim = strip.animate(keyframes, {
      duration,
      iterations: mode === 'loop' ? Infinity : 1,
      fill: 'forwards',
    });
    if (document.hidden && mode === 'loop' && typeof anim.pause === 'function') {
      try { anim.pause(); } catch {}
    }
    state.stage.animation = anim;
    if (mode === 'once') {
      anim.finished.then(
        () => {
          if (state.stage.animation !== anim || !state.stage.current || state.stage.current.key !== key || state.stage.current.done) return;
          state.stage.current.done = true;
          finishStage(state.stage, key, Date.now());
          stepMascot();
        },
        () => {},
      );
    }
  };

  const showSheet = (next, now) => {
    if (!state.root) return;
    state.stage.current = { key: next.key, mode: next.mode, priority: next.priority, start: now };
    if (state.stage.reaction && state.stage.reaction.key === next.key) {
      state.stage.reaction.fresh = false;
    }
    if (skin.type === 'spritesheet') {
      const sheet = skin.sheets?.[next.key] || skin.sheets?.idle;
      const urlEntry = skin.urls?.[next.key] || skin.urls?.idle;
      if (!sheet || !urlEntry) return;
      const [cw, ch] = cellSize(sheet, skinGutter);
      const cols = sheet.columns || 8;
      const rows = Math.max(1, Math.ceil(sheet.frames / cols));
      const st = state.root.style;
      if (typeof urlEntry === 'string') {
        st.setProperty('--agy-mascot-sheet', `url("${urlEntry}")`);
        st.removeProperty('--agy-mascot-ink');
      } else {
        st.setProperty('--agy-mascot-sheet', `url("${urlEntry.body}")`);
        st.setProperty('--agy-mascot-ink', `url("${urlEntry.ink}")`);
      }
      st.setProperty('--agy-mascot-x', String(sheet.box[0]));
      st.setProperty('--agy-mascot-y', String(sheet.box[1]));
      st.setProperty('--agy-mascot-w', String(sheet.box[2]));
      st.setProperty('--agy-mascot-h', String(sheet.box[3]));
      st.setProperty('--agy-mascot-cell-w', String(cw));
      st.setProperty('--agy-mascot-columns', String(cols));
      st.setProperty('--agy-mascot-strip-h', String(ch * rows));
    }
    state.root.setAttribute('data-animation', next.key);
    playAnimation(next.key, next.mode);
    if (!state.root.hasAttribute('data-ready')) state.root.setAttribute('data-ready', '');
  };

  function stepMascot() {
    if (AgyTweaks.destroyed || !state.root) return;
    const now = Date.now();
    if (
      skin.type === 'spritesheet' &&
      state.stage.current &&
      state.stage.current.mode === 'once' &&
      !state.stage.current.done
    ) {
      const dur = sheetDurationMs(skin.sheets?.[state.stage.current.key]);
      if (now - state.stage.current.start >= dur) {
        state.stage.current.done = true;
        finishStage(state.stage, state.stage.current.key, now);
      }
    }

    const next = decideStage(state.stage, now, state.stage.level, !motionReduced() && !document.hidden);
    const switching =
      !state.stage.current ||
      next.key !== state.stage.current.key ||
      Boolean(state.stage.reaction?.fresh);
    const settled = switchSettles(state.stage, next, now);
    if (switching && settled) showSheet(next, now);

    if (state.stage.timer) {
      clearTimeout(state.stage.timer);
      state.stage.timer = null;
    }
    const at = nextDecisionAt(
      state.stage,
      now,
      switching && !settled,
      (k) => sheetDurationMs(skin.sheets?.[k]),
    );
    if (at !== Infinity) {
      state.stage.timer = setTimeout(() => {
        state.stage.timer = null;
        stepMascot();
      }, Math.max(0, at - now));
    }
  }

  const buildNode = () => {
    const root = document.createElement('span');
    root.className = 'agy-mascot';
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-skin', activeName);
    root.setAttribute('data-skin-mode', skinMode);

    const boxW = (skin.width || 52) * skinScale;
    const boxH = (skin.height || 36) * skinScale;
    const hitBox = skin.hitBox || { left: 48, top: 40, width: 48, height: 32 };
    root.style.setProperty('--agy-mascot-scale', String(skinScale));
    root.style.setProperty('--agy-mascot-box-w', `${boxW}px`);
    root.style.setProperty('--agy-mascot-box-h', `${boxH}px`);
    root.style.setProperty('--agy-mascot-right', `${skin.right ?? 10}px`);
    root.style.setProperty('--agy-mascot-bottom-offset', `${skin.bottomOffset ?? 0}px`);
    root.style.setProperty('--agy-mascot-hit-left', `${hitBox.left}px`);
    root.style.setProperty('--agy-mascot-hit-top', `${hitBox.top}px`);
    root.style.setProperty('--agy-mascot-hit-w', `${hitBox.width}px`);
    root.style.setProperty('--agy-mascot-hit-h', `${hitBox.height}px`);

    let sprite = null;
    let strip = null;
    let img = null;

    if (skin.type === 'image') {
      img = document.createElement('img');
      img.className = 'agy-mascot-img';
      img.alt = '';
      root.appendChild(img);
    } else {
      sprite = document.createElement('span');
      sprite.className = 'agy-mascot-sprite';
      strip = document.createElement('span');
      strip.className = 'agy-mascot-strip';
      sprite.appendChild(strip);
      root.appendChild(sprite);
    }

    const hit = document.createElement('span');
    hit.className = 'agy-mascot-hit';
    hit.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      state.stage.quietSince = Date.now();
      state.stage.press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lifted: false };
      try { hit.setPointerCapture(ev.pointerId); } catch {}
    });
    hit.addEventListener('pointermove', (ev) => {
      const p = state.stage.press;
      if (!p || ev.pointerId !== p.id) return;
      if (typeof ev.buttons === 'number' && (ev.buttons & 1) === 0) {
        endPress(ev, false);
        return;
      }
      if (p.lifted || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 4) return;
      p.lifted = true;
      state.stage.clicks = [];
      state.stage.reaction = { key: 'drag', mode: 'loop', fresh: true };
      stepMascot();
    });

    const endPress = (ev, allowPoke) => {
      const p = state.stage.press;
      if (!p || ev.pointerId !== p.id) return;
      const lifted = p.lifted;
      state.stage.press = null;
      try { hit.releasePointerCapture?.(ev.pointerId); } catch {}
      if (lifted) {
        state.stage.reaction = null;
        stepMascot();
        return;
      }
      if (!allowPoke) return;
      const now = Date.now();
      if (state.stage.clicks.length > 0 && now - state.stage.clicks[state.stage.clicks.length - 1] > 450) {
        state.stage.clicks = [];
      }
      state.stage.clicks.push(now);
      if (state.stage.clicks.length >= 4) {
        state.stage.clicks = [];
        state.stage.reaction = { key: 'tickle', mode: 'once', fresh: true };
        stepMascot();
        return;
      }
      const box = hit.getBoundingClientRect();
      const key = ev.clientX - box.left < box.width / 2 ? 'poke-left' : 'poke-right';
      state.stage.reaction = { key, mode: 'once', fresh: true };
      stepMascot();
    };

    hit.addEventListener('pointerup', (ev) => endPress(ev, true));
    hit.addEventListener('pointercancel', (ev) => endPress(ev, false));
    hit.addEventListener('lostpointercapture', (ev) => endPress(ev, false));
    hit.addEventListener('click', (ev) => ev.stopPropagation());
    root.appendChild(hit);

    return { root, sprite, strip, img };
  };

  const unmountMascot = () => {
    if (state.stage.timer) clearTimeout(state.stage.timer);
    if (state.stage.animation) state.stage.animation.cancel();
    state.root?.remove();
    if (state.anchor) {
      state.anchor.removeAttribute('data-agy-mascot-anchor');
      state.anchor.style?.removeProperty?.('--agy-mascot-lift');
    }
    state.root = null;
    state.sprite = null;
    state.strip = null;
    state.img = null;
    state.anchor = null;
    state.stage = freshStage(Date.now());
  };

  const detectStatusFromDom = (card) => {
    const cancelBtn = card.querySelector('[data-testid="input-cancel-button"]');
    const sidebarLoading = document.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"] [data-testid="status-loading-spinner"]');
    const isRunning = Boolean(cancelBtn || sidebarLoading);

    let isThinking = false;
    let hasError = false;
    const view = card.closest('[data-testid="conversation-view"]');
    if (view) {
      if (isRunning) {
        isThinking = Boolean(
          view.querySelector('[data-testid="thinking-collapsible-trigger"] .shimmer-active, [data-testid="thinking-collapsible-trigger"] .animate-pulse, [data-testid="status-loading-spinner"]'),
        );
      }
      hasError = Boolean(
        view.querySelector('[data-testid="error-banner"], [data-testid="quota-exhausted-banner"], [role="alert"].text-error'),
      );
    }

    return { isRunning, isThinking, hasError };
  };

  const syncClearance = (card) => {
    const inputBox = card.closest('[data-testid="agent-input-box"]') || document.getElementById('antigravity.agentSidePanelInputBox');
    if (!inputBox) return;
    const hasPopup = Boolean(
      inputBox.querySelector('[role="listbox"], [data-radix-popper-content-wrapper]') ||
      document.querySelector('[data-testid="slash-command-menu"], [data-testid="mention-menu"]'),
    );
    if (hasPopup) {
      if (inputBox.getAttribute('data-agy-mascot-tucked') !== '1') {
        inputBox.setAttribute('data-agy-mascot-tucked', '1');
      }
    } else if (inputBox.hasAttribute('data-agy-mascot-tucked')) {
      inputBox.removeAttribute('data-agy-mascot-tucked');
    }
  };

  const resolvePrimaryComposerCard = () => {
    const cards = Array.from(document.querySelectorAll('.surface-composer-card')).filter((c) => {
      if (!c.isConnected) return false;
      if (c.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]')) {
        return false;
      }
      return true;
    });
    return cards.find((c) => c.closest('[data-testid="conversation-view"]')) || cards[0] || null;
  };

  const syncMascot = () => {
    if (AgyTweaks.destroyed) return;
    const card = resolvePrimaryComposerCard();
    if (!card) {
      unmountMascot();
      return;
    }

    syncClearance(card);

    let needsStep = false;
    if (!state.root) {
      const built = buildNode();
      state.root = built.root;
      state.sprite = built.sprite;
      state.strip = built.strip;
      state.img = built.img;
      needsStep = true;
    }
    if (state.root.parentElement !== card) {
      state.anchor?.removeAttribute('data-agy-mascot-anchor');
      card.setAttribute('data-agy-mascot-anchor', 'composer');
      card.appendChild(state.root);
      state.anchor = card;
      needsStep = true;
    }

    const info = detectStatusFromDom(card);
    const now = Date.now();
    if (state.wasRunning && !info.isRunning) {
      takeMoment(state.stage, info.hasError ? 'error' : 'attention', now);
      needsStep = true;
    }
    state.wasRunning = info.isRunning;

    const nextLevel = info.hasError
      ? { state: 'error', animation: 'error', priority: 8 }
      : info.isThinking
        ? { state: 'thinking', animation: 'thinking', priority: 6 }
        : info.isRunning
          ? { state: 'typing', animation: 'typing', priority: 5 }
          : { state: 'idle', animation: 'idle', priority: 1 };

    if (!state.stage.level || state.stage.level.state !== nextLevel.state) {
      state.stage.level = nextLevel;
      needsStep = true;
    }

    if (needsStep || !state.stage.current) stepMascot();
  };

  const onVisibilityChange = () => {
    const anim = state.stage?.animation;
    try {
      if (document.hidden) {
        state.stage.press = null;
        if (anim?.playState === 'running') anim.pause?.();
      } else {
        if (anim?.playState === 'paused') anim.play?.();
        if (!AgyTweaks.destroyed) AgyTweaks.scheduleSync();
      }
    } catch {}
  };

  let lastActivityAt = 0;
  const onUserActivity = () => {
    const now = Date.now();
    if (now - lastActivityAt < 250) return;
    lastActivityAt = now;
    if (!state.stage) return;
    state.stage.quietSince = now;
    if (!state.stage.asleep) return;
    state.stage.asleep = false;
    state.stage.waking = !motionReduced();
    stepMascot();
  };

  document.addEventListener('pointerdown', onUserActivity, { passive: true });
  document.addEventListener('keydown', onUserActivity, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  AgyTweaks.subscribeSync(syncMascot);
  AgyTweaks.registerCleanup(() => {
    document.removeEventListener('pointerdown', onUserActivity);
    document.removeEventListener('keydown', onUserActivity);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.querySelectorAll('[data-agy-mascot-tucked]').forEach((el) => el.removeAttribute('data-agy-mascot-tucked'));
    unmountMascot();
  });
})();
