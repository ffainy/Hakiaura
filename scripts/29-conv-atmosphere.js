(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_PARTICLES = 'convParticles'; // 'off' | 'light' | 'normal'

  const PARTICLE_CLASS = 'hakiaura-conv-particles';
  const MAX_BACKING_PIXELS = 460800;
  const MAX_DPR = 1.25;
  const TARGET_FRAME_MS = 33; // ~30fps calm drift

  let particleMode = Hakiaura.getPref(PREF_PARTICLES, 'light');

  const motionReduced = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Lightweight Conversation Background Particle Field ────────────────────
  let pCanvas = null;
  let pCtx = null;
  let pHost = null;
  let pRaf = 0;
  let pLastFrame = 0;
  let pWidth = 0;
  let pHeight = 0;
  let pScale = 1;
  let pParticles = [];
  let pUnsubResize = null;
  let pPointerX = -9999;
  let pPointerY = -9999;
  let pThemeColors = { accent: '94, 179, 134', gold: '232, 190, 99', isLight: false };

  const readParticleColors = () => {
    try {
      const cs = getComputedStyle(document.documentElement);
      const accent = (cs.getPropertyValue('--hakiaura-aura-primary-rgb') || cs.getPropertyValue('--hakiaura-accent-bright-rgb') || '94, 179, 134').trim();
      const gold = (cs.getPropertyValue('--hakiaura-gold-rgb') || '232, 190, 99').trim();
      const isLight = document.documentElement.getAttribute('data-hakiaura-scheme') === 'light';
      pThemeColors = { accent, gold, isLight };
    } catch {}
  };

  const particleCountForMode = () => {
    if (particleMode === 'off') return 0;
    return particleMode === 'normal' ? 36 : 22;
  };

  const seedParticles = (count, w, h) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      out.push({
        x: Math.random() * Math.max(1, w),
        y: Math.random() * Math.max(1, h),
        vx: (Math.random() - 0.5) * 0.16,
        vy: -0.08 - Math.random() * 0.18,
        r: 1.2 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
        warm: i % 3 === 0,
        alpha: 0.22 + Math.random() * 0.36,
      });
    }
    return out;
  };

  const releaseParticleBacking = () => {
    if (pRaf) {
      cancelAnimationFrame(pRaf);
      pRaf = 0;
    }
    if (pCanvas && (pCanvas.width !== 0 || pCanvas.height !== 0)) {
      pCanvas.width = 0;
      pCanvas.height = 0;
    }
  };

  const layoutParticles = () => {
    if (!pCanvas || !pHost || !pHost.isConnected) return;
    const rect = pHost.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    let scale = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const rawPixels = w * h * scale * scale;
    if (rawPixels > MAX_BACKING_PIXELS) {
      scale = Math.sqrt(MAX_BACKING_PIXELS / Math.max(1, w * h));
    }
    pWidth = w;
    pHeight = h;
    pScale = scale;
    const bw = Math.max(1, Math.round(w * scale));
    const bh = Math.max(1, Math.round(h * scale));
    if (pCanvas.width !== bw || pCanvas.height !== bh) {
      pCanvas.width = bw;
      pCanvas.height = bh;
    }
    const desired = particleCountForMode();
    if (pParticles.length !== desired) {
      pParticles = seedParticles(desired, w, h);
    }
  };

  const shouldParticlesPause = () => {
    if (Hakiaura.destroyed || particleMode === 'off' || motionReduced()) return true;
    if (Hakiaura.isWindowSleeping() || document.hidden) return true;
    if (document.querySelector('[data-has-browser-hole="true"]')) return true;
    // Pause during active streaming so Markdown layout & scrolling stay silky
    if (Hakiaura.queryHost('cancelButton')) return true;
    return false;
  };

  const tickParticles = (now) => {
    pRaf = 0;
    if (!pCanvas || !pCtx || !pCanvas.isConnected) return;
    if (shouldParticlesPause()) {
      if (document.hidden) releaseParticleBacking();
      return;
    }
    if (pCanvas.width === 0 || pCanvas.height === 0) {
      layoutParticles();
    }
    if (now - pLastFrame >= TARGET_FRAME_MS) {
      pLastFrame = now;
      const ctx = pCtx;
      ctx.setTransform(pScale, 0, 0, pScale, 0, 0);
      ctx.clearRect(0, 0, pWidth, pHeight);

      const alphaMul = pThemeColors.isLight ? 0.55 : 0.72;
      const t = now * 0.0008;

      for (let i = 0; i < pParticles.length; i += 1) {
        const p = pParticles[i];
        p.x += p.vx + Math.sin(t + p.phase) * 0.12;
        p.y += p.vy;

        // Gentle pointer breeze
        const dx = p.x - pPointerX;
        const dy = p.y - pPointerY;
        const distSq = dx * dx + dy * dy;
        if (distSq > 4 && distSq < 11000) {
          const push = (1 - Math.sqrt(distSq) / 105) * 0.25;
          p.x += (dx / Math.sqrt(distSq)) * push;
          p.y += (dy / Math.sqrt(distSq)) * push;
        }

        if (p.y < -12) {
          p.y = pHeight + 10;
          p.x = Math.random() * pWidth;
        }
        if (p.x < -12) p.x = pWidth + 10;
        else if (p.x > pWidth + 12) p.x = -10;

        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.7 + p.phase);
        const a = Math.min(0.6, p.alpha * twinkle * alphaMul);
        const rgb = p.warm ? pThemeColors.gold : pThemeColors.accent;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.fill();
      }
    }
    pRaf = requestAnimationFrame(tickParticles);
  };

  const wakeParticles = () => {
    if (!pCanvas || pRaf || shouldParticlesPause()) return;
    pLastFrame = 0;
    pRaf = requestAnimationFrame(tickParticles);
  };

  const unmountParticles = () => {
    releaseParticleBacking();
    if (pUnsubResize) {
      pUnsubResize();
      pUnsubResize = null;
    }
    if (pCanvas) {
      pCanvas.remove();
      pCanvas = null;
      pCtx = null;
    }
    pHost = null;
  };

  const syncParticles = () => {
    if (Hakiaura.destroyed) return;
    if (particleMode === 'off' || motionReduced()) {
      unmountParticles();
      return;
    }
    const backdrop = document.querySelector('[data-testid="conversation-view"] > .hakiaura-conv-backdrop');
    if (!backdrop || !backdrop.isConnected) {
      unmountParticles();
      return;
    }
    if (pHost !== backdrop || !pCanvas || !pCanvas.isConnected) {
      unmountParticles();
      pHost = backdrop;
      pCanvas = document.createElement('canvas');
      pCanvas.className = PARTICLE_CLASS;
      pCanvas.setAttribute('data-hakiaura-own', '1');
      pCanvas.setAttribute('aria-hidden', 'true');
      pCtx = pCanvas.getContext('2d', { alpha: true });
      backdrop.appendChild(pCanvas);
      readParticleColors();
      layoutParticles();
      pUnsubResize = Hakiaura.observeResize(backdrop, () => {
        if (!Hakiaura.isWindowSleeping()) layoutParticles();
      });
    }
    if (shouldParticlesPause()) {
      if (pRaf) {
        cancelAnimationFrame(pRaf);
        pRaf = 0;
      }
      if (document.hidden) releaseParticleBacking();
    } else {
      wakeParticles();
    }
  };

  let lastPtrAt = 0;
  const onPointerMove = (ev) => {
    if (!pHost || !pCanvas || !pRaf) return;
    const now = performance.now();
    if (now - lastPtrAt < 48) return;
    lastPtrAt = now;
    const rect = pHost.getBoundingClientRect();
    pPointerX = ev.clientX - rect.left;
    pPointerY = ev.clientY - rect.top;
  };

  document.addEventListener('pointermove', onPointerMove, { passive: true });

  const unsubTheme = Hakiaura.onThemeChange(() => {
    readParticleColors();
  });
  const unsubSleep = Hakiaura.onSleepChange((sleeping) => {
    if (sleeping) {
      if (pRaf) {
        cancelAnimationFrame(pRaf);
        pRaf = 0;
      }
      if (document.hidden) releaseParticleBacking();
    } else {
      syncParticles();
    }
  });
  const onVisForParticles = () => {
    if (document.hidden) releaseParticleBacking();
    else syncParticles();
  };
  document.addEventListener('visibilitychange', onVisForParticles);
  const unsubPartPref = Hakiaura.onPrefChange(PREF_PARTICLES, (v) => {
    particleMode = String(v || 'light');
    pParticles = [];
    syncParticles();
  });

  Hakiaura.subscribeSync(() => {
    syncParticles();
  });

  Hakiaura.registerCleanup(() => {
    unsubTheme();
    unsubSleep();
    document.removeEventListener('visibilitychange', onVisForParticles);
    unsubPartPref();
    document.removeEventListener('pointermove', onPointerMove);
    unmountParticles();
  });
})();
