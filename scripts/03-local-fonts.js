/*
 * Hakiaura Local Font Catalog, CJK Aliases, Weight Resolver & Name-Table Parser
 * - Uses the browser Local Font Access API (window.queryLocalFonts) ONLY on user
 *   gestures (settings open / picker open / refresh click), never silently at boot
 * - Falls back automatically to Hakiaura.requestSystemFonts(force) (Sidecar)
 * - Pure-JS DataView TTF/OTF/TTC `name` table parser reads only header + name slice
 *   via blob.slice(...) so multi-MB CJK fonts are never fully read into memory
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const NAME_CACHE_KEY = 'hakiaura-local-font-names-v1';
  const MAX_NAME_TABLE_BYTES = 1024 * 1024; // 1 MiB strict cap
  const MAX_SFNT_TABLES = 256;
  const HYDRATE_BATCH_SIZE = 4;
  const HYDRATE_DELAY_MS = 30;

  const TTC_MAGIC = 0x74746366; // 'ttcf'
  const NAME_TAG = 0x6e616d65; // 'name'
  const VALID_SFNT_VERSIONS = new Set([
    0x00010000, // TrueType
    0x4f54544f, // 'OTTO' (CFF/OpenType)
    0x74727565, // 'true' (Apple TrueType)
    0x74797031, // 'typ1'
  ]);

  const GENERIC_FAMILIES = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-serif',
    'ui-sans-serif',
    'ui-monospace',
    'ui-rounded',
    'emoji',
    'math',
    'fangsong',
  ]);

  // Built-in static CJK alias table (lowercase English CSS family -> { cn, tw })
  const STATIC_ALIASES = Object.freeze({
    // Windows CJK
    'microsoft yahei': Object.freeze({ cn: '微软雅黑', tw: '微軟雅黑' }),
    'microsoft yahei ui': Object.freeze({ cn: '微软雅黑 UI', tw: '微軟雅黑 UI' }),
    'simsun': Object.freeze({ cn: '宋体', tw: '宋體' }),
    'nsimsun': Object.freeze({ cn: '新宋体', tw: '新宋體' }),
    'simhei': Object.freeze({ cn: '黑体', tw: '黑體' }),
    'fangsong': Object.freeze({ cn: '仿宋', tw: '仿宋' }),
    'kaiti': Object.freeze({ cn: '楷体', tw: '楷體' }),
    'dengxian': Object.freeze({ cn: '等线', tw: '等線' }),
    'dengxian light': Object.freeze({ cn: '等线 Light', tw: '等線 Light' }),
    'microsoft jhenghei': Object.freeze({ cn: '微软正黑体', tw: '微軟正黑體' }),
    'microsoft jhenghei ui': Object.freeze({ cn: '微软正黑体 UI', tw: '微軟正黑體 UI' }),
    'mingliu': Object.freeze({ cn: '细明体', tw: '細明體' }),
    'pmingliu': Object.freeze({ cn: '新细明体', tw: '新細明體' }),
    'mingliu_hkscs': Object.freeze({ cn: '细明体_HKSCS', tw: '細明體_HKSCS' }),
    'dfkai-sb': Object.freeze({ cn: '标楷体', tw: '標楷體' }),
    'youyuan': Object.freeze({ cn: '幼圆', tw: '幼圓' }),
    'lisu': Object.freeze({ cn: '隶书', tw: '隸書' }),
    'stxinwei': Object.freeze({ cn: '华文新魏', tw: '華文新魏' }),
    'stxingkai': Object.freeze({ cn: '华文行楷', tw: '華文行楷' }),
    'stkaiti': Object.freeze({ cn: '华文楷体', tw: '華文楷體' }),
    'stsong': Object.freeze({ cn: '华文宋体', tw: '華文宋體' }),
    'stzhongsong': Object.freeze({ cn: '华文中宋', tw: '華文中宋' }),
    'stxihei': Object.freeze({ cn: '华文细黑', tw: '華文細黑' }),
    'stfangsong': Object.freeze({ cn: '华文仿宋', tw: '華文仿宋' }),
    // macOS CJK
    'pingfang sc': Object.freeze({ cn: '苹方-简', tw: '蘋方-簡' }),
    'pingfang tc': Object.freeze({ cn: '苹方-繁', tw: '蘋方-繁' }),
    'pingfang hk': Object.freeze({ cn: '苹方-港', tw: '蘋方-港' }),
    'hiragino sans gb': Object.freeze({ cn: '冬青黑体简体中文', tw: '冬青黑體簡體中文' }),
    'songti sc': Object.freeze({ cn: '宋体-简', tw: '宋體-簡' }),
    'songti tc': Object.freeze({ cn: '宋体-繁', tw: '宋體-繁' }),
    'kaiti sc': Object.freeze({ cn: '楷体-简', tw: '楷體-簡' }),
    'kaiti tc': Object.freeze({ cn: '楷体-繁', tw: '楷體-繁' }),
    'heiti sc': Object.freeze({ cn: '黑体-简', tw: '黑體-簡' }),
    'heiti tc': Object.freeze({ cn: '黑体-繁', tw: '黑體-繁' }),
    'yuanti sc': Object.freeze({ cn: '圆体-简', tw: '圓體-簡' }),
    'yuanti tc': Object.freeze({ cn: '圆体-繁', tw: '圓體-繁' }),
    'lantinghei sc': Object.freeze({ cn: '兰亭黑-简', tw: '蘭亭黑-簡' }),
    'lantinghei tc': Object.freeze({ cn: '兰亭黑-繁', tw: '蘭亭黑-繁' }),
    // Noto & Source Han
    'noto sans cjk sc': Object.freeze({ cn: '思源黑体 (Noto)', tw: '思源黑體 (Noto)' }),
    'noto sans cjk tc': Object.freeze({ cn: '思源黑体 繁 (Noto)', tw: '思源黑體 繁 (Noto)' }),
    'noto sans sc': Object.freeze({ cn: '思源黑体 SC', tw: '思源黑體 SC' }),
    'noto sans tc': Object.freeze({ cn: '思源黑体 TC', tw: '思源黑體 TC' }),
    'noto serif cjk sc': Object.freeze({ cn: '思源宋体 (Noto)', tw: '思源宋體 (Noto)' }),
    'noto serif cjk tc': Object.freeze({ cn: '思源宋体 繁 (Noto)', tw: '思源宋體 繁 (Noto)' }),
    'noto serif sc': Object.freeze({ cn: '思源宋体 SC', tw: '思源宋體 SC' }),
    'noto serif tc': Object.freeze({ cn: '思源宋体 TC', tw: '思源宋體 TC' }),
    'source han sans sc': Object.freeze({ cn: '思源黑体', tw: '思源黑體' }),
    'source han sans tc': Object.freeze({ cn: '思源黑体 繁', tw: '思源黑體 繁' }),
    'source han sans cn': Object.freeze({ cn: '思源黑体 CN', tw: '思源黑體 CN' }),
    'source han serif sc': Object.freeze({ cn: '思源宋体', tw: '思源宋體' }),
    'source han serif tc': Object.freeze({ cn: '思源宋体 繁', tw: '思源宋體 繁' }),
    'source han serif cn': Object.freeze({ cn: '思源宋体 CN', tw: '思源宋體 CN' }),
    // Open-source, vendor & coding CJK fonts
    'harmonyos sans sc': Object.freeze({ cn: '鸿蒙黑体', tw: '鴻蒙黑體' }),
    'misans': Object.freeze({ cn: '小米兰亭 (MiSans)', tw: 'MiSans' }),
    'alibaba puhuiti 2.0': Object.freeze({ cn: '阿里巴巴普惠体 2.0', tw: '阿里巴巴普惠體 2.0' }),
    'alibaba puhuiti 3.0': Object.freeze({ cn: '阿里巴巴普惠体 3.0', tw: '阿里巴巴普惠體 3.0' }),
    'lxgw wenkai': Object.freeze({ cn: '霞鹜文楷', tw: '霞鶩文楷' }),
    'lxgw wenkai screen': Object.freeze({ cn: '霞鹜文楷 屏幕阅读版', tw: '霞鶩文楷 螢幕閱讀版' }),
    'lxgw wenkai mono': Object.freeze({ cn: '霞鹜文楷 等宽', tw: '霞鶩文楷 等寬' }),
    'sarasa gothic sc': Object.freeze({ cn: '更纱黑体 SC', tw: '更紗黑體 SC' }),
    'sarasa term sc': Object.freeze({ cn: '更纱等宽 Term SC', tw: '更紗等寬 Term SC' }),
    'sarasa mono sc': Object.freeze({ cn: '更纱等宽 Mono SC', tw: '更紗等寬 Mono SC' }),
    'maple mono nf cn': Object.freeze({ cn: 'Maple Mono NF 中文', tw: 'Maple Mono NF 中文' }),
    'wenquanyi micro hei': Object.freeze({ cn: '文泉驿微米黑', tw: '文泉驛微米黑' }),
    'wenquanyi zen hei': Object.freeze({ cn: '文泉驿正黑', tw: '文泉驛正黑' }),
    // FangZheng
    'fzshusong-z01s': Object.freeze({ cn: '方正书宋简体', tw: '方正書宋簡體' }),
    'fzshusong-z01': Object.freeze({ cn: '方正书宋', tw: '方正書宋' }),
    'fzhei-b01s': Object.freeze({ cn: '方正黑体简体', tw: '方正黑體簡體' }),
    'fzhei-b01': Object.freeze({ cn: '方正黑体', tw: '方正黑體' }),
    'fzkai-z03s': Object.freeze({ cn: '方正楷体简体', tw: '方正楷體簡體' }),
    'fzfangsong-z02s': Object.freeze({ cn: '方正仿宋简体', tw: '方正仿宋簡體' }),
    'fzyaoti': Object.freeze({ cn: '方正姚体', tw: '方正姚體' }),
    'fzshuti': Object.freeze({ cn: '方正舒体', tw: '方正舒體' }),
  });

  const CJK_CANDIDATE_RE =
    /(?:[^\x00-\x7f]|\b(?:sc|tc|hk|cn|cjk|han|song|hei|kai|fang|ming|yahei|jhenghei|wenkai|sarasa|misans|harmony|puhuiti|noto|source|hanyi|alibaba|huawei|pingfang|hiragino|yuan|lanting|youyuan|dingtalk|youshe|smiley|lxgw|maple|wenquanyi|wqy|shangshou|zcool|huxiaobo|xiaowei|kuaile|zhuque|tsanger|yozai|xiaolai|gensen|genyo|genryu|chill|iansui|biaokai|unifont|dengxian|simsun|simhei|lisu)\b|^(?:fz|hy|st|df)[a-z0-9])/i;

  let destroyed = false;
  let cachedCatalog = null;
  let cachedSource = '';
  let cachedUpdatedAt = 0;
  let inFlightQuery = null;
  let hydrateTimer = null;
  let hydrateRunId = 0;
  let utf16BeDecoder = undefined;

  // In-memory cache: lowercase family -> { cn?, tw? } (empty object means probed, no localized name found)
  const nameCache = new Map();

  const loadNameCache = () => {
    try {
      const raw = globalThis.sessionStorage?.getItem?.(NAME_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      for (const [k, v] of Object.entries(parsed)) {
        if (!k || !v || typeof v !== 'object' || Array.isArray(v)) continue;
        const entry = {};
        if (typeof v.cn === 'string' && v.cn.trim()) entry.cn = v.cn.trim();
        if (typeof v.tw === 'string' && v.tw.trim()) entry.tw = v.tw.trim();
        nameCache.set(k.toLowerCase(), entry);
      }
    } catch {}
  };

  const saveNameCache = () => {
    try {
      const out = {};
      for (const [k, v] of nameCache.entries()) {
        out[k] = v;
      }
      globalThis.sessionStorage?.setItem?.(NAME_CACHE_KEY, JSON.stringify(out));
    } catch {}
  };

  loadNameCache();

  // ── Style-to-Weight Mapper ────────────────────────────────────────────────
  const styleToWeight = (style) => {
    const s = String(style || '').trim();
    if (!s) return 400;

    const numMatch = /(?:^|[^0-9])(100|200|300|400|500|600|700|800|900)(?=$|[^0-9])/.exec(s);
    if (numMatch) return Number(numMatch[1]);

    const lower = s.toLowerCase();
    if (/extra[\s_-]*light|ultra[\s_-]*light/.test(lower)) return 200;
    if (/extra[\s_-]*bold|ultra[\s_-]*bold/.test(lower)) return 800;
    if (/semi[\s_-]*bold|demi[\s_-]*bold/.test(lower)) return 600;
    if (/thin|hairline/.test(lower)) return 100;
    if (/light/.test(lower)) return 300;
    if (/medium/.test(lower)) return 500;
    if (/bold/.test(lower)) return 700;
    if (/black|heavy/.test(lower)) return 900;
    return 400;
  };

  const normalizeWeights = (weights) => {
    if (!Array.isArray(weights) || weights.length === 0) return [];
    const set = new Set();
    for (let i = 0; i < weights.length; i += 1) {
      const n = Number(weights[i]);
      if (Number.isFinite(n) && n >= 100 && n <= 900) {
        set.add(Math.round(n));
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  };

  const cleanFamilyToken = (raw) =>
    String(raw ?? '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .trim();

  const splitFamilyList = (input) => {
    const out = [];
    const items = Array.isArray(input) ? input : [input];
    for (let i = 0; i < items.length; i += 1) {
      const raw = String(items[i] ?? '');
      if (!raw.trim()) continue;
      const parts = raw.split(',');
      for (let j = 0; j < parts.length; j += 1) {
        const cleaned = cleanFamilyToken(parts[j]);
        if (!cleaned) continue;
        if (GENERIC_FAMILIES.has(cleaned.toLowerCase())) continue;
        out.push(cleaned);
      }
    }
    return out;
  };

  // ── Pure-JS TTF/OTF/TTC `name` Table Parser ───────────────────────────────
  const toDataView = (buffer) => {
    if (!buffer) return null;
    if (buffer instanceof DataView) return buffer;
    if (buffer instanceof ArrayBuffer) return new DataView(buffer);
    if (ArrayBuffer.isView(buffer)) {
      return new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    }
    return null;
  };

  const getUtf16BeDecoder = () => {
    if (utf16BeDecoder !== undefined) return utf16BeDecoder;
    try {
      utf16BeDecoder = typeof TextDecoder === 'function' ? new TextDecoder('utf-16be') : null;
    } catch {
      utf16BeDecoder = null;
    }
    return utf16BeDecoder;
  };

  const decodeUtf16BE = (view, byteOffset, byteLength) => {
    const evenLen = byteLength - (byteLength % 2);
    if (evenLen <= 0 || byteOffset < 0 || byteOffset + evenLen > view.byteLength) return '';
    const dec = getUtf16BeDecoder();
    if (dec) {
      try {
        const slice = new Uint8Array(view.buffer, view.byteOffset + byteOffset, evenLen);
        return dec.decode(slice).replace(/\0+/g, '').trim();
      } catch {}
    }
    let out = '';
    for (let i = 0; i < evenLen; i += 2) {
      const code = view.getUint16(byteOffset + i, false);
      if (code !== 0) out += String.fromCharCode(code);
    }
    return out.trim();
  };

  const parseRawNameTable = (view, tableOffset, tableLength) => {
    if (tableLength < 6 || tableLength > MAX_NAME_TABLE_BYTES) return null;
    if (tableOffset < 0 || tableOffset + tableLength > view.byteLength) return null;

    const count = view.getUint16(tableOffset + 2, false);
    const storageOffset = view.getUint16(tableOffset + 4, false);
    if (count === 0 || storageOffset > tableLength) return null;

    const storageBase = tableOffset + storageOffset;
    const tableEnd = tableOffset + tableLength;
    let cn = '';
    let cnPri = 0;
    let tw = '';
    let twPri = 0;

    for (let i = 0; i < count; i += 1) {
      const recPos = tableOffset + 6 + i * 12;
      if (recPos + 12 > tableEnd) break;

      const platformId = view.getUint16(recPos, false);
      const encodingId = view.getUint16(recPos + 2, false);
      const languageId = view.getUint16(recPos + 4, false);
      const nameId = view.getUint16(recPos + 6, false);
      const strLength = view.getUint16(recPos + 8, false);
      const strOffset = view.getUint16(recPos + 10, false);

      if (nameId !== 1 && nameId !== 16) continue;
      const isWinUnicode = platformId === 3 && (encodingId === 1 || encodingId === 10);
      const isUnicode = platformId === 0;
      if (!isWinUnicode && !isUnicode) continue;

      const isCn = languageId === 2052; // 0x0804 zh-CN
      const isTw = languageId === 1028 || languageId === 3076; // 0x0404 zh-TW / 0x0C04 zh-HK
      if (!isCn && !isTw) continue;

      const pri = nameId === 16 ? 2 : 1;
      if (isCn && pri <= cnPri) continue;
      if (isTw && pri <= twPri) continue;

      const strStart = storageBase + strOffset;
      if (strLength < 2 || strStart < storageBase || strStart + strLength > tableEnd) continue;

      const decoded = decodeUtf16BE(view, strStart, strLength);
      if (!decoded) continue;

      if (isCn) {
        cn = decoded;
        cnPri = pri;
      } else if (isTw) {
        tw = decoded;
        twPri = pri;
      }
      if (cnPri === 2 && twPri === 2) break;
    }

    if (!cn && !tw) return null;
    const out = {};
    if (cn) out.cn = cn;
    if (tw) out.tw = tw;
    return out;
  };

  const locateNameTableRecord = (view, sfntOffset) => {
    if (sfntOffset < 0 || sfntOffset + 12 > view.byteLength) return null;
    const version = view.getUint32(sfntOffset, false);
    if (!VALID_SFNT_VERSIONS.has(version)) return null;
    const numTables = view.getUint16(sfntOffset + 4, false);
    if (numTables === 0 || numTables > MAX_SFNT_TABLES) return null;

    const dirStart = sfntOffset + 12;
    const dirEnd = dirStart + numTables * 16;
    if (dirEnd > view.byteLength) return null;

    for (let i = 0; i < numTables; i += 1) {
      const rec = dirStart + i * 16;
      const tag = view.getUint32(rec, false);
      if (tag === NAME_TAG) {
        const offset = view.getUint32(rec + 8, false);
        const length = view.getUint32(rec + 12, false);
        if (length === 0 || length > MAX_NAME_TABLE_BYTES) return null;
        return { offset, length };
      }
    }
    return null;
  };

  const parseFontNameTable = (buffer, options = null) => {
    try {
      const view = toDataView(buffer);
      if (!view || view.byteLength < 6) return null;

      if (options && options.isRawNameTable) {
        return parseRawNameTable(view, 0, view.byteLength);
      }

      if (view.byteLength < 12) return null;
      let sfntOffset = 0;
      const firstTag = view.getUint32(0, false);
      if (firstTag === TTC_MAGIC) {
        if (view.byteLength < 16) return null;
        const numFonts = view.getUint32(8, false);
        if (numFonts === 0) return null;
        sfntOffset = view.getUint32(12, false);
      }

      const rec = locateNameTableRecord(view, sfntOffset);
      if (!rec) return null;
      if (rec.offset + rec.length > view.byteLength) return null;
      return parseRawNameTable(view, rec.offset, rec.length);
    } catch {
      return null;
    }
  };

  const parseFontBlobNames = async (blob) => {
    try {
      if (!blob || typeof blob.slice !== 'function') return null;
      const size = Number(blob.size);
      if (!Number.isFinite(size) || size < 12) return null;

      const headerLen = Math.min(16, size);
      const headerView = new DataView(await blob.slice(0, headerLen).arrayBuffer());
      let sfntOffset = 0;
      if (headerView.byteLength >= 4 && headerView.getUint32(0, false) === TTC_MAGIC) {
        if (headerView.byteLength < 16) return null;
        const numFonts = headerView.getUint32(8, false);
        if (numFonts === 0) return null;
        sfntOffset = headerView.getUint32(12, false);
      }

      if (sfntOffset < 0 || sfntOffset + 12 > size) return null;
      const sfntView = new DataView(await blob.slice(sfntOffset, sfntOffset + 12).arrayBuffer());
      const version = sfntView.getUint32(0, false);
      if (!VALID_SFNT_VERSIONS.has(version)) return null;
      const numTables = sfntView.getUint16(4, false);
      if (numTables === 0 || numTables > MAX_SFNT_TABLES) return null;

      const dirStart = sfntOffset + 12;
      const dirSize = numTables * 16;
      if (dirStart + dirSize > size) return null;

      const dirView = new DataView(await blob.slice(dirStart, dirStart + dirSize).arrayBuffer());
      let nameOffset = 0;
      let nameLength = 0;
      for (let i = 0; i < numTables; i += 1) {
        const rec = i * 16;
        if (dirView.getUint32(rec, false) === NAME_TAG) {
          nameOffset = dirView.getUint32(rec + 8, false);
          nameLength = dirView.getUint32(rec + 12, false);
          break;
        }
      }
      if (nameLength <= 0 || nameLength > MAX_NAME_TABLE_BYTES) return null;
      if (nameOffset < 0 || nameOffset + nameLength > size) return null;

      const nameBuf = await blob.slice(nameOffset, nameOffset + nameLength).arrayBuffer();
      return parseFontNameTable(nameBuf, { isRawNameTable: true });
    } catch {
      return null;
    }
  };

  // ── Alias Enrichment & Normalization ──────────────────────────────────────
  const lookupAliases = (family) => {
    const key = String(family || '').trim().toLowerCase();
    if (!key) return null;
    const staticEntry = Object.prototype.hasOwnProperty.call(STATIC_ALIASES, key)
      ? STATIC_ALIASES[key]
      : null;
    const cachedEntry = nameCache.get(key) || null;
    if (!staticEntry && !cachedEntry) return null;
    const cn = (staticEntry && staticEntry.cn) || (cachedEntry && cachedEntry.cn) || '';
    const tw = (staticEntry && staticEntry.tw) || (cachedEntry && cachedEntry.tw) || '';
    if (!cn && !tw) return null;
    const out = {};
    if (cn) out.cn = cn;
    if (tw) out.tw = tw;
    return out;
  };

  const normalizeItem = (raw, fallbackSource = 'sidecar') => {
    if (typeof raw === 'string') {
      const family = raw.trim();
      if (!family) return null;
      const aliases = lookupAliases(family);
      const item = { family, weights: [], source: fallbackSource };
      if (aliases?.cn) item.cn = aliases.cn;
      if (aliases?.tw) item.tw = aliases.tw;
      return item;
    }
    if (!raw || typeof raw !== 'object') return null;
    const family = String(raw.family ?? '').trim();
    if (!family) return null;
    const source = raw.source === 'local-api' ? 'local-api' : fallbackSource;
    const weights = normalizeWeights(raw.weights);
    const aliases = lookupAliases(family);
    const cn = (typeof raw.cn === 'string' && raw.cn.trim()) || aliases?.cn || '';
    const tw = (typeof raw.tw === 'string' && raw.tw.trim()) || aliases?.tw || '';
    const item = { family, weights, source };
    if (cn) item.cn = cn;
    if (tw) item.tw = tw;
    return item;
  };

  const enrichWithAliases = (items) => {
    if (!Array.isArray(items)) return [];
    const out = [];
    for (let i = 0; i < items.length; i += 1) {
      const normalized = normalizeItem(items[i], items[i]?.source || 'sidecar');
      if (normalized) out.push(normalized);
    }
    return out;
  };

  const normalizePayload = (payload) => {
    const items = [];
    const byFamily = new Map();
    if (!payload || typeof payload !== 'object') {
      return { items, byFamily };
    }
    const defaultSource = payload.source === 'local-api' ? 'local-api' : 'sidecar';
    const sourceList = Array.isArray(payload.catalog) && payload.catalog.length > 0
      ? payload.catalog
      : (Array.isArray(payload.fonts) ? payload.fonts : []);

    for (let i = 0; i < sourceList.length; i += 1) {
      const item = normalizeItem(sourceList[i], defaultSource);
      if (!item) continue;
      const key = item.family.toLowerCase();
      if (byFamily.has(key)) continue;
      byFamily.set(key, item);
      items.push(item);
    }
    return { items, byFamily };
  };

  // ── Catalog Accessors ─────────────────────────────────────────────────────
  const getActiveNormalized = () => {
    const sysState = Hakiaura.getSystemFonts?.() || null;
    if (sysState?.ok) {
      return normalizePayload(sysState);
    }
    if (Array.isArray(cachedCatalog) && cachedCatalog.length > 0) {
      return normalizePayload({
        catalog: cachedCatalog,
        source: cachedSource || 'local-api',
      });
    }
    return { items: [], byFamily: new Map() };
  };

  const getCatalog = () => getActiveNormalized().items;

  const getItem = (family) => {
    const cleaned = cleanFamilyToken(family).toLowerCase();
    if (!cleaned) return null;
    return getActiveNormalized().byFamily.get(cleaned) || null;
  };

  const getWeightsForFamily = (family) => {
    const item = getItem(family);
    return item ? item.weights.slice() : [];
  };

  const resolveInstalledWeights = (familyNames) => {
    const names = splitFamilyList(familyNames);
    if (names.length === 0) return [];
    const { byFamily } = getActiveNormalized();
    const union = new Set();
    for (let i = 0; i < names.length; i += 1) {
      const item = byFamily.get(names[i].toLowerCase());
      if (!item || !Array.isArray(item.weights) || item.weights.length === 0) continue;
      for (let j = 0; j < item.weights.length; j += 1) {
        union.add(item.weights[j]);
      }
    }
    return Array.from(union).sort((a, b) => a - b);
  };

  // ── Lazy Batched CJK Name-Table Hydration ─────────────────────────────────
  const cancelHydration = () => {
    hydrateRunId += 1;
    if (hydrateTimer !== null) {
      clearTimeout(hydrateTimer);
      hydrateTimer = null;
    }
  };

  const scheduleHydration = (candidates, itemsRef) => {
    cancelHydration();
    if (destroyed || !Array.isArray(candidates) || candidates.length === 0) return;

    const runId = hydrateRunId;
    let cursor = 0;

    const runBatch = async () => {
      hydrateTimer = null;
      if (destroyed || runId !== hydrateRunId) return;

      const batch = candidates.slice(cursor, cursor + HYDRATE_BATCH_SIZE);
      cursor += batch.length;
      if (batch.length === 0) return;

      let cacheDirty = false;
      let discoveredAlias = false;

      for (let i = 0; i < batch.length; i += 1) {
        if (destroyed || runId !== hydrateRunId) return;
        const { key, face } = batch[i];
        if (!face || typeof face.blob !== 'function') {
          nameCache.set(key, {});
          cacheDirty = true;
          continue;
        }
        try {
          const blob = await face.blob();
          if (destroyed || runId !== hydrateRunId) return;
          const names = await parseFontBlobNames(blob);
          if (destroyed || runId !== hydrateRunId) return;
          const entry = {};
          if (names?.cn) entry.cn = names.cn;
          if (names?.tw) entry.tw = names.tw;
          nameCache.set(key, entry);
          cacheDirty = true;
          if (entry.cn || entry.tw) discoveredAlias = true;
        } catch {
          nameCache.set(key, {});
          cacheDirty = true;
        }
      }

      if (cacheDirty) saveNameCache();

      if (discoveredAlias && !destroyed && runId === hydrateRunId) {
        const enriched = enrichWithAliases(itemsRef);
        cachedCatalog = enriched;
        cachedUpdatedAt = Date.now();
        Hakiaura.receiveSystemFonts?.({
          ok: true,
          fonts: enriched.map((it) => it.family),
          catalog: enriched,
          source: 'local-api',
          updatedAt: cachedUpdatedAt,
        });
      }

      if (cursor < candidates.length && !destroyed && runId === hydrateRunId) {
        hydrateTimer = setTimeout(runBatch, HYDRATE_DELAY_MS);
      }
    };

    hydrateTimer = setTimeout(runBatch, HYDRATE_DELAY_MS);
  };

  // ── User-Gesture-Only Query Entrypoint ────────────────────────────────────
  const aggregateLocalFaces = (faces) => {
    const groups = new Map();
    const probeFaces = new Map();

    for (let i = 0; i < faces.length; i += 1) {
      const face = faces[i];
      const family = String(face?.family ?? '').trim();
      if (!family) continue;
      const key = family.toLowerCase();
      const weight = styleToWeight(face?.style);

      let entry = groups.get(key);
      if (!entry) {
        entry = { family, weightSet: new Set() };
        groups.set(key, entry);
      }
      entry.weightSet.add(weight);

      // Prefer Regular/400 face for optional name-table blob probe
      const prevProbe = probeFaces.get(key);
      if (!prevProbe || (prevProbe.weight !== 400 && weight === 400)) {
        probeFaces.set(key, { face, weight });
      }
    }

    const items = [];
    const candidates = [];
    for (const [key, entry] of groups.entries()) {
      const weights = Array.from(entry.weightSet).sort((a, b) => a - b);
      const aliases = lookupAliases(entry.family);
      const item = {
        family: entry.family,
        weights,
        source: 'local-api',
      };
      if (aliases?.cn) item.cn = aliases.cn;
      if (aliases?.tw) item.tw = aliases.tw;
      items.push(item);

      if (
        !Object.prototype.hasOwnProperty.call(STATIC_ALIASES, key) &&
        !nameCache.has(key) &&
        CJK_CANDIDATE_RE.test(entry.family)
      ) {
        const probe = probeFaces.get(key);
        if (probe?.face && typeof probe.face.blob === 'function') {
          candidates.push({ key, face: probe.face });
        }
      }
    }

    items.sort((a, b) => a.family.localeCompare(b.family));
    return { items, candidates };
  };

  const emitSidecarFallback = (force) => {
    const sent = Boolean(Hakiaura.requestSystemFonts?.(Boolean(force)));
    return { ok: false, fallback: 'sidecar', sent };
  };

  const query = async (opts = {}) => {
    const force = Boolean(opts && opts.force);
    if (destroyed) return { ok: false, fallback: 'destroyed', sent: false };

    if (!force && Array.isArray(cachedCatalog) && cachedCatalog.length > 0 && cachedSource === 'local-api') {
      return {
        ok: true,
        fonts: cachedCatalog.map((it) => it.family),
        catalog: cachedCatalog.slice(),
        source: 'local-api',
        updatedAt: cachedUpdatedAt,
      };
    }

    if (inFlightQuery && !force) return inFlightQuery;

    const run = (async () => {
      if (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
        try {
          const faces = await window.queryLocalFonts();
          if (destroyed) return { ok: false, fallback: 'destroyed', sent: false };
          if (Array.isArray(faces) && faces.length > 0) {
            const { items, candidates } = aggregateLocalFaces(faces);
            if (items.length > 0) {
              cachedCatalog = items;
              cachedSource = 'local-api';
              cachedUpdatedAt = Date.now();
              const payload = {
                ok: true,
                fonts: items.map((it) => it.family),
                catalog: items,
                source: 'local-api',
                updatedAt: cachedUpdatedAt,
              };
              Hakiaura.receiveSystemFonts?.(payload);
              if (candidates.length > 0) {
                scheduleHydration(candidates, items);
              }
              return payload;
            }
          }
        } catch {
          // SecurityError / NotAllowedError / permission denied -> fall back to Sidecar
        }
      }
      return emitSidecarFallback(force);
    })();

    inFlightQuery = run;
    try {
      return await run;
    } finally {
      if (inFlightQuery === run) inFlightQuery = null;
    }
  };

  Hakiaura.localFonts = {
    ALIASES: STATIC_ALIASES,
    styleToWeight,
    parseFontNameTable,
    parseFontBlobNames,
    enrichWithAliases,
    normalizePayload,
    getCatalog,
    getItem,
    getWeightsForFamily,
    resolveInstalledWeights,
    query,
  };

  Hakiaura.registerCleanup(() => {
    destroyed = true;
    cancelHydration();
    cachedCatalog = null;
    cachedSource = '';
    cachedUpdatedAt = 0;
    inFlightQuery = null;
    nameCache.clear();
    delete Hakiaura.localFonts;
  });
})();
