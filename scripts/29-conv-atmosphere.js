/*
 * Hakiaura Conversation Backdrop Stochastic Grain
 * - Replicates the home stage WebGL2 background noise texture on the conversation
 *   page: 1px uniform stochastic jitter + 512x512 sparse film grain speckles +
 *   0.08% warm sky dust micro-specks, synced to the active Hakiaura theme.
 * - Encoded once per theme change into a 512x512 optimal-alpha RGBA tile mapped
 *   1:1 to physical pixels (zero rAF loop, zero resize redraw, ~1 MB GPU cache).
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const STYLE_ID = 'hakiaura-conv-grain-style';
  const TILE_SIZE = 512;
  const BASE_SEED = 20261223;
  const MAX_GRAIN_DPR = 2;

  let activeSig = '';
  let activeBlobUrl = null;
  let activeImageUrl = '';
  let activeDpr = 0;
  let tileGenId = 0;
  let themeRaf = 0;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // Deterministic Murmur3-style 32-bit unsigned integer hash (identical to 60-home-stage.js BG_FS)
  const hashU32 = (n) => {
    let t = n >>> 0;
    t = Math.imul(t ^ (t >>> 16), 0x7feb352d);
    t = Math.imul(t ^ (t >>> 15), 0x846ca68b);
    return (t ^ (t >>> 16)) >>> 0;
  };

  const hashF = (n) => (hashU32(n) >>> 8) / 16777216;

  const hash2D = (x, y, salt) =>
    hashF(((Math.imul(x >>> 0, 374761393) ^ Math.imul(y >>> 0, 668265263)) ^ (salt >>> 0)) >>> 0);

  const parseCssColor01 = (str, fallback) => {
    const s = String(str || '').trim();
    if (!s) return fallback;
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) {
      return [
        clamp01(parseFloat(rgb[1]) / 255),
        clamp01(parseFloat(rgb[2]) / 255),
        clamp01(parseFloat(rgb[3]) / 255),
      ];
    }
    const bare = s.match(/^([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)$/);
    if (bare) {
      return [
        clamp01(parseFloat(bare[1]) / 255),
        clamp01(parseFloat(bare[2]) / 255),
        clamp01(parseFloat(bare[3]) / 255),
      ];
    }
    return fallback;
  };

  const readThemeSpec = () => {
    const root = document.documentElement;
    const isLight = root.getAttribute('data-hakiaura-scheme') === 'light';
    let bgBaseRaw = '';
    let dustRaw = '';
    try {
      const cs = getComputedStyle(root);
      bgBaseRaw = cs.getPropertyValue('--hakiaura-home-star-bg-base').trim();
      dustRaw = cs.getPropertyValue('--hakiaura-home-star-dust').trim();
    } catch {}
    const bgBase = parseCssColor01(
      bgBaseRaw,
      isLight ? [250 / 255, 246 / 255, 239 / 255] : [19 / 255, 26 / 255, 20 / 255],
    );
    const dustCol = parseCssColor01(
      dustRaw,
      isLight ? [0.72, 0.54, 0.34] : [0.94, 0.90, 0.74],
    );
    const sig = `${isLight ? 'L' : 'D'}|${bgBase.map((v) => Math.round(v * 255)).join(',')}|${dustCol.map((v) => Math.round(v * 255)).join(',')}`;
    return { isLight, bgBase, dustCol, sig };
  };

  const getEffectiveDpr = () => Math.min(Math.max(1, window.devicePixelRatio || 1), MAX_GRAIN_DPR);

  const ensureStyleEl = () => {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      el.setAttribute('data-hakiaura-own', '1');
      (document.head || document.documentElement).appendChild(el);
    }
    return el;
  };

  const writeStyle = () => {
    if (Hakiaura.destroyed || !activeImageUrl) return;
    const dpr = getEffectiveDpr();
    activeDpr = dpr;
    const tileCssPx = (TILE_SIZE / dpr).toFixed(2);
    const el = ensureStyleEl();
    el.textContent =
      `:root{--hakiaura-conv-grain-image:url("${activeImageUrl}");--hakiaura-conv-grain-size:${tileCssPx}px ${tileCssPx}px;}`;
  };

  const applyTileUrl = (url, isBlob) => {
    if (Hakiaura.destroyed) {
      if (isBlob) {
        try { URL.revokeObjectURL(url); } catch {}
      }
      return;
    }
    const prevBlob = activeBlobUrl;
    activeBlobUrl = isBlob ? url : null;
    activeImageUrl = url;
    writeStyle();
    if (prevBlob && prevBlob !== url) {
      try { URL.revokeObjectURL(prevBlob); } catch {}
    }
  };

  const buildGrainTileCanvas = (spec) => {
    const canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE;
    canvas.height = TILE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const imgData = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = imgData.data;

    const isLight = spec.isLight;
    const [baseR, baseG, baseB] = spec.bgBase;
    const [dustR, dustG, dustB] = spec.dustCol;

    // OKLab-matched unified stochastic grain (identical formula to 60-home-stage.js BG_FS):
    // - Dark: refined velvety matte grain with balanced +/- speckles (no bright static snow).
    // - Light: fine warm cotton/rag paper tooth with warm-sepia fiber speckles.
    const jitterAmp = isLight ? 10.5 / 255 : 7.0 / 255;
    const grainCoverage = isLight ? 0.044 : 0.038;
    const fiberR = dustR * 0.52;
    const fiberG = dustG * 0.52;
    const fiberB = dustB * 0.52;
    const saltJitter = (BASE_SEED ^ 0x9e3779b9) >>> 0;
    const saltTile = (0xc2b2ae35 ^ BASE_SEED) >>> 0;
    const saltDust = (BASE_SEED ^ 0x1b873593) >>> 0;

    const invPosR = 1 / Math.max(1e-5, 1 - baseR);
    const invPosG = 1 / Math.max(1e-5, 1 - baseG);
    const invPosB = 1 / Math.max(1e-5, 1 - baseB);
    const invNegR = 1 / Math.max(1e-5, baseR);
    const invNegG = 1 / Math.max(1e-5, baseG);
    const invNegB = 1 / Math.max(1e-5, baseB);

    let off = 0;
    for (let y = 0; y < TILE_SIZE; y += 1) {
      const yRow = y * TILE_SIZE;
      for (let x = 0; x < TILE_SIZE; x += 1) {
        let r = baseR;
        let g = baseG;
        let b = baseB;

        // 1. 1px uniform stochastic dither jitter
        const jitter = (hash2D(x, y, saltJitter) - 0.5) * jitterAmp;
        r += jitter;
        g += jitter;
        b += jitter;

        // 2. 512x512 sparse film/paper fiber speckles (perceptually matched dark vs light)
        const gHash = hashF(((yRow + x) ^ saltTile) >>> 0);
        if (gHash < grainCoverage) {
          if (isLight) {
            if (gHash < grainCoverage * 0.75) {
              r += (fiberR - r) * 0.046;
              g += (fiberG - g) * 0.046;
              b += (fiberB - b) * 0.046;
            } else {
              const hi = 4.0 / 255;
              r += hi;
              g += hi;
              b += hi;
            }
          } else {
            const delta = (gHash < grainCoverage * 0.5 ? -4.2 : 4.6) / 255;
            r += delta;
            g += delta;
            b += delta;
          }
        }

        // 3. Rare warm sky dust / handmade-paper flecks (0.08% coverage)
        const skyDust = hash2D(x, y, saltDust);
        if (skyDust > 0.9992) {
          const dustBright = (skyDust - 0.9992) / 0.0008;
          if (isLight) {
            const mixA = 0.28 * dustBright;
            r += (dustR - r) * mixA;
            g += (dustG - g) * mixA;
            b += (dustB - b) * mixA;
          } else {
            const addA = 0.085 * dustBright;
            r += dustR * addA;
            g += dustG * addA;
            b += dustB * addA;
          }
        }

        // Exact optimal transparent RGBA8 encoding: base*(1-a) + s*a === clamped(r,g,b)
        const dr = clamp01(r) - baseR;
        const dg = clamp01(g) - baseG;
        const db = clamp01(b) - baseB;

        let minA = 0;
        if (dr > 0) {
          const a = dr * invPosR;
          if (a > minA) minA = a;
        } else if (dr < 0) {
          const a = -dr * invNegR;
          if (a > minA) minA = a;
        }
        if (dg > 0) {
          const a = dg * invPosG;
          if (a > minA) minA = a;
        } else if (dg < 0) {
          const a = -dg * invNegG;
          if (a > minA) minA = a;
        }
        if (db > 0) {
          const a = db * invPosB;
          if (a > minA) minA = a;
        } else if (db < 0) {
          const a = -db * invNegB;
          if (a > minA) minA = a;
        }

        if (minA > 0.0004) {
          const alpha8 = Math.min(255, Math.ceil(minA * 255));
          const invAq = 255 / alpha8;
          data[off] = Math.round(clamp01(baseR + dr * invAq) * 255);
          data[off + 1] = Math.round(clamp01(baseG + dg * invAq) * 255);
          data[off + 2] = Math.round(clamp01(baseB + db * invAq) * 255);
          data[off + 3] = alpha8;
        }
        off += 4;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  };

  const regenerateGrainTile = (force = false) => {
    if (Hakiaura.destroyed) return;
    const spec = readThemeSpec();
    if (!force && spec.sig === activeSig && activeImageUrl) {
      if (getEffectiveDpr() !== activeDpr) writeStyle();
      return;
    }
    activeSig = spec.sig;
    const genId = (tileGenId += 1);
    const canvas = buildGrainTileCanvas(spec);
    if (!canvas) return;

    const fallbackDataUrl = () => {
      if (Hakiaura.destroyed || genId !== tileGenId) return;
      try {
        applyTileUrl(canvas.toDataURL('image/png'), false);
      } catch {}
    };

    if (
      typeof canvas.toBlob === 'function' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      canvas.toBlob((blob) => {
        if (Hakiaura.destroyed || genId !== tileGenId) return;
        if (!blob) {
          fallbackDataUrl();
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        const probe = new Image();
        probe.onload = () => {
          if (Hakiaura.destroyed || genId !== tileGenId) {
            try { URL.revokeObjectURL(blobUrl); } catch {}
            return;
          }
          applyTileUrl(blobUrl, true);
        };
        probe.onerror = () => {
          try { URL.revokeObjectURL(blobUrl); } catch {}
          fallbackDataUrl();
        };
        probe.src = blobUrl;
      }, 'image/png');
    } else {
      fallbackDataUrl();
    }
  };

  const removeLegacyParticles = () => {
    try {
      const legacy = document.querySelectorAll('.hakiaura-conv-particles');
      for (let i = 0; i < legacy.length; i += 1) {
        legacy[i].remove();
      }
    } catch {}
  };

  const GRAIN_HOST_SEL = '[data-testid="conversation-view"] > .hakiaura-conv-backdrop, [data-side-panel-body="true"]';
  const CONV_VIEW_SEL = '[data-testid="conversation-view"]';
  const SIDE_PANEL_SEL = '[data-side-panel-body="true"]';

  // Reactive 12px dot-grid cursor spotlight (zero idle CPU, rAF-throttled per surface)
  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  let dotGridEnabled = Boolean(Hakiaura.getPref('dotGrid', true));
  const dotTrackers = new Map();

  const resolveDotTarget = (host, kind) => {
    if (kind === 'conv') {
      return host.querySelector(':scope > .hakiaura-conv-backdrop > .hakiaura-conv-backdrop-grid');
    }
    return host;
  };

  const resetDotTarget = (target) => {
    if (!target || !target.style) return;
    target.style.setProperty('--hakiaura-dot-active', '0');
  };

  const detachTracker = (host) => {
    const rec = dotTrackers.get(host);
    if (!rec) return;
    dotTrackers.delete(host);
    if (rec.raf) {
      cancelAnimationFrame(rec.raf);
      rec.raf = 0;
    }
    host.removeEventListener('pointerenter', rec.onEnter);
    host.removeEventListener('pointermove', rec.onMove);
    host.removeEventListener('pointerleave', rec.onLeave);
    rec.unsubResize?.();
    resetDotTarget(rec.lastTarget || resolveDotTarget(host, rec.kind));
  };

  const detachAllTrackers = () => {
    for (const host of Array.from(dotTrackers.keys())) {
      detachTracker(host);
    }
  };

  const hideAllSpotlights = () => {
    for (const [host, rec] of dotTrackers.entries()) {
      if (rec.raf) {
        cancelAnimationFrame(rec.raf);
        rec.raf = 0;
      }
      rec.rect = null;
      resetDotTarget(rec.lastTarget || resolveDotTarget(host, rec.kind));
    }
  };

  const attachTracker = (host, kind) => {
    if (!host || !host.isConnected || dotTrackers.has(host)) return;
    const rec = {
      kind,
      rect: null,
      lastTarget: null,
      pendingX: 0,
      pendingY: 0,
      raf: 0,
      onEnter: null,
      onMove: null,
      onLeave: null,
      unsubResize: null,
    };

    const flush = () => {
      rec.raf = 0;
      if (Hakiaura.destroyed || !dotGridEnabled || isMotionReduced || !host.isConnected) return;
      const target = resolveDotTarget(host, kind);
      if (!target || !target.isConnected) return;
      if (rec.lastTarget && rec.lastTarget !== target) {
        resetDotTarget(rec.lastTarget);
      }
      rec.lastTarget = target;
      const rect = rec.rect || target.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      rec.rect = rect;
      const x = (rec.pendingX - rect.left).toFixed(1);
      const y = (rec.pendingY - rect.top).toFixed(1);
      target.style.setProperty('--hakiaura-dot-x', `${x}px`);
      target.style.setProperty('--hakiaura-dot-y', `${y}px`);
      target.style.setProperty('--hakiaura-dot-active', '1');
    };

    rec.onEnter = () => {
      rec.rect = null;
    };

    rec.onMove = (ev) => {
      if (Hakiaura.destroyed || !dotGridEnabled || isMotionReduced) return;
      rec.pendingX = ev.clientX;
      rec.pendingY = ev.clientY;
      if (!rec.raf) rec.raf = requestAnimationFrame(flush);
    };

    rec.onLeave = () => {
      if (rec.raf) {
        cancelAnimationFrame(rec.raf);
        rec.raf = 0;
      }
      rec.rect = null;
      resetDotTarget(rec.lastTarget || resolveDotTarget(host, kind));
    };

    host.addEventListener('pointerenter', rec.onEnter, { passive: true });
    host.addEventListener('pointermove', rec.onMove, { passive: true });
    host.addEventListener('pointerleave', rec.onLeave, { passive: true });
    if (typeof Hakiaura.observeResize === 'function') {
      rec.unsubResize = Hakiaura.observeResize(host, () => {
        rec.rect = null;
      });
    }
    dotTrackers.set(host, rec);
  };

  const syncDotTrackers = () => {
    if (Hakiaura.destroyed || !dotGridEnabled || isMotionReduced) {
      detachAllTrackers();
      return;
    }
    const activeHosts = new Set();
    const convViews = document.querySelectorAll(CONV_VIEW_SEL);
    for (let i = 0; i < convViews.length; i += 1) {
      const el = convViews[i];
      if (el && el.isConnected) {
        activeHosts.add(el);
        attachTracker(el, 'conv');
      }
    }
    const sidePanels = document.querySelectorAll(SIDE_PANEL_SEL);
    for (let i = 0; i < sidePanels.length; i += 1) {
      const el = sidePanels[i];
      if (el && el.isConnected) {
        activeHosts.add(el);
        attachTracker(el, 'sidepanel');
      }
    }
    for (const host of Array.from(dotTrackers.keys())) {
      if (!host.isConnected || !activeHosts.has(host)) {
        detachTracker(host);
      }
    }
  };

  const syncGrain = () => {
    if (Hakiaura.destroyed) return;
    removeLegacyParticles();
    syncDotTrackers();
    const host = document.querySelector(GRAIN_HOST_SEL);
    if (!host || !host.isConnected) return;
    regenerateGrainTile(false);
  };

  const onWindowResize = () => {
    if (Hakiaura.destroyed) return;
    for (const rec of dotTrackers.values()) rec.rect = null;
    if (!activeImageUrl) return;
    if (getEffectiveDpr() !== activeDpr) {
      writeStyle();
    }
  };

  const onWindowBlur = () => {
    hideAllSpotlights();
  };

  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    syncDotTrackers();
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const unsubDotGrid = Hakiaura.onPrefChange('dotGrid', (val) => {
    dotGridEnabled = Boolean(val);
    syncDotTrackers();
  });

  const unsubSleep = Hakiaura.onSleepChange((sleeping) => {
    if (sleeping) hideAllSpotlights();
  });

  const unsubTheme = Hakiaura.onThemeChange(() => {
    if (Hakiaura.destroyed) return;
    if (themeRaf) cancelAnimationFrame(themeRaf);
    themeRaf = requestAnimationFrame(() => {
      themeRaf = 0;
      if (Hakiaura.destroyed) return;
      // Only rebuild immediately if we have already built a tile or a grain host surface is active
      if (activeImageUrl || document.querySelector(GRAIN_HOST_SEL)) {
        regenerateGrainTile(false);
      }
    });
  });

  window.addEventListener('resize', onWindowResize, { passive: true });
  window.addEventListener('blur', onWindowBlur, { passive: true });
  Hakiaura.subscribeSync(syncGrain);

  Hakiaura.registerCleanup(() => {
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    unsubTheme();
    unsubDotGrid();
    unsubSleep();
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('blur', onWindowBlur);
    detachAllTrackers();
    if (themeRaf) {
      cancelAnimationFrame(themeRaf);
      themeRaf = 0;
    }
    tileGenId += 1;
    if (activeBlobUrl) {
      try { URL.revokeObjectURL(activeBlobUrl); } catch {}
      activeBlobUrl = null;
    }
    activeImageUrl = '';
    activeSig = '';
    const styleEl = document.getElementById(STYLE_ID);
    if (styleEl) styleEl.remove();
  });
})();
