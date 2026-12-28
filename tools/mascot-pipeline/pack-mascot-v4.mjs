#!/usr/bin/env node
/**
 * Hakiaura V4 Modular Mascot Skin Packer
 * Packs processed V4 PNGs (chibi/ + pixel/ + rig-meta.json) into a standalone
 * self-registering script (`scripts/50-mascot-<id>.js`) for `51-mascot.js`.
 *
 * Example:
 *   node tools/mascot-pipeline/pack-mascot-v4.mjs \
 *     --id hakimi --label "哈基米" --src _aux/assets/mascot-v4 \
 *     --out scripts/50-mascot-hakimi.js --order 1 --sync-assets --set-active
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, copyFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const opts = {
    id: 'hakimi',
    label: '哈基米',
    src: join(REPO_ROOT, '_aux', 'assets', 'mascot-v4'),
    out: null,
    order: 1,
    chibiQuality: 86,
    syncAssets: false,
    setActive: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--id' && argv[i + 1]) opts.id = argv[++i];
    else if (a === '--label' && argv[i + 1]) opts.label = argv[++i];
    else if (a === '--src' && argv[i + 1]) opts.src = resolve(REPO_ROOT, argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = resolve(REPO_ROOT, argv[++i]);
    else if (a === '--order' && argv[i + 1]) opts.order = Number(argv[++i]) || 1;
    else if (a === '--chibi-q' && argv[i + 1]) opts.chibiQuality = Number(argv[++i]) || 86;
    else if (a === '--sync-assets') opts.syncAssets = true;
    else if (a === '--set-active') opts.setActive = true;
  }
  if (!opts.out) opts.out = join(REPO_ROOT, 'scripts', `50-mascot-${opts.id}.js`);
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const SRC_CHIBI = existsSync(join(opts.src, 'chibi'))
  ? join(opts.src, 'chibi')
  : join(opts.src, opts.id);
const SRC_PIXEL = existsSync(join(opts.src, 'pixel'))
  ? join(opts.src, 'pixel')
  : join(opts.src, `${opts.id}-pixel`);
const RIG_META_PATH = existsSync(join(opts.src, 'rig-meta.json'))
  ? join(opts.src, 'rig-meta.json')
  : join(opts.src, `rig-meta-${opts.id}.json`);

const BASE_POSES = [
  'idle', 'listening', 'thinking', 'typing', 'working', 'happy',
  'shy', 'sleeping', 'error', 'hiss', 'drag', 'eating',
];
const EXTRA_POSES = ['drawing', 'compacting', 'delegating', 'reading', 'searching', 'sulk'];
const ALL_OPEN_EYE_CANDIDATES = new Set([
  'idle', 'listening', 'thinking', 'typing', 'working', 'error', 'hiss', 'drag',
  'drawing', 'compacting', 'delegating', 'reading', 'sulk',
]);
const EAR_STATES = ['normal', 'droop', 'perk', 'flat'];
const TAIL_STATES = ['idle', 'swish', 'droop', 'bristle'];

const rigMetaText = readFileSync(RIG_META_PATH, 'utf8').replace(/^\uFEFF/, '');
const rigMeta = JSON.parse(rigMetaText);
const POSES = [
  ...BASE_POSES,
  ...EXTRA_POSES.filter((p) => existsSync(join(SRC_CHIBI, `${p}_body.png`)) || existsSync(join(SRC_PIXEL, `${p}_body.png`))),
];
const OPEN_EYE_POSES = new Set(
  POSES.filter((p) => ALL_OPEN_EYE_CANDIDATES.has(p) && (existsSync(join(SRC_CHIBI, `${p}_blink_body.png`)) || existsSync(join(SRC_PIXEL, `${p}_blink_body.png`)))),
);

function syncDir(srcDir, dstDir) {
  rmSync(dstDir, { recursive: true, force: true });
  mkdirSync(dstDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    if (!name.endsWith('.png')) continue;
    copyFileSync(join(srcDir, name), join(dstDir, name));
  }
}

if (opts.syncAssets) {
  syncDir(SRC_CHIBI, join(REPO_ROOT, 'assets', 'mascot', opts.id));
  syncDir(SRC_PIXEL, join(REPO_ROOT, 'assets', 'mascot', `${opts.id}-pixel`));
  writeFileSync(join(REPO_ROOT, 'assets', 'mascot', opts.id === 'hakimi' ? 'rig-meta.json' : `rig-meta-${opts.id}.json`), rigMetaText, 'utf8');
}

const TMP_DIR = join(tmpdir(), `hakiaura_mascot_pack_${opts.id}_${Date.now()}`);
mkdirSync(TMP_DIR, { recursive: true });

function encodeLosslessSmallest(pngPath, tmpName) {
  const pngBuf = readFileSync(pngPath);
  const outWebp = join(TMP_DIR, `${tmpName}.webp`);
  execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', '-exact', pngPath, '-o', outWebp]);
  const webpBuf = readFileSync(outWebp);
  if (webpBuf.length < pngBuf.length) {
    return { uri: `data:image/webp;base64,${webpBuf.toString('base64')}`, bytes: webpBuf.length };
  }
  return { uri: `data:image/png;base64,${pngBuf.toString('base64')}`, bytes: pngBuf.length };
}

function encodeChibiWebp(pngPath, tmpName, q) {
  const outWebp = join(TMP_DIR, `${tmpName}.webp`);
  execFileSync('cwebp', ['-quiet', '-q', String(q), '-alpha_q', '100', '-m', '6', pngPath, '-o', outWebp]);
  const buf = readFileSync(outWebp);
  return { uri: `data:image/webp;base64,${buf.toString('base64')}`, bytes: buf.length };
}

const chibiBodies = {};
const pixelBodies = {};
const chibiParts = { earL: {}, earR: {}, tail: {} };
const pixelParts = { earL: {}, earR: {}, tail: {} };
const chibiClones = [];
const pixelClones = [];
let chibiBytes = 0;
let pixelBytes = 0;

function listCloneFiles(dirPath) {
  if (!existsSync(dirPath)) return [];
  return readdirSync(dirPath)
    .filter((n) => /^clone_\d+\.png$/i.test(n))
    .sort((a, b) => {
      const na = Number.parseInt(a.replace(/\D+/g, ''), 10) || 0;
      const nb = Number.parseInt(b.replace(/\D+/g, ''), 10) || 0;
      return na - nb;
    });
}

try {
  for (const pose of POSES) {
    const suffixes = [''];
    if (OPEN_EYE_POSES.has(pose)) {
      suffixes.push('half', 'blink');
      if (pose === 'idle') suffixes.push('lookL', 'lookR');
    }

    for (const suf of suffixes) {
      const key = suf ? `${pose}_${suf}` : pose;
      const fileName = `${key}_body.png`;

      const cPath = join(SRC_CHIBI, fileName);
      if (existsSync(cPath)) {
        const enc = encodeChibiWebp(cPath, `c_${key}`, opts.chibiQuality);
        chibiBodies[key] = enc.uri;
        chibiBytes += enc.bytes;
      }

      const pPath = join(SRC_PIXEL, fileName);
      if (existsSync(pPath)) {
        const enc = encodeLosslessSmallest(pPath, `p_${key}`);
        pixelBodies[key] = enc.uri;
        pixelBytes += enc.bytes;
      }
    }
  }

  for (const st of EAR_STATES) {
    for (const side of ['earL', 'earR']) {
      const name = `${side}_${st}`;
      const cEnc = encodeChibiWebp(join(SRC_CHIBI, `${name}.png`), `c_${name}`, Math.min(92, opts.chibiQuality + 2));
      chibiParts[side][st] = cEnc.uri;
      chibiBytes += cEnc.bytes;

      const pEnc = encodeLosslessSmallest(join(SRC_PIXEL, `${name}.png`), `p_${name}`);
      pixelParts[side][st] = pEnc.uri;
      pixelBytes += pEnc.bytes;
    }
  }

  for (const tst of TAIL_STATES) {
    const name = `tail_${tst}`;
    const cEnc = encodeChibiWebp(join(SRC_CHIBI, `${name}.png`), `c_${name}`, Math.min(92, opts.chibiQuality + 2));
    chibiParts.tail[tst] = cEnc.uri;
    chibiBytes += cEnc.bytes;

    const pEnc = encodeLosslessSmallest(join(SRC_PIXEL, `${name}.png`), `p_${name}`);
    pixelParts.tail[tst] = pEnc.uri;
    pixelBytes += pEnc.bytes;
  }

  for (const name of listCloneFiles(SRC_CHIBI)) {
    const stem = name.replace(/\.png$/i, '');
    const cEnc = encodeChibiWebp(join(SRC_CHIBI, name), `c_${stem}`, Math.min(92, opts.chibiQuality + 2));
    chibiClones.push(cEnc.uri);
    chibiBytes += cEnc.bytes;
  }

  for (const name of listCloneFiles(SRC_PIXEL)) {
    const stem = name.replace(/\.png$/i, '');
    const pEnc = encodeLosslessSmallest(join(SRC_PIXEL, name), `p_${stem}`);
    pixelClones.push(pEnc.uri);
    pixelBytes += pEnc.bytes;
  }
} finally {
  rmSync(TMP_DIR, { recursive: true, force: true });
}

const DEFAULT_VARIANTS = {
  idle: [
    { id: 'breathe',  name: '软萌呼吸',     pose: 'idle',   anim: 'breathe', fx: null },
    { id: 'peek',     name: '左右偷瞄',     pose: 'idle',   anim: 'breathe', fx: null, glance: true },
    { id: 'music',    name: '哼歌摇摆',     pose: 'idle',   anim: 'sway',    fx: 'music' },
    { id: 'stargaze', name: '双子星尘',     pose: 'idle',   anim: 'breathe', fx: 'stars-soft' },
    { id: 'snack',    name: '偷吃一口小鱼干', pose: 'eating', anim: 'nom',     fx: 'fish' },
  ],
  listening: [
    { id: 'chin',     name: '托腮认真听',   pose: 'listening', anim: 'lean',    fx: null },
    { id: 'eager',    name: '期待晃耳朵',   pose: 'listening', anim: 'sway',    fx: 'stars-soft' },
    { id: 'warmup',   name: '灵感预热',     pose: 'listening', anim: 'breathe', fx: 'gemini-stars' },
    { id: 'notes',    name: '小本本记需求', pose: 'listening', anim: 'lean',    fx: 'note-pad' },
  ],
  thinking: [
    { id: 'stars',    name: '四色星灵感',   pose: 'thinking', anim: 'tilt',    fx: 'gemini-stars' },
    { id: 'code',     name: '脑内推导',     pose: 'thinking', anim: 'tilt',    fx: 'code-thought' },
    { id: 'orbit',    name: '星轨演算',     pose: 'thinking', anim: 'breathe', fx: 'orbit' },
    { id: 'question', name: '歪头问号',     pose: 'thinking', anim: 'sway',    fx: 'question' },
    { id: 'radar',    name: '猫耳雷达',     pose: 'thinking', anim: 'lean',    fx: 'radar' },
  ],
  working: [
    { id: 'shell',    name: '终端敲命令',   pose: 'working', anim: 'work', fx: 'terminal' },
    { id: 'wrench',   name: '扳手修 Bug',   pose: 'working', anim: 'work', fx: 'wrench' },
    { id: 'search',   name: '放大镜查源码', pose: 'working', anim: 'tilt', fx: 'magnifier' },
    { id: 'build',    name: '星光构建中',   pose: 'working', anim: 'rush', fx: 'spark-rush' },
  ],
  typing: [
    { id: 'code-rain', name: '代码雨输出',  pose: 'typing', anim: 'type', fx: 'code-rain' },
    { id: 'tokens',    name: '星屑令牌流',  pose: 'typing', anim: 'type', fx: 'token-stream' },
    { id: 'rush',      name: '满电冲刺',    pose: 'typing', anim: 'rush', fx: 'spark-rush' },
    { id: 'cast',      name: '双子光编织',  pose: 'typing', anim: 'sway', fx: 'gemini-stars' },
  ],
  waiting: [
    { id: 'bell',     name: '摇铃等审批',   pose: 'listening', anim: 'bounce', fx: 'bell' },
    { id: 'decision', name: '歪头等拍板',   pose: 'thinking',  anim: 'tilt',   fx: 'question' },
    { id: 'wave',     name: '举手叫主人',   pose: 'happy',     anim: 'cheer',  fx: 'bang' },
    { id: 'spark',    name: '星芒闪烁提醒', pose: 'listening', anim: 'sway',   fx: 'gemini-stars' },
  ],
  happy: [
    { id: 'confetti', name: '四芒星撒花',   pose: 'happy',  anim: 'bounce', fx: 'confetti' },
    { id: 'hearts',   name: '开心冒爱心',   pose: 'shy',    anim: 'cheer',  fx: 'hearts' },
    { id: 'fish',     name: '嚼小鱼干庆祝', pose: 'eating', anim: 'nom',    fx: 'fish' },
    { id: 'done',     name: '轻量 OK',      pose: 'idle',   anim: 'jump',   fx: 'done-badge' },
    { id: 'grand',    name: '长任务大捷',   pose: 'happy',  anim: 'bounce', fx: 'tickle-burst' },
  ],
  cancelled: [
    { id: 'brake',     name: '急刹车诶？',  pose: 'error',    anim: 'jump', fx: 'bang' },
    { id: 'hiss-stop', name: '哈…停住啦',   pose: 'hiss',     anim: 'hiss', fx: 'paw' },
    { id: 'shrug',     name: '收起键盘',    pose: 'thinking', anim: 'tilt', fx: 'question' },
  ],
  error: [
    { id: 'shock',    name: '炸毛电击',     pose: 'error', anim: 'shake',  fx: 'shock' },
    { id: 'glitch',   name: '故障冒 ERR!',  pose: 'error', anim: 'glitch', fx: 'err-tags' },
    { id: 'cloud',    name: '委屈小乌云',   pose: 'error', anim: 'shake',  fx: 'rain-cloud' },
    { id: 'hiss-bug', name: '哈气抗议 Bug', pose: 'hiss',  anim: 'hiss',   fx: 'shock' },
  ],
  'low-quota': [
    { id: 'hungry',   name: '鱼干见底肚子饿', pose: 'thinking',  anim: 'doze',  fx: 'fishbone' },
    { id: 'low-bat',  name: '低电量闪红',     pose: 'error',     anim: 'shake', fx: 'battery-low' },
    { id: 'beg',      name: '眼巴巴省小鱼干', pose: 'listening', anim: 'sway',  fx: 'fishbone' },
  ],
  sleeping: [
    { id: 'doze',       name: '呼呼大睡',     pose: 'sleeping',  anim: 'doze', fx: 'zzz' },
    { id: 'dream-fish', name: '梦里啃小鱼干', pose: 'sleeping',  anim: 'doze', fx: 'fish' },
    { id: 'ear-twitch', name: '猫耳说梦话',   pose: 'sleeping',  anim: 'shy',  fx: 'zzz' },
    { id: 'late-night', name: '深夜热饮陪夜', pose: 'listening', anim: 'doze', fx: 'coffee' },
  ],
  waking: [
    { id: 'bounce-up', name: '弹起满电',   pose: 'idle',  anim: 'jump',  fx: 'stars-soft' },
    { id: 'rub-eye',   name: '迷糊上线',   pose: 'shy',   anim: 'shy',   fx: 'question' },
    { id: 'stretch',   name: '伸懒腰冒星', pose: 'happy', anim: 'cheer', fx: 'gemini-stars' },
  ],
  drag: [
    { id: 'drag', name: '被拎后颈皮', pose: 'drag', anim: 'dangle', fx: 'shock', text: '呜哇！别拎着猫猫后颈皮呀！' },
  ],
  delegating: [
    { id: 'swarm-lead',  name: '分身总指挥', pose: 'delegating', anim: 'cheer', fx: 'swarm-stars' },
    { id: 'swarm-watch', name: '监工小分身', pose: 'delegating', anim: 'sway',  fx: 'swarm-stars' },
  ],
  drawing: [
    { id: 'paint-brush', name: '挥毫画画中',   pose: 'drawing', anim: 'draw',  fx: 'palette' },
    { id: 'paint-joy',   name: '调色灵感爆发', pose: 'drawing', anim: 'cheer', fx: 'palette' },
  ],
  compacting: [
    { id: 'compact-squish', name: '压实上下文行李箱', pose: 'compacting', anim: 'squish', fx: 'compact' },
  ],
  reading: [
    { id: 'read-inspect', name: '翻阅源码中', pose: 'reading', anim: 'tilt', fx: 'magnifier' },
    { id: 'read-focus',   name: '细读上下文', pose: 'reading', anim: 'lean', fx: 'stars-soft' },
  ],
  writing: [
    { id: 'write-code', name: '奋笔疾书改代码', pose: 'typing', anim: 'type', fx: 'code-rain' },
    { id: 'write-rush', name: '火力全开敲键盘', pose: 'typing', anim: 'rush', fx: 'token-stream' },
  ],
  running: [
    { id: 'run-cmd',  name: '终端执行中', pose: 'working', anim: 'work', fx: 'terminal' },
    { id: 'run-bolt', name: '跑测试验证', pose: 'working', anim: 'rush', fx: 'spark-rush' },
  ],
  searching: [
    { id: 'search-radar', name: '放大镜查情报', pose: 'searching', anim: 'sway', fx: 'radar' },
    { id: 'search-web',   name: '细查线索中',   pose: 'searching', anim: 'tilt', fx: 'magnifier' },
  ],
  sulk: [
    { id: 'sulk-pout', name: '生闷气中', pose: 'sulk', anim: 'sulk', fx: 'rain-cloud' },
  ],
};

const DEFAULT_REACTIONS = {
  headpat: [
    { id: 'pat1', pose: 'shy',   anim: 'shy',   fx: 'hearts',     text: '诶嘿…耳朵被摸得暖呼呼的~', holdMs: 2200 },
    { id: 'pat2', pose: 'shy',   anim: 'shy',   fx: 'hearts',     text: '呼噜呼噜…再多撸两下嘛主人~', holdMs: 2200 },
    { id: 'pat3', pose: 'happy', anim: 'cheer', fx: 'stars-soft', text: '被主人摸头了，满血复活 ✨', holdMs: 2100 },
  ],
  click: [
    { id: 'headpat',  pose: 'shy',       anim: 'shy',    fx: 'hearts',   text: '诶嘿…再多摸两下嘛~', holdMs: 1950 },
    { id: 'startled', pose: 'error',     anim: 'jump',   fx: 'bang',     text: '呜哇！突然戳我吓一跳！', holdMs: 1750 },
    { id: 'peace',    pose: 'happy',     anim: 'bounce', fx: 'confetti', text: '异瞳双子星光满电中 ✦', holdMs: 1950 },
    { id: 'curious',  pose: 'listening', anim: 'tilt',   fx: 'question', text: '主人戳我干嘛呀？有活派给我吗？', holdMs: 2050 },
    { id: 'fish',     pose: 'eating',    anim: 'nom',    fx: 'fish',     text: '这条小鱼干好香呀 🐟', holdMs: 2050 },
  ],
  tickle: [
    { id: 'tickle', pose: 'shy',  anim: 'tickle', fx: 'tickle-burst', text: '哈哈哈哈好痒别戳啦 ><', holdMs: 2400 },
    { id: 'hiss',   pose: 'hiss', anim: 'hiss',   fx: 'paw',          text: '哈…！再乱戳猫猫要炸毛了哦！', holdMs: 2200 },
  ],
  feed: [
    { id: 'feed1', pose: 'eating', anim: 'nom', fx: 'fish',   text: '嗷呜！谢谢主人投喂小鱼干 🐟✨', holdMs: 2600 },
    { id: 'feed2', pose: 'eating', anim: 'nom', fx: 'hearts', text: '咔嚓咔嚓好脆好香！吃完继续帮主人干活~', holdMs: 2600 },
  ],
};

const pixelSkinId = `${opts.id}-pixel`;
const chibiSkinId = opts.id;
const activeLine = opts.setActive ? `  registry.active = ${JSON.stringify(pixelSkinId)};\n` : '';

// Write WebP sprites directly to assets/mascot/<skinId>/sprites/ + skin.json
// and emit a lightweight metadata-only registration script in scripts/50-mascot-<id>.js.
const writeSkinAssets = (skinId, bodies, parts, clones) => {
  const skinDir = join(ROOT, 'assets', 'mascot', skinId);
  const spritesDir = join(skinDir, 'sprites');
  mkdirSync(spritesDir, { recursive: true });
  const decodeWrite = (dataUri, file) => {
    const m = String(dataUri || '').match(/^data:image\/webp;base64,(.+)$/i);
    if (!m) return '';
    writeFileSync(join(spritesDir, file), Buffer.from(m[1], 'base64'));
    return file;
  };
  const bodyFiles = {};
  for (const [k, uri] of Object.entries(bodies)) {
    const f = decodeWrite(uri, `body_${k}.webp`);
    if (f) bodyFiles[k] = f;
  }
  const partFiles = {};
  for (const [group, map] of Object.entries(parts)) {
    partFiles[group] = {};
    for (const [k, uri] of Object.entries(map)) {
      const f = decodeWrite(uri, `part_${group}_${k}.webp`);
      if (f) partFiles[group][k] = f;
    }
  }
  const cloneFiles = [];
  for (let i = 0; i < clones.length; i += 1) {
    const f = decodeWrite(clones[i], `clone_${i}.webp`);
    if (f) cloneFiles.push(f);
  }
  writeFileSync(
    join(skinDir, 'skin.json'),
    `${JSON.stringify({ id: skinId, bodies: bodyFiles, parts: partFiles, clones: cloneFiles }, null, 2)}\n`,
    'utf8',
  );
};

writeSkinAssets(pixelSkinId, pixelBodies, pixelParts, pixelClones);
writeSkinAssets(chibiSkinId, chibiBodies, chibiParts, chibiClones);

const slimSkins = {
  [pixelSkinId]: {
    label: `${opts.label}（像素版）`,
    icon: 'pixel',
    order: opts.order,
    pixelated: true,
    modularRig: true,
    scale: 2,
    width: rigMeta.logicalWidth,
    height: rigMeta.logicalHeight,
    right: 14,
    bottomOffset: -3,
    poseBottomOffsets: rigMeta.poseBottomOffsets || {},
    hitBox: { left: 12, top: 4, width: 120, height: 130 },
    openEyePoses: [...OPEN_EYE_POSES],
    bodies: {},
    parts: {},
    clones: [],
    hydrated: false,
    cloneSize: { width: 38, height: 25 },
    partMeta: rigMeta.parts,
    anchors: rigMeta.anchors,
    variants: DEFAULT_VARIANTS,
    reactions: DEFAULT_REACTIONS,
  },
  [chibiSkinId]: {
    label: `${opts.label}（Q 版）`,
    icon: 'chibi',
    order: opts.order + 1,
    pixelated: false,
    modularRig: true,
    scale: 2,
    width: rigMeta.logicalWidth,
    height: rigMeta.logicalHeight,
    right: 14,
    bottomOffset: -3,
    poseBottomOffsets: rigMeta.chibiPoseBottomOffsets || rigMeta.poseBottomOffsets || {},
    hitBox: { left: 12, top: 4, width: 120, height: 130 },
    openEyePoses: [...OPEN_EYE_POSES],
    bodies: {},
    parts: {},
    clones: [],
    hydrated: false,
    cloneSize: { width: 38, height: 25 },
    partMeta: rigMeta.chibiParts || rigMeta.parts,
    anchors: rigMeta.chibiAnchors || rigMeta.anchors,
    variants: DEFAULT_VARIANTS,
    reactions: DEFAULT_REACTIONS,
  },
};

const js = `/*
 * Hakiaura Mascot Metadata — ${opts.label} (${opts.id}) V4 Modular Rig
 * Binary WebP sprites live in assets/mascot/<skinId>/sprites/ and are hydrated
 * lazily for the active skin via sidecar bridge (getMascotSkin).
 */
(() => {
  const registry = (globalThis.__hakiauraMascotSkins = globalThis.__hakiauraMascotSkins || {
    active: 'hakimi-pixel',
    skins: {},
  });
  const SKINS = ${JSON.stringify(slimSkins, null, 2)};
  for (const [id, cfg] of Object.entries(SKINS)) {
    registry.skins[id] = cfg;
  }
${activeLine}})();
`;

writeFileSync(opts.out, js, 'utf8');
const totalKb = (Buffer.byteLength(js, 'utf8') / 1024).toFixed(1);
console.log(`Generated ${opts.out} + assets/mascot/{${pixelSkinId},${chibiSkinId}}/sprites/*.webp`);
console.log(`Pixel WebP bytes: ${(pixelBytes / 1024).toFixed(1)} KB | Chibi WebP bytes: ${(chibiBytes / 1024).toFixed(1)} KB | Metadata JS: ${totalKb} KB`);
