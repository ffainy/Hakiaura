/*
 * Hakiaura Mascot Metadata — Claude · 全身 (claude-sit-pixel) V5 Soft-Pixel Live Engine
 * Full-body sitting-on-composer-rim animated pixel skin (96x116 @ 2x, caramel cake theme).
 * Binary WebP strips live in assets/mascot/claude-sit-pixel/sprites/ and are hydrated lazily via sidecar.
 */
(() => {
  const registry = (globalThis.__hakiauraMascotSkins = globalThis.__hakiauraMascotSkins || {
    active: 'hakimi-pixel',
    skins: {},
  });

  const SKINS = {
    'claude-sit-pixel': {
      label: 'Claude · 全身',
      character: 'claude',
      pose: 'full',
      accent: '#e59a58',
      icon: 'chibi',
      food: 'cake',
      order: 6,
      pixelated: true,
      liveSprite: true,
      modularRig: false,
      scale: 2,
      width: 96,
      height: 116,
      right: 10,
      bottomOffset: -72,
      poseBottomOffsets: {
        idle: 0,
        listening: 0,
        thinking: 0,
        typing: 0,
        working: 0,
        happy: 0,
        shy: 0,
        sleeping: 0,
        error: 0,
        hiss: 0,
        drag: 32,
        eating: 0,
        drawing: 0,
        compacting: 0,
        delegating: 0,
        reading: 0,
        searching: 0,
        sulk: 0,
      },
      hitBox: {
        left: 16,
        top: 8,
        width: 160,
        height: 156,
      },
      cloneSize: {
        width: 38,
        height: 25,
      },
      variants: {
        idle: [
          { id: 'breathe', name: '软萌呼吸', pose: 'idle', anim: 'breathe', fx: null },
          { id: 'peek', name: '左右偷瞄', pose: 'idle', anim: 'breathe', fx: null, glance: true },
          { id: 'music', name: '哼歌摇摆', pose: 'idle', anim: 'sway', fx: 'music' },
          { id: 'claude-stargaze', name: '琥珀星芒微光', pose: 'idle', anim: 'breathe', fx: 'stars-soft' },
          { id: 'claude-snack', name: '偷尝一口焦糖小蛋糕', pose: 'eating', anim: 'nom', fx: 'cake' },
        ],
        listening: [
          { id: 'chin', name: '托腮认真听', pose: 'listening', anim: 'lean', fx: null },
          { id: 'eager', name: '期待晃耳朵', pose: 'listening', anim: 'sway', fx: 'stars-soft' },
          { id: 'warmup', name: '灵感预热', pose: 'listening', anim: 'breathe', fx: 'gemini-stars' },
          { id: 'notes', name: '小本本记需求', pose: 'listening', anim: 'lean', fx: 'note-pad' },
        ],
        thinking: [
          { id: 'stars', name: '四色星灵感', pose: 'thinking', anim: 'tilt', fx: 'gemini-stars' },
          { id: 'code', name: '脑内推导', pose: 'thinking', anim: 'tilt', fx: 'code-thought' },
          { id: 'orbit', name: '星轨演算', pose: 'thinking', anim: 'breathe', fx: 'orbit' },
          { id: 'question', name: '歪头问号', pose: 'thinking', anim: 'sway', fx: 'question' },
          { id: 'claude-radar', name: '星芒灵感共振', pose: 'thinking', anim: 'lean', fx: 'radar' },
        ],
        working: [
          { id: 'wrench', name: '扳手修 Bug', pose: 'working', anim: 'work', fx: 'wrench' },
          { id: 'shell', name: '终端敲命令', pose: 'working', anim: 'work', fx: 'terminal' },
          { id: 'search', name: '放大镜查源码', pose: 'searching', anim: 'tilt', fx: 'magnifier' },
          { id: 'build', name: '星光构建中', pose: 'working', anim: 'rush', fx: 'spark-rush' },
        ],
        typing: [
          { id: 'code-rain', name: '代码雨输出', pose: 'typing', anim: 'type', fx: 'code-rain' },
          { id: 'tokens', name: '星屑令牌流', pose: 'typing', anim: 'type', fx: 'token-stream' },
          { id: 'rush', name: '满电冲刺', pose: 'typing', anim: 'rush', fx: 'spark-rush' },
          { id: 'cast', name: '双子光编织', pose: 'typing', anim: 'sway', fx: 'gemini-stars' },
        ],
        waiting: [
          { id: 'bell', name: '摇铃等审批', pose: 'listening', anim: 'bounce', fx: 'bell' },
          { id: 'decision', name: '歪头等拍板', pose: 'thinking', anim: 'tilt', fx: 'question' },
          { id: 'wave', name: '举手叫主人', pose: 'happy', anim: 'cheer', fx: 'bang' },
          { id: 'spark', name: '星芒闪烁提醒', pose: 'listening', anim: 'sway', fx: 'gemini-stars' },
        ],
        happy: [
          { id: 'confetti', name: '四芒星撒花', pose: 'happy', anim: 'bounce', fx: 'confetti' },
          { id: 'hearts', name: '开心冒爱心', pose: 'shy', anim: 'cheer', fx: 'hearts' },
          { id: 'claude-cake', name: '享用焦糖小蛋糕庆祝', pose: 'eating', anim: 'nom', fx: 'cake' },
          { id: 'done', name: '轻量 OK', pose: 'happy', anim: 'jump', fx: 'done-badge' },
          { id: 'grand', name: '长任务大捷', pose: 'happy', anim: 'bounce', fx: 'tickle-burst' },
        ],
        cancelled: [
          { id: 'brake', name: '急刹车诶？', pose: 'error', anim: 'jump', fx: 'bang' },
          { id: 'hiss-stop', name: '哈…停住啦', pose: 'hiss', anim: 'hiss', fx: 'paw' },
          { id: 'shrug', name: '收起键盘', pose: 'thinking', anim: 'tilt', fx: 'question' },
        ],
        error: [
          { id: 'shock', name: '炸毛电击', pose: 'error', anim: 'shake', fx: 'shock' },
          { id: 'glitch', name: '故障冒 ERR!', pose: 'error', anim: 'glitch', fx: 'err-tags' },
          { id: 'cloud', name: '委屈小乌云', pose: 'error', anim: 'shake', fx: 'rain-cloud' },
          { id: 'hiss-bug', name: '哈气抗议 Bug', pose: 'hiss', anim: 'hiss', fx: 'shock' },
        ],
        'low-quota': [
          { id: 'claude-hungry', name: '茶点盘见底啦', pose: 'thinking', anim: 'doze', fx: 'cake-empty' },
          { id: 'low-bat', name: '低电量闪红', pose: 'error', anim: 'shake', fx: 'battery-low' },
          { id: 'claude-beg', name: '眼巴巴省小蛋糕', pose: 'listening', anim: 'sway', fx: 'cake-empty' },
        ],
        sleeping: [
          { id: 'doze', name: '呼呼大睡', pose: 'sleeping', anim: 'doze', fx: 'zzz' },
          { id: 'claude-dream-cake', name: '梦里品尝焦糖茶点', pose: 'sleeping', anim: 'doze', fx: 'cake' },
          { id: 'claude-ribbon-twitch', name: '蝴蝶结轻颤梦话', pose: 'sleeping', anim: 'shy', fx: 'zzz' },
          { id: 'late-night', name: '深夜热饮陪夜', pose: 'sleeping', anim: 'doze', fx: 'coffee' },
        ],
        waking: [
          { id: 'bounce-up', name: '弹起满电', pose: 'happy', anim: 'jump', fx: 'stars-soft' },
          { id: 'rub-eye', name: '迷糊上线', pose: 'shy', anim: 'shy', fx: 'question' },
          { id: 'stretch', name: '伸懒腰冒星', pose: 'happy', anim: 'cheer', fx: 'gemini-stars' },
        ],
        drag: [
          { id: 'claude-drag', name: '被拎斗篷领口', pose: 'drag', anim: 'dangle', fx: 'shock', text: '呜哇！请、请不要拎着斗篷领口呀！' },
        ],
        delegating: [
          { id: 'swarm-lead', name: '分身总指挥', pose: 'delegating', anim: 'cheer', fx: 'swarm-stars' },
          { id: 'swarm-watch', name: '监工小分身', pose: 'delegating', anim: 'sway', fx: 'swarm-stars' },
        ],
        drawing: [
          { id: 'paint-brush', name: '挥毫画画中', pose: 'drawing', anim: 'draw', fx: 'palette' },
          { id: 'paint-joy', name: '调色灵感爆发', pose: 'drawing', anim: 'cheer', fx: 'palette' },
        ],
        compacting: [
          { id: 'compact-squish', name: '压实上下文行李箱', pose: 'compacting', anim: 'squish', fx: 'compact' },
        ],
        reading: [
          { id: 'read-inspect', name: '翻阅源码中', pose: 'reading', anim: 'tilt', fx: 'magnifier' },
          { id: 'read-focus', name: '细读上下文', pose: 'reading', anim: 'lean', fx: 'stars-soft' },
        ],
        writing: [
          { id: 'write-code', name: '奋笔疾书改代码', pose: 'typing', anim: 'type', fx: 'code-rain' },
          { id: 'write-rush', name: '火力全开敲键盘', pose: 'typing', anim: 'rush', fx: 'token-stream' },
        ],
        running: [
          { id: 'run-cmd', name: '终端拧扳手', pose: 'working', anim: 'work', fx: 'terminal' },
          { id: 'run-bolt', name: '跑测试验证', pose: 'working', anim: 'rush', fx: 'spark-rush' },
        ],
        searching: [
          { id: 'search-radar', name: '放大镜查情报', pose: 'searching', anim: 'sway', fx: 'radar' },
          { id: 'search-web', name: '细查线索中', pose: 'searching', anim: 'tilt', fx: 'magnifier' },
        ],
        sulk: [
          { id: 'sulk-pout', name: '生闷气中', pose: 'sulk', anim: 'sulk', fx: 'rain-cloud' },
        ],
      },
      reactions: {
        headpat: [
          { id: 'claude-pat1', pose: 'shy', anim: 'shy', fx: 'hearts', text: '唔…轻轻摸头的话，会有点不好意思的…', holdMs: 2200 },
          { id: 'claude-pat2', pose: 'shy', anim: 'shy', fx: 'hearts', text: '注意别碰歪太阳花发饰哦…不过很暖和~', holdMs: 2200 },
          { id: 'pat3', pose: 'happy', anim: 'cheer', fx: 'stars-soft', text: '被主人摸头了，满血复活 ✨', holdMs: 2100 },
        ],
        click: [
          { id: 'headpat', pose: 'shy', anim: 'shy', fx: 'hearts', text: '诶嘿…再多摸两下嘛~', holdMs: 1950 },
          { id: 'startled', pose: 'error', anim: 'jump', fx: 'bang', text: '呜哇！突然戳我吓一跳！', holdMs: 1750 },
          { id: 'claude-peace', pose: 'happy', anim: 'bounce', fx: 'confetti', text: '琥珀星芒灵感满载 ✦', holdMs: 1950 },
          { id: 'curious', pose: 'listening', anim: 'tilt', fx: 'question', text: '主人戳我干嘛呀？有活派给我吗？', holdMs: 2050 },
          { id: 'claude-cake', pose: 'eating', anim: 'nom', fx: 'cake', text: '这块焦糖小蛋糕甜得刚刚好 🍰', holdMs: 2050 },
        ],
        tickle: { id: 'tickle', pose: 'happy', anim: 'tickle', fx: 'tickle-burst', text: '哈哈哈哈好痒别戳啦 ><', holdMs: 2200 },
        hiss: { id: 'claude-hiss', pose: 'hiss', anim: 'hiss', fx: 'paw', text: '唔…！再乱戳的话，我要合上纹章书抗议了哦！', holdMs: 2200 },
        feed: [
          { id: 'claude-feed1', pose: 'eating', anim: 'nom', fx: 'cake', text: '谢谢投喂精致的焦糖小蛋糕，正好配下午茶 🍰✨', holdMs: 2600 },
          { id: 'claude-feed2', pose: 'eating', anim: 'nom', fx: 'hearts', text: '香甜软绵绵的…享用完毕，思路更清晰啦~', holdMs: 2600 },
        ],
      },
      clips: {},
      bodies: {},
      parts: {},
      clones: [],
      hydrated: false,
    },
  };

  Object.assign(registry.skins, SKINS);
})();
