import { existsSync, readFileSync, watch } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STYLE_ID = 'agy-ui-tweaks-css';
const PLUGIN_NAME = 'agy-ui-tweaks';
const CSS_FILE = resolve(__dirname, '..', '..', 'custom.css');
const JS_FILE = resolve(__dirname, '..', '..', 'custom.js');
const POLL_MS = 3000;
const HEALTH_POLL_MS = 30_000;
const HEALTH_MAX_FAILURES = 4;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function resolveAppDataDir() {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support');
  }
  if (process.platform === 'win32') {
    return process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  }
  return process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
}

const PORT_FILE = join(resolveAppDataDir(), 'Antigravity', 'DevToolsActivePort');
const HOST_CONFIG_FILE = join(homedir(), '.gemini', 'config', 'config.json');

function httpGet(host, port, reqPath, timeoutMs = 2000) {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        hostname: host,
        port: Number(port),
        path: reqPath,
        method: 'GET',
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) {
            resolvePromise({ status, body });
          } else {
            reject(new Error(`HTTP ${status} from ${host}:${port}${reqPath}`));
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

function readActivePort() {
  try {
    const raw = readFileSync(PORT_FILE, 'utf8');
    const firstLine = raw.split(/\r?\n/)[0]?.trim() || '';
    const port = Number.parseInt(firstLine, 10);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

function isLoopbackHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isHostPageTarget(t) {
  if (!t || typeof t !== 'object' || !t.webSocketDebuggerUrl) return false;
  const type = String(t.type || '').trim().toLowerCase();
  if (type !== 'page') return false;
  const url = String(t.url || '').trim();
  const title = String(t.title || '').trim();
  if (!url) return false;
  if (/^(?:devtools|chrome|chrome-extension|data|about|blob|view-source|vscode-webview|plugin|agy-favicon|agy-browser):/i.test(url)) {
    return false;
  }
  if (/sharedProcess\.html/i.test(url)) return false;
  if (/(?:^|[/?#&=._-])wcvbrowser(?:[/?#&=._-]|$)/i.test(url) || /\bwcvbrowser\b/i.test(title)) {
    return false;
  }
  let pathname = url;
  try {
    pathname = new URL(url).pathname || '';
  } catch {}
  if (/\/sidecars?\//i.test(pathname)) return false;
  if (/^https?:/i.test(url)) {
    return isLoopbackHttpUrl(url);
  }
  return /^(?:file|vscode-file):\/\//i.test(url);
}

function isPluginEnabled() {
  try {
    const raw = readFileSync(HOST_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed?.plugins?.[PLUGIN_NAME]?.enabled !== false;
  } catch {
    return true;
  }
}

function readCss() {
  try {
    return readFileSync(CSS_FILE, 'utf8');
  } catch {
    return '';
  }
}

function readJs() {
  try {
    return readFileSync(JS_FILE, 'utf8');
  } catch {
    return '';
  }
}

function computeHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    this.onClose = null;
    this.listeners = new Map();

    ws.addEventListener('message', (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.method) {
        for (const cb of this.listeners.get(msg.method) || []) {
          try {
            cb(msg.params);
          } catch {}
        }
        return;
      }
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    });

    const handleClosed = () => {
      if (this.closed) return;
      this.closed = true;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('CDP connection closed'));
      }
      this.pending.clear();
      if (this.onClose) this.onClose();
    };
    ws.addEventListener('close', handleClosed);
    ws.addEventListener('error', handleClosed);
  }

  static connect(wsUrl, timeoutMs = 3000) {
    return new Promise((resolvePromise, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error('CDP connect timeout'));
      }, timeoutMs);
      ws.addEventListener(
        'open',
        () => {
          clearTimeout(timer);
          resolvePromise(new CdpSession(ws));
        },
        { once: true },
      );
      ws.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new Error('CDP connect failed'));
        },
        { once: true },
      );
    });
  }

  send(method, params = {}, timeoutMs = 5000) {
    if (this.closed) return Promise.reject(new Error('CDP connection closed'));
    const id = this.nextId++;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolvePromise, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: false,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res?.result?.value;
  }

  close() {
    if (!this.closed) {
      try {
        this.ws.close();
      } catch {}
    }
  }
}

function buildInjectExpression(css, js = '') {
  const jsHash = computeHash(js);
  const runtimeBlock = js.trim()
    ? `try {\n${js}\n} catch (err) { console.warn('[agy-ui-tweaks] runtime error:', err); }`
    : '';
  return `(() => {
    try {
      if (window.top !== window) return { status: 'skipped-subframe' };
    } catch {
      return { status: 'skipped-subframe' };
    }
    const styleId = ${JSON.stringify(STYLE_ID)};
    const css = ${JSON.stringify(css)};
    const jsHash = ${JSON.stringify(jsHash)};
    const hasHostMarker = () => Boolean(
      window.electronNative ||
      window.nativeStorage ||
      window.__APP_CONFIG__ ||
      document.querySelector('[data-testid="title-menu-bar"], [data-testid="sidebar-split"], .agy-home, link[href*="jetbox.css"]')
    );
    const applyStyle = () => {
      const targetParent = document.head || document.documentElement;
      if (!targetParent) return false;
      let style = document.getElementById(styleId);
      if (!style) {
        style = document.createElement('style');
        style.id = styleId;
      }
      if (style.textContent !== css) style.textContent = css;
      if (style.parentNode !== targetParent || targetParent.lastElementChild !== style) {
        targetParent.appendChild(style);
      }
      return true;
    };
    const applyRuntime = () => {
      if (globalThis.__agyUiTweaksRuntimeHash === jsHash) return;
      try { globalThis.__agyUiTweaksCleanup?.(); } catch {}
      globalThis.__agyUiTweaksRuntimeHash = jsHash;
      ${runtimeBlock}
    };
    const applyAll = () => {
      applyStyle();
      applyRuntime();
    };
    if (!hasHostMarker()) {
      if (document.readyState === 'loading') {
        if (!globalThis.__agyUiTweaksPendingReady) {
          globalThis.__agyUiTweaksPendingReady = true;
          document.addEventListener('DOMContentLoaded', () => {
            globalThis.__agyUiTweaksPendingReady = false;
            if (hasHostMarker()) applyAll();
          }, { once: true });
        }
        return { status: 'deferred' };
      }
      return { status: 'skipped-non-host' };
    }
    if (document.head || document.documentElement) {
      applyAll();
    } else {
      document.addEventListener('DOMContentLoaded', applyAll, { once: true });
    }
    return { status: 'ok' };
  })()`;
}

const REMOVE_EXPRESSION = `(() => {
  let hadRuntime = false;
  if (typeof globalThis.__agyUiTweaksCleanup === 'function') {
    hadRuntime = true;
    try { globalThis.__agyUiTweaksCleanup(); } catch {}
  }
  if ('__agyUiTweaksRuntimeHash' in globalThis) {
    hadRuntime = true;
    delete globalThis.__agyUiTweaksRuntimeHash;
  }
  const el = document.getElementById(${JSON.stringify(STYLE_ID)});
  const hadStyle = Boolean(el);
  if (el) el.remove();
  return { removed: Boolean(hadStyle || hadRuntime) };
})()`;

async function listHostTargets(port) {
  const res = await httpGet('127.0.0.1', port, '/json/list', 2000);
  const targets = JSON.parse(res.body);
  if (!Array.isArray(targets)) return [];
  return targets.filter(isHostPageTarget);
}

async function runCli(mode) {
  const port = readActivePort();
  if (!port) {
    console.error(`[${PLUGIN_NAME}] DevToolsActivePort not found at ${PORT_FILE}`);
    process.exit(1);
  }
  let targets;
  try {
    targets = await listHostTargets(port);
  } catch (err) {
    console.error(`[${PLUGIN_NAME}] Failed to query CDP on port ${port}: ${err?.message || err}`);
    process.exit(1);
  }
  if (targets.length === 0) {
    console.error(`[${PLUGIN_NAME}] No Antigravity host pages found on port ${port}`);
    process.exit(1);
  }

  const expr = mode === 'remove' ? REMOVE_EXPRESSION : buildInjectExpression(readCss(), readJs());
  let okCount = 0;
  for (const target of targets) {
    let session = null;
    try {
      session = await CdpSession.connect(target.webSocketDebuggerUrl);
      const res = await session.evaluate(expr);
      if (mode === 'remove') {
        console.log(`[${PLUGIN_NAME}] ${target.title || target.url}: removed=${Boolean(res?.removed)}`);
      } else {
        console.log(`[${PLUGIN_NAME}] ${target.title || target.url}: status=${res?.status || 'unknown'}`);
      }
      okCount += 1;
    } catch (err) {
      console.warn(`[${PLUGIN_NAME}] ${target.title || target.url}: failed (${err?.message || err})`);
    } finally {
      session?.close();
    }
  }
  process.exit(okCount > 0 ? 0 : 1);
}

function parseLsAddress(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    const parsed = new URL(text.includes('://') ? text : `http://${text}`);
    if (!parsed.hostname || !parsed.port) return null;
    return { host: parsed.hostname, port: Number(parsed.port) };
  } catch {
    return null;
  }
}

function startDaemon() {
  let stopping = false;
  let currentCss = readCss();
  let currentJs = readJs();
  const sessions = new Map();
  let pollTimer = null;
  let watchdogTimer = null;
  let cssWatcher = null;
  let cssDebounce = null;
  let healthFailures = 0;
  let polling = false;

  const injectSession = async (id, session) => {
    if (stopping || session.closed) return;
    try {
      await session.evaluate(buildInjectExpression(currentCss, currentJs));
    } catch {}
  };

  const removeFromAllSessions = async () => {
    const tasks = [];
    for (const { session } of sessions.values()) {
      if (session.closed) continue;
      tasks.push(session.evaluate(REMOVE_EXPRESSION).catch(() => {}));
    }
    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  };

  const closeAllSessions = () => {
    for (const [id, entry] of sessions.entries()) {
      entry.session.close();
      sessions.delete(id);
    }
  };

  const attachTarget = async (target) => {
    const id = target.id || target.webSocketDebuggerUrl;
    if (sessions.has(id) || stopping) return;
    let session = null;
    try {
      session = await CdpSession.connect(target.webSocketDebuggerUrl);
      if (stopping) {
        session.close();
        return;
      }
      sessions.set(id, { session, target });
      session.onClose = () => {
        if (sessions.get(id)?.session === session) {
          sessions.delete(id);
        }
      };
      await session.send('Page.enable').catch(() => {});
      await injectSession(id, session);
      session.on('Page.domContentEventFired', () => {
        void injectSession(id, session);
      });
      session.on('Page.loadEventFired', () => {
        void injectSession(id, session);
      });
    } catch {
      session?.close();
      if (sessions.get(id)?.session === session) {
        sessions.delete(id);
      }
    }
  };

  const poll = async () => {
    if (stopping || polling) return;
    polling = true;
    try {
      if (!isPluginEnabled()) {
        if (sessions.size > 0) {
          await removeFromAllSessions();
          closeAllSessions();
        }
        return;
      }
      const port = readActivePort();
      if (!port) {
        closeAllSessions();
        return;
      }
      let targets = [];
      try {
        targets = await listHostTargets(port);
      } catch {
        return;
      }
      const liveIds = new Set(targets.map((t) => t.id || t.webSocketDebuggerUrl));
      for (const [id, entry] of sessions.entries()) {
        if (!liveIds.has(id) || entry.session.closed) {
          entry.session.close();
          sessions.delete(id);
        }
      }
      for (const target of targets) {
        const id = target.id || target.webSocketDebuggerUrl;
        if (!sessions.has(id)) {
          await attachTarget(target);
        }
      }
    } finally {
      polling = false;
    }
  };

  const watchDir = dirname(CSS_FILE);
  const cssBase = basename(CSS_FILE);
  const jsBase = basename(JS_FILE);
  if (existsSync(watchDir)) {
    try {
      cssWatcher = watch(watchDir, { persistent: false }, (_event, filename) => {
        if (stopping) return;
        if (filename) {
          const name = String(filename);
          const isMatch = (targetBase) => (process.platform === 'win32'
            ? name.toLowerCase() === targetBase.toLowerCase()
            : name === targetBase);
          if (!isMatch(cssBase) && !isMatch(jsBase)) return;
        }
        if (cssDebounce !== null) clearTimeout(cssDebounce);
        cssDebounce = setTimeout(() => {
          cssDebounce = null;
          if (stopping || !isPluginEnabled()) return;
          const nextCss = readCss();
          const nextJs = readJs();
          if (nextCss !== currentCss || nextJs !== currentJs) {
            currentCss = nextCss;
            currentJs = nextJs;
            for (const [id, entry] of sessions.entries()) {
              void injectSession(id, entry.session);
            }
          }
        }, 150);
        cssDebounce.unref?.();
      });
      cssWatcher.on('error', (err) => {
        console.warn(`[${PLUGIN_NAME}] file watcher error:`, err?.message || err);
      });
    } catch (err) {
      console.warn(`[${PLUGIN_NAME}] failed to watch plugin dir:`, err?.message || err);
    }
  }

  // Keep pollTimer ref'd so the headless process stays alive without an HTTP server.
  pollTimer = setInterval(() => {
    void poll();
  }, POLL_MS);

  const ls = parseLsAddress(process.env.ANTIGRAVITY_LS_ADDRESS);
  if (ls) {
    watchdogTimer = setInterval(async () => {
      if (stopping) return;
      try {
        await httpGet(ls.host, ls.port, '/healthz', 3000);
        healthFailures = 0;
      } catch {
        healthFailures += 1;
        if (healthFailures >= HEALTH_MAX_FAILURES) {
          await shutdown('language server gone');
        }
      }
    }, HEALTH_POLL_MS);
    watchdogTimer.unref?.();
  }

  const shutdown = async (reason) => {
    if (stopping) return;
    stopping = true;
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (watchdogTimer !== null) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
    if (cssDebounce !== null) {
      clearTimeout(cssDebounce);
      cssDebounce = null;
    }
    try { cssWatcher?.close(); } catch {}
    await Promise.race([
      removeFromAllSessions(),
      new Promise((resolveTimeout) => setTimeout(resolveTimeout, 800)),
    ]);
    closeAllSessions();
    console.log(`[${PLUGIN_NAME}] stopping (${reason})`);
    process.exit(0);
  };

  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      void shutdown(sig);
    });
  }

  void poll();
}

if (process.argv.includes('--remove')) {
  void runCli('remove');
} else if (process.argv.includes('--once')) {
  void runCli('once');
} else {
  startDaemon();
}
