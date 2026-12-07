(() => {
  const AgyTweaks = globalThis.__agyUiTweaks;
  if (!AgyTweaks) return;

  const TRIGGER_SELECTOR = '[data-testid="model-selector-trigger"]';
  const DISPLAY_CLASS = 'agy-model-display';
  const observers = new Map();

  const GEMINI4_ELEMENT_NAMES = {
    neon: 'Gemini 4 Neon',
    carbon: 'Gemini 4 Carbon',
    hydrogen: 'Gemini 4 Hydrogen',
    argon: 'Gemini 4 Argon',
  };

  const EFFORT_DISPLAY = {
    'extra high': 'Extra High',
    xhigh: 'XHigh',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
    minimal: 'Minimal',
    light: 'Light',
    max: 'Max',
    ultra: 'Ultra',
    none: 'None',
    off: 'Off',
  };

  const getEffortTier = (effortKey) => {
    switch (effortKey) {
      case 'xhigh':
      case 'extra high':
      case 'max':
      case 'ultra':
        return 'peak';
      case 'high':
        return 'high';
      case 'medium':
        return 'medium';
      case 'low':
      case 'light':
      case 'minimal':
      case 'none':
      case 'off':
        return 'low';
      default:
        return '';
    }
  };

  const classifyTone = (text) => {
    const lower = String(text || '').toLowerCase();
    if (/\bneon\b/.test(lower)) return 'neon';
    if (/\bcarbon\b/.test(lower)) return 'carbon';
    if (/\bhydrogen\b/.test(lower)) return 'hydrogen';
    if (/\bargon\b/.test(lower)) return 'argon';
    if (/\bopus\b/.test(lower)) return 'opus';
    if (/\bsonnet\b/.test(lower)) return 'sonnet';
    if (/\bhaiku\b/.test(lower)) return 'haiku';
    if (/\bgemini\b/.test(lower)) return 'gemini';
    return 'default';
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
    const effortMatch = working.match(
      /\s*(?:\((Extra\s+High|XHigh|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off)\)|\b(Extra\s+High|XHigh|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off))$/i,
    );
    if (effortMatch) {
      const rawEff = (effortMatch[1] || effortMatch[2] || '').toLowerCase().replace(/\s+/g, ' ');
      effortDisplay = EFFORT_DISPLAY[rawEff] || effortMatch[1] || effortMatch[2] || '';
      effortTier = getEffortTier(rawEff);
      working = working.slice(0, effortMatch.index).trim();
    }

    const modelName = working;
    const tone = classifyTone(`${modelName} ${cleaned}`);

    return {
      raw: cleaned,
      isOrchestrator,
      modelName,
      effortDisplay,
      effortTier,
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

  const buildDisplayNodes = (parsed) => {
    const frag = document.createDocumentFragment();

    if (parsed.isOrchestrator) {
      const orchPill = document.createElement('span');
      orchPill.className = 'agy-model-orch-pill';

      const orchIcon = document.createElement('span');
      orchIcon.className = 'agy-model-orch-icon';
      orchPill.appendChild(orchIcon);

      const orchText = document.createElement('span');
      orchText.textContent = 'Orchestrator';
      orchPill.appendChild(orchText);

      frag.appendChild(orchPill);
    }

    if (parsed.modelName) {
      const nameEl = document.createElement('span');
      nameEl.className = 'agy-model-name';

      const dotEl = document.createElement('span');
      dotEl.className = 'agy-model-dot';
      nameEl.appendChild(dotEl);

      const textEl = document.createElement('span');
      textEl.className = 'agy-model-text';
      textEl.textContent = parsed.modelName;
      nameEl.appendChild(textEl);

      frag.appendChild(nameEl);
    }

    if (parsed.effortDisplay) {
      const effortEl = document.createElement('span');
      effortEl.className = 'agy-model-effort';
      if (parsed.effortTier) {
        effortEl.setAttribute('data-effort-tier', parsed.effortTier);
      }
      effortEl.textContent = parsed.effortDisplay;
      frag.appendChild(effortEl);
    }

    if (parsed.contextLabel) {
      const ctxEl = document.createElement('span');
      ctxEl.className = 'agy-model-ctx';
      ctxEl.textContent = parsed.contextLabel;
      frag.appendChild(ctxEl);
    }

    return frag;
  };

  const renderTrigger = (btn) => {
    if (!btn || !btn.isConnected) return;
    const raw = getRawLabel(btn);
    if (!raw) return;

    const existing = btn.querySelector(`:scope > .${DISPLAY_CLASS}`);
    if (btn.dataset.agyModelSig === raw && existing) return;

    const parsed = parseModelTriggerLabel(raw);
    const display = existing || document.createElement('span');
    display.className = DISPLAY_CLASS;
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

    btn.setAttribute('data-agy-model-styled', '1');
    btn.setAttribute('data-agy-model-tone', parsed.tone);
    btn.setAttribute('data-agy-model-sig', raw);
    if (parsed.isOrchestrator) {
      btn.setAttribute('data-agy-orchestrator', '1');
    } else {
      btn.removeAttribute('data-agy-orchestrator');
    }
  };

  const ensureObserved = (btn) => {
    if (!btn || observers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (AgyTweaks.destroyed) return;
      renderTrigger(btn);
    });
    obs.observe(btn, { attributes: true, attributeFilter: ['data-model-label'] });
    observers.set(btn, obs);
  };

  const syncAll = () => {
    if (AgyTweaks.destroyed) return;

    for (const [btn, obs] of observers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        observers.delete(btn);
      }
    }

    const triggers = document.querySelectorAll(TRIGGER_SELECTOR);
    for (let i = 0; i < triggers.length; i += 1) {
      const btn = triggers[i];
      ensureObserved(btn);
      renderTrigger(btn);
    }
  };

  AgyTweaks.subscribeSync(syncAll);
  AgyTweaks.registerCleanup(() => {
    for (const obs of observers.values()) {
      try { obs.disconnect(); } catch {}
    }
    observers.clear();

    document.querySelectorAll(`.${DISPLAY_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(TRIGGER_SELECTOR).forEach((btn) => {
      btn.removeAttribute('data-agy-model-styled');
      btn.removeAttribute('data-agy-model-tone');
      btn.removeAttribute('data-agy-model-sig');
      btn.removeAttribute('data-agy-orchestrator');
    });
  });

  syncAll();
})();
