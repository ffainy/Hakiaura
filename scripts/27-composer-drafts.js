(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_KEY = 'composerDrafts';
  const STORAGE_KEY = 'hakiaura-composer-drafts-v1';
  const MAX_DRAFTS = 30;
  const SAVE_DEBOUNCE_MS = 300;

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let activeConvKey = '';
  let userEditedCurrentConv = false;
  let saveTimer = null;
  let restoreTimer = null;
  const submitClearTimers = new Set();
  let restoring = false;

  const resolveConvKey = () => {
    const cid = Hakiaura.resolveActiveCascadeId?.() || '';
    if (cid) return `c:${cid}`;
    if (document.querySelector('.agy-home')) return 'c:__home__';
    const pathKey = `${location.pathname || ''}${location.hash || ''}`.trim();
    return pathKey ? `p:${pathKey}` : 'c:__home__';
  };

  const readStore = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const writeStore = (map) => {
    try {
      const entries = Object.entries(map)
        .filter(([, v]) => v && typeof v.text === 'string' && v.text.trim().length > 0)
        .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
        .slice(0, MAX_DRAFTS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  };

  const readEditorPlainText = (ed) => {
    if (!ed) return '';
    return String(ed.innerText || ed.textContent || '')
      .replace(/\u200b|\ufeff/g, '')
      .replace(/\r\n/g, '\n');
  };

  const deleteDraftForKey = (key) => {
    if (!key) return;
    const map = readStore();
    if (key in map) {
      delete map[key];
      writeStore(map);
    }
  };

  const persistNow = () => {
    if (!enabled || !activeConvKey || restoring) return;
    const editor = Hakiaura.queryHost('editor');
    if (!editor) return;
    const text = readEditorPlainText(editor);
    const trimmed = text.trim();
    const map = readStore();

    if (!trimmed) {
      // Edit-intent gate: never erase an existing draft unless the user genuinely edited this conversation
      if (!userEditedCurrentConv) return;
      if (activeConvKey in map) {
        delete map[activeConvKey];
        writeStore(map);
      }
      return;
    }
    map[activeConvKey] = { text, ts: Date.now() };
    writeStore(map);
  };

  const scheduleSave = () => {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistNow();
    }, SAVE_DEBOUNCE_MS);
  };

  const scheduleSubmitClear = () => {
    const submittedKey = activeConvKey || resolveConvKey();
    if (!submittedKey) return;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    userEditedCurrentConv = true;
    const timer = setTimeout(() => {
      submitClearTimers.delete(timer);
      if (Hakiaura.destroyed) return;
      // If submitting transitioned away (e.g. Home -> new conversation UUID),
      // remove the submitted source draft directly by its captured key.
      if (activeConvKey !== submittedKey) {
        deleteDraftForKey(submittedKey);
        return;
      }
      const editor = Hakiaura.queryHost('editor');
      if (!editor || !readEditorPlainText(editor).trim()) {
        deleteDraftForKey(submittedKey);
      } else {
        persistNow();
      }
    }, 150);
    submitClearTimers.add(timer);
  };

  const restoreDraftIfEmpty = (convKey) => {
    if (!enabled || !convKey) return;
    const editor = Hakiaura.queryHost('editor');
    if (!editor) return;
    if (readEditorPlainText(editor).trim().length > 0) return;
    const map = readStore();
    const saved = map[convKey]?.text;
    if (!saved || !saved.trim()) return;

    restoring = true;
    try {
      Hakiaura.allowEditorFocus?.();
      editor.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', saved);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(pasteEvent);
      // Lexical processes paste asynchronously and calls preventDefault() synchronously.
      // Only fall back to execCommand when the synthetic paste was not consumed.
      if (!pasteEvent.defaultPrevented && !readEditorPlainText(editor).trim()) {
        document.execCommand?.('insertText', false, saved);
      }
    } catch {
      try {
        Hakiaura.allowEditorFocus?.();
        editor.focus();
        document.execCommand?.('insertText', false, saved);
      } catch {}
    } finally {
      setTimeout(() => {
        restoring = false;
      }, 60);
    }
  };

  const isTargetInEditor = (target) =>
    Boolean(target && typeof target.closest === 'function' && target.closest('[data-testid="agent-input-box"] [contenteditable="true"], [data-lexical-editor="true"]'));

  const onEditIntent = (ev) => {
    if (!enabled || restoring) return;
    if (!isTargetInEditor(ev.target)) return;
    userEditedCurrentConv = true;
    scheduleSave();
  };

  const onKeyDown = (ev) => {
    if (!enabled || restoring) return;
    if (!isTargetInEditor(ev.target)) return;
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      scheduleSubmitClear();
      return;
    }
    if (ev.key.length === 1 || ev.key === 'Backspace' || ev.key === 'Delete') {
      userEditedCurrentConv = true;
      scheduleSave();
    }
  };

  const onSendClick = (ev) => {
    if (!enabled) return;
    const btn = ev.target?.closest?.('[data-testid="send-button"], .agy-send-button');
    if (btn && !btn.disabled) {
      scheduleSubmitClear();
    }
  };

  const syncConversationContext = () => {
    if (!enabled || Hakiaura.destroyed) return;
    const nextKey = resolveConvKey();
    if (nextKey !== activeConvKey) {
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
        persistNow();
      }
      if (restoreTimer !== null) {
        clearTimeout(restoreTimer);
        restoreTimer = null;
      }
      activeConvKey = nextKey;
      userEditedCurrentConv = false;
      restoreTimer = setTimeout(() => {
        restoreTimer = null;
        if (!Hakiaura.destroyed && activeConvKey === nextKey) {
          restoreDraftIfEmpty(nextKey);
        }
      }, 90);
    }
  };

  document.addEventListener('beforeinput', onEditIntent, true);
  document.addEventListener('paste', onEditIntent, true);
  document.addEventListener('cut', onEditIntent, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('click', onSendClick, true);
  window.addEventListener('beforeunload', persistNow);

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
  });

  Hakiaura.subscribeSync(syncConversationContext);

  Hakiaura.registerCleanup(() => {
    unsubPref();
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (restoreTimer !== null) {
      clearTimeout(restoreTimer);
      restoreTimer = null;
    }
    for (const timer of submitClearTimers) {
      clearTimeout(timer);
    }
    submitClearTimers.clear();
    document.removeEventListener('beforeinput', onEditIntent, true);
    document.removeEventListener('paste', onEditIntent, true);
    document.removeEventListener('cut', onEditIntent, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onSendClick, true);
    window.removeEventListener('beforeunload', persistNow);
  });
})();
