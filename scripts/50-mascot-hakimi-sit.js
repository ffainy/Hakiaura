/*
 * Hakiaura Mascot Metadata — 哈基米·坐姿 (hakimi-sit-pixel) V4 Modular Rig
 * Full-body sitting-on-composer-rim pixel art skin (80x96 logical @ 2x = 160x192).
 * Binary WebP sprites live in assets/mascot/hakimi-sit-pixel/sprites/ and are hydrated
 * lazily for the active skin via sidecar bridge (getMascotSkin).
 */
(() => {
  const registry = (globalThis.__hakiauraMascotSkins = globalThis.__hakiauraMascotSkins || {
    active: 'hakimi-pixel',
    skins: {},
  });

  const SKINS = {
    'hakimi-sit-pixel': {
      label: '哈基米 · 全身',
      icon: 'pixel',
      order: 2,
      pixelated: true,
      modularRig: true,
      scale: 2,
      width: 80,
      height: 96,
      right: 14,
      bottomOffset: -52,
      poseBottomOffsets: {
        idle: 0,
        listening: 0,
        thinking: 0,
        typing: 0,
        working: 0,
        happy: 0,
        shy: 0,
        sleeping: -2,
        error: 0,
        hiss: 0,
        drag: 24,
        eating: 0,
      },
      hitBox: {
        left: 14,
        top: 6,
        width: 132,
        height: 132,
      },
      openEyePoses: [
        'idle',
        'listening',
        'thinking',
        'typing',
        'working',
        'error',
        'hiss',
        'drag',
      ],
      bodies: {},
      parts: {},
      clones: [],
      hydrated: false,
      cloneSize: {
        width: 38,
        height: 25,
      },
      partMeta: {
        earL_normal: { w: 14, h: 16, rx: 10, ry: 13 },
        earL_droop: { w: 16, h: 12, rx: 12, ry: 7 },
        earL_perk: { w: 14, h: 17, rx: 10, ry: 14 },
        earL_flat: { w: 18, h: 12, rx: 15, ry: 7 },
        earR_normal: { w: 14, h: 16, rx: 3, ry: 13 },
        earR_droop: { w: 16, h: 12, rx: 3, ry: 7 },
        earR_perk: { w: 14, h: 17, rx: 3, ry: 14 },
        earR_flat: { w: 18, h: 12, rx: 2, ry: 7 },
        tail_idle: { w: 23, h: 29, rx: 4, ry: 24 },
        tail_swish: { w: 24, h: 29, rx: 4, ry: 23 },
        tail_droop: { w: 20, h: 28, rx: 3, ry: 18 },
        tail_bristle: { w: 24, h: 29, rx: 4, ry: 24 },
      },
      anchors: {
        idle: { earL: [29, 22], earR: [45, 22], tail: [51, 66] },
        listening: { earL: [28, 24], earR: [44, 23], tail: [50, 66] },
        thinking: { earL: [29, 22], earR: [45, 22], tail: [51, 66] },
        typing: { earL: [30, 22], earR: [46, 22], tail: [52, 66] },
        working: { earL: [30, 20], earR: [46, 20], tail: [52, 66] },
        happy: { earL: [30, 20], earR: [46, 20], tail: [52, 66] },
        shy: { earL: [29, 22], earR: [45, 22], tail: [51, 66] },
        sleeping: { earL: [28, 35], earR: [43, 33], tail: [51, 66] },
        error: { earL: [29, 22], earR: [45, 22], tail: [51, 66] },
        hiss: { earL: [28, 22], earR: [44, 22], tail: [50, 66] },
        drag: { earL: [26, 21], earR: [42, 20], tail: [46, 63] },
        eating: { earL: [30, 22], earR: [46, 22], tail: [52, 66] },
      },
      variants: {
        idle: [
          { id: 'breathe', name: '软萌呼吸', pose: 'idle', anim: 'breathe', fx: null },
          { id: 'peek', name: '左右偷瞄', pose: 'idle', anim: 'breathe', fx: null, glance: true },
          { id: 'music', name: '哼歌摇摆', pose: 'idle', anim: 'sway', fx: 'music' },
          { id: 'stargaze', name: '双子星尘', pose: 'idle', anim: 'breathe', fx: 'stars-soft' },
          { id: 'snack', name: '偷吃一口小鱼干', pose: 'eating', anim: 'nom', fx: 'fish' },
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
          { id: 'radar', name: '猫耳雷达', pose: 'thinking', anim: 'lean', fx: 'radar' },
        ],
        working: [
          { id: 'shell', name: '终端敲命令', pose: 'working', anim: 'work', fx: 'terminal' },
          { id: 'wrench', name: '扳手修 Bug', pose: 'working', anim: 'work', fx: 'wrench' },
          { id: 'search', name: '放大镜查源码', pose: 'working', anim: 'tilt', fx: 'magnifier' },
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
          { id: 'fish', name: '嚼小鱼干庆祝', pose: 'eating', anim: 'nom', fx: 'fish' },
          { id: 'done', name: '轻量 OK', pose: 'idle', anim: 'jump', fx: 'done-badge' },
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
          { id: 'hungry', name: '鱼干见底肚子饿', pose: 'thinking', anim: 'doze', fx: 'fishbone' },
          { id: 'low-bat', name: '低电量闪红', pose: 'error', anim: 'shake', fx: 'battery-low' },
          { id: 'beg', name: '眼巴巴省小鱼干', pose: 'listening', anim: 'sway', fx: 'fishbone' },
        ],
        sleeping: [
          { id: 'doze', name: '呼呼大睡', pose: 'sleeping', anim: 'doze', fx: 'zzz' },
          { id: 'dream-fish', name: '梦里啃小鱼干', pose: 'sleeping', anim: 'doze', fx: 'fish' },
          { id: 'ear-twitch', name: '猫耳说梦话', pose: 'sleeping', anim: 'shy', fx: 'zzz' },
          { id: 'late-night', name: '深夜热饮陪夜', pose: 'listening', anim: 'doze', fx: 'coffee' },
        ],
        waking: [
          { id: 'bounce-up', name: '弹起满电', pose: 'idle', anim: 'jump', fx: 'stars-soft' },
          { id: 'rub-eye', name: '迷糊上线', pose: 'shy', anim: 'shy', fx: 'question' },
          { id: 'stretch', name: '伸懒腰冒星', pose: 'happy', anim: 'cheer', fx: 'gemini-stars' },
        ],
        drag: [
          { id: 'drag', name: '被拎后颈皮', pose: 'drag', anim: 'dangle', fx: 'shock', text: '呜哇！别拎着猫猫后颈皮呀！' },
        ],
        delegating: [
          { id: 'swarm-lead', name: '分身总指挥', pose: 'happy', anim: 'cheer', fx: 'swarm-stars' },
          { id: 'swarm-watch', name: '监工小分身', pose: 'listening', anim: 'sway', fx: 'swarm-stars' },
        ],
        drawing: [
          { id: 'paint-brush', name: '挥毫画画中', pose: 'working', anim: 'draw', fx: 'palette' },
          { id: 'paint-joy', name: '调色灵感爆发', pose: 'happy', anim: 'cheer', fx: 'palette' },
        ],
        compacting: [
          { id: 'compact-squish', name: '压实上下文行李箱', pose: 'thinking', anim: 'squish', fx: 'compact' },
        ],
        reading: [
          { id: 'read-inspect', name: '翻阅源码中', pose: 'listening', anim: 'tilt', fx: 'magnifier' },
          { id: 'read-focus', name: '细读上下文', pose: 'listening', anim: 'lean', fx: 'stars-soft' },
        ],
        writing: [
          { id: 'write-code', name: '奋笔疾书改代码', pose: 'typing', anim: 'type', fx: 'code-rain' },
          { id: 'write-rush', name: '火力全开敲键盘', pose: 'typing', anim: 'rush', fx: 'token-stream' },
        ],
        running: [
          { id: 'run-cmd', name: '终端执行中', pose: 'working', anim: 'work', fx: 'terminal' },
          { id: 'run-bolt', name: '跑测试验证', pose: 'working', anim: 'rush', fx: 'spark-rush' },
        ],
        searching: [
          { id: 'search-radar', name: '放大镜查情报', pose: 'thinking', anim: 'sway', fx: 'radar' },
          { id: 'search-web', name: '细查线索中', pose: 'listening', anim: 'tilt', fx: 'magnifier' },
        ],
        sulk: [
          { id: 'sulk-pout', name: '生闷气中', pose: 'hiss', anim: 'sulk', fx: 'rain-cloud' },
        ],
      },
      reactions: {
        headpat: [
          { id: 'pat1', pose: 'shy', anim: 'shy', fx: 'hearts', text: '诶嘿…耳朵被摸得暖呼呼的~', holdMs: 2200 },
          { id: 'pat2', pose: 'shy', anim: 'shy', fx: 'hearts', text: '呼噜呼噜…再多撸两下嘛主人~', holdMs: 2200 },
          { id: 'pat3', pose: 'happy', anim: 'cheer', fx: 'stars-soft', text: '被主人摸头了，满血复活 ✨', holdMs: 2100 },
        ],
        click: [
          { id: 'headpat', pose: 'shy', anim: 'shy', fx: 'hearts', text: '诶嘿…再多摸两下嘛~', holdMs: 1950 },
          { id: 'startled', pose: 'error', anim: 'jump', fx: 'bang', text: '呜哇！突然戳我吓一跳！', holdMs: 1750 },
          { id: 'peace', pose: 'happy', anim: 'bounce', fx: 'confetti', text: '异瞳双子星光满电中 ✦', holdMs: 1950 },
          { id: 'curious', pose: 'listening', anim: 'tilt', fx: 'question', text: '主人戳我干嘛呀？有活派给我吗？', holdMs: 2050 },
          { id: 'fish', pose: 'eating', anim: 'nom', fx: 'fish', text: '这条小鱼干好香呀 🐟', holdMs: 2050 },
        ],
        tickle: [
          { id: 'tickle', pose: 'shy', anim: 'tickle', fx: 'tickle-burst', text: '哈哈哈哈好痒别戳啦 ><', holdMs: 2400 },
          { id: 'hiss', pose: 'hiss', anim: 'hiss', fx: 'paw', text: '哈…！再乱戳猫猫要炸毛了哦！', holdMs: 2200 },
        ],
        feed: [
          { id: 'feed1', pose: 'eating', anim: 'nom', fx: 'fish', text: '嗷呜！谢谢主人投喂小鱼干 🐟✨', holdMs: 2600 },
          { id: 'feed2', pose: 'eating', anim: 'nom', fx: 'hearts', text: '咔嚓咔嚓好脆好香！吃完继续帮主人干活~', holdMs: 2600 },
        ],
      },
    },
  };

  for (const [id, cfg] of Object.entries(SKINS)) {
    registry.skins[id] = cfg;
  }
})();
