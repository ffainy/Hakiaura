/*
 * Hakiaura i18n Runtime
 * - Reads locale bundles injected by the sidecar (globalThis.__hakiauraLocaleBundles)
 * - Persists user choice via pref `locale`: 'auto' (follow system) | locale id (e.g. 'zh-CN', 'en')
 * - Resolves system locale from <html lang> / navigator.languages, falls back to zh-CN
 * - t(key, vars) supports {placeholder} interpolation and falls back: current -> zh-CN -> key
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_KEY = 'locale';
  const PREF_AUTO = 'auto';
  const DEFAULT_LOCALE = 'zh-CN';
  const FALLBACK_LOCALE = 'zh-CN';

  const rawBundles = globalThis.__hakiauraLocaleBundles;
  const bundles = rawBundles && typeof rawBundles === 'object' ? rawBundles : {};
  const localeIds = Object.keys(bundles).filter((id) => id && bundles[id] && typeof bundles[id] === 'object');

  const MISSING_NOTICE_ID = 'hakiaura-i18n-missing-notice';
  const showMissingBundlesNotice = () => {
    try {
      if (document.getElementById(MISSING_NOTICE_ID)) return;
      const host = document.body || document.documentElement;
      if (!host) return;
      const notice = document.createElement('div');
      notice.id = MISSING_NOTICE_ID;
      notice.setAttribute('role', 'alert');
      notice.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:2147483647',
        'max-width:min(400px, calc(100vw - 32px))',
        'padding:10px 14px',
        'border-radius:10px',
        'border:1px solid rgba(235, 201, 117, 0.45)',
        'background:rgba(19, 26, 20, 0.94)',
        'color:#f3ead3',
        'font:12px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif',
        'box-shadow:0 10px 30px rgba(0, 0, 0, 0.35)',
        'cursor:pointer',
      ].join(';');
      notice.textContent =
        'Hakiaura 语言包未加载：请重启 Antigravity 或重新开关 Hakiaura 插件。 / ' +
        'Hakiaura language packs are not loaded: please restart Antigravity or toggle the Hakiaura plugin.';
      notice.title = '点击关闭 / Click to dismiss';
      notice.addEventListener('click', () => notice.remove());
      host.appendChild(notice);
    } catch {}
  };
  if (localeIds.length === 0) {
    if (document.body) showMissingBundlesNotice();
    else document.addEventListener('DOMContentLoaded', showMissingBundlesNotice, { once: true });
  }

  const normalizeTag = (tag) => String(tag || '').trim().replace(/_/g, '-').toLowerCase();

  const detectSystemLocale = () => {
    const candidates = [];
    try {
      if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages);
    } catch {}
    try {
      if (navigator.language) candidates.push(navigator.language);
    } catch {}
    try {
      const docLang = document.documentElement?.lang;
      if (docLang) candidates.push(docLang);
    } catch {}

    for (const raw of candidates) {
      const tag = normalizeTag(raw);
      if (!tag) continue;
      // 1) exact tag match (zh-CN / en-US -> en)
      const exact = localeIds.find((id) => normalizeTag(id) === tag);
      if (exact) return exact;
      // 2) primary language match (zh-Hans / zh-TW -> zh-CN)
      const primary = tag.split('-')[0];
      const byPrimary = localeIds.find((id) => normalizeTag(id).split('-')[0] === primary);
      if (byPrimary) return byPrimary;
    }

    if (localeIds.includes('en')) return 'en';
    if (localeIds.includes(DEFAULT_LOCALE)) return DEFAULT_LOCALE;
    return localeIds[0] || DEFAULT_LOCALE;
  };

  const normalizePref = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw || raw === PREF_AUTO) return PREF_AUTO;
    if (bundles[raw]) return raw;
    const lower = raw.toLowerCase();
    const match = localeIds.find((id) => normalizeTag(id) === normalizeTag(lower));
    return match || PREF_AUTO;
  };

  let prefLocale = normalizePref(Hakiaura.getPref(PREF_KEY, PREF_AUTO));

  const resolveLocale = (pref = prefLocale) => {
    if (pref && pref !== PREF_AUTO && bundles[pref]) return pref;
    return detectSystemLocale();
  };

  let currentLocale = resolveLocale();

  const listeners = new Set();

  const syncLocaleAttr = () => {
    try {
      const root = document.documentElement;
      if (!root) return;
      root.setAttribute('data-hakiaura-locale', currentLocale);
    } catch {}
  };
  syncLocaleAttr();

  const lookup = (localeId, key) => {
    const bundle = bundles[localeId];
    if (!bundle) return undefined;
    if (Object.prototype.hasOwnProperty.call(bundle, key)) return bundle[key];
    return undefined;
  };

  const interpolate = (template, vars) => {
    if (!vars || typeof template !== 'string') return template;
    return template.replace(/\{(\w+)\}/g, (whole, name) => {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) return whole;
      const val = vars[name];
      return val === undefined || val === null ? '' : String(val);
    });
  };

  const t = (key, vars) => {
    if (typeof key !== 'string' || !key) return '';
    let value = lookup(currentLocale, key);
    if (value === undefined) value = lookup(FALLBACK_LOCALE, key);
    if (value === undefined && Object.prototype.hasOwnProperty.call(bundles, DEFAULT_LOCALE)) {
      value = lookup(DEFAULT_LOCALE, key);
    }
    if (value === undefined) return key;
    return typeof value === 'string' ? interpolate(value, vars) : value;
  };

  const has = (key) => {
    if (typeof key !== 'string' || !key) return false;
    return lookup(currentLocale, key) !== undefined || lookup(FALLBACK_LOCALE, key) !== undefined;
  };

  const notify = () => {
    syncLocaleAttr();
    for (const cb of Array.from(listeners)) {
      try {
        cb(currentLocale);
      } catch (err) {
        console.warn('[hakiaura] i18n listener error:', err);
      }
    }
  };

  const applyResolvedLocale = () => {
    const next = resolveLocale();
    if (next === currentLocale) return false;
    currentLocale = next;
    notify();
    return true;
  };

  const setLocale = (nextPref) => {
    const normalized = normalizePref(nextPref);
    prefLocale = normalized;
    Hakiaura.setPref(PREF_KEY, normalized);
    applyResolvedLocale();
    return currentLocale;
  };

  const onLocaleChange = (cb) => {
    if (typeof cb !== 'function') return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
  };

  const unsubscribePref = Hakiaura.onPrefChange(PREF_KEY, (value) => {
    const normalized = normalizePref(value);
    if (normalized === prefLocale) return;
    prefLocale = normalized;
    applyResolvedLocale();
  });

  const getLocales = () =>
    localeIds
      .map((id) => {
        const meta = bundles[id]?._meta || {};
        return {
          id,
          label: String(meta.label || id),
          order: Number.isFinite(Number(meta.order)) ? Number(meta.order) : 99,
        };
      })
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  Hakiaura.i18n = {
    t,
    has,
    getLocale: () => currentLocale,
    getPrefLocale: () => prefLocale,
    setLocale,
    getLocales,
    resolveSystemLocale: detectSystemLocale,
    onLocaleChange,
    onChange: onLocaleChange,
  };

  Hakiaura.registerCleanup(() => {
    unsubscribePref();
    listeners.clear();
    try {
      document.documentElement?.removeAttribute?.('data-hakiaura-locale');
      document.getElementById(MISSING_NOTICE_ID)?.remove();
    } catch {}
  });
})();
