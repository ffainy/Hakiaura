/*
 * State machine derived from dsh-claude-style / eosglyph/agy-claude-studio (MIT License)
 * Pluggable composer top-right mascot widget for Hakiaura:
 * - Supports both spritesheet skins (whalegirl, crab) and reactive-image skins (hakimi, hakimi-pixel)
 * - Right-click context menu to switch & persist active mascot skin
 * - Randomized multi-variant animations, lightweight particle FX, and multi-click reactions
 */
(() => {
  const AgyTweaks = globalThis.__agyUiTweaks;
  const Skins = globalThis.__agyUiTweaksMascotSkins;
  if (!AgyTweaks || !Skins || !Skins.skins) return;

  const SKIN_STORAGE_KEY = 'agy-ui-tweaks:mascot-skin';
  const MIN_SHOW_MS = 1000;
  const SLEEP_AFTER_MS = 60000;
  const EXTRA_MIN_MS = 20000;
  const EXTRA_SPAN_MS = 20000;
  const REACTION_PRIORITY = 10;

  const MOMENTS = {
    error: { state: 'error', animation: 'error', priority: 8, holdMs: 4800 },
    attention: { state: 'attention', animation: 'happy', priority: 5, holdMs: 4500 },
  };

  const GEMINI_COLORS = ['#6cb4ff', '#ff7b89', '#ffd466', '#67e0a3'];
  const CODE_TOKENS = ['const', '=>', '{}', '01', 'async', 'return', '<✦/>', 'fn()', 'await', '&&'];
  const THOUGHT_TOKENS = ['if ?', 'O(n)', 'λ', '=>', 'ast', 'diff'];

  const readStoredSkin = () => {
    try {
      const saved = localStorage.getItem(SKIN_STORAGE_KEY);
      if (saved && Skins.skins[saved]) return saved;
    } catch {}
    return null;
  };

  const writeStoredSkin = (name) => {
    try {
      localStorage.setItem(SKIN_STORAGE_KEY, name);
    } catch {}
  };

  const resolveInitialSkinName = () => {
    const stored = readStoredSkin();
    if (stored) return stored;
    if (Skins.active && Skins.skins[Skins.active]) return Skins.active;
    if (Skins.skins.hakimi) return 'hakimi';
    if (Skins.skins.whalegirl) return 'whalegirl';
    return Object.keys(Skins.skins)[0] || 'crab';
  };

  let activeName = resolveInitialSkinName();
  let skin = Skins.skins[activeName] || Skins.skins.whalegirl || Skins.skins.crab;
  if (!skin) return;

  const getSkinScale = () => (Number.isFinite(skin.scale) ? skin.scale : 2);
  const getSkinGutter = () => (Number.isFinite(skin.gutter) ? skin.gutter : 0);
  const getSkinMode = () => skin.mode || 'duotone';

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
    // Reactive-image variant & FX state
    variant: null,
    lastVariantByKey: Object.create(null),
    lastClickIdx: -1,
    variantTimer: null,
    fxTimer: null,
    fxKind: null,
    reactionClearTimer: null,
    bubbleTimer: null,
  });

  const state = {
    root: null,
    sprite: null,
    strip: null,
    img: null,
    fxLayer: null,
    bubble: null,
    menu: null,
    anchor: null,
    wasRunning: false,
    stage: freshStage(Date.now()),
  };

  const cellSize = (sheet, gutter = getSkinGutter()) => [sheet.box[2] + gutter * 2, sheet.box[3] + gutter * 2];
  const frameOffset = (sheet, frame, gutter = getSkinGutter()) => {
    const scale = getSkinScale();
    const [cw, ch] = cellSize(sheet, gutter);
    const cols = sheet.columns || 8;
    return `translate(${-((frame % cols) * cw + gutter) * scale}px, ${-(Math.floor(frame / cols) * ch + gutter) * scale}px)`;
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
      return {
        key: stage.reaction.key,
        mode: stage.reaction.mode,
        priority: REACTION_PRIORITY,
        payload: stage.reaction.payload || null,
      };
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

  /* ============================================================================
     Lightweight FX Particle Engine (for reactive-image skins like Hakimi)
     ============================================================================ */
  const stopFx = () => {
    if (state.stage.fxTimer) {
      clearInterval(state.stage.fxTimer);
      state.stage.fxTimer = null;
    }
    state.stage.fxKind = null;
    if (state.fxLayer) state.fxLayer.replaceChildren();
  };

  const spawnParticle = ({ text, cls, color, startX, startY, dx, dy, duration = 1200, scaleFrom = 0.72, scaleTo = 1.04, rot = 0 }) => {
    const layer = state.fxLayer;
    if (!layer || !layer.isConnected || document.hidden || motionReduced()) return;
    if (layer.childElementCount >= 10) return;
    const el = document.createElement('span');
    el.className = `agy-mascot-fx-p ${cls || ''}`;
    el.textContent = text;
    if (color) el.style.color = color;
    el.style.left = `calc(50% + ${Math.round(startX)}px)`;
    el.style.top = `${Math.round(startY)}px`;
    layer.appendChild(el);
    try {
      const anim = el.animate(
        [
          { opacity: 0, transform: `translate(-50%, 0) scale(${scaleFrom}) rotate(0deg)` },
          { opacity: 1, offset: 0.2, transform: `translate(calc(-50% + ${dx * 0.25}px), ${dy * 0.25}px) scale(${scaleTo}) rotate(${rot * 0.35}deg)` },
          { opacity: 0.92, offset: 0.72, transform: `translate(calc(-50% + ${dx * 0.8}px), ${dy * 0.8}px) scale(${scaleTo}) rotate(${rot * 0.8}deg)` },
          { opacity: 0, transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(${scaleTo * 0.86}) rotate(${rot}deg)` },
        ],
        { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
      );
      anim.onfinish = () => el.remove();
      anim.oncancel = () => el.remove();
    } catch {
      setTimeout(() => el.remove(), duration);
    }
  };

  const runFxTick = (fxKind) => {
    if (!fxKind || document.hidden || motionReduced()) return;
    const rand = (min, max) => min + Math.random() * (max - min);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

    switch (fxKind) {
      case 'music':
        spawnParticle({ text: pick(['♪', '♫', '♩']), cls: 'is-star', color: pick(['#7cc5ff', '#72d19e', '#ebc975']), startX: rand(-30, 30), startY: rand(12, 30), dx: rand(-14, 14), dy: -34, duration: 1450, rot: rand(-16, 16) });
        break;
      case 'stars-soft':
        spawnParticle({ text: pick(['✦', '✧', '·']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-42, 42), startY: rand(16, 40), dx: rand(-10, 10), dy: -30, duration: 1550, scaleFrom: 0.55, scaleTo: 0.95 });
        break;
      case 'zzz':
        spawnParticle({ text: pick(['Z', 'z', 'z']), cls: 'is-star', color: '#9cd2ff', startX: rand(16, 30), startY: 20, dx: 16, dy: -30, duration: 1750, scaleFrom: 0.65, scaleTo: 1.08 });
        break;
      case 'gemini-stars':
        for (let i = 0; i < 2; i += 1) {
          spawnParticle({ text: pick(['✦', '✧']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-40, 40), startY: rand(12, 34), dx: rand(-18, 18), dy: rand(-40, -24), duration: 1120, rot: rand(-36, 36) });
        }
        break;
      case 'code-thought':
        spawnParticle({ text: pick(THOUGHT_TOKENS), cls: 'is-code', startX: rand(-34, 34), startY: rand(12, 26), dx: rand(-12, 12), dy: -34, duration: 1320 });
        break;
      case 'question':
        spawnParticle({ text: pick(['?', '？', '·?']), cls: 'is-star', color: pick(['#8fd0ff', '#ffd466']), startX: rand(-24, 32), startY: rand(12, 24), dx: rand(-10, 12), dy: -28, duration: 1180, rot: rand(-12, 12) });
        break;
      case 'code-rain':
        spawnParticle({ text: pick(CODE_TOKENS), cls: 'is-code', startX: rand(-42, 42), startY: rand(14, 32), dx: rand(-14, 14), dy: -42, duration: 1020 });
        break;
      case 'token-stream':
        spawnParticle({ text: pick(['✦', '▪', '_', '1', '0', '✧']), cls: 'is-star', color: pick(['#72d19e', '#7cc5ff', '#ebc975']), startX: rand(-38, 38), startY: rand(18, 36), dx: rand(-20, 20), dy: -40, duration: 900, scaleFrom: 0.6, scaleTo: 1.0 });
        break;
      case 'spark-rush':
        spawnParticle({ text: pick(['⚡', '✦', '»']), cls: 'is-star', color: pick(['#ffd466', '#72d19e', '#7cc5ff']), startX: rand(-40, 40), startY: rand(16, 36), dx: rand(-22, 22), dy: -34, duration: 760, rot: rand(-22, 22) });
        break;
      case 'confetti':
        for (let i = 0; i < 2; i += 1) {
          spawnParticle({ text: pick(['✦', '★', '✧', '♦']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-32, 32), startY: rand(16, 32), dx: rand(-38, 38), dy: rand(-44, -22), duration: 1080, rot: rand(-80, 80) });
        }
        break;
      case 'hearts':
        spawnParticle({ text: pick(['♥', '♡']), cls: 'is-star', color: pick(['#ff8fab', '#ffb3c6', '#ff6b9d']), startX: rand(-32, 32), startY: rand(14, 30), dx: rand(-16, 16), dy: -36, duration: 1200 });
        break;
      case 'rice':
        spawnParticle({ text: pick(['🍚', '✦']), cls: 'is-star', color: '#ffd466', startX: rand(-30, 30), startY: rand(14, 28), dx: rand(-18, 18), dy: -34, duration: 1180 });
        break;
      case 'done-badge':
        spawnParticle({ text: pick(['✨ DONE!', '✦ OK!', '✓']), cls: 'is-badge', color: '#87efc0', startX: rand(-18, 18), startY: 16, dx: rand(-8, 8), dy: -30, duration: 1250 });
        break;
      case 'shock':
        spawnParticle({ text: pick(['⚡', '💧', '!']), cls: 'is-star', color: pick(['#ffd466', '#7cc5ff', '#ff7b89']), startX: rand(-36, 36), startY: rand(10, 26), dx: rand(-18, 18), dy: -28, duration: 820, rot: rand(-18, 18) });
        break;
      case 'err-tags':
        spawnParticle({ text: pick(['ERR!', '500', 'NaN', '!?']), cls: 'is-err', startX: rand(-32, 32), startY: rand(12, 26), dx: rand(-14, 14), dy: -30, duration: 1020 });
        break;
      case 'rain-cloud':
        spawnParticle({ text: pick(['☁', '💧', '·']), cls: 'is-star', color: '#9ab6cc', startX: rand(-24, 24), startY: 10, dx: rand(-6, 6), dy: 18, duration: 1120 });
        break;
      case 'bang':
        spawnParticle({ text: '❗', cls: 'is-star', color: '#ffd466', startX: rand(-18, 18), startY: 14, dx: rand(-12, 12), dy: -32, duration: 800 });
        break;
      case 'tickle-burst':
        for (let i = 0; i < 3; i += 1) {
          spawnParticle({ text: pick(['♥', '✦', '★', '♪']), cls: 'is-star', color: pick(['#ff8fab', ...GEMINI_COLORS]), startX: rand(-38, 38), startY: rand(12, 34), dx: rand(-44, 44), dy: rand(-46, -20), duration: 900, rot: rand(-70, 70) });
        }
        break;
      default:
        break;
    }
  };

  const startFx = (fxKind) => {
    stopFx();
    if (!fxKind || !state.fxLayer || motionReduced() || document.hidden) {
      state.stage.fxKind = fxKind || null;
      return;
    }
    state.stage.fxKind = fxKind;
    if (fxKind === 'orbit') {
      const ring = document.createElement('span');
      ring.className = 'agy-mascot-fx-orbit';
      const dot = document.createElement('span');
      dot.className = 'agy-mascot-fx-orbit-dot';
      ring.appendChild(dot);
      state.fxLayer.appendChild(ring);
      state.stage.fxTimer = setInterval(() => runFxTick('stars-soft'), 1050);
      return;
    }
    runFxTick(fxKind);
    let pace = 760;
    if (fxKind === 'code-rain' || fxKind === 'token-stream' || fxKind === 'spark-rush' || fxKind === 'tickle-burst') {
      pace = 400;
    } else if (fxKind === 'music' || fxKind === 'stars-soft' || fxKind === 'zzz') {
      pace = 1100;
    }
    state.stage.fxTimer = setInterval(() => runFxTick(fxKind), pace);
  };

  const showBubble = (text, holdMs = 1900) => {
    const bubble = state.bubble;
    if (!bubble) return;
    if (state.stage.bubbleTimer) {
      clearTimeout(state.stage.bubbleTimer);
      state.stage.bubbleTimer = null;
    }
    if (!text) {
      bubble.classList.remove('is-show');
      return;
    }
    bubble.textContent = text;
    bubble.classList.add('is-show');
    state.stage.bubbleTimer = setTimeout(() => {
      state.stage.bubbleTimer = null;
      bubble.classList.remove('is-show');
    }, holdMs);
  };

  const pickVariantForState = (key, avoidSame = true) => {
    const list = skin.variants?.[key] || skin.variants?.idle || [];
    if (list.length === 0) return { id: key, pose: key, anim: 'breathe', fx: null };
    if (list.length === 1) return list[0];
    const lastId = state.stage.lastVariantByKey[key];
    // For idle, favor calm breathing slightly (~45%) so it stays tasteful while coding
    if (key === 'idle' && !avoidSame && Math.random() < 0.45) {
      const calm = list.find((v) => v.id === 'breathe');
      if (calm) return calm;
    }
    let candidate = list[Math.floor(Math.random() * list.length)];
    if (avoidSame && candidate.id === lastId) {
      const idx = list.indexOf(candidate);
      candidate = list[(idx + 1) % list.length];
    }
    state.stage.lastVariantByKey[key] = candidate.id;
    return candidate;
  };

  const scheduleVariantRoll = (key) => {
    if (state.stage.variantTimer) {
      clearTimeout(state.stage.variantTimer);
      state.stage.variantTimer = null;
    }
    if (skin.type !== 'reactive-image' || state.stage.reaction) return;
    const list = skin.variants?.[key];
    if (!Array.isArray(list) || list.length <= 1) return;
    const delay = key === 'idle'
      ? 15000 + Math.random() * 11000
      : 6500 + Math.random() * 4500;
    state.stage.variantTimer = setTimeout(() => {
      state.stage.variantTimer = null;
      if (AgyTweaks.destroyed || document.hidden || !state.stage.current) return;
      if (state.stage.reaction || state.stage.current.key !== key) return;
      applyReactiveVariant(key, pickVariantForState(key, true));
      scheduleVariantRoll(key);
    }, delay);
  };

  const applyReactiveVariant = (key, variant) => {
    state.stage.variant = variant;
    if (state.img) {
      const pose = variant?.pose || key;
      const src = skin.states?.[pose] || skin.states?.idle || '';
      if (src && state.img.src !== src) state.img.src = src;
      state.img.dataset.anim = motionReduced() ? 'none' : (variant?.anim || 'breathe');
    }
    if (state.root) {
      state.root.setAttribute('data-variant', variant?.id || key);
    }
    startFx(variant?.fx || null);
  };

  /* ============================================================================
     Spritesheet & Reactive-Image Playback
     ============================================================================ */
  const playAnimation = (key, mode, payload = null) => {
    if (state.stage.animation) {
      state.stage.animation.cancel();
      state.stage.animation = null;
    }

    if (skin.type === 'reactive-image') {
      const variant = payload || pickVariantForState(key, true);
      applyReactiveVariant(key, variant);
      if (payload?.text) {
        showBubble(payload.text, payload.holdMs || 1900);
      }
      scheduleVariantRoll(key);
      return;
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

    const gutter = getSkinGutter();
    if (motionReduced() && !state.stage.reaction) {
      strip.style.transform = frameOffset(sheet, sheet.still, gutter);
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
        transform: frameOffset(sheet, f, gutter),
        easing: 'steps(1)',
      });
      if (hasDurs) elapsed += sheet.durs[f];
    }
    keyframes.push({
      offset: 1,
      transform: frameOffset(sheet, mode === 'loop' ? 0 : sheet.frames - 1, gutter),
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
      const gutter = getSkinGutter();
      const [cw, ch] = cellSize(sheet, gutter);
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
    playAnimation(next.key, next.mode, next.payload || null);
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
      (k) => {
        if (skin.type === 'reactive-image') {
          if (k === 'waking') return 900;
          return state.stage.reaction?.payload?.holdMs || 1900;
        }
        return sheetDurationMs(skin.sheets?.[k]);
      },
    );
    if (at !== Infinity) {
      state.stage.timer = setTimeout(() => {
        state.stage.timer = null;
        stepMascot();
      }, Math.max(0, at - now));
    }
  }

  /* ============================================================================
     Right-Click Skin Switcher Context Menu
     ============================================================================ */
  const closeSkinMenu = () => {
    if (state.menu) {
      state.menu.remove();
      state.menu = null;
    }
  };

  const listSwitchableSkins = () => {
    const entries = Object.entries(Skins.skins)
      .filter(([, cfg]) => Boolean(cfg && (cfg.label || Number.isFinite(cfg.order))))
      .sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99));
    return entries;
  };

  const switchSkin = (nextName) => {
    if (!nextName || !Skins.skins[nextName] || nextName === activeName) return;
    closeSkinMenu();
    const prevRunning = state.wasRunning;
    const prevLevel = state.stage?.level || { state: 'idle', animation: 'idle', priority: 1 };
    const anchor = state.anchor;

    unmountMascot();
    activeName = nextName;
    skin = Skins.skins[activeName];
    Skins.active = activeName;
    writeStoredSkin(activeName);

    state.wasRunning = prevRunning;
    state.stage.level = prevLevel;

    if (anchor && anchor.isConnected) {
      const built = buildNode();
      state.root = built.root;
      state.sprite = built.sprite;
      state.strip = built.strip;
      state.img = built.img;
      state.fxLayer = built.fxLayer;
      state.bubble = built.bubble;
      anchor.setAttribute('data-agy-mascot-anchor', 'composer');
      anchor.appendChild(state.root);
      state.anchor = anchor;
      stepMascot();
      if (skin.type === 'reactive-image') {
        showBubble(`已切换为 ${skin.label || activeName}`, 1600);
      }
    } else {
      syncMascot();
    }
  };

  const openSkinMenu = (clientX, clientY) => {
    closeSkinMenu();
    const entries = listSwitchableSkins();
    if (entries.length === 0) return;

    const menu = document.createElement('div');
    menu.className = 'agy-mascot-menu';
    menu.setAttribute('role', 'menu');

    const title = document.createElement('div');
    title.className = 'agy-mascot-menu-title';
    title.textContent = '切换小宠物形象';
    menu.appendChild(title);

    for (const [id, cfg] of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `agy-mascot-menu-item${id === activeName ? ' is-active' : ''}`;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', String(id === activeName));

      const left = document.createElement('span');
      left.className = 'agy-mascot-menu-label';
      left.textContent = `${cfg.icon ? `${cfg.icon} ` : ''}${cfg.label || id}`;

      const check = document.createElement('span');
      check.className = 'agy-mascot-menu-check';
      check.textContent = id === activeName ? '✓' : '';

      btn.appendChild(left);
      btn.appendChild(check);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        switchSkin(id);
      });
      menu.appendChild(btn);
    }

    if (skin.type === 'reactive-image') {
      const sep = document.createElement('div');
      sep.className = 'agy-mascot-menu-sep';
      menu.appendChild(sep);

      const rollBtn = document.createElement('button');
      rollBtn.type = 'button';
      rollBtn.className = 'agy-mascot-menu-item';
      rollBtn.innerHTML = '<span class="agy-mascot-menu-label">🎲 随机换个花样动作</span>';
      rollBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeSkinMenu();
        const curKey = state.stage.current?.key || 'idle';
        const nextVar = pickVariantForState(curKey, true);
        applyReactiveVariant(curKey, nextVar);
        showBubble(nextVar.name, 1400);
        scheduleVariantRoll(curKey);
      });
      menu.appendChild(rollBtn);
    }

    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const x = Math.max(8, Math.min(clientX, window.innerWidth - rect.width - 10));
    const y = Math.max(8, Math.min(clientY - rect.height - 8 < 8 ? clientY : clientY - rect.height - 6, window.innerHeight - rect.height - 10));
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(y)}px`;
    state.menu = menu;
  };

  /* ============================================================================
     Triggering Reactive Click / Tickle / Drag Interactions
     ============================================================================ */
  const triggerReactiveClick = (isTickle) => {
    if (state.stage.reactionClearTimer) {
      clearTimeout(state.stage.reactionClearTimer);
      state.stage.reactionClearTimer = null;
    }
    let reactionPayload = null;
    if (isTickle && skin.reactions?.tickle) {
      reactionPayload = skin.reactions.tickle;
    } else {
      const list = skin.reactions?.click || [];
      if (list.length > 0) {
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && idx === state.stage.lastClickIdx) {
          idx = (idx + 1) % list.length;
        }
        state.stage.lastClickIdx = idx;
        reactionPayload = list[idx];
      }
    }
    if (!reactionPayload) return;
    const holdMs = reactionPayload.holdMs || 1900;
    state.stage.reaction = {
      key: `react-${reactionPayload.id || 'click'}`,
      mode: 'once',
      fresh: true,
      payload: reactionPayload,
    };
    stepMascot();
    state.stage.reactionClearTimer = setTimeout(() => {
      state.stage.reactionClearTimer = null;
      if (state.stage.reaction?.payload === reactionPayload) {
        state.stage.reaction = null;
        stepMascot();
      }
    }, holdMs);
  };

  const buildNode = () => {
    const scale = getSkinScale();
    const root = document.createElement('span');
    root.className = 'agy-mascot';
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-skin', activeName);
    root.setAttribute('data-skin-mode', getSkinMode());
    if (skin.pixelated) root.setAttribute('data-pixelated', '1');

    const boxW = (skin.width || 52) * scale;
    const boxH = (skin.height || 36) * scale;
    const hitBox = skin.hitBox || { left: 48, top: 40, width: 48, height: 32 };
    root.style.setProperty('--agy-mascot-scale', String(scale));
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
    let fxLayer = null;
    let bubble = null;

    if (skin.type === 'reactive-image' || skin.type === 'image') {
      if (skin.type === 'reactive-image') {
        fxLayer = document.createElement('span');
        fxLayer.className = 'agy-mascot-fx';
        root.appendChild(fxLayer);

        bubble = document.createElement('span');
        bubble.className = 'agy-mascot-bubble';
        root.appendChild(bubble);
      }
      img = document.createElement('img');
      img.className = `agy-mascot-img${skin.pixelated ? ' is-pixelated' : ''}`;
      img.alt = '';
      img.draggable = false;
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
    hit.title = `${skin.label || activeName}（左键戳一戳 · 右键切换形象）`;

    hit.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      state.stage.press = null;
      openSkinMenu(ev.clientX, ev.clientY);
    });

    hit.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      closeSkinMenu();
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
      if (state.stage.reactionClearTimer) {
        clearTimeout(state.stage.reactionClearTimer);
        state.stage.reactionClearTimer = null;
      }
      if (skin.type === 'reactive-image') {
        const dragVar = pickVariantForState('drag', false);
        state.stage.reaction = { key: 'drag', mode: 'loop', fresh: true, payload: dragVar };
      } else {
        state.stage.reaction = { key: 'drag', mode: 'loop', fresh: true };
      }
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
      if (state.stage.clicks.length > 0 && now - state.stage.clicks[state.stage.clicks.length - 1] > 480) {
        state.stage.clicks = [];
      }
      state.stage.clicks.push(now);
      if (state.stage.clicks.length >= 4) {
        state.stage.clicks = [];
        if (skin.type === 'reactive-image') {
          triggerReactiveClick(true);
        } else {
          state.stage.reaction = { key: 'tickle', mode: 'once', fresh: true };
          stepMascot();
        }
        return;
      }
      if (skin.type === 'reactive-image') {
        triggerReactiveClick(false);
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

    return { root, sprite, strip, img, fxLayer, bubble };
  };

  const unmountMascot = () => {
    closeSkinMenu();
    if (state.stage.timer) clearTimeout(state.stage.timer);
    if (state.stage.variantTimer) clearTimeout(state.stage.variantTimer);
    if (state.stage.reactionClearTimer) clearTimeout(state.stage.reactionClearTimer);
    if (state.stage.bubbleTimer) clearTimeout(state.stage.bubbleTimer);
    stopFx();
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
    state.fxLayer = null;
    state.bubble = null;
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
      state.fxLayer = built.fxLayer;
      state.bubble = built.bubble;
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
        closeSkinMenu();
        state.stage.press = null;
        if (anim?.playState === 'running') anim.pause?.();
        if (state.stage.fxTimer) {
          clearInterval(state.stage.fxTimer);
          state.stage.fxTimer = null;
        }
        if (state.fxLayer) state.fxLayer.replaceChildren();
      } else {
        if (anim?.playState === 'paused') anim.play?.();
        if (skin.type === 'reactive-image' && state.stage.fxKind) {
          startFx(state.stage.fxKind);
        }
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

  const onGlobalPointerDown = (ev) => {
    if (state.menu && !state.menu.contains(ev.target)) closeSkinMenu();
    onUserActivity();
  };

  const onGlobalKeyDown = (ev) => {
    if (ev.key === 'Escape' && state.menu) closeSkinMenu();
    onUserActivity();
  };

  document.addEventListener('pointerdown', onGlobalPointerDown, { passive: true });
  document.addEventListener('keydown', onGlobalKeyDown, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', closeSkinMenu);
  AgyTweaks.subscribeSync(syncMascot);
  AgyTweaks.registerCleanup(() => {
    document.removeEventListener('pointerdown', onGlobalPointerDown);
    document.removeEventListener('keydown', onGlobalKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', closeSkinMenu);
    document.querySelectorAll('[data-agy-mascot-tucked]').forEach((el) => el.removeAttribute('data-agy-mascot-tucked'));
    unmountMascot();
  });
})();
