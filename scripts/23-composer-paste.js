/*
 * Hakiaura Long Plain-Text Paste -> .txt Attachment Converter
 * - Default-off (`pasteLongTextAsFile`), configurable threshold (`pasteLongTextThreshold`,
 *   normalized to 2000 | 4000 | 8000, default 4000).
 * - STRICTLY handles only trusted user pastes (`ev.isTrusted === true`) so synthetic
 *   `ClipboardEvent('paste')` dispatches from other Hakiaura modules are never hijacked.
 * - Falls back seamlessly to native plain-text paste if attaching the file fails.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_ENABLED = 'pasteLongTextAsFile';
  const PREF_THRESHOLD = 'pasteLongTextThreshold';
  const VALID_THRESHOLDS = new Set([2000, 4000, 8000]);
  const DEFAULT_THRESHOLD = 4000;

  const normalizeThreshold = (raw) => {
    const num = Number(raw);
    return VALID_THRESHOLDS.has(num) ? num : DEFAULT_THRESHOLD;
  };

  let enabled = Boolean(Hakiaura.getPref(PREF_ENABLED, false));
  let threshold = normalizeThreshold(Hakiaura.getPref(PREF_THRESHOLD, DEFAULT_THRESHOLD));

  const pad2 = (n) => String(n).padStart(2, '0');

  const formatFileName = (date = new Date()) => {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const ymd = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
    const hms = `${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
    return `pasted-${ymd}-${hms}.txt`;
  };

  const EDITOR_SELECTOR =
    '[data-testid="agent-input-box"] [contenteditable="true"], [data-lexical-editor="true"]';

  const getComposerEl = (editor) =>
    editor?.closest?.('[data-testid="agent-input-box"]') ||
    document.querySelector('[data-testid="agent-input-box"]');

  const hasClipboardFiles = (clipboardData) => {
    if (!clipboardData) return true;
    if (clipboardData.files && clipboardData.files.length > 0) return true;
    const items = clipboardData.items;
    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i += 1) {
        if (items[i]?.kind === 'file') return true;
      }
    }
    return false;
  };

  const tryAttachFile = (composerEl, file) => {
    let dt = null;
    try {
      if (typeof DataTransfer !== 'function') return false;
      dt = new DataTransfer();
      dt.items.add(file);
    } catch {
      return false;
    }

    // 1) Primary attach: composer native <input type="file">
    try {
      const fileInput =
        composerEl?.querySelector?.('input[type="file"]') ||
        document.querySelector('[data-testid="agent-input-box"] input[type="file"]');
      if (fileInput) {
        fileInput.files = dt.files;
        const assigned = Boolean(fileInput.files && fileInput.files.length > 0);
        if (assigned) {
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
      }
    } catch {}

    // 2) Fallback attach: synthetic drop onto mention drop target or composer
    try {
      if (typeof DragEvent !== 'function') return false;
      const dropTarget =
        composerEl?.querySelector?.('[data-chat-mention-drop-target]') ||
        document.querySelector('[data-chat-mention-drop-target]') ||
        composerEl;
      if (!dropTarget) return false;
      const dropEv = new DragEvent('drop', {
        dataTransfer: dt,
        bubbles: true,
        cancelable: true,
      });
      dropTarget.dispatchEvent(dropEv);
      return Boolean(dropEv.defaultPrevented);
    } catch {
      return false;
    }
  };

  const onPaste = (ev) => {
    // Never hijack synthetic ClipboardEvent('paste') dispatches from other modules
    if (!enabled || Hakiaura.destroyed || !ev.isTrusted) return;

    const target = ev.target;
    const editor =
      target && typeof target.closest === 'function' ? target.closest(EDITOR_SELECTOR) : null;
    if (!editor) return;

    const cd = ev.clipboardData;
    if (!cd || hasClipboardFiles(cd)) return;

    const text = cd.getData('text/plain') || '';
    if (text.length < threshold) return;

    let file = null;
    try {
      file = new File([text], formatFileName(new Date()), { type: 'text/plain;charset=utf-8' });
    } catch {
      return;
    }

    const composerEl = getComposerEl(editor);
    if (tryAttachFile(composerEl, file)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  };

  document.addEventListener('paste', onPaste, true);

  const unsubEnabled = Hakiaura.onPrefChange(PREF_ENABLED, (val) => {
    enabled = Boolean(val);
  });
  const unsubThreshold = Hakiaura.onPrefChange(PREF_THRESHOLD, (val) => {
    threshold = normalizeThreshold(val);
  });

  Hakiaura.composerPaste = {
    formatFileName,
    getThreshold: () => threshold,
    isEnabled: () => enabled,
  };

  Hakiaura.registerCleanup(() => {
    unsubEnabled();
    unsubThreshold();
    document.removeEventListener('paste', onPaste, true);
    delete Hakiaura.composerPaste;
  });
})();
