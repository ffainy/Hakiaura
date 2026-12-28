/*
 * Derived from eosglyph/agy-claude-studio (MIT License)
 * Copyright (c) eosglyph / agy-claude-studio contributors
 */
(() => {
  const PERIODIC_ELEMENTS = Object.freeze([
    { row: 1, col: 1, num: 1, symbol: 'H', name: 'Hydrogen' },
    { row: 1, col: 18, num: 2, symbol: 'He', name: 'Helium' },

    { row: 2, col: 1, num: 3, symbol: 'Li', name: 'Lithium' },
    { row: 2, col: 2, num: 4, symbol: 'Be', name: 'Beryllium' },
    { row: 2, col: 13, num: 5, symbol: 'B', name: 'Boron' },
    { row: 2, col: 14, num: 6, symbol: 'C', name: 'Carbon' },
    { row: 2, col: 15, num: 7, symbol: 'N', name: 'Nitrogen' },
    { row: 2, col: 16, num: 8, symbol: 'O', name: 'Oxygen' },
    { row: 2, col: 17, num: 9, symbol: 'F', name: 'Fluorine' },
    { row: 2, col: 18, num: 10, symbol: 'Ne', name: 'Neon' },

    { row: 3, col: 1, num: 11, symbol: 'Na', name: 'Sodium' },
    { row: 3, col: 2, num: 12, symbol: 'Mg', name: 'Magnesium' },
    { row: 3, col: 13, num: 13, symbol: 'Al', name: 'Aluminum' },
    { row: 3, col: 14, num: 14, symbol: 'Si', name: 'Silicon' },
    { row: 3, col: 15, num: 15, symbol: 'P', name: 'Phosphorus' },
    { row: 3, col: 16, num: 16, symbol: 'S', name: 'Sulfur' },
    { row: 3, col: 17, num: 17, symbol: 'Cl', name: 'Chlorine' },
    { row: 3, col: 18, num: 18, symbol: 'Ar', name: 'Argon' },

    { row: 4, col: 1, num: 19, symbol: 'K', name: 'Potassium' },
    { row: 4, col: 2, num: 20, symbol: 'Ca', name: 'Calcium' },
    { row: 4, col: 3, num: 21, symbol: 'Sc', name: 'Scandium' },
    { row: 4, col: 4, num: 22, symbol: 'Ti', name: 'Titanium' },
    { row: 4, col: 5, num: 23, symbol: 'V', name: 'Vanadium' },
    { row: 4, col: 6, num: 24, symbol: 'Cr', name: 'Chromium' },
    { row: 4, col: 7, num: 25, symbol: 'Mn', name: 'Manganese' },
    { row: 4, col: 8, num: 26, symbol: 'Fe', name: 'Iron' },
    { row: 4, col: 9, num: 27, symbol: 'Co', name: 'Cobalt' },
    { row: 4, col: 10, num: 28, symbol: 'Ni', name: 'Nickel' },
    { row: 4, col: 11, num: 29, symbol: 'Cu', name: 'Copper' },
    { row: 4, col: 12, num: 30, symbol: 'Zn', name: 'Zinc' },
    { row: 4, col: 13, num: 31, symbol: 'Ga', name: 'Gallium' },
    { row: 4, col: 14, num: 32, symbol: 'Ge', name: 'Germanium' },
    { row: 4, col: 15, num: 33, symbol: 'As', name: 'Arsenic' },
    { row: 4, col: 16, num: 34, symbol: 'Se', name: 'Selenium' },
    { row: 4, col: 17, num: 35, symbol: 'Br', name: 'Bromine' },
    { row: 4, col: 18, num: 36, symbol: 'Kr', name: 'Krypton' },

    { row: 5, col: 1, num: 37, symbol: 'Rb', name: 'Rubidium' },
    { row: 5, col: 2, num: 38, symbol: 'Sr', name: 'Strontium' },
    { row: 5, col: 3, num: 39, symbol: 'Y', name: 'Yttrium' },
    { row: 5, col: 4, num: 40, symbol: 'Zr', name: 'Zirconium' },
    { row: 5, col: 5, num: 41, symbol: 'Nb', name: 'Niobium' },
    { row: 5, col: 6, num: 42, symbol: 'Mo', name: 'Molybdenum' },
    { row: 5, col: 7, num: 43, symbol: 'Tc', name: 'Technetium' },
    { row: 5, col: 8, num: 44, symbol: 'Ru', name: 'Ruthenium' },
    { row: 5, col: 9, num: 45, symbol: 'Rh', name: 'Rhodium' },
    { row: 5, col: 10, num: 46, symbol: 'Pd', name: 'Palladium' },
    { row: 5, col: 11, num: 47, symbol: 'Ag', name: 'Silver' },
    { row: 5, col: 12, num: 48, symbol: 'Cd', name: 'Cadmium' },
    { row: 5, col: 13, num: 49, symbol: 'In', name: 'Indium' },
    { row: 5, col: 14, num: 50, symbol: 'Sn', name: 'Tin' },
    { row: 5, col: 15, num: 51, symbol: 'Sb', name: 'Antimony' },
    { row: 5, col: 16, num: 52, symbol: 'Te', name: 'Tellurium' },
    { row: 5, col: 17, num: 53, symbol: 'I', name: 'Iodine' },
    { row: 5, col: 18, num: 54, symbol: 'Xe', name: 'Xenon' },

    { row: 6, col: 1, num: 55, symbol: 'Cs', name: 'Cesium', faded: true },
    { row: 6, col: 2, num: 56, symbol: 'Ba', name: 'Barium', faded: true },
    { row: 6, col: 3, num: '', symbol: '57-71', name: 'Lanthanides', isRange: true, faded: true },
    { row: 6, col: 4, num: 72, symbol: 'Hf', name: 'Hafnium', faded: true },
    { row: 6, col: 5, num: 73, symbol: 'Ta', name: 'Tantalum', faded: true },
    { row: 6, col: 6, num: 74, symbol: 'W', name: 'Tungsten', faded: true },
    { row: 6, col: 7, num: 75, symbol: 'Re', name: 'Rhenium', faded: true },
    { row: 6, col: 8, num: 76, symbol: 'Os', name: 'Osmium', faded: true },
    { row: 6, col: 9, num: 77, symbol: 'Ir', name: 'Iridium', faded: true },
    { row: 6, col: 10, num: 78, symbol: 'Pt', name: 'Platinum', faded: true },
    { row: 6, col: 11, num: 79, symbol: 'Au', name: 'Gold', faded: true },
    { row: 6, col: 12, num: 80, symbol: 'Hg', name: 'Mercury', faded: true },
    { row: 6, col: 13, num: 81, symbol: 'Tl', name: 'Thallium', faded: true },
    { row: 6, col: 14, num: 82, symbol: 'Pb', name: 'Lead', faded: true },
    { row: 6, col: 15, num: 83, symbol: 'Bi', name: 'Bismuth', faded: true },
    { row: 6, col: 16, num: 84, symbol: 'Po', name: 'Polonium', faded: true },
    { row: 6, col: 17, num: 85, symbol: 'At', name: 'Astatine', faded: true },
    { row: 6, col: 18, num: 86, symbol: 'Rn', name: 'Radon', faded: true },
  ]);

  const ELEMENT_BY_NAME = new Map();
  for (const el of PERIODIC_ELEMENTS) {
    if (!el.isRange && el.name) ELEMENT_BY_NAME.set(el.name.toLowerCase(), el);
  }

  const GEMINI4_SPECS = Object.freeze({
    H: {
      title: 'Gemini Hydrogen',
      slug: 'gemini-4-hydrogen',
      theme: 'hydrogen',
      series: 'REACTIVE NONMETAL',
      mass: '1.008 u',
      shells: [1],
      isHero: false,
      isNew: false,
      paid: false,
      desc: 'An efficient model with strong intelligence for fast, dependable execution across coding and agentic workflows.',
      context: '1M IN · 64K OUT',
    },
    He: {
      title: 'Gemini Helium',
      slug: 'gemini-helium',
      theme: 'helium',
      series: 'NOBLE GAS',
      mass: '4.0026 u',
      shells: [2],
      isHero: false,
      isNew: true,
      paid: false,
      desc: 'Fast, efficient next-gen model built for speed and dependable execution across coding and agentic tasks.',
      context: '1M IN · 64K OUT',
    },
    C: {
      title: 'Gemini Carbon',
      slug: 'gemini-4-carbon',
      theme: 'carbon',
      series: 'CARBON FAMILY',
      mass: '12.011 u',
      shells: [2, 4],
      isHero: false,
      isNew: false,
      paid: true,
      desc: 'Frontier reasoning model built for sustained long-horizon agentic tasks across coding, analysis, and science.',
      context: '1M IN · 32K OUT',
    },
    Ne: {
      title: 'Gemini Neon',
      slug: 'gemini-4-neon',
      theme: 'neon',
      series: 'NOBLE GAS · HERO',
      mass: '20.180 u',
      shells: [2, 8],
      isHero: true,
      isNew: true,
      paid: false,
      desc: 'Frontier-level intelligence with fast end-to-end task completion across complex software engineering workflows.',
      context: '1M IN · 64K OUT',
    },
    Ar: {
      title: 'Gemini Argon',
      slug: 'gemini-4-argon',
      theme: 'argon',
      series: 'NOBLE GAS',
      mass: '39.948 u',
      shells: [2, 8, 8],
      isHero: false,
      isNew: false,
      paid: false,
      desc: 'High-precision model built to solve complex software engineering and reasoning tasks with depth.',
      context: '1M IN · 32K OUT',
    },
  });

  const deriveElectronShells = (atomicNum) => {
    const z = Number(atomicNum);
    if (!Number.isFinite(z) || z <= 0) return [2, 8];
    const caps = [2, 8, 8, 18, 18, 32];
    const shells = [];
    let rem = Math.floor(z);
    for (const c of caps) {
      if (rem <= 0) break;
      const take = Math.min(rem, c);
      shells.push(take);
      rem -= take;
    }
    return shells.length ? shells : [1];
  };

  const inferModelTone = (baseName, elementTheme = '') => {
    if (elementTheme) return elementTheme;
    const s = String(baseName || '').toLowerCase();
    if (/\bneon\b/.test(s)) return 'neon';
    if (/\bcarbon\b/.test(s)) return 'carbon';
    if (/\bhydrogen\b/.test(s)) return 'hydrogen';
    if (/\bhelium\b/.test(s)) return 'helium';
    if (/\bargon\b/.test(s)) return 'argon';
    if (/\bopus\b/.test(s)) return 'opus';
    if (/\bsonnet\b/.test(s)) return 'sonnet';
    if (/\bhaiku\b/.test(s)) return 'haiku';
    if (/\bgemini\b/.test(s)) return 'gemini';
    if (/(?:^|[^a-z])deepseek(?=$|[^a-z])/.test(s)) return 'deepseek';
    return 'neon';
  };

  const EFFORT_DISPLAY_MAP = {
    none: 'None',
    off: 'Off',
    minimal: 'Minimal',
    light: 'Light',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    xhigh: 'XHigh',
    extra: 'Extra',
    'extra high': 'Extra High',
    max: 'Max',
    ultra: 'Ultra',
  };

  const EFFORT_ORDER = {
    none: 0,
    off: 0,
    minimal: 1,
    light: 2,
    low: 3,
    medium: 4,
    high: 5,
    xhigh: 6,
    extra: 6,
    max: 7,
    ultra: 8,
  };

  const parseOptionEffort = (label) => {
    const raw = String(label || '').trim();
    const m = raw.match(
      /^(.+?)\s*(?:\((None|Off|Minimal|Light|Low|Medium|Extra\s+High|High|Extra|XHigh|Max|Ultra)\)|\s+(None|Off|Minimal|Light|Low|Medium|Extra\s+High|High|Extra|XHigh|Max|Ultra))\s*$/i,
    );
    if (!m) return { base: raw, effortId: '', effortLabelKey: '', effortDisplay: '' };
    const rawEff = (m[2] || m[3] || '').toLowerCase().replace(/\s+/g, ' ');
    const effortId = rawEff === 'extra' || rawEff === 'extra high' ? 'xhigh' : rawEff;
    const effortLabelKey = rawEff === 'extra high' ? 'extraHigh' : rawEff;
    const effortDisplay = EFFORT_DISPLAY_MAP[rawEff] || m[2] || m[3] || rawEff;
    return { base: m[1].trim(), effortId, effortLabelKey, effortDisplay };
  };

  const matchGeminiElement = (baseName, modelId = '') => {
    const raw = String(baseName || '').trim();
    const m = raw.match(/^gemini(?:\s+\d+(?:\.\d+)?)?\s+([a-z]+)\b/i);
    if (m) {
      const hit = ELEMENT_BY_NAME.get(m[1].toLowerCase());
      if (hit) return hit;
    }
    const idStr = String(modelId || '').trim();
    const idMatch = idStr.match(/^gemini[-_](?:\d+(?:[-_.]\d+)?[-_])?([a-z]+)(?:[-_]|$)/i);
    if (idMatch) {
      const hit = ELEMENT_BY_NAME.get(idMatch[1].toLowerCase());
      if (hit) return hit;
    }
    return null;
  };

  const isNonSelectableModelOption = (opt) => {
    if (!opt || typeof opt !== 'object') return true;
    if (opt.disabled === true) return true;
    if (opt.isUpgrade === true || opt.upgradeOnly === true || opt.isPlanLocked === true) return true;
    if (opt.kind === 'upgrade' || opt.kind === 'upsell' || opt.kind === 'plan_locked') return true;
    return false;
  };

  const isSameOption = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.value !== undefined && b.value !== undefined && a.value === b.value) return true;
    if (a.modelId && b.modelId && a.modelId === b.modelId) return true;
    if (a.label && b.label && a.label === b.label) return true;
    return false;
  };

  const classifyCategory = (baseName, elementEl) => {
    if (elementEl) return 'gemini4';
    const lower = String(baseName || '').toLowerCase();
    if (/\borchestrator\b/.test(lower)) return 'orchestrator';
    if (/\bgemini\b/.test(lower)) return 'gemini';
    if (/\bclaude\b/.test(lower)) return 'claude';
    return 'other';
  };

  const slugFromBaseName = (baseName) =>
    String(baseName || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const isOrchestratorOption = (opt) =>
    Boolean(opt && /\borchestrator\b/i.test(`${opt.label || ''} ${opt.modelId || ''}`));

  const DISPLAY_ACRONYMS = new Map([
    ['deepseek', 'DeepSeek'],
    ['gpt', 'GPT'],
    ['glm', 'GLM'],
    ['o1', 'o1'],
    ['o3', 'o3'],
    ['o4', 'o4'],
    ['r1', 'R1'],
    ['r2', 'R2'],
    ['ai', 'AI'],
    ['vl', 'VL'],
    ['moe', 'MoE'],
  ]);

  const prettifyDisplayName = (baseName) => {
    const raw = String(baseName || '').trim();
    if (!raw) return '';
    const isLowerSlug = /[-_]/.test(raw) && !/[A-Z]/.test(raw);
    const stripped = raw
      .replace(/(?:[-_\s]+(?:\d{8}|\d{4}-\d{2}-\d{2}|(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|latest|preview))+$/i, '')
      .trim() || raw;
    if (!isLowerSlug) return stripped;
    return stripped
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((tok) => {
        const lower = tok.toLowerCase();
        if (DISPLAY_ACRONYMS.has(lower)) return DISPLAY_ACRONYMS.get(lower);
        if (/^[vr]\d+(?:\.\d+)*$/i.test(tok)) return tok[0].toUpperCase() + tok.slice(1);
        if (/^\d+(?:\.\d+)?[bm]$/i.test(tok)) return tok.slice(0, -1) + tok.slice(-1).toUpperCase();
        if (/^[a-z]/.test(tok)) return tok[0].toUpperCase() + tok.slice(1);
        return tok;
      })
      .join(' ');
  };

  const shortPlannerName = (baseName) => {
    const s = String(baseName || '').trim();
    if (!s) return '';
    const gemStripped = s.replace(/^gemini(?:\s+\d+(?:\.\d+)?)?\s+/i, '').trim();
    if (gemStripped && gemStripped !== s) return gemStripped;
    const claudeStripped = s.replace(/^claude[-_\s]+/i, '').trim();
    if (claudeStripped && claudeStripped !== s) return prettifyDisplayName(claudeStripped);
    return prettifyDisplayName(s);
  };

  const findCanonicalOrchestratorOption = (modelOptions, selectedModel, groups) => {
    if (Array.isArray(groups)) {
      for (const g of groups) {
        if (!Array.isArray(g?.options)) continue;
        const hit = g.options.find((o) => !isNonSelectableModelOption(o) && isOrchestratorOption(o));
        if (hit) return hit;
      }
    }
    if (!isNonSelectableModelOption(selectedModel) && isOrchestratorOption(selectedModel)) {
      return selectedModel;
    }
    if (Array.isArray(modelOptions)) {
      const hit = modelOptions.find((o) => !isNonSelectableModelOption(o) && isOrchestratorOption(o));
      if (hit) return hit;
    }
    return null;
  };

  const compareVariants = (a, b) => {
    const oa = Object.prototype.hasOwnProperty.call(EFFORT_ORDER, a.effortId) ? EFFORT_ORDER[a.effortId] : 99;
    const ob = Object.prototype.hasOwnProperty.call(EFFORT_ORDER, b.effortId) ? EFFORT_ORDER[b.effortId] : 99;
    return oa - ob;
  };

  const groupModelOptions = (modelOptions, selectedModel, orchCtx = null) => {
    const opts = Array.isArray(modelOptions) ? modelOptions : [];
    const planners = Array.isArray(orchCtx?.orchestratorPlanners)
      ? orchCtx.orchestratorPlanners.filter((o) => o && typeof o === 'object' && !isNonSelectableModelOption(o))
      : [];
    const canPickPlanner =
      planners.length > 0 &&
      typeof orchCtx?.orchestratorPick?.select === 'function' &&
      !orchCtx?.isModePresetsActive;
    const canonicalOrchOption = canPickPlanner
      ? findCanonicalOrchestratorOption(opts, selectedModel, orchCtx?.groups)
      : null;
    const usePlannerFamilies = Boolean(canPickPlanner && canonicalOrchOption);

    const familyMap = new Map();
    const families = [];
    let orchInsertIndex = -1;

    for (const opt of opts) {
      if (!opt || typeof opt !== 'object' || isNonSelectableModelOption(opt)) continue;
      if (usePlannerFamilies && isOrchestratorOption(opt)) {
        if (orchInsertIndex < 0) orchInsertIndex = families.length;
        continue;
      }
      const label = String(opt.label || opt.modelId || '').trim();
      if (!label) continue;
      const parsed = parseOptionEffort(label);
      const baseName = parsed.base || label;
      const key = baseName.toLowerCase();
      let fam = familyMap.get(key);
      if (!fam) {
        const elementEl = matchGeminiElement(baseName, opt.modelId);
        const elementSymbol = elementEl ? elementEl.symbol : '';
        const spec = elementSymbol ? GEMINI4_SPECS[elementSymbol] || null : null;
        fam = {
          id: slugFromBaseName(baseName) || key,
          baseName,
          displayName: prettifyDisplayName(baseName),
          category: classifyCategory(baseName, elementEl),
          elementSymbol,
          modelTone: inferModelTone(baseName, spec?.theme || ''),
          variants: [],
          isSelected: false,
          selectedEffortId: '',
          selectedOption: null,
          tagTitle: String(opt.tagTitle || '').trim(),
          tagDescription: String(opt.tagDescription || '').trim(),
          modelIdBase: spec?.slug || slugFromBaseName(baseName),
          spec,
        };
        familyMap.set(key, fam);
        families.push(fam);
      }

      if (!fam.tagTitle && opt.tagTitle) fam.tagTitle = String(opt.tagTitle).trim();
      if (!fam.tagDescription && opt.tagDescription) fam.tagDescription = String(opt.tagDescription).trim();

      const variant = {
        effortId: parsed.effortId || 'default',
        effortLabelKey: parsed.effortLabelKey || parsed.effortId || '',
        effortDisplay: parsed.effortDisplay || '',
        label,
        modelId: String(opt.modelId || ''),
        option: opt,
      };
      fam.variants.push(variant);

      if (isSameOption(opt, selectedModel)) {
        fam.isSelected = true;
        fam.selectedEffortId = variant.effortId;
        fam.selectedOption = opt;
      }
    }

    for (const fam of families) {
      fam.variants.sort(compareVariants);
    }

    if (usePlannerFamilies) {
      const isOrchActive = isOrchestratorOption(selectedModel);
      const pickedVal = orchCtx?.orchestratorPick?.model;
      const activePlannerOpt =
        (pickedVal ? planners.find((p) => p.value === pickedVal) : null) ||
        (orchCtx?.orchestratorDefaultPlanner
          ? planners.find((p) => isSameOption(p, orchCtx.orchestratorDefaultPlanner))
          : null) ||
        planners[0] ||
        null;

      const plannerMap = new Map();
      const plannerFamilies = [];
      for (const opt of planners) {
        const label = String(opt.label || opt.modelId || '').trim();
        if (!label) continue;
        const parsed = parseOptionEffort(label);
        const plannerBase = parsed.base || label;
        const key = plannerBase.toLowerCase();
        let fam = plannerMap.get(key);
        if (!fam) {
          const shortName = shortPlannerName(plannerBase);
          const displayBase = `Orchestrator (${shortName})`;
          fam = {
            id: `orch-${slugFromBaseName(shortName) || key}`,
            baseName: displayBase,
            displayName: displayBase,
            plannerName: shortName,
            category: 'orchestrator',
            elementSymbol: '',
            modelTone: inferModelTone(plannerBase, ''),
            isOrchestratorPlanner: true,
            orchestratorOption: canonicalOrchOption,
            variants: [],
            isSelected: false,
            selectedEffortId: '',
            selectedOption: null,
            tagTitle: String(opt.tagTitle || '').trim(),
            tagDescription: String(opt.tagDescription || '').trim(),
            modelIdBase: slugFromBaseName(plannerBase),
            spec: null,
          };
          plannerMap.set(key, fam);
          plannerFamilies.push(fam);
        }

        if (!fam.tagTitle && opt.tagTitle) fam.tagTitle = String(opt.tagTitle).trim();
        if (!fam.tagDescription && opt.tagDescription) fam.tagDescription = String(opt.tagDescription).trim();

        const variant = {
          effortId: parsed.effortId || 'default',
          effortLabelKey: parsed.effortLabelKey || parsed.effortId || '',
          effortDisplay: parsed.effortDisplay || '',
          label,
          modelId: String(opt.modelId || ''),
          value: opt.value,
          option: opt,
        };
        fam.variants.push(variant);

        if (isOrchActive && activePlannerOpt && isSameOption(opt, activePlannerOpt)) {
          fam.isSelected = true;
          fam.selectedEffortId = variant.effortId;
          fam.selectedOption = opt;
        }
      }

      for (const fam of plannerFamilies) {
        fam.variants.sort(compareVariants);
      }

      const insertAt = orchInsertIndex >= 0 ? orchInsertIndex : families.length;
      families.splice(insertAt, 0, ...plannerFamilies);
    }

    const bySymbol = Object.create(null);
    for (const fam of families) {
      if (fam.elementSymbol && !bySymbol[fam.elementSymbol]) {
        bySymbol[fam.elementSymbol] = fam;
      }
    }

    const tiles = PERIODIC_ELEMENTS.map((el) => {
      const fam = !el.isRange && el.symbol ? bySymbol[el.symbol] || null : null;
      const spec = !el.isRange && el.symbol ? GEMINI4_SPECS[el.symbol] || null : null;
      const isAvailableInHost = Boolean(fam);
      const isLaunched = Boolean(fam || spec);
      const isPreviewOnly = Boolean(spec && !fam);
      const theme = spec ? spec.theme : isLaunched ? 'hydrogen' : '';
      return {
        ...el,
        family: fam,
        spec,
        theme,
        isLaunched,
        isAvailableInHost,
        isPreviewOnly,
        shells: spec?.shells || deriveElectronShells(el.num),
        series: spec?.series || 'ELEMENT',
        mass: spec?.mass || '',
        isNew: Boolean(spec?.isNew || fam?.tagTitle === 'New'),
        isSelected: Boolean(fam?.isSelected),
      };
    });

    const otherFamilies = families.filter((f) => !f.elementSymbol);

    return {
      families,
      otherFamilies,
      bySymbol,
      tiles,
      hasOrchestratorPlanners: usePlannerFamilies,
      canonicalOrchOption,
    };
  };

  const pickPreferredVariant = (family, currentEffortId) => {
    if (!family || !Array.isArray(family.variants) || family.variants.length === 0) return null;
    if (family.selectedOption) {
      const exact = family.variants.find((v) => isSameOption(v.option, family.selectedOption));
      if (exact) return exact;
    }
    const cur = String(currentEffortId || '').toLowerCase();
    if (cur) {
      const hit = family.variants.find((v) => v.effortId === cur);
      if (hit) return hit;
    }
    return (
      family.variants.find((v) => v.effortId === 'high') ||
      family.variants.find((v) => v.effortId === 'medium') ||
      family.variants[0]
    );
  };

  globalThis.__hakiauraPeriodicCore = {
    PERIODIC_ELEMENTS,
    GEMINI4_SPECS,
    parseOptionEffort,
    groupModelOptions,
    pickPreferredVariant,
    isSameOption,
    deriveElectronShells,
    inferModelTone,
  };
})();
