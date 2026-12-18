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
  let restoring = false;

  const resolveConvKey = () => {
    try {
      const store = Hakiaura.findHostReduxStore?.();
      const state = store?.getState?.();
      const focused =
        state?.multiConvoLayout?.focusedPaneId ||
        state?.conversation?.activeCascadeId ||
        state?.cascade?.activeCascadeId ||
        '';
      if (focused) return `c:${focused}`;
    } catch {}
    const fromDom = document.querySelector('[data-cascade-id]')?.getAttribute('data-cascade-id');
    if (fromDom) return `c:${fromDom}`;
    const urlMatch = String(location.pathname || '').match(/\/c\/([a-zA-Z0-9_-]{8,})/);
    if (urlMatch) return `c:${urlMatch[1]}`;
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
      editor.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', saved);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(pasteEvent);
      if (!readEditorPlainText(editor).trim()) {
        document.execCommand?.('insertText', false, saved);
      }
    } catch {
      try {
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
      // User is submitting message; clear stored draft for this conv
      userEditedCurrentConv = true;
      setTimeout(() => {
        if (!Hakiaura.destroyed) persistNow();
      }, 120);
      return;
    }
    if (ev.key.length === 1 || ev.key === 'Backspace' || ev.key === 'Delete') {
      userEditedCurrentConv = true;
      scheduleSave();
    }
  };

  const onSendClick = (ev) => {
    if (!enabled) return;
    if (ev.target?.closest?.('[data-testid="send-button"]')) {
      userEditedCurrentConv = true;
      setTimeout(() => {
        if (!Hakiaura.destroyed) persistNow();
      }, 120);
    }
  };

  const syncConversationContext = () => {
    if (!enabled || Hakiaura.destroyed) return;
    const nextKey = resolveConvKey();
    if (nextKey !== activeConvKey) {
      activeConvKey = nextKey;
      userEditedCurrentConv = false;
      setTimeout(() => {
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
    document.removeEventListener('beforeinput', onEditIntent, true);
    document.removeEventListener('paste', onEditIntent, true);
    document.removeEventListener('cut', onEditIntent, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onSendClick, true);
    window.removeEventListener('beforeunload', persistNow);
  });
})();
