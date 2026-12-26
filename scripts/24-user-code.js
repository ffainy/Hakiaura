/*
 * Hakiaura Lightweight User Bubble Code Renderer
 * - Renders inline code (`code`) and fenced code blocks (``` / ~~~) inside user bubbles
 * - React-safe sibling-shadow DOM: never mutates React-managed nodes or innerHTML
 * - Includes single-pass lightweight syntax tinting, one-click copy, and edit-mode guard
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'userBubbleCode';
  const CONTENT_SEL = '[data-testid="user-message-content"]';
  const VIEW_CLASS = 'hakiaura-user-code-view';
  const SRC_ATTR = 'data-hakiaura-user-code-src';
  const BLOCK_CLASS = 'hakiaura-user-codeblock';
  const COPY_BTN_CLASS = 'hakiaura-user-codeblock-copy';
  const LANG_CLASS = 'hakiaura-uc-lang';
  const INLINE_CLASS = 'hakiaura-uc-inline';
  const HIGHLIGHT_CAP = 24000;
  const COPY_FEEDBACK_MS = 1500;
  const INTERACTIVE_SEL = 'button, a, [role="button"]';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let renderedCache = new WeakMap();
  const copyTimers = new Set();

  const MARKER_CANDIDATES = [
    ['\uE000', '\uE001'],
    ['\uE010', '\uE011'],
    ['\uF000', '\uF001'],
    ['\uF800', '\uF801'],
  ];

  const makeSvgIcon = (kind) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    if (kind === 'check') {
      const poly = document.createElementNS(SVG_NS, 'polyline');
      poly.setAttribute('points', '20 6 9 17 4 12');
      svg.appendChild(poly);
    } else {
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', '9');
      rect.setAttribute('y', '9');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '13');
      rect.setAttribute('rx', '2');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
      svg.append(rect, path);
    }
    return svg;
  };

  const copyText = async (text) => {
    if (text === undefined || text === null) return false;
    const str = String(text);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
      document.body.appendChild(ta);
      ta.select();
      const ok = Boolean(document.execCommand?.('copy'));
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };

  // ── Lightweight O(n) Parser ───────────────────────────────────────────────
  const OPEN_FENCE_RE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/;
  const CLOSE_FENCE_RE = /^ {0,3}(`+|~+)[ \t]*$/;
  const LANG_TOKEN_RE = /^[a-zA-Z0-9_+#.-]{1,24}$/;

  const parseInlineCode = (text) => {
    const tokens = [];
    const len = text.length;
    let buf = '';
    let i = 0;

    while (i < len) {
      if (text.charCodeAt(i) !== 96) {
        buf += text[i];
        i += 1;
        continue;
      }
      let tickEnd = i;
      while (tickEnd < len && text.charCodeAt(tickEnd) === 96) tickEnd += 1;
      const tickLen = tickEnd - i;

      // Match closing backtick run of exact length tickLen on the same line
      let j = tickEnd;
      let matchStart = -1;
      while (j < len) {
        const ch = text.charCodeAt(j);
        if (ch === 10 || ch === 13) break;
        if (ch !== 96) {
          j += 1;
          continue;
        }
        let closeEnd = j;
        while (closeEnd < len && text.charCodeAt(closeEnd) === 96) closeEnd += 1;
        if (closeEnd - j === tickLen) {
          matchStart = j;
          break;
        }
        j = closeEnd;
      }

      if (matchStart === -1) {
        buf += text.slice(i, tickEnd);
        i = tickEnd;
        continue;
      }

      let inner = text.slice(tickEnd, matchStart);
      if (
        inner.length >= 2 &&
        inner.charCodeAt(0) === 32 &&
        inner.charCodeAt(inner.length - 1) === 32 &&
        /[^ ]/.test(inner)
      ) {
        inner = inner.slice(1, -1);
      }

      if (!inner) {
        buf += text.slice(i, matchStart + tickLen);
        i = matchStart + tickLen;
        continue;
      }

      if (buf) {
        tokens.push({ type: 'text', text: buf });
        buf = '';
      }
      tokens.push({ type: 'inline-code', code: inner });
      i = matchStart + tickLen;
    }

    if (buf) tokens.push({ type: 'text', text: buf });
    return tokens;
  };

  const parseUserMessage = (stream) => {
    const lines = stream.split(/\r?\n/);
    const blocks = [];
    let textLines = [];

    const flushText = () => {
      if (textLines.length === 0) return;
      blocks.push({ type: 'text', text: textLines.join('\n') });
      textLines = [];
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const openMatch = OPEN_FENCE_RE.exec(line);
      let openedBlock = false;

      if (openMatch) {
        const fence = openMatch[1];
        const fenceChar = fence[0];
        const fenceLen = fence.length;
        const info = openMatch[2] || '';
        const invalidBacktickInfo = fenceChar === '`' && info.indexOf('`') !== -1;

        if (!invalidBacktickInfo) {
          let closeIdx = -1;
          for (let j = i + 1; j < lines.length; j += 1) {
            const closeMatch = CLOSE_FENCE_RE.exec(lines[j]);
            if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
              closeIdx = j;
              break;
            }
          }
          if (closeIdx !== -1) {
            flushText();
            const firstToken = info.trim().split(/\s+/)[0] || '';
            const lang = LANG_TOKEN_RE.test(firstToken) ? firstToken.toLowerCase() : '';
            const code = lines.slice(i + 1, closeIdx).join('\n');
            blocks.push({ type: 'codeblock', lang, code });
            i = closeIdx + 1;
            openedBlock = true;
          }
        }
      }

      if (!openedBlock) {
        textLines.push(line);
        i += 1;
      }
    }
    flushText();

    // Trim a single newline adjacent to fenced code blocks so whitespace-pre-wrap
    // doesn't leave redundant blank lines above/below the card.
    const trimmedBlocks = [];
    for (let b = 0; b < blocks.length; b += 1) {
      const blk = blocks[b];
      if (blk.type === 'text') {
        let txt = blk.text;
        const prevIsCode = b > 0 && blocks[b - 1].type === 'codeblock';
        const nextIsCode = b < blocks.length - 1 && blocks[b + 1].type === 'codeblock';
        if (prevIsCode && txt.startsWith('\n')) txt = txt.slice(1);
        if (nextIsCode && txt.endsWith('\n')) txt = txt.slice(0, -1);
        if (!txt) continue;
        trimmedBlocks.push({ type: 'text', text: txt });
      } else {
        trimmedBlocks.push(blk);
      }
    }

    const out = [];
    let hasCode = false;
    for (let b = 0; b < trimmedBlocks.length; b += 1) {
      const blk = trimmedBlocks[b];
      if (blk.type === 'codeblock') {
        hasCode = true;
        out.push(blk);
      } else {
        const inlineTokens = parseInlineCode(blk.text);
        for (let k = 0; k < inlineTokens.length; k += 1) {
          if (inlineTokens[k].type === 'inline-code') hasCode = true;
          out.push(inlineTokens[k]);
        }
      }
    }

    return { tokens: out, hasCode };
  };

  // ── Lightweight Single-Pass Syntax Highlighter ────────────────────────────
  const LANG_FAMILY = {
    js: 'clike',
    javascript: 'clike',
    mjs: 'clike',
    cjs: 'clike',
    jsx: 'clike',
    ts: 'clike',
    typescript: 'clike',
    tsx: 'clike',
    c: 'clike',
    h: 'clike',
    cpp: 'clike',
    hpp: 'clike',
    cc: 'clike',
    java: 'clike',
    go: 'clike',
    rust: 'clike',
    rs: 'clike',
    cs: 'clike',
    csharp: 'clike',
    swift: 'clike',
    kt: 'clike',
    kotlin: 'clike',
    php: 'clike',
    py: 'python',
    python: 'python',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    shell: 'shell',
    pwsh: 'shell',
    powershell: 'shell',
    ps1: 'shell',
    cmd: 'shell',
    bat: 'shell',
    json: 'json',
    jsonc: 'json',
    css: 'css',
    scss: 'css',
    less: 'css',
    html: 'markup',
    xml: 'markup',
    svg: 'markup',
    sql: 'sql',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'yaml',
    diff: 'diff',
    patch: 'diff',
  };

  const HIGHLIGHT_RULES = {
    clike: [
      ['comment', /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/],
      ['string', /(`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/],
      ['const', /\b(true|false|null|undefined|NaN|Infinity|None|nil|True|False)\b/],
      ['keyword', /\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|default|try|catch|finally|throw|new|class|extends|implements|interface|type|enum|struct|impl|trait|pub|fn|mut|use|mod|match|import|export|from|as|async|await|yield|typeof|instanceof|in|of|void|delete|static|public|private|protected|readonly|package|func|defer|go|chan|select|range|int|long|short|byte|char|float|double|bool|boolean|string|auto|void|namespace|using|this|super|self|where)\b/],
      ['number', /\b(0x[0-9a-fA-F_]+|0b[01_]+|0o[0-7_]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[nLuUfF]?)\b/],
      ['fn', /\b([a-zA-Z_$][\w$]*)(?=\s*\()/],
    ],
    python: [
      ['comment', /(#[^\n]*)/],
      ['string', /(?:[rRbBuUfF]{0,2})("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/],
      ['const', /\b(True|False|None)\b/],
      ['keyword', /\b(def|class|return|if|elif|else|for|while|break|continue|pass|try|except|finally|raise|with|as|import|from|lambda|yield|async|await|global|nonlocal|assert|del|and|or|not|in|is|match|case)\b/],
      ['number', /\b(0x[0-9a-fA-F_]+|0b[01_]+|0o[0-7_]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?j?)\b/],
      ['fn', /\b([a-zA-Z_]\w*)(?=\s*\()/],
    ],
    shell: [
      ['comment', /((?:^|\s)#[^\n]*)/],
      ['string', /("(?:\\.|[^"\\])*"|'[^']*')/],
      ['const', /(\$\{[^}\n]+\}|\$[a-zA-Z_]\w*|\$[0-9?*#@!-])/],
      ['keyword', /\b(if|then|else|elif|fi|for|in|do|done|while|until|case|esac|function|return|local|export|unset|readonly|source|exit|break|continue|echo|cd|ls|grep|rg|fd|git|npm|pnpm|node|python|pwsh|curl|sudo|chmod|mkdir|rm|cp|mv|cat)\b/],
      ['number', /\b(\d+(?:\.\d+)?)\b/],
    ],
    json: [
      ['comment', /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/],
      ['prop', /("(?:\\.|[^"\\\n])*")(?=\s*:)/],
      ['string', /("(?:\\.|[^"\\\n])*")/],
      ['const', /\b(true|false|null)\b/],
      ['number', /(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/],
      ['punct', /([{}[\]:,])/],
    ],
    css: [
      ['comment', /(\/\*[\s\S]*?\*\/)/],
      ['string', /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/],
      ['keyword', /(@[a-zA-Z-]+|!important)\b/],
      ['prop', /(--?[a-zA-Z-][\w-]*)(?=\s*:)/],
      ['number', /(-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|%|ms|s|deg|fr)?\b|#[0-9a-fA-F]{3,8}\b)/],
      ['fn', /\b([a-zA-Z-][\w-]*)(?=\()/],
    ],
    markup: [
      ['comment', /(<!--[\s\S]*?-->)/],
      ['string', /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/],
      ['keyword', /(<\/?[a-zA-Z][\w:-]*|\/?>)/],
      ['prop', /\b([a-zA-Z_:][\w:.-]*)(?=\s*=)/],
    ],
    sql: [
      ['comment', /(--[^\n]*|\/\*[\s\S]*?\*\/)/],
      ['string', /('(?:''|[^'])*')/],
      ['const', /\b(NULL|TRUE|FALSE)\b/i],
      ['keyword', /\b(SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|DROP|INDEX|JOIN|INNER|LEFT|RIGHT|FULL|OUTER|ON|AS|AND|OR|NOT|IN|IS|LIKE|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|DISTINCT|UNION|ALL|CASE|WHEN|THEN|ELSE|END|DESC|ASC|BEGIN|COMMIT|ROLLBACK)\b/i],
      ['number', /\b(\d+(?:\.\d+)?)\b/],
    ],
    yaml: [
      ['comment', /(#[^\n]*)/],
      ['string', /("(?:\\.|[^"\\\n])*"|'(?:''|[^'\n])*')/],
      ['prop', /(^|\n)([ \t]*[a-zA-Z0-9_.-]+)(?=\s*:)/],
      ['const', /\b(true|false|null|yes|no|on|off)\b/i],
      ['number', /\b(-?\d+(?:\.\d+)?)\b/],
    ],
    diff: [
      ['const', /(^|\n)(@@[^\n]*)/],
      ['comment', /(^|\n)(diff --git[^\n]*|index [^\n]*|---[^\n]*|\+\+\+[^\n]*)/],
      ['string', /(^|\n)(\+[^\n]*)/],
      ['keyword', /(^|\n)(-[^\n]*)/],
    ],
  };

  const COMPILED_HIGHLIGHTERS = {};
  for (const [family, rules] of Object.entries(HIGHLIGHT_RULES)) {
    const parts = [];
    const kinds = [];
    for (let i = 0; i < rules.length; i += 1) {
      const [kind, re] = rules[i];
      parts.push(re.source);
      kinds.push(kind);
    }
    COMPILED_HIGHLIGHTERS[family] = {
      regex: new RegExp(parts.join('|'), 'g'),
      kinds,
    };
  }

  const getCompiledHighlighter = (lang) => {
    const family = LANG_FAMILY[lang];
    return family ? COMPILED_HIGHLIGHTERS[family] : null;
  };

  const appendHighlightedCode = (codeEl, code, lang) => {
    if (!code) return;
    if (code.length > HIGHLIGHT_CAP) {
      codeEl.appendChild(document.createTextNode(code));
      return;
    }
    const hl = getCompiledHighlighter(lang);
    if (!hl) {
      codeEl.appendChild(document.createTextNode(code));
      return;
    }

    const { regex, kinds } = hl;
    regex.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match;

    // Special group offsets for rules that capture a leading boundary
    const hasLeadingBoundary = lang === 'yaml' || lang === 'yml' || lang === 'toml' || lang === 'diff' || lang === 'patch';

    while ((match = regex.exec(code)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(code.slice(lastIdx, match.index)));
      }

      if (hasLeadingBoundary) {
        // Every rule with a leading boundary has 2 groups: (boundary)(token); single-group rules just emit whole match
        let emitted = false;
        let groupPos = 1;
        for (let r = 0; r < kinds.length; r += 1) {
          const ruleSource = HIGHLIGHT_RULES[LANG_FAMILY[lang]][r][1].source;
          const groupCount = (ruleSource.match(/(?<!\\)\((?!\?)/g) || []).length;
          if (match[groupPos] !== undefined) {
            if (groupCount === 2 && match[groupPos + 1] !== undefined) {
              if (match[groupPos]) frag.appendChild(document.createTextNode(match[groupPos]));
              const span = document.createElement('span');
              span.className = `hakiaura-uc-tok hakiaura-uc-tok-${kinds[r]}`;
              span.textContent = match[groupPos + 1];
              frag.appendChild(span);
            } else {
              const span = document.createElement('span');
              span.className = `hakiaura-uc-tok hakiaura-uc-tok-${kinds[r]}`;
              span.textContent = match[groupPos];
              frag.appendChild(span);
            }
            emitted = true;
            break;
          }
          groupPos += groupCount;
        }
        if (!emitted) frag.appendChild(document.createTextNode(match[0]));
      } else {
        let kind = null;
        for (let g = 1; g < match.length; g += 1) {
          if (match[g] !== undefined) {
            kind = kinds[g - 1] || null;
            break;
          }
        }
        if (kind) {
          const span = document.createElement('span');
          span.className = `hakiaura-uc-tok hakiaura-uc-tok-${kind}`;
          span.textContent = match[0];
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(match[0]));
        }
      }

      lastIdx = match.index + match[0].length;
    }

    if (lastIdx < code.length) {
      frag.appendChild(document.createTextNode(code.slice(lastIdx)));
    }
    codeEl.appendChild(frag);
  };

  // ── Child Stream Serialization & Placeholder Restoration ──────────────────
  const pickMarkers = (rawText) => {
    for (let i = 0; i < MARKER_CANDIDATES.length; i += 1) {
      const [openM, closeM] = MARKER_CANDIDATES[i];
      if (rawText.indexOf(openM) === -1 && rawText.indexOf(closeM) === -1) {
        return [openM, closeM];
      }
    }
    return ['\uE000\uE002', '\uE003\uE001'];
  };

  const serializeSource = (src) => {
    const rawText = src.textContent || '';
    const [openM, closeM] = pickMarkers(rawText);
    const preservedEls = [];
    let stream = '';
    let elSig = '';

    const children = src.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i];
      if (node.nodeType === 3) {
        stream += node.nodeValue || '';
      } else if (node.nodeType === 1) {
        if (node.tagName === 'BR') {
          stream += '\n';
        } else {
          const idx = preservedEls.length;
          preservedEls.push(node);
          stream += `${openM}${idx}${closeM}`;
          elSig += `|${node.tagName}:${(node.textContent || '').length}:${(node.outerHTML || '').length}`;
        }
      }
    }

    const sig = `${stream.length}:${stream}${elSig}`;
    return { stream, sig, preservedEls, openM, closeM };
  };

  const replacePlaceholdersWithText = (str, preservedEls, openM, closeM) => {
    if (preservedEls.length === 0 || str.indexOf(openM) === -1) return str;
    let out = '';
    let i = 0;
    while (i < str.length) {
      const start = str.indexOf(openM, i);
      if (start === -1) {
        out += str.slice(i);
        break;
      }
      out += str.slice(i, start);
      const end = str.indexOf(closeM, start + openM.length);
      if (end === -1) {
        out += str.slice(start);
        break;
      }
      const idx = Number.parseInt(str.slice(start + openM.length, end), 10);
      const origEl = Number.isInteger(idx) ? preservedEls[idx] : null;
      out += origEl ? (origEl.textContent || '') : '';
      i = end + closeM.length;
    }
    return out;
  };

  const wireClickProxy = (cloneEl, origEl) => {
    const collectInteractive = (root) => {
      const list = [];
      if (root.matches?.(INTERACTIVE_SEL)) list.push(root);
      const desc = root.querySelectorAll?.(INTERACTIVE_SEL);
      if (desc) {
        for (let i = 0; i < desc.length; i += 1) list.push(desc[i]);
      }
      return list;
    };
    const origTargets = collectInteractive(origEl);
    const cloneTargets = collectInteractive(cloneEl);
    const count = Math.min(origTargets.length, cloneTargets.length);
    for (let i = 0; i < count; i += 1) {
      const origTarget = origTargets[i];
      const cloneTarget = cloneTargets[i];
      cloneTarget.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        try { origTarget.click(); } catch {}
      });
    }
  };

  const appendPlainTextWithEls = (parent, text, preservedEls, openM, closeM) => {
    if (!text) return;
    if (preservedEls.length === 0 || text.indexOf(openM) === -1) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    let i = 0;
    while (i < text.length) {
      const start = text.indexOf(openM, i);
      if (start === -1) {
        parent.appendChild(document.createTextNode(text.slice(i)));
        break;
      }
      if (start > i) {
        parent.appendChild(document.createTextNode(text.slice(i, start)));
      }
      const end = text.indexOf(closeM, start + openM.length);
      if (end === -1) {
        parent.appendChild(document.createTextNode(text.slice(start)));
        break;
      }
      const idx = Number.parseInt(text.slice(start + openM.length, end), 10);
      const origEl = Number.isInteger(idx) ? preservedEls[idx] : null;
      if (origEl) {
        const clone = origEl.cloneNode(true);
        wireClickProxy(clone, origEl);
        parent.appendChild(clone);
      }
      i = end + closeM.length;
    }
  };

  // ── DOM Builder & Sync ────────────────────────────────────────────────────
  const buildCodeBlockEl = (lang, rawCode) => {
    const card = document.createElement('div');
    card.className = BLOCK_CLASS;
    if (lang) card.setAttribute('data-lang', lang);

    const head = document.createElement('div');
    head.className = 'hakiaura-user-codeblock-head';

    const langLabel = document.createElement('span');
    langLabel.className = LANG_CLASS;
    if (!lang) {
      langLabel.setAttribute('data-hakiaura-uc-fallback', '1');
      langLabel.textContent = t('userCode.codeLabel');
    } else {
      langLabel.textContent = lang;
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = COPY_BTN_CLASS;
    const copyTitle = t('userCode.copy');
    copyBtn.title = copyTitle;
    copyBtn.setAttribute('aria-label', copyTitle);
    copyBtn.appendChild(makeSvgIcon('copy'));

    let resetTimer = null;
    copyBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      void copyText(rawCode).then((ok) => {
        if (!ok || Hakiaura.destroyed || !copyBtn.isConnected) return;
        copyBtn.classList.add('is-copied');
        const copiedLabel = t('userCode.copied');
        copyBtn.title = copiedLabel;
        copyBtn.setAttribute('aria-label', copiedLabel);
        copyBtn.replaceChildren(makeSvgIcon('check'));
        if (resetTimer !== null) {
          clearTimeout(resetTimer);
          copyTimers.delete(resetTimer);
        }
        resetTimer = setTimeout(() => {
          copyTimers.delete(resetTimer);
          resetTimer = null;
          if (!copyBtn.isConnected || Hakiaura.destroyed) return;
          copyBtn.classList.remove('is-copied');
          const lbl = t('userCode.copy');
          copyBtn.title = lbl;
          copyBtn.setAttribute('aria-label', lbl);
          copyBtn.replaceChildren(makeSvgIcon('copy'));
        }, COPY_FEEDBACK_MS);
        copyTimers.add(resetTimer);
      });
    });

    head.append(langLabel, copyBtn);

    const pre = document.createElement('pre');
    pre.className = 'hakiaura-user-codeblock-pre';
    const codeEl = document.createElement('code');
    appendHighlightedCode(codeEl, rawCode, lang);
    pre.appendChild(codeEl);

    card.append(head, pre);
    return card;
  };

  const restoreNative = (content, src) => {
    const views = content.querySelectorAll(`:scope > .${VIEW_CLASS}`);
    for (let i = 0; i < views.length; i += 1) {
      views[i].remove();
    }
    if (src && src.hasAttribute(SRC_ATTR)) {
      src.removeAttribute(SRC_ATTR);
    }
  };

  const syncContent = (content) => {
    if (!content || !content.isConnected) return;
    const src =
      content.querySelector(':scope > div[data-quotable="true"]:not([data-hakiaura-own])') ||
      content.querySelector(':scope > div.whitespace-pre-wrap:not([data-hakiaura-own])');

    // Edit-mode guard
    if (!src || content.querySelector('[contenteditable="true"], textarea, input')) {
      restoreNative(content, src);
      return;
    }

    // Fast-path bailout when neither backtick nor triple-tilde appears
    const rawText = src.textContent || '';
    if (rawText.indexOf('`') === -1 && rawText.indexOf('~~~') === -1) {
      restoreNative(content, src);
      renderedCache.delete(src);
      return;
    }

    const { stream, sig, preservedEls, openM, closeM } = serializeSource(src);
    const cached = renderedCache.get(src);
    if (cached && cached.sig === sig) {
      if (cached.viewEl === null) {
        restoreNative(content, src);
        return;
      }
      if (
        cached.viewEl.isConnected &&
        cached.viewEl.previousElementSibling === src &&
        src.getAttribute(SRC_ATTR) === '1'
      ) {
        return;
      }
    }

    const { tokens, hasCode } = parseUserMessage(stream);
    if (!hasCode) {
      restoreNative(content, src);
      renderedCache.set(src, { sig, viewEl: null });
      return;
    }

    // Remove any duplicate or stale shadow views before inserting the fresh one
    const staleViews = content.querySelectorAll(`:scope > .${VIEW_CLASS}`);
    for (let i = 0; i < staleViews.length; i += 1) {
      staleViews[i].remove();
    }

    const viewEl = document.createElement('div');
    viewEl.className = `${VIEW_CLASS} whitespace-pre-wrap select-text`;
    viewEl.setAttribute('data-hakiaura-own', '1');
    viewEl.setAttribute('dir', 'auto');
    viewEl.setAttribute('data-quotable', 'true');
    viewEl.style.wordBreak = 'break-word';
    viewEl.style.unicodeBidi = 'plaintext';

    const frag = document.createDocumentFragment();
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.type === 'codeblock') {
        const cleanCode = replacePlaceholdersWithText(tok.code, preservedEls, openM, closeM);
        frag.appendChild(buildCodeBlockEl(tok.lang, cleanCode));
      } else if (tok.type === 'inline-code') {
        const inlineEl = document.createElement('code');
        inlineEl.className = INLINE_CLASS;
        inlineEl.textContent = replacePlaceholdersWithText(tok.code, preservedEls, openM, closeM);
        frag.appendChild(inlineEl);
      } else {
        appendPlainTextWithEls(frag, tok.text, preservedEls, openM, closeM);
      }
    }
    viewEl.appendChild(frag);

    src.insertAdjacentElement('afterend', viewEl);
    src.setAttribute(SRC_ATTR, '1');
    renderedCache.set(src, { sig, viewEl });
  };

  const clearAll = () => {
    document.querySelectorAll(`.${VIEW_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(`[${SRC_ATTR}]`).forEach((el) => {
      el.removeAttribute(SRC_ATTR);
    });
    renderedCache = new WeakMap();
  };

  const refreshLocale = () => {
    const copyTitle = t('userCode.copy');
    const copiedTitle = t('userCode.copied');
    const codeLabel = t('userCode.codeLabel');
    document.querySelectorAll(`.${VIEW_CLASS} .${COPY_BTN_CLASS}`).forEach((btn) => {
      const label = btn.classList.contains('is-copied') ? copiedTitle : copyTitle;
      btn.title = label;
      btn.setAttribute('aria-label', label);
    });
    document.querySelectorAll(`.${VIEW_CLASS} .${LANG_CLASS}[data-hakiaura-uc-fallback="1"]`).forEach((el) => {
      el.textContent = codeLabel;
    });
  };

  const syncAll = () => {
    if (Hakiaura.destroyed || !enabled) return;
    const convView = document.querySelector('[data-testid="conversation-view"]');
    const root = convView || document;
    const contents = root.querySelectorAll(CONTENT_SEL);
    for (let i = 0; i < contents.length; i += 1) {
      syncContent(contents[i]);
    }
  };

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    if (!enabled) clearAll();
    else syncAll();
  });
  const unsubLocale = I18n?.onLocaleChange?.(refreshLocale) || null;

  Hakiaura.subscribeSync(syncAll);
  Hakiaura.registerCleanup(() => {
    unsubPref();
    unsubLocale?.();
    for (const timer of copyTimers) {
      clearTimeout(timer);
    }
    copyTimers.clear();
    clearAll();
  });

  if (enabled) syncAll();
})();
