/*
 * Hakiprism Local Loopback HTTP Client
 * - Serves Composer Telemetry HUD (`hud.snapshot`) with ETag caching.
 * - Serves Home Usage Stats as primary data source (`overview` + `quota.summary`),
 *   normalizing into Hakiaura's home-stats contract with graceful degradation to
 *   local `usageRollup` when Hakiprism is absent or unreachable.
 */
import { request as httpRequest } from 'node:http';
import { LOOPBACK_HOSTS } from './paths.mjs';
import { classifyModel } from './usage-rollup.mjs';

const PRISM_HUD_MIN_TTL_MS = 1400;
const HEATMAP_WEEKS = 26;

export function parseLoopbackPrismBase(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return null;
  try {
    const u = new URL(str);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = String(u.hostname || '').toLowerCase();
    if (!LOOPBACK_HOSTS.has(host)) return null;
    const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    const token = u.searchParams.get('token') || '';
    return { host: host === 'localhost' ? '127.0.0.1' : host, port, token };
  } catch {
    return null;
  }
}

export function postPrismApi(endpoint, route, params = {}, ifNoneMatch = '', timeoutMs = 4500) {
  return new Promise((resolvePromise, rejectPromise) => {
    const bodyObj = { route, params };
    if (ifNoneMatch) bodyObj.ifNoneMatch = ifNoneMatch;
    const bodyStr = JSON.stringify(bodyObj);
    const queryPath = endpoint.token
      ? `/api/prism/query?token=${encodeURIComponent(endpoint.token)}`
      : '/api/prism/query';
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr),
    };
    if (endpoint.token) {
      headers['X-Sidecar-Token'] = endpoint.token;
      headers.Authorization = `Bearer ${endpoint.token}`;
    }
    const req = httpRequest(
      {
        hostname: endpoint.host,
        port: endpoint.port,
        path: queryPath,
        method: 'POST',
        agent: false,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          if (raw.length < 4 * 1024 * 1024) raw += chunk;
        });
        res.on('end', () => {
          const etag = typeof res.headers?.etag === 'string' ? res.headers.etag : '';
          let parsed = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {}
          if ((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300 && parsed && typeof parsed === 'object') {
            resolvePromise({ status: res.statusCode, etag: etag || parsed.etag || '', data: parsed });
          } else {
            const err = new Error(parsed?.error || `HTTP ${res.statusCode || 0}`);
            err.status = res.statusCode || 0;
            rejectPromise(err);
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('Hakiprism request timed out')));
    req.on('error', rejectPromise);
    req.end(bodyStr);
  });
}

function toPosInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function toLocalDateKey(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function extractDailyMetrics(d) {
  if (!d || typeof d !== 'object') return { total: 0, messages: 0, calls: 0, sessions: 0 };
  const inp = toPosInt(d.input ?? d.inputTokens);
  const out = toPosInt(d.output ?? d.outputTokens);
  const cr = toPosInt(d.cacheRead ?? d.cacheReadTokens);
  const cw = toPosInt(d.cacheWrite ?? d.cacheWriteTokens);
  const total = toPosInt(d.total ?? d.totalTokens ?? d.tokens) || (inp + out + cr + cw);
  const messages = toPosInt(d.messages ?? d.turns);
  const calls = toPosInt(d.calls);
  const sessions = toPosInt(d.sessions ?? d.conversations);
  return { total, messages, calls, sessions };
}

export function normalizePrismRange(overview) {
  if (!overview || typeof overview !== 'object') return null;
  const kpi = overview.kpi || {};
  const inputTokens = toPosInt(kpi.inputTokens);
  const outputTokens = toPosInt(kpi.outputTokens);
  const cacheReadTokens = toPosInt(kpi.cacheReadTokens);
  const cacheWriteTokens = toPosInt(kpi.cacheWriteTokens);
  const totalTokens = toPosInt(kpi.totalTokens) || (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens);
  const sessions = toPosInt(kpi.sessions ?? kpi.conversations);
  const hasSplitSessions = typeof kpi.mainSessions === 'number' || typeof kpi.subagentSessions === 'number';
  const subagentSessions = toPosInt(kpi.subagentSessions);
  const mainSessions = hasSplitSessions
    ? toPosInt(kpi.mainSessions)
    : Math.max(0, sessions - subagentSessions);
  const messages = toPosInt(kpi.messages ?? kpi.turns);
  const calls = toPosInt(kpi.calls ?? kpi.plannerCalls);
  const promptTotal = inputTokens + cacheReadTokens + cacheWriteTokens;
  const cacheHitRate = typeof kpi.cacheHitRate === 'number' && Number.isFinite(kpi.cacheHitRate)
    ? kpi.cacheHitRate
    : (promptTotal > 0 ? Number(((cacheReadTokens / promptTotal) * 100).toFixed(1)) : null);

  const rawModels = Array.isArray(overview.models) ? overview.models : [];
  const mergedModels = new Map();
  for (const m of rawModels) {
    const info = classifyModel(m.model || m.displayName || m.name || m.id || 'unknown');
    let slot = mergedModels.get(info.key);
    if (!slot) {
      slot = { key: info.key, name: info.name, tone: info.tone, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, calls: 0 };
      mergedModels.set(info.key, slot);
    }
    const inp = toPosInt(m.input ?? m.inputTokens);
    const out = toPosInt(m.output ?? m.outputTokens);
    const cr = toPosInt(m.cacheRead ?? m.cacheReadTokens);
    const cw = toPosInt(m.cacheWrite ?? m.cacheWriteTokens);
    const tot = toPosInt(m.total ?? m.totalTokens) || (inp + out + cr + cw);
    slot.input += inp;
    slot.output += out;
    slot.cacheRead += cr;
    slot.cacheWrite += cw;
    slot.total += tot;
    slot.calls += toPosInt(m.calls ?? m.count);
  }
  const models = Array.from(mergedModels.values())
    .filter((m) => m.total > 0)
    .sort((a, b) => b.total - a.total)
    .map((m) => {
      const mPrompt = m.input + m.cacheRead + m.cacheWrite;
      return {
        ...m,
        sharePct: totalTokens > 0 ? Number(((m.total / totalTokens) * 100).toFixed(1)) : 0,
        cacheHitRate: mPrompt > 0 ? Number(((m.cacheRead / mPrompt) * 100).toFixed(1)) : null,
      };
    });

  const daily = Array.isArray(overview.dailySeries)
    ? overview.dailySeries
    : (Array.isArray(overview.daily) ? overview.daily : []);
  const activeDays = daily.filter((d) => {
    const m = extractDailyMetrics(d);
    return m.total > 0 || m.messages > 0 || m.calls > 0;
  }).length;

  const hasSplitTokens = typeof kpi.mainTokens === 'number' || typeof kpi.subagentTokens === 'number';
  const subagentTokens = toPosInt(kpi.subagentTokens);
  const mainTokens = hasSplitTokens
    ? toPosInt(kpi.mainTokens)
    : Math.max(0, totalTokens - subagentTokens);
  const mainPct = totalTokens > 0 ? Math.round((mainTokens / totalTokens) * 100) : 100;
  const subagentPct = totalTokens > 0 ? Math.max(0, 100 - mainPct) : 0;

  return {
    sessions,
    mainSessions,
    subagentSessions,
    messages,
    calls,
    totalTokens,
    mainTokens,
    subagentTokens,
    mainPct,
    subagentPct,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    costUsd: typeof kpi.costUsd === 'number' && Number.isFinite(kpi.costUsd) ? kpi.costUsd : 0,
    activeDays: toPosInt(kpi.activeDays) || activeDays,
    cacheHitRate,
    topModel: models[0] || null,
    models,
  };
}

export function buildHeatmapFromDaily(dailyList, nowDate = new Date()) {
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayDow = today.getDay();
  const endOfGrid = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - todayDow));
  const totalCells = HEATMAP_WEEKS * 7;
  const startOfGrid = new Date(endOfGrid.getFullYear(), endOfGrid.getMonth(), endOfGrid.getDate() - (totalCells - 1));
  const todayKey = toLocalDateKey(today.getTime());

  const byDate = new Map();
  for (const d of Array.isArray(dailyList) ? dailyList : []) {
    if (typeof d?.date !== 'string') continue;
    const m = extractDailyMetrics(d);
    const prev = byDate.get(d.date);
    if (prev) {
      prev.total += m.total;
      prev.messages += m.messages;
      prev.calls += m.calls;
      prev.sessions += m.sessions;
    } else {
      byDate.set(d.date, m);
    }
  }

  const nonZero = [];
  const cells = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(startOfGrid.getFullYear(), startOfGrid.getMonth(), startOfGrid.getDate() + i);
    const key = toLocalDateKey(dt.getTime());
    const future = key > todayKey;
    const agg = future ? null : byDate.get(key) || null;
    const total = agg?.total || 0;
    if (total > 0) nonZero.push(total);
    cells.push({
      date: key,
      total,
      messages: agg?.messages || 0,
      calls: agg?.calls || 0,
      sessions: agg?.sessions || 0,
      future,
      level: 0,
    });
  }

  if (nonZero.length > 0) {
    nonZero.sort((a, b) => a - b);
    const q1 = nonZero[Math.floor(nonZero.length * 0.25)] || 1;
    const q2 = nonZero[Math.floor(nonZero.length * 0.5)] || q1;
    const q3 = nonZero[Math.floor(nonZero.length * 0.8)] || q2;
    for (const cell of cells) {
      if (cell.future || cell.total <= 0) cell.level = 0;
      else if (cell.total <= q1) cell.level = 1;
      else if (cell.total <= q2) cell.level = 2;
      else if (cell.total <= q3) cell.level = 3;
      else cell.level = 4;
    }
  }

  return { weeks: HEATMAP_WEEKS, cells };
}

export function createPrismClient() {
  const prismHudCache = new Map();
  const prismHudInFlight = new Map();

  async function fetchPrismHudSnapshot({ baseUrl, conversationId = '', force = false, includeTotals = true, includeQuota = true }) {
    const endpoint = parseLoopbackPrismBase(baseUrl);
    if (!endpoint) return { ok: false, error: 'invalid_endpoint', conversationId: conversationId || null };

    const cacheKey = `${endpoint.port}|${conversationId || '__home__'}|${includeTotals ? 1 : 0}|${includeQuota ? 1 : 0}`;
    const now = Date.now();
    const cached = prismHudCache.get(cacheKey) || null;
    if (!force && cached && now - cached.fetchedAt < PRISM_HUD_MIN_TTL_MS) {
      return cached.payload;
    }
    if (prismHudInFlight.has(cacheKey)) {
      return prismHudInFlight.get(cacheKey);
    }

    const task = (async () => {
      try {
        const res = await postPrismApi(
          endpoint,
          'hud.snapshot',
          { conversationId, includeTotals, includeQuota, forceQuotaRefresh: Boolean(force) },
          !force && cached?.etag ? cached.etag : '',
          5000,
        );
        if (res.data?.unchanged && cached?.payload) {
          cached.fetchedAt = Date.now();
          return cached.payload;
        }
        const payload = res.data;
        prismHudCache.set(cacheKey, { fetchedAt: Date.now(), etag: res.etag || '', payload });
        if (prismHudCache.size > 12) {
          const oldest = prismHudCache.keys().next().value;
          if (oldest && oldest !== cacheKey) prismHudCache.delete(oldest);
        }
        return payload;
      } catch (err) {
        return cached?.payload || { ok: false, error: err?.message || 'prism_unavailable', conversationId: conversationId || null };
      } finally {
        prismHudInFlight.delete(cacheKey);
      }
    })();

    prismHudInFlight.set(cacheKey, task);
    return task;
  }

  /**
   * Home Stats primary/fallback provider:
   * 1) If Hakiprism is running (`prismBaseUrl`), query `overview` (all/30d/7d) directly from Hakiprism.
   * 2) Otherwise (or on failure), degrade gracefully to local `usageRollup.getReport()`.
   */
  async function fetchHomeUsageStats({ prismBaseUrl = '', usageRollup, force = false, onUpdate = null }) {
    const endpoint = parseLoopbackPrismBase(prismBaseUrl);
    if (endpoint) {
      try {
        const [allRes, d30Res, d7Res] = await Promise.all([
          postPrismApi(endpoint, 'overview', { range: 'all', includeSubagents: true }, '', 5000),
          postPrismApi(endpoint, 'overview', { range: '30d', includeSubagents: true }, '', 5000),
          postPrismApi(endpoint, 'overview', { range: '7d', includeSubagents: true }, '', 5000),
        ]);
        const rAll = normalizePrismRange(allRes?.data);
        const r30 = normalizePrismRange(d30Res?.data);
        const r7 = normalizePrismRange(d7Res?.data);
        if (rAll && r30 && r7) {
          const dailyForHeatmap = Array.isArray(allRes?.data?.heatmap) && allRes.data.heatmap.length > 0
            ? allRes.data.heatmap
            : (Array.isArray(allRes?.data?.dailySeries) ? allRes.data.dailySeries : allRes?.data?.daily);
          return {
            source: 'hakiprism',
            updatedAt: Date.now(),
            totalTracked: rAll.sessions,
            pendingBackfill: 0,
            ranges: { all: rAll, '30d': r30, '7d': r7 },
            heatmap: buildHeatmapFromDaily(dailyForHeatmap, new Date()),
          };
        }
      } catch {
        // Fall through to local usage-rollup degradation
      }
    }
    const localReport = usageRollup.getReport({ force: Boolean(force), onUpdate });
    return { source: 'local-rollup', ...localReport };
  }

  return {
    fetchPrismHudSnapshot,
    fetchHomeUsageStats,
    clearCache: () => prismHudCache.clear(),
  };
}
