/*
 * Hakiaura Sidecar Language Server Incremental Monitor
 * - Connects to local Antigravity Language Server via host env (ANTIGRAVITY_LS_ADDRESS +
 *   ANTIGRAVITY_CSRF_TOKEN) with fallback to ~/.gemini/antigravity/daemon/hub_<port>.json.
 * - CSRF token stays strictly in Node memory (never logged, persisted, or sent to the renderer).
 * - Polls GetAllCascadeTrajectories + incremental GetCascadeTrajectorySteps (stepOffset with
 *   MAX_PENDING_LAG=6) + incremental GetCascadeTrajectoryGeneratorMetadata (focused conversation).
 * - Computes fine-grained tool category (reading/writing/running/searching/drawing/delegating/
 *   compacting/asking), live subagent/swarm counts, pending compaction context correction
 *   (tokenBreakdown fixedTokens + summaryTokens + postTokens), median TTFT, and stable TPS.
 * - Zero polling when no host window is injected or all windows are sleeping/hidden.
 *
 * Clean-room design inspired by KCFindstr/hagemi-pet-agy (MIT) @ 6555cf4.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SERVICE_PREFIX = '/exa.language_server_pb.LanguageServerService/';
const POLL_ACTIVE_MS = 1800;
const POLL_IDLE_MS = 5000;
const TAIL_STEPS = 40;
const MAX_PENDING_LAG = 6;
const QUICK_LOOK_MS = 120_000;
const CATEGORY_STALE_MS = 12_000;
const STATS_RECENT_WINDOW = 6;
const STATS_MIN_STREAM_S = 0.4;
const STATS_MIN_INTERVAL_MS = 2400;
const BIG_TURN_STEPS = 14;
const BIG_TURN_MS = 25_000;

const TOOL_CATEGORY = new Map(Object.entries({
  // Reading / exploring
  read_file: 'reading',
  view_file: 'reading',
  view_file_outline: 'reading',
  view_code_item: 'reading',
  view_content_chunk: 'reading',
  list_dir: 'reading',
  list_directory: 'reading',
  find_by_name: 'reading',
  grep_search: 'reading',
  code_search: 'reading',
  find_all_references: 'reading',
  read_resource: 'reading',
  list_resources: 'reading',
  // Writing / editing
  write_file: 'writing',
  write_to_file: 'writing',
  edit_file: 'writing',
  replace_file_content: 'writing',
  multi_replace_file_content: 'writing',
  edit_notebook: 'writing',
  // Terminal / execution
  run_command: 'running',
  command_status: 'running',
  send_command_input: 'running',
  read_terminal: 'running',
  execute_notebook: 'running',
  // Searching / web / browser
  search_web: 'searching',
  gemini_search: 'searching',
  read_url_content: 'searching',
  open_browser_url: 'searching',
  read_browser_page: 'searching',
  browser_subagent: 'searching',
  search_marketplace: 'searching',
  // Drawing / image generation
  generate_image: 'drawing',
  gemini_generate_image: 'drawing',
  // Swarm / subagent delegation
  invoke_subagent: 'delegating',
  define_subagent: 'delegating',
  manage_subagents: 'delegating',
  send_message: 'delegating',
  swarm: 'delegating',
  run_workflow: 'delegating',
  // Asking / approval
  ask_question: 'asking',
  ask_permission: 'asking',
}));

const QUIET_TOOLS = new Set([
  'manage_task',
  'schedule',
  'list_permissions',
  'task_boundary',
  'notify_user',
  'finish',
  'wait',
  'checkpoint',
  'update_focus',
  'update_steps',
]);

const COMPACT_COMMAND_RE = /^\/compact\b/i;
const FINAL_STEP_RE = /^(?:DONE|ERROR|CANCELED|CLEARED)$/;

function toolCategory(name) {
  if (!name || QUIET_TOOLS.has(name)) return null;
  const raw = String(name).trim();
  const known = TOOL_CATEGORY.get(raw);
  if (known) return known;
  const lower = raw.toLowerCase();
  if (/image|draw|paint|canvas|art/.test(lower)) return 'drawing';
  if (/subagent|delegate|swarm|workflow/.test(lower)) return 'delegating';
  if (/browser|web|url|fetch|search/.test(lower)) return 'searching';
  if (/write|edit|replace|patch|create/.test(lower)) return 'writing';
  if (/read|view|list|grep|find|glob/.test(lower)) return 'reading';
  if (/ask_/.test(lower)) return 'asking';
  return 'running';
}

function stepType(raw) {
  return String(raw || '').replace(/^CORTEX_STEP_TYPE_/, '');
}

function stepStatus(raw) {
  return String(raw || '').replace(/^CORTEX_STEP_STATUS_/, '');
}

function isFinalStep(raw) {
  const s = stepStatus(raw);
  return !s || FINAL_STEP_RE.test(s);
}

function parseMillis(val) {
  const ts = Date.parse(val || '');
  return Number.isFinite(ts) ? ts : 0;
}

function parseSeconds(val) {
  if (typeof val === 'number') return Number.isFinite(val) && val >= 0 ? val : null;
  const num = Number.parseFloat(String(val ?? ''));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function toCount(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function userInputText(userInput) {
  if (!userInput || typeof userInput !== 'object') return '';
  let text = '';
  for (const entry of userInput.items || []) {
    let part = '';
    if (typeof entry?.text === 'string') part = entry.text;
    else if (entry?.item?.slashCommand?.info?.name) part = `/${entry.item.slashCommand.info.name}`;
    else if (typeof entry?.item?.textBlock?.content === 'string') part = entry.item.textBlock.content;
    if (!part) continue;
    if (text && !/\s$/.test(text) && !/^\s/.test(part)) text += ' ';
    text += part;
  }
  return text.trim();
}

function isCompactInput(userInput, text) {
  if ((userInput?.items || []).some((entry) => entry?.item?.slashCommand?.info?.name?.toLowerCase() === 'compact')) {
    return true;
  }
  return COMPACT_COMMAND_RE.test(text);
}

function isFullCompaction(step) {
  if (stepType(step?.type) !== 'CHECKPOINT') return false;
  const st = stepStatus(step?.status);
  if (st && st !== 'DONE') return false;
  return step?.checkpoint?.intentOnly !== true;
}

function checkpointSummaryTokens(step) {
  const retries = Array.isArray(step?.metadata?.retryInfos) ? step.metadata.retryInfos : [];
  for (let i = retries.length - 1; i >= 0; i -= 1) {
    const usage = retries[i]?.usage;
    if (!usage) continue;
    const resp = toCount(usage.responseOutputTokens) || toCount(usage.responseTokens);
    if (resp > 0) return resp;
    const out = toCount(usage.outputTokens);
    const thinking = toCount(usage.thinkingOutputTokens);
    if (out > thinking) return out - thinking;
    if (out > 0) return out;
  }
  const ck = step?.checkpoint;
  if (!ck || typeof ck !== 'object') return 0;
  let bytes = 0;
  for (const key of ['userIntent', 'sessionSummary', 'codebaseSummary', 'summary']) {
    if (typeof ck[key] === 'string') bytes += Buffer.byteLength(ck[key], 'utf8');
  }
  return bytes > 0 ? Math.max(1, Math.floor(bytes / 4)) : 0;
}

function estimateStepTokens(step) {
  const type = stepType(step?.type);
  if (type === 'USER_INPUT') {
    const text = userInputText(step.userInput);
    return text ? Math.max(1, Math.floor(Buffer.byteLength(text, 'utf8') / 4)) : 0;
  }
  if (type === 'PLANNER_RESPONSE') {
    const out = toCount(step?.metadata?.modelUsage?.outputTokens);
    if (out > 0) return out;
    const text = step.plannerResponse?.modifiedResponse || step.plannerResponse?.response;
    return text ? Math.max(1, Math.floor(Buffer.byteLength(String(text), 'utf8') / 4)) : 0;
  }
  if (type === 'CHECKPOINT') return 0;
  const out = toCount(step?.metadata?.toolCallOutputTokens);
  if (out > 0) return out;
  const args = step?.metadata?.toolCall?.argumentsJson;
  return typeof args === 'string' && args ? Math.max(1, Math.floor(Buffer.byteLength(args, 'utf8') / 4)) : 0;
}

function fixedTokensFromBreakdown(windowMeta, usage) {
  const groups = Array.isArray(windowMeta?.tokenBreakdown?.groups) ? windowMeta.tokenBreakdown.groups : null;
  if (!groups || groups.length === 0) return null;
  let fixed = 0;
  let chatTokens = 0;
  let seenSystem = false;
  for (const group of groups) {
    const type = String(group?.type ?? '').toUpperCase();
    const tokens = toCount(group?.numTokens ?? group?.tokens);
    if (type === '7' || type.includes('CHAT_MESSAGES')) {
      chatTokens += tokens;
    } else {
      fixed += tokens;
      if (type === '1' || type === '2' || type.includes('SYSTEM_PROMPT') || type.includes('TOOLS')) {
        seenSystem = true;
      }
    }
  }
  if (!seenSystem && chatTokens > 0) {
    const apiInput = toCount(usage?.inputTokens) + toCount(usage?.cacheReadTokens);
    if (apiInput > chatTokens) fixed += apiInput - chatTokens;
  }
  return fixed;
}

function parseGeneratorCall(entry) {
  const chat = entry?.chatModel;
  if (!chat) return null;
  const usage = chat.usage || {};
  const start = chat.chatStartMetadata || {};
  const win = start.contextWindowMetadata || {};
  const stepIndices = Array.isArray(entry.stepIndices)
    ? entry.stepIndices.map(Number).filter(Number.isFinite)
    : [];
  const startStep = start.startStepIndex != null && start.startStepIndex !== '' && Number.isFinite(Number(start.startStepIndex))
    ? Number(start.startStepIndex)
    : null;
  const lastStep = stepIndices.length > 0 ? Math.max(...stepIndices) : startStep;
  const rawCk = start.checkpointIndex;
  const checkpointIndex = rawCk != null && rawCk !== '' && Number.isFinite(Number(rawCk))
    ? Number(rawCk)
    : null;
  const inputTokens = toCount(usage.inputTokens);
  const cacheReadTokens = toCount(usage.cacheReadTokens);
  const outputTokens = toCount(usage.outputTokens);
  return {
    modelDisplay: typeof chat.modelDisplayName === 'string' ? chat.modelDisplayName : '',
    routedModel: typeof usage.model === 'string' ? usage.model : (typeof chat.model === 'string' ? chat.model : ''),
    inputTokens,
    cacheReadTokens,
    outputTokens,
    ttft: parseSeconds(chat.timeToFirstToken ?? chat.timeToFirstTokenSeconds),
    stream: parseSeconds(chat.streamingDuration ?? chat.durationSeconds),
    contextUsed: toCount(win.estimatedTokensUsed) || null,
    contextMax: toCount(win.maxContextTokens) || null,
    checkpointIndex,
    lastStep,
    fixedTokens: fixedTokensFromBreakdown(win, usage),
  };
}

function isCompactionNewer(compaction, sizedCall) {
  if (!compaction) return false;
  if (!sizedCall) return true;
  if (compaction.checkpointIndex != null && sizedCall.checkpointIndex != null) {
    return compaction.checkpointIndex > sizedCall.checkpointIndex;
  }
  if (compaction.stepIndex != null && sizedCall.lastStep != null) {
    return compaction.stepIndex > sizedCall.lastStep;
  }
  return true;
}

function summarizeCalls(calls, compaction = null) {
  if (!Array.isArray(calls) || calls.length === 0) return null;
  const win = calls.slice(-STATS_RECENT_WINDOW);
  const timed = win.filter((c) => c.stream != null && c.stream >= STATS_MIN_STREAM_S && c.outputTokens > 0);
  const totalStream = timed.reduce((sum, c) => sum + c.stream, 0);
  const totalOut = timed.reduce((sum, c) => sum + c.outputTokens, 0);
  const tps = totalStream > 0 ? Math.round(totalOut / totalStream) : null;

  const ttfts = win
    .map((c) => c.ttft)
    .filter((v) => v != null && v > 0)
    .sort((a, b) => a - b);
  let ttftSec = null;
  if (ttfts.length > 0) {
    const mid = ttfts.length >> 1;
    const raw = ttfts.length % 2 ? ttfts[mid] : (ttfts[mid - 1] + ttfts[mid]) / 2;
    ttftSec = Number(raw.toFixed(1));
  }

  let totalPrompt = 0;
  let totalCacheRead = 0;
  for (const c of calls) {
    const inp = c.inputTokens + c.cacheReadTokens;
    if (inp > 0) {
      totalPrompt += inp;
      totalCacheRead += c.cacheReadTokens;
    }
  }
  const cachePct = totalPrompt > 500 ? Math.min(100, Math.round((totalCacheRead / totalPrompt) * 100)) : null;

  let sized = null;
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    if (calls[i].contextMax) {
      sized = calls[i];
      break;
    }
  }
  let usedTokens = sized?.contextUsed ?? null;
  const maxTokens = sized?.contextMax ?? null;
  let contextEstimated = false;
  if (compaction && isCompactionNewer(compaction, sized)) {
    const est = (sized?.fixedTokens || 0) + (compaction.summaryTokens || 0) + (compaction.postTokens || 0);
    if (est > 0) {
      usedTokens = est;
      contextEstimated = true;
    }
  }
  const ctxPct = maxTokens && usedTokens
    ? Math.min(100, Math.max(1, Math.round((usedTokens / maxTokens) * 100)))
    : null;

  let model = '';
  let routedModel = '';
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    if (!model && calls[i].modelDisplay) model = calls[i].modelDisplay;
    if (!routedModel && calls[i].routedModel) routedModel = calls[i].routedModel;
    if (model && routedModel) break;
  }

  return {
    model,
    routedModel,
    ctxPct,
    usedTokens,
    maxTokens,
    contextEstimated,
    cachePct,
    ttftSec,
    tps,
  };
}

function lsPost(host, port, csrf, method, body, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body || {});
    const req = httpRequest(
      {
        hostname: host,
        port: Number(port),
        method: 'POST',
        path: SERVICE_PREFIX + method,
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-codeium-csrf-token': csrf,
          'Content-Length': Buffer.byteLength(data),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { text += chunk; });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            const err = new Error(`${method} HTTP ${res.statusCode}`);
            err.status = res.statusCode;
            try {
              const parsed = JSON.parse(text);
              if (typeof parsed?.code === 'string') err.code = parsed.code;
            } catch {}
            reject(err);
            return;
          }
          try {
            resolve(text ? JSON.parse(text) : {});
          } catch {
            reject(new Error(`${method} malformed JSON`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`${method} timed out`)));
    req.on('error', reject);
    req.end(data);
  });
}

export function parseAddress(raw) {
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

async function discoverHubEndpoint() {
  const daemonDir = join(homedir(), '.gemini', 'antigravity', 'daemon');
  let entries;
  try {
    entries = readdirSync(daemonDir)
      .filter((name) => /^hub_.*\.json$/i.test(name))
      .map((name) => {
        const full = join(daemonDir, name);
        let mtimeMs = 0;
        try { mtimeMs = statSync(full).mtimeMs; } catch {}
        return { full, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, 10);
  } catch {
    return null;
  }
  for (const item of entries) {
    let hub;
    try {
      hub = JSON.parse(readFileSync(item.full, 'utf8'));
    } catch {
      continue;
    }
    const port = Number(hub?.httpPort);
    const csrf = hub?.csrfToken;
    if (!Number.isInteger(port) || port <= 0 || typeof csrf !== 'string' || !csrf) continue;
    try {
      await lsPost('127.0.0.1', port, csrf, 'GetStatus', {}, 1500);
      return { host: '127.0.0.1', port, csrf, fromHost: false };
    } catch {}
  }
  return null;
}

class LsClient {
  constructor(env = process.env) {
    this.endpoint = null;
    this.fromHost = false;
    this.hostFailures = 0;
    this.lastDiscoverAttempt = 0;
    const addr = parseAddress(env.ANTIGRAVITY_LS_ADDRESS);
    const csrf = typeof env.ANTIGRAVITY_CSRF_TOKEN === 'string' ? env.ANTIGRAVITY_CSRF_TOKEN.trim() : '';
    if (addr && csrf) {
      this.endpoint = { host: addr.host, port: addr.port, csrf, fromHost: true };
      this.fromHost = true;
    }
  }

  async ensureEndpoint() {
    if (this.endpoint) return this.endpoint;
    const now = Date.now();
    if (now - this.lastDiscoverAttempt < 10_000) return null;
    this.lastDiscoverAttempt = now;
    this.endpoint = await discoverHubEndpoint();
    if (this.endpoint) {
      this.fromHost = false;
      this.hostFailures = 0;
    }
    return this.endpoint;
  }

  async call(method, body = {}, timeoutMs = 8000) {
    const ep = await this.ensureEndpoint();
    if (!ep) return null;
    try {
      const res = await lsPost(ep.host, ep.port, ep.csrf, method, body, timeoutMs);
      this.hostFailures = 0;
      return res;
    } catch (err) {
      const isConnErr = err.status === 401 || err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET';
      if (isConnErr) {
        this.hostFailures += 1;
        if (!this.fromHost || this.hostFailures >= 3) {
          this.endpoint = null;
          this.fromHost = false;
        }
      }
      throw err;
    }
  }
}

class StepTail {
  constructor(ls, id, { offset = 0, since = 0, eventFrom = 0 } = {}) {
    this.ls = ls;
    this.id = id;
    this.offset = Math.max(0, offset);
    this.since = since;
    this.eventFrom = eventFrom;
    this.primed = false;
    this.seen = new Set();
    this.lastKnownSteps = offset;
    this.lastTool = null;
    this.lastCategory = null;
    this.lastCategoryAt = 0;
    this.turnCompacted = false;
    this.compaction = null;
  }

  async read(stepCount = null, rewindSince = Infinity) {
    if (typeof stepCount === 'number' && stepCount >= 0) {
      if (stepCount < this.offset && stepCount < this.lastKnownSteps) {
        this.offset = Math.max(0, stepCount - TAIL_STEPS);
        this.seen.clear();
        this.primed = false;
        this.compaction = null;
        this.since = rewindSince;
      }
      this.lastKnownSteps = stepCount;
    }
    let res;
    try {
      res = await this.ls.call('GetCascadeTrajectorySteps', { cascadeId: this.id, stepOffset: this.offset }, 8000);
    } catch {
      return [];
    }
    if (!res) return [];
    const steps = Array.isArray(res.steps) ? res.steps : [];
    const first = !this.primed;
    this.primed = true;
    const base = this.offset;
    const events = [];

    for (let i = 0; i < steps.length; i += 1) {
      const index = base + i;
      if (this.seen.has(index)) continue;
      const step = steps[i];
      if (!isFinalStep(step?.status)) continue;
      this.seen.add(index);
      const stepAt = parseMillis(step?.metadata?.createdAt);
      for (const ev of this.ingest(step, index)) {
        if (index >= this.eventFrom && (!first || stepAt >= this.since)) {
          events.push(ev);
        }
      }
    }

    const end = base + steps.length;
    const floor = end - MAX_PENDING_LAG;
    if (this.offset < floor) {
      for (const idx of this.seen) {
        if (idx < floor) this.seen.delete(idx);
      }
      this.offset = floor;
    }
    while (this.offset < end && this.seen.has(this.offset)) {
      this.seen.delete(this.offset);
      this.offset += 1;
    }
    return events;
  }

  ingest(step, index) {
    const events = [];
    const type = stepType(step?.type);
    const st = stepStatus(step?.status);
    const done = !st || st === 'DONE';
    const now = Date.now();

    if (type === 'USER_INPUT') {
      const text = userInputText(step.userInput);
      const compact = isCompactInput(step.userInput, text);
      this.turnCompacted = false;
      if (compact) {
        this.turnCompacted = true;
        this.lastCategory = 'compacting';
        this.lastCategoryAt = now;
        events.push({ type: 'compact', phase: 'start' });
      } else if (this.compaction && done) {
        this.compaction.postTokens += estimateStepTokens(step);
      }
    } else if (type === 'CHECKPOINT') {
      if (isFullCompaction(step)) {
        if (!this.turnCompacted) {
          events.push({ type: 'compact', phase: 'auto' });
        }
        this.turnCompacted = true;
        this.lastCategory = 'compacting';
        this.lastCategoryAt = now;
        const rawIdx = step?.checkpoint?.checkpointIndex;
        const checkpointIndex = rawIdx != null && rawIdx !== '' && Number.isFinite(Number(rawIdx)) ? Number(rawIdx) : null;
        const rawStep = step?.stepIndex;
        const stepIndex = rawStep != null && rawStep !== '' && Number.isFinite(Number(rawStep)) ? Number(rawStep) : index;
        this.compaction = {
          stepIndex,
          checkpointIndex,
          summaryTokens: checkpointSummaryTokens(step),
          postTokens: 0,
        };
      }
    } else if (type === 'PLANNER_RESPONSE') {
      if (done) this.compaction = null;
      for (const call of step.plannerResponse?.toolCalls || []) {
        const cat = toolCategory(call?.name);
        if (cat) {
          this.lastTool = call.name;
          this.lastCategory = cat;
          this.lastCategoryAt = now;
          events.push({ type: 'tool', name: call.name, category: cat });
        }
      }
    } else if (this.compaction && done) {
      this.compaction.postTokens += estimateStepTokens(step);
    }

    if (st === 'ERROR' || (type === 'ERROR_MESSAGE' && st !== 'CLEARED')) {
      events.push({ type: 'step_error' });
    }
    return events;
  }
}

export class HakiauraLsMonitor {
  constructor({ onSnapshot, env = process.env } = {}) {
    this.onSnapshot = typeof onSnapshot === 'function' ? onSnapshot : () => {};
    this.ls = new LsClient(env);
    this.active = false;
    this.polling = false;
    this.timer = null;
    this.conversations = null;
    this.tails = new Map();
    this.starts = new Map();
    this.statsEntries = new Map();
    this.focusedCascadeId = '';
    this.category = null;
    this.categoryAt = 0;
    this.lastTool = null;
    this.lastSig = '';
    this.lastSnapshot = null;
    this.connected = false;
  }

  setFocusedCascade(cascadeId) {
    const next = typeof cascadeId === 'string' ? cascadeId.trim() : '';
    if (next === this.focusedCascadeId) return;
    this.focusedCascadeId = next;
    if (this.active) this.scheduleSoon(80);
  }

  setActive(next) {
    const val = Boolean(next);
    if (val === this.active) return;
    this.active = val;
    if (!val) {
      if (this.timer !== null) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      return;
    }
    this.scheduleSoon(60);
  }

  getLatestSnapshot() {
    return this.lastSnapshot;
  }

  stop() {
    this.active = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.tails.clear();
    this.starts.clear();
    this.statsEntries.clear();
  }

  scheduleSoon(delayMs) {
    if (!this.active) return;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, Math.max(20, delayMs));
    this.timer.unref?.();
  }

  parseConversations(res) {
    const map = new Map();
    for (const [id, v] of Object.entries(res?.trajectorySummaries || {})) {
      const meta = v?.trajectoryMetadata || {};
      const running = /RUNNING|BUSY|CANCELING/.test(v?.status || '');
      map.set(id, {
        id,
        status: running ? 'running' : 'idle',
        steps: Number(v?.stepCount) || 0,
        modifiedAt: parseMillis(v?.lastModifiedTime),
        userInputAt: parseMillis(v?.lastUserInputTime),
        userInputStep: Number(v?.lastUserInputStepIndex) || 0,
        viewedAt: parseMillis(v?.annotations?.lastUserViewTime),
        parentId: meta.parentConversationId || null,
        waiting: Array.isArray(v?.waitingSteps) && v.waitingSteps.length > 0,
        termination: String(v?.latestExecutorTerminationReason || '').replace(/^EXECUTOR_TERMINATION_REASON_/, ''),
      });
    }
    return map;
  }

  resolveFocusedConversation(map) {
    if (this.focusedCascadeId) {
      if (map && map.has(this.focusedCascadeId)) {
        return map.get(this.focusedCascadeId);
      }
      // Allow querying historical conversations not currently present in GetAllCascadeTrajectories
      return {
        id: this.focusedCascadeId,
        status: 'idle',
        steps: 1,
        modifiedAt: 0,
        userInputAt: 0,
        userInputStep: 0,
        viewedAt: 0,
        parentId: null,
        waiting: false,
        termination: '',
        synthetic: true,
      };
    }
    if (!map || map.size === 0) return null;
    const roots = [...map.values()].filter((c) => !c.parentId);
    if (roots.length === 0) return null;
    roots.sort((a, b) => Math.max(b.viewedAt, b.userInputAt, b.modifiedAt) - Math.max(a.viewedAt, a.userInputAt, a.modifiedAt));
    return roots[0];
  }

  tailFor(conv, { before, firstPoll, now }) {
    let tail = this.tails.get(conv.id);
    if (tail) return tail;
    let offset = 0;
    let since = 0;
    let eventFrom = 0;
    if (firstPoll) {
      offset = Math.max(0, conv.steps - TAIL_STEPS);
      since = now - 15_000;
    } else if (before) {
      offset = Math.max(0, Math.min(before.steps, conv.steps - 1));
      eventFrom = before.steps;
    } else {
      offset = Math.max(0, conv.steps - TAIL_STEPS);
    }
    tail = new StepTail(this.ls, conv.id, { offset, since, eventFrom });
    this.tails.set(conv.id, tail);
    return tail;
  }

  async updateFocusedStats(focused, focusedTail, now) {
    if (!focused || focused.steps <= 0) return null;
    let entry = this.statsEntries.get(focused.id);
    if (!entry) {
      entry = { offset: 0, calls: [], lastFetchAt: 0, lastStepCount: -1 };
      this.statsEntries.set(focused.id, entry);
      if (this.statsEntries.size > 6) {
        const oldestKey = this.statsEntries.keys().next().value;
        if (oldestKey && oldestKey !== focused.id) this.statsEntries.delete(oldestKey);
      }
    }
    const shouldFetch =
      entry.calls.length === 0 ||
      focused.steps !== entry.lastStepCount ||
      (focused.status === 'running' && now - entry.lastFetchAt >= STATS_MIN_INTERVAL_MS);

    if (shouldFetch && now - entry.lastFetchAt >= (entry.calls.length === 0 ? 0 : STATS_MIN_INTERVAL_MS)) {
      entry.lastFetchAt = now;
      entry.lastStepCount = focused.steps;
      try {
        const res = await this.ls.call(
          'GetCascadeTrajectoryGeneratorMetadata',
          { cascadeId: focused.id, generatorMetadataOffset: entry.offset },
          8000,
        );
        const list = Array.isArray(res?.generatorMetadata) ? res.generatorMetadata : [];
        if (list.length > 0) {
          entry.offset += list.length;
          for (const raw of list) {
            const parsed = parseGeneratorCall(raw);
            if (parsed) entry.calls.push(parsed);
          }
          if (entry.calls.length > 48) {
            entry.calls.splice(0, entry.calls.length - 48);
          }
        }
      } catch {}
    }

    const summary = summarizeCalls(entry.calls, focusedTail?.compaction || null);
    if (!summary) return null;
    return { cascadeId: focused.id, ...summary };
  }

  emitDisconnected() {
    if (!this.connected && this.lastSnapshot?.connected === false) return;
    this.connected = false;
    const snapshot = {
      connected: false,
      ts: Date.now(),
      running: 0,
      subagents: 0,
      focusedSubagents: 0,
      waiting: false,
      category: null,
      lastTool: null,
      longestRunMs: 0,
      focusedId: this.focusedCascadeId || '',
      focusedRunning: false,
      focusedWaiting: false,
      focusedSteps: 0,
      focusedTurnSteps: 0,
      stats: null,
    };
    this.lastSnapshot = snapshot;
    this.lastSig = 'disconnected';
    this.onSnapshot({ ...snapshot, events: [] });
  }

  async tick() {
    if (!this.active || this.polling) return;
    this.polling = true;
    let anyRunning = false;
    let failed = false;
    try {
      const res = await this.ls.call('GetAllCascadeTrajectories', {}, 6000);
      if (!res) {
        failed = true;
        this.emitDisconnected();
        return;
      }
      this.consecutiveErrors = 0;
      const now = Date.now();
      const prev = this.conversations;
      const next = this.parseConversations(res);
      this.conversations = next;
      this.connected = true;

      const events = [];
      if (prev) {
        for (const [id, cur] of next) {
          const before = prev.get(id);
          const wasRunning = before?.status === 'running';
          const isRunning = cur.status === 'running';
          if (cur.parentId) {
            if (!wasRunning && isRunning) events.push({ type: 'subagent_start', id, parentId: cur.parentId });
            if (wasRunning && !isRunning) events.push({ type: 'subagent_done', id, parentId: cur.parentId });
            continue;
          }
          if (!wasRunning && isRunning) {
            this.starts.set(id, now);
          }
          if (wasRunning && !isRunning) {
            const elapsed = this.starts.has(id) ? now - this.starts.get(id) : 0;
            this.starts.delete(id);
            const deltaSteps = Math.max(0, cur.steps - (before?.steps || 0));
            const term = cur.termination;
            if (/ERROR|FAIL|EXCEPTION/.test(term)) {
              events.push({ type: 'turn_error', id });
            } else if (/CANCEL|ABORT|USER/.test(term)) {
              events.push({ type: 'turn_canceled', id });
            } else if (deltaSteps >= BIG_TURN_STEPS || elapsed >= BIG_TURN_MS) {
              events.push({ type: 'turn_done_big', id, steps: deltaSteps, elapsedMs: elapsed });
            } else {
              events.push({ type: 'turn_done', id, steps: deltaSteps, elapsedMs: elapsed });
            }
          }
        }
      }

      const all = [...next.values()];
      const runningAll = all.filter((c) => c.status === 'running');
      const roots = runningAll.filter((c) => !c.parentId);
      const subagents = runningAll.filter((c) => Boolean(c.parentId));
      anyRunning = runningAll.length > 0;

      for (const c of roots) {
        if (!this.starts.has(c.id)) this.starts.set(c.id, now);
      }

      // Inspect steps of running root conversations
      for (const conv of roots) {
        const before = prev?.get(conv.id);
        const tail = this.tailFor(conv, { before, firstPoll: !prev, now });
        const stepEvents = await tail.read(conv.steps, now - 15_000);
        for (const ev of stepEvents) {
          if (ev.type === 'tool') {
            this.category = ev.category;
            this.categoryAt = now;
            this.lastTool = ev.name;
          } else if (ev.type === 'compact') {
            this.category = 'compacting';
            this.categoryAt = now;
            events.push({ ...ev, id: conv.id });
          } else if (ev.type === 'step_error') {
            events.push({ ...ev, id: conv.id });
          }
        }
      }

      // Catch fast /compact commands that start & finish between two polls
      if (prev) {
        for (const conv of next.values()) {
          const before = prev.get(conv.id);
          if (conv.parentId || conv.status === 'running' || !before || before.status === 'running') continue;
          if (conv.steps <= before.steps && conv.modifiedAt <= before.modifiedAt) continue;
          const tail = this.tailFor(conv, { before, firstPoll: false, now });
          const stepEvents = await tail.read(conv.steps, now - 15_000);
          for (const ev of stepEvents) {
            if (ev.type === 'compact') {
              this.category = 'compacting';
              this.categoryAt = now;
              events.push({ ...ev, id: conv.id, quick: true });
            }
          }
        }
      }

      const focused = this.resolveFocusedConversation(next);
      if (focused && focused.status !== 'running' && focused.steps > 0 && !this.tails.has(focused.id)) {
        const tail = new StepTail(this.ls, focused.id, {
          offset: Math.max(0, focused.steps - TAIL_STEPS),
          since: Infinity,
          eventFrom: focused.steps,
        });
        this.tails.set(focused.id, tail);
        await tail.read(focused.steps);
      }

      // Prune stale starts for conversations that disappeared mid-run
      for (const id of this.starts.keys()) {
        if (!next.has(id)) this.starts.delete(id);
      }

      // Prune stale tails
      for (const id of this.tails.keys()) {
        const conv = next.get(id);
        if (conv?.status === 'running' || (focused && id === focused.id)) continue;
        if (conv && now - conv.modifiedAt < QUICK_LOOK_MS) continue;
        this.tails.delete(id);
      }

      if (!roots.length && !subagents.length && now - this.categoryAt > 5500) {
        this.category = null;
      }

      const focusedTail = focused ? this.tails.get(focused.id) : null;
      const stats = await this.updateFocusedStats(focused, focusedTail, now);

      // Count subagents belonging to focused conversation tree (or total)
      let focusedSubagents = 0;
      if (focused && subagents.length > 0) {
        const belongsToFocused = (conv) => {
          let cur = conv;
          let depth = 0;
          while (cur && cur.parentId && depth < 6) {
            if (cur.parentId === focused.id) return true;
            cur = next.get(cur.parentId);
            depth += 1;
          }
          return false;
        };
        focusedSubagents = subagents.filter(belongsToFocused).length;
      }

      const stale = now - this.categoryAt > CATEGORY_STALE_MS;
      const liveCategory = stale && this.category !== 'delegating' ? null : this.category;
      const longestRunMs = roots.reduce((max, c) => Math.max(max, now - (this.starts.get(c.id) || now)), 0);

      const snapshot = {
        connected: true,
        ts: now,
        running: roots.length,
        subagents: subagents.length,
        focusedSubagents,
        waiting: runningAll.some((c) => c.waiting),
        category: liveCategory,
        lastTool: this.lastTool,
        longestRunMs,
        focusedId: focused?.id || '',
        focusedRunning: focused?.status === 'running',
        focusedWaiting: Boolean(focused?.waiting),
        focusedSteps: focused?.steps || 0,
        focusedTurnSteps: focused ? Math.max(0, focused.steps - focused.userInputStep - 1) : 0,
        stats,
      };

      const sig = JSON.stringify({
        running: snapshot.running,
        subagents: snapshot.subagents,
        focusedSubagents: snapshot.focusedSubagents,
        waiting: snapshot.waiting,
        category: snapshot.category,
        lastTool: snapshot.lastTool,
        focusedId: snapshot.focusedId,
        focusedRunning: snapshot.focusedRunning,
        focusedWaiting: snapshot.focusedWaiting,
        stats: snapshot.stats,
      });

      this.lastSnapshot = snapshot;
      if (sig !== this.lastSig || events.length > 0) {
        this.lastSig = sig;
        this.onSnapshot({ ...snapshot, events });
      }
    } catch {
      failed = true;
      this.emitDisconnected();
    } finally {
      this.polling = false;
      if (this.active) {
        if (failed) {
          this.consecutiveErrors = Math.min(4, (this.consecutiveErrors || 0) + 1);
          const backoffMs = Math.min(30_000, POLL_IDLE_MS * (1 << (this.consecutiveErrors - 1)));
          this.scheduleSoon(backoffMs);
        } else {
          this.scheduleSoon(anyRunning ? POLL_ACTIVE_MS : POLL_IDLE_MS);
        }
      }
    }
  }
}
