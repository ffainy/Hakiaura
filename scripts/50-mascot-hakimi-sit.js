/*
 * Hakiaura Mascot Metadata — 哈基米 · 全身 (hakimi-sit-pixel) V5 Soft-Pixel Live Engine
 * Full-body sitting-on-composer-rim animated pixel skin (96x116 @ 2x, dangling legs in front of composer).
 * Binary WebP strips live in assets/mascot/hakimi-sit-pixel/sprites/ and are hydrated lazily via sidecar.
 */
(() => {
  const registry = (globalThis.__hakiauraMascotSkins = globalThis.__hakiauraMascotSkins || {
    active: 'hakimi-pixel',
    skins: {},
  });

  const SKINS = {
    'hakimi-sit-pixel': {
      label: 'Gemini · 全身',
      character: 'gemini',
      pose: 'full',
      accent: '#b78bfa',
      food: 'fish',
      icon: 'chibi',
      order: 2,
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
          { id: 'fish', name: '嚼小鱼干庆祝', pose: 'eating', anim: 'nom', fx: 'fish' },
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
          { id: 'hungry', name: '鱼干见底肚子饿', pose: 'thinking', anim: 'doze', fx: 'fishbone' },
          { id: 'low-bat', name: '低电量闪红', pose: 'error', anim: 'shake', fx: 'battery-low' },
          { id: 'beg', name: '眼巴巴省小鱼干', pose: 'listening', anim: 'sway', fx: 'fishbone' },
        ],
        sleeping: [
          { id: 'doze', name: '呼呼大睡', pose: 'sleeping', anim: 'doze', fx: 'zzz' },
          { id: 'dream-fish', name: '梦里啃小鱼干', pose: 'sleeping', anim: 'doze', fx: 'fish' },
          { id: 'ear-twitch', name: '猫耳说梦话', pose: 'sleeping', anim: 'shy', fx: 'zzz' },
          { id: 'late-night', name: '深夜热饮陪夜', pose: 'sleeping', anim: 'doze', fx: 'coffee' },
        ],
        waking: [
          { id: 'bounce-up', name: '弹起满电', pose: 'happy', anim: 'jump', fx: 'stars-soft' },
          { id: 'rub-eye', name: '迷糊上线', pose: 'shy', anim: 'shy', fx: 'question' },
          { id: 'stretch', name: '伸懒腰冒星', pose: 'happy', anim: 'cheer', fx: 'gemini-stars' },
        ],
        drag: [
          { id: 'drag', name: '被拎后颈皮', pose: 'drag', anim: 'dangle', fx: 'shock', text: '呜哇！别拎着猫猫后颈皮呀！' },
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
          { id: 'compact-squish', name: '打包压缩上下文', pose: 'compacting', anim: 'squish', fx: 'compact' },
        ],
        reading: [
          { id: 'read-inspect', name: '捧书细读源码', pose: 'reading', anim: 'tilt', fx: 'magnifier' },
          { id: 'read-focus', name: '专注翻页查阅', pose: 'reading', anim: 'lean', fx: 'stars-soft' },
        ],
        writing: [
          { id: 'write-code', name: '疾速敲代码', pose: 'typing', anim: 'type', fx: 'code-rain' },
          { id: 'write-rush', name: '全速赶工输出', pose: 'typing', anim: 'rush', fx: 'token-stream' },
        ],
        running: [
          { id: 'run-cmd', name: '终端拧扳手', pose: 'working', anim: 'work', fx: 'terminal' },
          { id: 'run-bolt', name: '星光执行中', pose: 'working', anim: 'rush', fx: 'spark-rush' },
        ],
        searching: [
          { id: 'search-radar', name: '放大镜排查中', pose: 'searching', anim: 'sway', fx: 'radar' },
          { id: 'search-web', name: '四处搜寻线索', pose: 'searching', anim: 'tilt', fx: 'magnifier' },
        ],
        sulk: [
          { id: 'sulk-pout', name: '鼓腮生闷气', pose: 'sulk', anim: 'sulk', fx: 'rain-cloud' },
        ],
      },
      reactions: {
        headpat: [
          { id: 'pat1', pose: 'shy', anim: 'shy', fx: 'hearts', text: '诶嘿…耳朵被摸得暖呼呼的~', holdMs: 2200 },
          { id: 'pat2', pose: 'happy', anim: 'shy', fx: 'hearts', text: '呼噜呼噜…再多撸两下嘛主人~', holdMs: 2200 },
          { id: 'pat3', pose: 'happy', anim: 'bounce', fx: 'gemini-stars', text: '被主人摸头了，满血复活 ✨', holdMs: 2100 },
        ],
        click: [
          { id: 'headpat', pose: 'happy', anim: 'shy', fx: 'hearts', text: '诶嘿…再多摸两下嘛~', holdMs: 2100 },
          { id: 'startled', pose: 'error', anim: 'jump', fx: 'bang', text: '呜哇！突然戳我吓一跳！', holdMs: 1700 },
          { id: 'peace', pose: 'happy', anim: 'cheer', fx: 'gemini-stars', text: '异瞳双子星光满电中 ✦', holdMs: 2100 },
          { id: 'curious', pose: 'thinking', anim: 'tilt', fx: 'question', text: '主人戳我干嘛呀？有活派给我吗？', holdMs: 2100 },
          { id: 'fish', pose: 'eating', anim: 'nom', fx: 'fish', text: '这条小鱼干好香呀 🐟', holdMs: 2200 },
        ],
        tickle: { id: 'tickle', pose: 'happy', anim: 'tickle', fx: 'tickle-burst', text: '哈哈哈哈好痒别戳啦 ><', holdMs: 2200 },
        hiss: { id: 'hiss', pose: 'hiss', anim: 'hiss', fx: 'shock', text: '哈…！再乱戳猫猫要炸毛了哦！', holdMs: 2300 },
        feed: [
          { id: 'feed1', pose: 'eating', anim: 'nom', fx: 'fish', text: '嗷呜！谢谢主人投喂小鱼干 🐟✨', holdMs: 2500 },
          { id: 'feed2', pose: 'eating', anim: 'nom', fx: 'hearts', text: '咔嚓咔嚓好脆好香！吃完继续帮主人干活~', holdMs: 2500 },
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
