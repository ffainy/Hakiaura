/*
 * Hakiaura Lazy Incremental Usage Rollup
 * - Strictly on-demand: zero background polling when the home stats card is closed.
 * - Primary index: read-only ~/.gemini/antigravity/conversation_summaries.db (node:sqlite)
 *   for full conversation list & parent_conversation_id (main vs subagent split).
 * - Fast data path: ~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl
 *   cached by (mtimeMs, size) in ~/.gemini/config/hakiaura/usage-rollup-cache.json.
 * - Gentle one-time LS fallback for historical conversations without transcript.jsonl.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { USER_CONFIG_DIR } from './theme-engine.mjs';

const CACHE_VERSION = 2;
const CACHE_FILE = join(USER_CONFIG_DIR, 'usage-rollup-cache.json');
const ANTIGRAVITY_DIR = join(homedir(), '.gemini', 'antigravity');
const SUMMARIES_DB = join(ANTIGRAVITY_DIR, 'conversation_summaries.db');
const BRAIN_DIR = join(ANTIGRAVITY_DIR, 'brain');

const HEATMAP_WEEKS = 26;
const BACKFILL_CONCURRENCY = 2;
const BACKFILL_MAX_PER_RUN = 12;

function toPositiveInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseTimestampMs(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (!raw) return 0;
  if (typeof raw === 'object' && raw.seconds != null) {
    const sec = Number(raw.seconds);
    return Number.isFinite(sec) && sec > 0 ? sec * 1000 : 0;
  }
  const str = String(raw).trim();
  if (!str) return 0;
  // SQLite timestamps look like "2026-12-21 21:39:58.439883+00:00"
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function toLocalDateKey(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function classifyModel(rawModel) {
  const raw = String(rawModel || '').trim();
  if (!raw || /^unknown$/i.test(raw)) {
    return { key: 'unknown', name: 'Unknown Model', tone: 'default' };
  }
  const lower = raw.toLowerCase();

  // Gemini 4 element family (normalize tiered / effort suffixes into clean model family)
  if (/\bneon\b/.test(lower)) {
    return { key: 'gemini-4-neon', name: 'Gemini 4 Neon', tone: 'neon' };
  }
  if (/\bhydrogen\b/.test(lower)) {
    return { key: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', tone: 'hydrogen' };
  }
  if (/\bcarbon\b/.test(lower)) {
    return { key: 'gemini-4-carbon', name: 'Gemini 4 Carbon', tone: 'carbon' };
  }
  if (/\bargon\b/.test(lower)) {
    return { key: 'gemini-4-argon', name: 'Gemini 4 Argon', tone: 'argon' };
  }
  if (/\bhelium\b/.test(lower)) {
    return { key: 'gemini-4-helium', name: 'Gemini Helium', tone: 'helium' };
  }

  // Claude family
  const claudeMatch = lower.match(/claude[-_\s]+(opus|sonnet|haiku)(?:[-_\s]+(\d+)(?:[-_.](\d+))?)?/i);
  if (claudeMatch) {
    const fam = claudeMatch[1].toLowerCase();
    const famTitle = fam.charAt(0).toUpperCase() + fam.slice(1);
    const ver = claudeMatch[2] ? (claudeMatch[3] ? ` ${claudeMatch[2]}.${claudeMatch[3]}` : ` ${claudeMatch[2]}`) : '';
    return {
      key: `claude-${fam}${ver ? '-' + ver.trim() : ''}`,
      name: `Claude ${famTitle}${ver}`,
      tone: fam,
    };
  }

  // Strip effort suffixes and prettify slug
  let cleaned = raw
    .replace(/\s*\((?:extra\s*high|xhigh|extra|high|medium|med|low|minimal|light|max|ultra|default)\)\s*/gi, ' ')
    .replace(/[-_](?:tiered[-_])?(?:extra[-_]?high|xhigh|extra|high|medium|med|low|minimal|light|max|ultra|default)$/i, '')
    .replace(/(?:[-_\s]+(?:\d{8}|\d{4}-\d{2}-\d{2}|(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|latest|preview))+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) cleaned = raw;
  if (/^[a-z0-9\s.]+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
  }
  cleaned = cleaned.replace(/\bDeepseek\b/g, 'DeepSeek');

  const tone = /\bgemini\b/.test(lower)
    ? 'gemini'
    : /\bopus\b/.test(lower)
      ? 'opus'
      : /\bsonnet\b/.test(lower)
        ? 'sonnet'
        : /\bhaiku\b/.test(lower)
          ? 'haiku'
          : /(?:^|[^a-z])deepseek(?=$|[^a-z])/.test(lower)
            ? 'deepseek'
            : 'default';

  return {
    key: cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: cleaned,
    tone,
  };
}

function emptyDayBucket() {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    total: 0,
    calls: 0,
    messages: 0,
    models: {},
  };
}

function addModelUsage(dayBucket, rawModel, input, output, cacheRead) {
  const total = input + output + cacheRead;
  dayBucket.input += input;
  dayBucket.output += output;
  dayBucket.cacheRead += cacheRead;
  dayBucket.total += total;
  dayBucket.calls += 1;

  const info = classifyModel(rawModel);
  let m = dayBucket.models[info.key];
  if (!m) {
    m = {
      key: info.key,
      name: info.name,
      tone: info.tone,
      input: 0,
      output: 0,
      cacheRead: 0,
      total: 0,
      calls: 0,
    };
    dayBucket.models[info.key] = m;
  }
  m.input += input;
  m.output += output;
  m.cacheRead += cacheRead;
  m.total += total;
  m.calls += 1;
}

function parseTranscriptJsonl(filePath, fallbackMs) {
  const raw = readFileSync(filePath, 'utf8');
  const days = {};
  const fallbackDate = toLocalDateKey(fallbackMs || Date.now());
  let lastModel = '';
  let start = 0;
  const len = raw.length;

  while (start < len) {
    let nl = raw.indexOf('\n', start);
    if (nl === -1) nl = len;
    const line = raw.slice(start, nl);
    start = nl + 1;
    if (line.length < 10) continue;

    // Fast pre-filter: skip tool output / system lines that have neither messages nor tokens
    const hasUser = line.includes('"USER_INPUT"');
    const hasPlanner = line.includes('"PLANNER_RESPONSE"');
    const hasTokens = line.includes('"input_tokens"') || line.includes('"output_tokens"') || line.includes('"cache_read_tokens"');
    if (!hasUser && !hasPlanner && !hasTokens) continue;

    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== 'object') continue;

    if (typeof obj.model === 'string' && obj.model.trim() && !/^unknown$/i.test(obj.model.trim())) {
      lastModel = obj.model.trim();
    }

    const tsMs = parseTimestampMs(obj.created_at) || fallbackMs || Date.now();
    const dateKey = toLocalDateKey(tsMs) || fallbackDate;
    if (!dateKey) continue;

    let bucket = days[dateKey];
    if (!bucket) {
      bucket = emptyDayBucket();
      days[dateKey] = bucket;
    }

    const type = String(obj.type || '');
    if (type === 'USER_INPUT' || type === 'PLANNER_RESPONSE') {
      bucket.messages += 1;
    }

    const input = toPositiveInt(obj.input_tokens);
    const output = toPositiveInt(obj.output_tokens);
    const cacheRead = toPositiveInt(obj.cache_read_tokens);
    if (input > 0 || output > 0 || cacheRead > 0) {
      const resolvedModel =
        (typeof obj.model === 'string' && obj.model.trim() && !/^unknown$/i.test(obj.model.trim())
          ? obj.model.trim()
          : lastModel) || (type === 'CHECKPOINT' ? '上下文压缩' : 'unknown');
      addModelUsage(bucket, resolvedModel, input, output, cacheRead);
    }
  }

  return days;
}

function readConversationIndex() {
  const list = new Map();

  // 1. Primary source: SQLite conversation_summaries.db
  if (existsSync(SUMMARIES_DB)) {
    let db = null;
    try {
      db = new DatabaseSync(SUMMARIES_DB, { readOnly: true });
      const rows = db.prepare(
        'SELECT conversation_id, step_count, last_modified_time, parent_conversation_id, last_user_input_time FROM conversation_summaries',
      ).all();
      for (const r of rows) {
        const id = String(r.conversation_id || '').trim();
        if (!id) continue;
        const parentId = String(r.parent_conversation_id || '').trim();
        const modMs = parseTimestampMs(r.last_modified_time) || parseTimestampMs(r.last_user_input_time) || 0;
        list.set(id, {
          id,
          stepCount: toPositiveInt(r.step_count),
          modifiedMs: modMs,
          parentId,
          subagent: Boolean(parentId),
        });
      }
    } catch {
      // Ignore SQLite read issues and fall back to brain directory scan
    } finally {
      try { db?.close(); } catch {}
    }
  }

  // 2. Merge any brain directories not yet present in SQLite
  if (existsSync(BRAIN_DIR)) {
    try {
      const entries = readdirSync(BRAIN_DIR, { withFileTypes: true });
      for (const d of entries) {
        if (!d.isDirectory()) continue;
        const id = d.name;
        if (!list.has(id)) {
          let mtimeMs = 0;
          try { mtimeMs = statSync(join(BRAIN_DIR, id)).mtimeMs; } catch {}
          list.set(id, {
            id,
            stepCount: 0,
            modifiedMs: Math.round(mtimeMs),
            parentId: '',
            subagent: false,
          });
        }
      }
    } catch {}
  }

  return list;
}

function loadCacheFromDisk() {
  try {
    if (!existsSync(CACHE_FILE)) return { version: CACHE_VERSION, records: {} };
    const parsed = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
    if (parsed && parsed.version === CACHE_VERSION && parsed.records && typeof parsed.records === 'object') {
      return parsed;
    }
  } catch {}
  return { version: CACHE_VERSION, records: {} };
}

function saveCacheToDisk(cache) {
  try {
    mkdirSync(dirname(CACHE_FILE), { recursive: true });
    const tmp = `${CACHE_FILE}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(cache), 'utf8');
    renameSync(tmp, CACHE_FILE);
  } catch {}
}

function shiftDateKey(nowDate, deltaDays) {
  const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + deltaDays);
  return toLocalDateKey(d.getTime());
}

function aggregateRange(records, minDateKey) {
  const activeDaySet = new Set();
  const modelMap = new Map();
  let sessions = 0;
  let mainSessions = 0;
  let subagentSessions = 0;
  let messages = 0;
  let totalTokens = 0;
  let mainTokens = 0;
  let subagentTokens = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;

  for (const rec of Object.values(records)) {
    if (!rec || !rec.days || typeof rec.days !== 'object') continue;
    let convActive = false;
    let convTokens = 0;

    for (const [dateKey, day] of Object.entries(rec.days)) {
      if (minDateKey && dateKey < minDateKey) continue;
      const dTotal = toPositiveInt(day.total);
      const dMsg = toPositiveInt(day.messages);
      if (dTotal <= 0 && dMsg <= 0) continue;

      convActive = true;
      activeDaySet.add(dateKey);
      convTokens += dTotal;
      messages += dMsg;
      totalTokens += dTotal;
      inputTokens += toPositiveInt(day.input);
      outputTokens += toPositiveInt(day.output);
      cacheReadTokens += toPositiveInt(day.cacheRead);

      if (day.models && typeof day.models === 'object') {
        for (const m of Object.values(day.models)) {
          if (!m || !m.key) continue;
          let agg = modelMap.get(m.key);
          if (!agg) {
            agg = {
              key: m.key,
              name: m.name || m.key,
              tone: m.tone || 'default',
              input: 0,
              output: 0,
              cacheRead: 0,
              total: 0,
              calls: 0,
            };
            modelMap.set(m.key, agg);
          }
          agg.input += toPositiveInt(m.input);
          agg.output += toPositiveInt(m.output);
          agg.cacheRead += toPositiveInt(m.cacheRead);
          agg.total += toPositiveInt(m.total);
          agg.calls += toPositiveInt(m.calls);
        }
      }
    }

    if (convActive) {
      sessions += 1;
      if (rec.subagent) {
        subagentSessions += 1;
        subagentTokens += convTokens;
      } else {
        mainSessions += 1;
        mainTokens += convTokens;
      }
    }
  }

  const promptTotal = inputTokens + cacheReadTokens;
  const cacheHitRate = promptTotal > 0 ? Number(((cacheReadTokens / promptTotal) * 100).toFixed(1)) : null;

  const mainPct = totalTokens > 0 ? Math.round((mainTokens / totalTokens) * 100) : 100;
  const subagentPct = totalTokens > 0 ? Math.max(0, 100 - mainPct) : 0;

  const models = [...modelMap.values()]
    .filter((m) => m.total > 0)
    .sort((a, b) => b.total - a.total)
    .map((m) => {
      const mPrompt = m.input + m.cacheRead;
      return {
        key: m.key,
        name: m.name,
        tone: m.tone,
        total: m.total,
        input: m.input,
        output: m.output,
        cacheRead: m.cacheRead,
        calls: m.calls,
        sharePct: totalTokens > 0 ? Number(((m.total / totalTokens) * 100).toFixed(1)) : 0,
        cacheHitRate: mPrompt > 0 ? Number(((m.cacheRead / mPrompt) * 100).toFixed(1)) : null,
      };
    });

  const topModel = models[0] ? { name: models[0].name, tone: models[0].tone, total: models[0].total, calls: models[0].calls } : null;

  return {
    sessions,
    mainSessions,
    subagentSessions,
    messages,
    totalTokens,
    mainTokens,
    subagentTokens,
    mainPct,
    subagentPct,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    activeDays: activeDaySet.size,
    cacheHitRate,
    topModel,
    models,
  };
}

function buildHeatmap(records, nowDate) {
  // Align last column to the current week (Sunday = row 0 .. Saturday = row 6)
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayDow = today.getDay(); // 0 = Sun .. 6 = Sat
  const endOfGrid = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - todayDow));
  const totalCells = HEATMAP_WEEKS * 7;
  const startOfGrid = new Date(endOfGrid.getFullYear(), endOfGrid.getMonth(), endOfGrid.getDate() - (totalCells - 1));
  const todayKey = toLocalDateKey(today.getTime());

  const dayTotals = new Map();
  for (const rec of Object.values(records)) {
    if (!rec?.days) continue;
    for (const [dateKey, day] of Object.entries(rec.days)) {
      const tok = toPositiveInt(day.total);
      const msg = toPositiveInt(day.messages);
      if (tok <= 0 && msg <= 0) continue;
      let agg = dayTotals.get(dateKey);
      if (!agg) {
        agg = { total: 0, messages: 0, sessions: 0 };
        dayTotals.set(dateKey, agg);
      }
      agg.total += tok;
      agg.messages += msg;
      agg.sessions += 1;
    }
  }

  const nonZero = [];
  const cells = [];
  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(startOfGrid.getFullYear(), startOfGrid.getMonth(), startOfGrid.getDate() + i);
    const key = toLocalDateKey(d.getTime());
    const future = key > todayKey;
    const agg = future ? null : dayTotals.get(key) || null;
    const total = agg?.total || 0;
    if (total > 0) nonZero.push(total);
    cells.push({
      date: key,
      total,
      messages: agg?.messages || 0,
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
      if (cell.future || cell.total <= 0) {
        cell.level = 0;
      } else if (cell.total <= q1) {
        cell.level = 1;
      } else if (cell.total <= q2) {
        cell.level = 2;
      } else if (cell.total <= q3) {
        cell.level = 3;
      } else {
        cell.level = 4;
      }
    }
  }

  return {
    weeks: HEATMAP_WEEKS,
    cells,
  };
}

export class HakiauraUsageRollup {
  constructor({ lsClient = null } = {}) {
    this.lsClient = lsClient;
    this.cache = null;
    this.backfillRunning = false;
  }

  ensureCache() {
    if (!this.cache) {
      this.cache = loadCacheFromDisk();
    }
    return this.cache;
  }

  buildReport(pendingBackfill = 0) {
    const cache = this.ensureCache();
    const now = new Date();
    const cutoff30d = shiftDateKey(now, -29);
    const cutoff7d = shiftDateKey(now, -6);

    return {
      updatedAt: Date.now(),
      totalTracked: Object.keys(cache.records).length,
      pendingBackfill,
      ranges: {
        all: aggregateRange(cache.records, ''),
        '30d': aggregateRange(cache.records, cutoff30d),
        '7d': aggregateRange(cache.records, cutoff7d),
      },
      heatmap: buildHeatmap(cache.records, now),
    };
  }

  async backfillViaLs(candidates, onUpdate) {
    if (this.backfillRunning || !this.lsClient || candidates.length === 0) return;
    this.backfillRunning = true;
    const cache = this.ensureCache();
    let dirty = false;

    try {
      const queue = candidates.slice(0, BACKFILL_MAX_PER_RUN);
      let cursor = 0;

      const worker = async () => {
        while (cursor < queue.length) {
          const item = queue[cursor++];
          try {
            const gmRes = await this.lsClient.call(
              'GetCascadeTrajectoryGeneratorMetadata',
              { cascadeId: item.id, generatorMetadataOffset: 0 },
              12000,
            );
            const gms = Array.isArray(gmRes?.generatorMetadata) ? gmRes.generatorMetadata : [];
            const days = {};
            const fallbackKey = toLocalDateKey(item.modifiedMs || Date.now());

            // Try to fetch step timestamps only if we have generator metadata
            const stepDates = new Map();
            let userMsgCount = 0;
            if (gms.length > 0) {
              try {
                const stRes = await this.lsClient.call(
                  'GetCascadeTrajectorySteps',
                  { cascadeId: item.id, stepOffset: 0 },
                  10000,
                );
                const steps = Array.isArray(stRes?.steps) ? stRes.steps : [];
                for (let i = 0; i < steps.length; i += 1) {
                  const s = steps[i];
                  const ms = parseTimestampMs(s?.metadata?.createdAt);
                  const dk = ms ? toLocalDateKey(ms) : fallbackKey;
                  if (dk) stepDates.set(i, dk);
                  const stype = String(s?.type || '');
                  if (stype.includes('USER_INPUT') || stype.includes('PLANNER_RESPONSE')) {
                    userMsgCount += 1;
                    if (dk) {
                      if (!days[dk]) days[dk] = emptyDayBucket();
                      days[dk].messages += 1;
                    }
                  }
                }
              } catch {}
            }

            for (const gm of gms) {
              const chat = gm?.chatModel;
              const usage = chat?.usage;
              if (!usage) continue;
              const input = toPositiveInt(usage.inputTokens);
              const output = toPositiveInt(usage.outputTokens);
              const cacheRead = toPositiveInt(usage.cacheReadTokens);
              if (input <= 0 && output <= 0 && cacheRead <= 0) continue;

              const idx = Array.isArray(gm.stepIndices) && gm.stepIndices.length > 0 ? Number(gm.stepIndices[0]) : -1;
              const dk = stepDates.get(idx) || fallbackKey;
              if (!dk) continue;
              if (!days[dk]) days[dk] = emptyDayBucket();
              const modelName = chat.modelDisplayName || usage.model || chat.model || 'unknown';
              addModelUsage(days[dk], modelName, input, output, cacheRead);
            }

            if (userMsgCount === 0 && gms.length > 0 && fallbackKey && days[fallbackKey]) {
              days[fallbackKey].messages = gms.length;
            }

            cache.records[item.id] = {
              source: 'ls',
              stepCount: item.stepCount,
              modifiedMs: item.modifiedMs,
              subagent: item.subagent,
              parentId: item.parentId,
              days,
            };
            dirty = true;
          } catch {
            // Mark empty/unreachable so we don't spin on dead trajectories
            if (!cache.records[item.id]) {
              cache.records[item.id] = {
                source: 'ls-empty',
                stepCount: item.stepCount,
                modifiedMs: item.modifiedMs,
                subagent: item.subagent,
                parentId: item.parentId,
                days: {},
              };
              dirty = true;
            }
          }
        }
      };

      const workers = [];
      for (let i = 0; i < Math.min(BACKFILL_CONCURRENCY, queue.length); i += 1) {
        workers.push(worker());
      }
      await Promise.allSettled(workers);

      if (dirty) {
        saveCacheToDisk(cache);
        if (typeof onUpdate === 'function') {
          const remaining = Math.max(0, candidates.length - queue.length);
          onUpdate(this.buildReport(remaining));
        }
      }
    } finally {
      this.backfillRunning = false;
    }
  }

  getReport({ force = false, onUpdate = null } = {}) {
    const cache = this.ensureCache();
    const index = readConversationIndex();
    let dirty = false;
    const backfillCandidates = [];

    for (const [id, info] of index.entries()) {
      const txPath = join(BRAIN_DIR, id, '.system_generated', 'logs', 'transcript.jsonl');
      const prev = cache.records[id];

      if (existsSync(txPath)) {
        let st;
        try {
          st = statSync(txPath);
        } catch {
          continue;
        }
        const mtimeMs = Math.round(st.mtimeMs);
        const size = st.size;
        const unchanged =
          !force &&
          prev &&
          prev.source === 'transcript' &&
          prev.mtimeMs === mtimeMs &&
          prev.size === size;

        if (unchanged) {
          if (prev.subagent !== info.subagent || prev.parentId !== info.parentId) {
            prev.subagent = info.subagent;
            prev.parentId = info.parentId;
            dirty = true;
          }
          continue;
        }

        try {
          const days = parseTranscriptJsonl(txPath, info.modifiedMs || mtimeMs);
          cache.records[id] = {
            source: 'transcript',
            mtimeMs,
            size,
            stepCount: info.stepCount,
            modifiedMs: info.modifiedMs || mtimeMs,
            subagent: info.subagent,
            parentId: info.parentId,
            days,
          };
          dirty = true;
        } catch {}
      } else if (info.stepCount > 0) {
        const unchanged =
          !force &&
          prev &&
          (prev.source === 'ls' || prev.source === 'ls-empty') &&
          prev.stepCount === info.stepCount &&
          prev.modifiedMs === info.modifiedMs;
        if (unchanged) {
          if (prev.subagent !== info.subagent || prev.parentId !== info.parentId) {
            prev.subagent = info.subagent;
            prev.parentId = info.parentId;
            dirty = true;
          }
          continue;
        }
        backfillCandidates.push(info);
      }
    }

    // Prune deleted conversations
    for (const id of Object.keys(cache.records)) {
      if (!index.has(id)) {
        delete cache.records[id];
        dirty = true;
      }
    }

    if (dirty) {
      saveCacheToDisk(cache);
    }

    const report = this.buildReport(backfillCandidates.length);
    if (backfillCandidates.length > 0 && this.lsClient) {
      // Kick off gentle background backfill without blocking initial render
      void this.backfillViaLs(backfillCandidates, onUpdate);
    }
    return report;
  }
}
