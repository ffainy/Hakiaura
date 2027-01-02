import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { atomicWriteJson } from './atomic-fs.mjs';
import { parseJsonc, stripJsonComments } from './jsonc.mjs';
import { SYSTEM_FONTS_CACHE_FILE } from './paths.mjs';

export { stripJsonComments, parseJsonc };

const SYSTEM_FONTS_CACHE_VERSION = 1;
const SYSTEM_FONTS_TIMEOUT_MS = 12_000;

export const DEFAULT_CJK_UNICODE_RANGE = [
  'U+2E80-2EFF',
  'U+2F00-2FDF',
  'U+3000-303F',
  'U+31C0-31EF',
  'U+3200-32FF',
  'U+3400-4DBF',
  'U+4E00-9FFF',
  'U+F900-FAFF',
  'U+FE30-FE4F',
  'U+FF00-FFEF',
  'U+20000-2A6DF',
].join(', ');

const GENERIC_FONT_FAMILIES = new Set([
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
  '-apple-system',
  'BlinkMacSystemFont',
]);

// JSONC helpers imported from ./jsonc.mjs

function isNonEmptyValue(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (typeof val === 'number') return Number.isFinite(val);
  return false;
}

function quoteCssString(str) {
  const raw = String(str).trim();
  const unquoted = unwrapQuotes(raw);
  return `"${unquoted.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function unwrapQuotes(str) {
  const s = String(str).trim();
  if (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

function splitFontList(input) {
  if (Array.isArray(input)) {
    return input.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof input !== 'string') return [];
  const raw = input.trim();
  if (!raw) return [];

  const parts = [];
  let cur = '';
  let quote = null;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      cur += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ',') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function formatCssFontToken(token) {
  const t = String(token || '').trim();
  if (!t) return '';
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t;
  }
  if (GENERIC_FONT_FAMILIES.has(t.toLowerCase()) || t === '-apple-system' || t === 'BlinkMacSystemFont') {
    return t;
  }
  if (/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(t)) {
    return t;
  }
  return quoteCssString(t);
}

function formatFontListString(input) {
  const tokens = splitFontList(input);
  return tokens.map(formatCssFontToken).filter(Boolean).join(', ');
}

function buildLocalSrcList(input) {
  const tokens = splitFontList(input);
  return tokens
    .filter((t) => !GENERIC_FONT_FAMILIES.has(unwrapQuotes(t).toLowerCase()))
    .map((t) => `local(${quoteCssString(t)})`)
    .join(', ');
}

function normalizeWeightMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  const entries = [];
  for (const [weight, fontVal] of Object.entries(obj)) {
    const w = String(weight).trim();
    const src = buildLocalSrcList(fontVal);
    if (w && src) {
      entries.push([w, src]);
    }
  }
  return entries;
}

function sanitizeKey(key) {
  return String(key || '').replace(/[^a-zA-Z0-9_-]/g, '-');
}

function compileFamily(familyKey, spec) {
  const safeKey = sanitizeKey(familyKey);
  if (!safeKey) return { fontFaces: [], stack: '' };

  if (typeof spec === 'string') {
    return {
      fontFaces: [],
      stack: formatFontListString(spec),
    };
  }

  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    return { fontFaces: [], stack: '' };
  }

  const fontFaces = [];
  const stackParts = [];

  const cjkWeightEntries = normalizeWeightMap(spec.cjkWeights);
  const cjkFallbackSrc = buildLocalSrcList(spec.cjk);
  const hasCjk = cjkWeightEntries.length > 0 || Boolean(cjkFallbackSrc);

  if (hasCjk) {
    const virtualCjkName = `Hakiaura-CJK-${safeKey}`;
    const unicodeRange = isNonEmptyValue(spec.cjkUnicodeRange)
      ? String(spec.cjkUnicodeRange).trim()
      : DEFAULT_CJK_UNICODE_RANGE;
    const metrics = [];
    if (isNonEmptyValue(spec.cjkScale)) metrics.push(`size-adjust: ${String(spec.cjkScale).trim()};`);
    if (isNonEmptyValue(spec.cjkAscent)) metrics.push(`ascent-override: ${String(spec.cjkAscent).trim()};`);
    if (isNonEmptyValue(spec.cjkDescent)) metrics.push(`descent-override: ${String(spec.cjkDescent).trim()};`);
    if (isNonEmptyValue(spec.cjkLineGap)) metrics.push(`line-gap-override: ${String(spec.cjkLineGap).trim()};`);

    const pushCjkFace = (weightDecl, srcDecl) => {
      const lines = [
        `font-family: ${quoteCssString(virtualCjkName)};`,
        `src: ${srcDecl};`,
        `font-weight: ${weightDecl};`,
        'font-style: normal;',
        `unicode-range: ${unicodeRange};`,
        ...metrics,
      ];
      fontFaces.push(`@font-face {\n  ${lines.join('\n  ')}\n}`);
    };

    if (cjkWeightEntries.length > 0) {
      for (const [w, src] of cjkWeightEntries) {
        pushCjkFace(w, src);
      }
    } else if (cjkFallbackSrc) {
      pushCjkFace('100 900', cjkFallbackSrc);
    }

    // Put unicode-range-scoped CJK virtual family BEFORE latin so CJK glyphs
    // deterministically use the configured CJK font even if latin contains CJK.
    stackParts.push(quoteCssString(virtualCjkName));
  }

  const latinWeightEntries = normalizeWeightMap(spec.latinWeights);
  if (latinWeightEntries.length > 0) {
    const virtualLatinName = `Hakiaura-Latin-${safeKey}`;
    for (const [w, src] of latinWeightEntries) {
      fontFaces.push(
        `@font-face {\n  font-family: ${quoteCssString(virtualLatinName)};\n  src: ${src};\n  font-weight: ${w};\n  font-style: normal;\n}`,
      );
    }
    stackParts.push(quoteCssString(virtualLatinName));
  }

  const latinList = formatFontListString(spec.latin);
  if (latinList) {
    stackParts.push(latinList);
  }

  const fallbackList = formatFontListString(spec.fallback);
  if (fallbackList) {
    stackParts.push(fallbackList);
  }

  return {
    fontFaces,
    stack: stackParts.join(', '),
  };
}

/**
 * Ordered from coarse to fine so more specific zones cleanly override broader ones.
 */
export const ZONE_DEFINITIONS = [
  {
    path: 'global.ui',
    description: '全局界面基础字体（--font-sans / --default-font-family）',
    mode: 'global-ui',
    selectors: ['html body'],
    inspectSelector: 'body',
  },
  {
    path: 'global.code',
    description: '全局等宽与编辑器字体（--font-mono / --default-mono-font-family / --editor-font-family）',
    mode: 'global-code',
    selectors: [
      'html body :is(code, pre, samp, .font-mono, .code-block):not(.font-sans):not(.codicon):not(.google-symbols):not(.katex):not(.katex *):not([data-testid="branch-pill-trigger"]):not([data-testid="branch-pill-trigger"] *):not([data-testid="jj-worktree-selector-trigger"]):not([data-testid="jj-worktree-selector-trigger"] *)',
    ],
    inspectSelector: 'code, pre, .code-block',
  },

  // --- Home Stage ---
  {
    path: 'home.eyebrow',
    description: '首页顶部 HAKIAURA 眉标',
    selectors: ['html body .hakiaura-home-hero-eyebrow'],
    inspectSelector: '.hakiaura-home-hero-eyebrow',
  },
  {
    path: 'home.quote',
    description: '首页打字机名言正文',
    selectors: ['html body .hakiaura-home-hero-quote'],
    inspectSelector: '.hakiaura-home-hero-quote',
  },
  {
    path: 'home.author',
    description: '首页名言作者署名',
    selectors: ['html body .hakiaura-home-hero-author'],
    inspectSelector: '.hakiaura-home-hero-author',
  },

  // --- Titlebar ---
  {
    path: 'titlebar.menu',
    description: '左上角窗口菜单触发器及弹出菜单（2.40 Logo Menu / 旧版菜单栏）',
    selectors: [
      'html body [data-testid="app-logo-menu-trigger"]',
      'html body [data-testid^="app-logo-menu"] :is([role="menuitem"], span):not(.codicon):not(.google-symbols)',
      'html body [data-testid="title-menu-bar"] [data-testid="title-menu-bar-item"]',
    ],
    inspectSelector: '[data-testid="app-logo-menu-trigger"], [data-testid="title-menu-bar"] [data-testid="title-menu-bar-item"]',
  },
  {
    path: 'titlebar.breadcrumb',
    description: '顶部栏当前会话/路径面包屑',
    selectors: [
      'html body [data-testid="breadcrumb-segment"]',
      'html body [data-testid="breadcrumb-segment"] :is(span, a, button)',
    ],
    inspectSelector: '[data-testid="breadcrumb-segment"]',
  },
  {
    path: 'titlebar.toolbar',
    description: '顶部栏右侧按钮与插件钉选组',
    selectors: [
      'html body [data-testid="pane-titlebar-toolbar"] button',
      'html body [data-testid="pane-titlebar-toolbar"] span',
    ],
    inspectSelector: '[data-testid="pane-titlebar-toolbar"] button',
  },

  // --- Left Sidebar ---
  {
    path: 'sidebar.navButtons',
    description: '左侧栏其余顶部导航按钮（New Conversation / Automations）',
    selectors: [
      'html[data-hakiaura] body [data-testid="sidebar-navigation-items"] :is([data-testid="new-conversation-button"], [data-testid="automations-button"])',
      'html[data-hakiaura] body [data-testid="sidebar-navigation-items"] :is([data-testid="new-conversation-button"], [data-testid="automations-button"]) > span.truncate',
    ],
    inspectSelector: '[data-testid="sidebar-navigation-items"] [data-testid="new-conversation-button"] > span.truncate',
  },
  {
    path: 'sidebar.navShortcuts',
    description: '左侧栏导航按钮右侧快捷键徽章（如 Ctrl+N）',
    selectors: [
      'html[data-hakiaura] body [data-testid="sidebar-navigation-items"] kbd',
      'html[data-hakiaura] body [data-testid="new-conversation-shortcut"]',
    ],
    inspectSelector: '[data-testid="new-conversation-shortcut"]',
  },
  {
    path: 'sidebar.sectionHeaders',
    description: '左侧栏第 1 层：区块眉标（Plugins / Active / Pinned / Conversations / Projects）',
    selectors: [
      'html[data-hakiaura] body [data-testid="conversation-list-sidebar"] [data-testid="section-header"]',
      'html[data-hakiaura] body [data-testid="conversation-list-sidebar"] [data-testid="section-header"] :is(h2, h2 button, span)',
      'html[data-hakiaura] body [data-testid="sidebar-navigation-items"] > div[data-hakiaura-plugins-section="1"] > [data-testid="plugins-button"]',
      'html[data-hakiaura] body [data-testid="sidebar-navigation-items"] > div[data-hakiaura-plugins-section="1"] > [data-testid="plugins-button"] > span.truncate',
      'html[data-hakiaura] body .hakiaura-sidebar-monitor-header',
      'html[data-hakiaura] body .hakiaura-sidebar-monitor-heading',
    ],
    inspectSelector: '[data-testid="conversation-list-sidebar"] [data-testid="section-header"] h2',
  },
  {
    path: 'sidebar.workspaceHeaders',
    description: '左侧栏第 2 层：分组头（This Computer / Workspace / 项目名）',
    selectors: [
      'html[data-hakiaura] body button[data-testid="project-header"]',
      'html[data-hakiaura] body [data-testid="project-header"] :is(h3, span.truncate)',
    ],
    inspectSelector: '[data-testid="project-header"] h3, [data-testid="project-header"]',
  },
  {
    path: 'sidebar.conversationRows',
    description: '左侧栏第 3 层：会话列表行标题与顶部插件列表项',
    selectors: [
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"]',
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"] > div.pointer-events-none > div > div :is(span, p):not(.agy-row-status):not(.agy-row-status *):not([data-screenshot-volatile]):not([data-testid="sidebar-row-shortcut-badge"])',
      'html[data-hakiaura] body [data-testid="plugin-nav-items"] :is([data-testid="plugin-sidebar-mcp-app-item"], [data-testid="plugin-sidebar-item"])',
      'html[data-hakiaura] body [data-testid="plugin-nav-items"] :is([data-testid="plugin-sidebar-mcp-app-item"], [data-testid="plugin-sidebar-item"]) > span.truncate',
      'html[data-hakiaura] body .hakiaura-sidebar-monitor-row',
      'html[data-hakiaura] body .hakiaura-sidebar-monitor-title',
    ],
    inspectSelector: '[data-testid="conversation-row-sidebar"] > div.pointer-events-none > div > div span.truncate, [data-testid="plugin-nav-items"] [data-testid="plugin-sidebar-mcp-app-item"] > span.truncate',
  },
  {
    path: 'sidebar.rowSubtext',
    description: '左侧栏会话行下方工作区副标题与底部 Show More 按钮',
    selectors: [
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"] > div.pointer-events-none > div > span',
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"] > div.pointer-events-none > div > span span.truncate',
      'html[data-hakiaura] body [data-testid="conversation-list-sidebar"] div.pl-5 button:not([data-testid])',
      'html[data-hakiaura] body [data-testid="conversation-list-sidebar"] > div > div[data-index]:not(:has([data-testid])) button:not([data-testid])',
    ],
    inspectSelector: '[data-testid="conversation-row-sidebar"] > div.pointer-events-none > div > span',
  },
  {
    path: 'sidebar.rowTime',
    description: '左侧栏会话行右侧相对时间（1h / 2h / 4d）',
    selectors: [
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"] .agy-row-status span[data-screenshot-volatile]',
      'html[data-hakiaura] body [data-testid="conversation-row-sidebar"] .agy-row-status span[data-screenshot-volatile][data-hakiaura-date-replace]::after',
    ],
    inspectSelector: '[data-testid="conversation-row-sidebar"] .agy-row-status span[data-screenshot-volatile]:not([data-hakiaura-date-replace])',
  },
  {
    path: 'sidebar.rowBadges',
    description: '左侧栏会话行计数/快捷键徽章',
    selectors: [
      'html[data-hakiaura] body [data-testid="sidebar-row-shortcut-badge"]',
    ],
    inspectSelector: '[data-testid="sidebar-row-shortcut-badge"]',
  },
  {
    path: 'sidebar.footer',
    description: '左侧栏底部按钮（Settings 等）',
    selectors: [
      'html[data-hakiaura] body [data-testid="settings-button"]',
      'html[data-hakiaura] body [data-testid="settings-button"] span.truncate',
    ],
    inspectSelector: '[data-testid="settings-button"] span.truncate',
  },

  // --- Conversation Body ---
  {
    path: 'conversation.userBubble',
    description: '会话区用户发送气泡正文',
    selectors: [
      'html body [data-testid="user-message-bubble"]',
      'html body [data-testid="user-message-content"]',
      'html body [data-testid="user-message-content"] :is(p, ul, ol, li, span):not(.codicon):not(.google-symbols):not(.hakiaura-uc-tok):not(.hakiaura-uc-lang)',
    ],
    inspectSelector: '[data-testid="user-message-content"], [data-testid="user-message-bubble"]',
  },
  {
    path: 'conversation.userMeta',
    description: '用户消息右下角时间/操作区',
    selectors: [
      'html body [data-testid="user-message-actions"] span',
      'html body [data-testid="user-message-actions"] button',
    ],
    inspectSelector: '[data-testid="user-message-actions"] span',
  },
  {
    path: 'conversation.prose',
    description: 'AI 回复非标题正文（段落、列表、定义项）',
    selectors: [
      'html body [data-testid="agent-response"] .select-text',
      'html body [data-testid="agent-response"] :is(p, ul, ol, li, dt, dd)',
      'html body [data-side-panel-body="true"] .md-divider-spacing',
      'html body [data-side-panel-body="true"] .md-divider-spacing :is(p, ul, ol, li, dt, dd)',
    ],
    inspectSelector: '[data-testid="agent-response"] p, [data-side-panel-body="true"] .md-divider-spacing p',
  },
  {
    path: 'conversation.strong',
    description: 'AI 回复加粗强调文本',
    selectors: [
      'html body [data-testid="agent-response"] :is(strong, b)',
      'html body [data-side-panel-body="true"] .md-divider-spacing :is(strong, b)',
    ],
    inspectSelector: '[data-testid="agent-response"] strong, [data-side-panel-body="true"] .md-divider-spacing strong',
  },
  {
    path: 'conversation.blockquote',
    description: 'AI 回复引用块（blockquote）',
    selectors: [
      'html body [data-testid="agent-response"] blockquote',
      'html body [data-testid="agent-response"] blockquote p',
      'html body [data-side-panel-body="true"] .md-divider-spacing blockquote',
      'html body [data-side-panel-body="true"] .md-divider-spacing blockquote p',
    ],
    inspectSelector: '[data-testid="agent-response"] blockquote, [data-side-panel-body="true"] .md-divider-spacing blockquote',
  },
  {
    path: 'conversation.table',
    description: 'AI 回复 Markdown 表格与表头',
    selectors: [
      'html body [data-testid="agent-response"] :is(table, th, td)',
      'html body [data-side-panel-body="true"] .md-divider-spacing :is(table, th, td)',
    ],
    inspectSelector: '[data-testid="agent-response"] table td, [data-testid="agent-response"] table th, [data-side-panel-body="true"] .md-divider-spacing table td',
  },
  {
    path: 'conversation.headings',
    description: 'AI 回复全部 Markdown 标题总控（h1-h6，可一键设为衬线体）',
    selectors: [
      'html body [data-testid="agent-response"] :is(h1, h2, h3, h4, h5, h6):not(.sr-only)',
      'html body [data-side-panel-body="true"] .md-divider-spacing :is(h1, h2, h3, h4, h5, h6):not(.sr-only)',
    ],
    inspectSelector: '[data-testid="agent-response"] :is(h1, h2, h3, h4):not(.sr-only), [data-side-panel-body="true"] .md-divider-spacing :is(h1, h2, h3, h4):not(.sr-only)',
  },
  {
    path: 'conversation.h1',
    description: 'AI 回复一级标题 h1',
    selectors: [
      'html body [data-testid="agent-response"] h1:not(.sr-only)',
      'html body [data-side-panel-body="true"] .md-divider-spacing h1:not(.sr-only)',
    ],
    inspectSelector: '[data-testid="agent-response"] h1:not(.sr-only), [data-side-panel-body="true"] .md-divider-spacing h1:not(.sr-only)',
  },
  {
    path: 'conversation.h2',
    description: 'AI 回复二级标题 h2',
    selectors: [
      'html body [data-testid="agent-response"] h2:not(.sr-only)',
      'html body [data-side-panel-body="true"] .md-divider-spacing h2:not(.sr-only)',
    ],
    inspectSelector: '[data-testid="agent-response"] h2:not(.sr-only), [data-side-panel-body="true"] .md-divider-spacing h2:not(.sr-only)',
  },
  {
    path: 'conversation.h3',
    description: 'AI 回复三级标题 h3',
    selectors: [
      'html body [data-testid="agent-response"] h3:not(.sr-only)',
      'html body [data-side-panel-body="true"] .md-divider-spacing h3:not(.sr-only)',
    ],
    inspectSelector: '[data-testid="agent-response"] h3:not(.sr-only), [data-side-panel-body="true"] .md-divider-spacing h3:not(.sr-only)',
  },
  {
    path: 'conversation.h4',
    description: 'AI 回复四至六级标题 h4-h6',
    selectors: [
      'html body [data-testid="agent-response"] :is(h4, h5, h6):not(.sr-only)',
      'html body [data-side-panel-body="true"] .md-divider-spacing :is(h4, h5, h6):not(.sr-only)',
    ],
    inspectSelector: '[data-testid="agent-response"] :is(h4, h5, h6):not(.sr-only), [data-side-panel-body="true"] .md-divider-spacing :is(h4, h5, h6):not(.sr-only)',
  },
  {
    path: 'conversation.inlineCode',
    description: '会话内行内代码（:not(pre) > code）',
    selectors: [
      'html body [data-testid="agent-response"] :not(pre) > code',
      'html body [data-testid="user-message"] :not(pre) > code',
      'html body [data-side-panel-body="true"] .md-divider-spacing :not(pre) > code',
    ],
    inspectSelector: '[data-testid="agent-response"] :not(pre) > code, [data-side-panel-body="true"] .md-divider-spacing :not(pre) > code',
  },
  {
    path: 'conversation.codeBlock',
    description: '会话内代码块与语法高亮行',
    selectors: [
      'html body [data-testid="agent-response"] pre',
      'html body [data-testid="agent-response"] pre code',
      'html body [data-testid="user-message"] pre',
      'html body [data-testid="user-message"] pre code',
      'html body [data-testid="user-message"] .hakiaura-uc-tok',
      'html body [data-testid="agent-response"] .code-block',
      'html body [data-testid="agent-response"] .code-block .line-content',
      'html body [data-testid="agent-response"] code[class*="language-"]',
      'html body [data-side-panel-body="true"] .md-divider-spacing pre :is(.code-line, .line-content, code)',
      'html body [data-side-panel-body="true"] .md-divider-spacing pre > code',
    ],
    inspectSelector: '[data-testid="agent-response"] pre code, [data-testid="agent-response"] .code-block, [data-side-panel-body="true"] .md-divider-spacing pre :is(.line-content, code)',
  },
  {
    path: 'conversation.thinking',
    description: '思考耗时折叠条（Worked for ...）',
    selectors: [
      'html body [data-testid="worked-for-collapsible"]',
      'html body [data-testid="worked-for-collapsible"] span',
    ],
    inspectSelector: '[data-testid="worked-for-collapsible"] span',
  },
  {
    path: 'conversation.toolCalls',
    description: '工具调用折叠组与耗时',
    selectors: [
      'html body [data-testid="tool-group-collapsible"]',
      'html body [data-testid="tool-group-collapsible"] span',
      'html body [data-testid="tool-group-elapsed"]',
    ],
    inspectSelector: '[data-testid="tool-group-collapsible"] span',
  },
  {
    path: 'conversation.systemRow',
    description: '会话内系统提示条',
    selectors: [
      'html body [data-testid="system-message-row"]',
      'html body [data-testid="system-message-row"] :is(p, span)',
    ],
    inspectSelector: '[data-testid="system-message-row"]',
  },

  // --- Bottom Composer & Controls ---
  {
    path: 'composer.contextBar',
    description: '新对话输入框上方上下文选择栏（环境 / 工作区 / 分支）',
    selectors: [
      'html body :is([data-testid="location-selector-trigger"], [data-testid="project-selector-trigger"], [data-testid="branch-pill-trigger"], [data-testid="jj-worktree-selector-trigger"])',
      'html body :is([data-testid="location-selector-trigger"], [data-testid="project-selector-trigger"], [data-testid="branch-pill-trigger"], [data-testid="jj-worktree-selector-trigger"]) :is(span, div, p, code):not(.codicon):not(.google-symbols)',
      'html body .agy-home [data-testid="input-box-bottom-toolbar"] :is(button, a, span):not([data-testid="input-cancel-button"]):not([data-testid="input-cancel-button"] *):not(.codicon):not(.google-symbols)',
    ],
    inspectSelector: '[data-testid="location-selector-trigger"], [data-testid="project-selector-trigger"], [data-testid="branch-pill-trigger"], [data-testid="jj-worktree-selector-trigger"]',
  },
  {
    path: 'composer.input',
    description: '底部输入框（Lexical 富文本输入区）',
    selectors: [
      'html body [data-testid="agent-input-box"] [data-lexical-editor="true"]',
      'html body [data-testid="agent-input-box"] [data-lexical-editor="true"] :is(p, span)',
    ],
    inspectSelector: '[data-testid="agent-input-box"] [data-lexical-editor="true"]',
  },
  {
    path: 'composer.placeholder',
    description: '底部输入框占位提示文字',
    selectors: [
      'html body [data-testid="agent-input-box"] [data-lexical-editor="true"] + p',
    ],
    inspectSelector: '[data-testid="agent-input-box"] [data-lexical-editor="true"] + p',
  },
  {
    path: 'composer.modelSelector',
    description: '输入区底栏模型选择器与思考档位徽章',
    selectors: [
      'html body [data-testid="model-selector-trigger"]',
      'html body [data-testid="model-selector-trigger"] span',
    ],
    inspectSelector: '[data-testid="model-selector-trigger"]',
  },
  {
    path: 'composer.permissions',
    description: '输入区底栏权限模式按钮（Turbo/Ask）',
    selectors: [
      'html body [data-testid="permissions-selector-trigger"]',
      'html body [data-testid="permissions-selector-trigger"] span',
    ],
    inspectSelector: '[data-testid="permissions-selector-trigger"]',
  },
  {
    path: 'composer.statsMonitor',
    description: '底栏上下文使用指示器与 Hakiprism 数值遥测 HUD',
    selectors: [
      'html body [data-testid="context-usage-indicator"]',
      'html body .hakiaura-prism-hud',
    ],
    inspectSelector: '[data-testid="context-usage-indicator"], .hakiaura-prism-hud',
  },
  {
    path: 'composer.footerActions',
    description: '输入区底栏其余动作按钮与语音按钮',
    selectors: [
      'html body [data-testid="voice-live-pill"]',
      'html body [data-testid="agent-input-box"] .agy-composer-footer button:not([data-testid="model-selector-trigger"]):not([data-testid="permissions-selector-trigger"]):not([data-testid="context-usage-indicator"])',
    ],
    inspectSelector: '[data-testid="voice-live-pill"], [data-testid="agent-input-box"] .agy-composer-footer button',
  },

  // --- Right Pane (Native Host Preview / Tabs) ---
  {
    path: 'rightPane.tabs',
    description: 'AGY 右侧栏顶部标签页标题',
    selectors: [
      'html body [data-side-panel-strip="true"] .agy-aux-tab :is(button, a, span)',
    ],
    inspectSelector: '[data-side-panel-strip="true"] .agy-aux-tab button[data-tab-id]',
  },
  {
    path: 'rightPane.preview',
    description: 'AGY 原生右侧栏代码查看器与编辑器（与 Markdown 预览隔离）',
    selectors: [
      'html body [data-side-panel-body="true"] .file-viewer-root',
      'html body [data-side-panel-body="true"] .file-viewer-root :is(.code-line, .line-content):not(.codicon):not(.google-symbols)',
      'html body [data-side-panel-body="true"] :is(.monaco-editor, .monaco-editor .view-lines)',
    ],
    inspectSelector: '[data-side-panel-body="true"] .file-viewer-root .line-content, [data-side-panel-body="true"] .monaco-editor .view-lines',
  },

  // --- Overlays & Auxiliary Views ---
  {
    path: 'overlays.menus',
    description: '弹出菜单与下拉选项（模型列表、右键菜单、选择器）',
    selectors: [
      'html body :is([role="menu"], [role="listbox"], [role="menuitem"], [role="option"])',
      'html body :is([role="menu"], [role="listbox"]) :is(button, a, span):not(.codicon):not(.google-symbols)',
    ],
    inspectSelector: '[role="menu"], [role="listbox"]',
  },
  {
    path: 'overlays.dialogs',
    description: '模态弹窗内容（Settings / 插件弹窗等）',
    selectors: ['html body [role="dialog"]'],
    inspectSelector: '[role="dialog"]',
  },
  {
    path: 'overlays.hoverCards',
    description: '悬浮提示与导航预览卡片',
    selectors: ['html body [data-hover-card-popup]'],
    inspectSelector: '[data-hover-card-popup]',
  },
  {
    path: 'overlays.editor',
    description: '内置 Monaco 代码编辑器',
    selectors: [
      'html body .monaco-editor',
      'html body .monaco-editor .view-lines',
    ],
    inspectSelector: '.monaco-editor .view-lines',
  },
  {
    path: 'overlays.terminal',
    description: '内置 xterm 终端（谨慎调整行高以免光标偏移）',
    selectors: [
      'html body .xterm',
      'html body .xterm-rows',
    ],
    inspectSelector: '.xterm-rows',
  },
];

export const GIT_TREE_ZONE_DEFINITIONS = [
  {
    path: 'rightPane.gitTreeToolbar',
    description: 'Git Tree 顶部工具栏与详情头部（工作区名、分支、筛选框、按钮、文件路径头）',
    selectors: [
      'html body :is(.tree-header, .toolbar)',
      'html body :is(.tree-header, .toolbar) :is(.ws-toggle-btn, .ws-heading-label, .ws-name, .ws-select, .branch-badge, .branch-badge-text, .header-icon-btn, .changes-count, .stats-pills, #filter-input, .toggle-btn, .toggle-btn span, button, input, select)',
      'html body #detail-pane .detail-header',
      'html body #detail-pane .detail-header :is(.detail-path, .detail-path-dir, .detail-path-name, .detail-diff-stats, .mode-btn, .status-letter, .status-badge)',
    ],
    inspectSelector: '.tree-header .ws-heading-label, .tree-header .ws-toggle-btn, .toolbar .ws-name',
  },
  {
    path: 'rightPane.gitTreeList',
    description: 'Git Tree 文件树列表（目录名、文件名、提示条与空态）',
    selectors: [
      'html body #tree-pane #tree-root',
      'html body #tree-pane :is(.tree-row, .tree-label, .tree-banner, .tree-empty)',
    ],
    inspectSelector: '#tree-pane .tree-label, #tree-pane #tree-root, #tree-pane',
  },
  {
    path: 'rightPane.gitTreePreview',
    description: 'Git Tree 文件代码预览内容行',
    selectors: [
      'html body #detail-body .code-table',
      'html body #detail-body .code-table .code-line-text',
    ],
    inspectSelector: '#detail-body .code-table .code-line-text',
  },
  {
    path: 'rightPane.gitTreeDiff',
    description: 'Git Tree 文件 Diff 改动代码行与 +/- 标记',
    selectors: [
      'html body #detail-body .diff-table',
      'html body #detail-body .diff-table :is(.diff-text, .diff-sign)',
    ],
    inspectSelector: '#detail-body .diff-table .diff-text, #detail-body .diff-table',
  },
];

function getByPath(obj, dotPath) {
  const parts = String(dotPath || '').split('.');
  let cur = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

/**
 * Backward-compatible zone path aliases.
 * Canonical path -> list of accepted alternative paths (old or intuitive names).
 * Exact canonical keys always win; aliases are only consulted when the canonical
 * zone is absent, so existing `.config/typography.json` overrides keep working.
 */
function getZoneConfig(zonesObj, dotPath) {
  const direct = getByPath(zonesObj, dotPath);
  return direct && typeof direct === 'object' ? direct : undefined;
}

function resolveFamilyValue(rawFamily, compiledFamilies) {
  if (!isNonEmptyValue(rawFamily)) return '';
  const text = String(rawFamily).trim();
  if (Object.prototype.hasOwnProperty.call(compiledFamilies, text)) {
    const fam = compiledFamilies[text];
    if (!fam?.stack) return '';
    return `var(--hakiaura-typo-font-${sanitizeKey(text)}, ${fam.stack})`;
  }
  return formatFontListString(text);
}

function buildZoneDeclarations(zoneCfg, compiledFamilies) {
  if (!zoneCfg || typeof zoneCfg !== 'object') return [];
  const decls = [];

  const resolvedFamily = resolveFamilyValue(zoneCfg.family, compiledFamilies);
  if (resolvedFamily) {
    decls.push(`font-family: ${resolvedFamily} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.size)) {
    decls.push(`font-size: ${String(zoneCfg.size).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.weight)) {
    decls.push(`font-weight: ${String(zoneCfg.weight).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.lineHeight)) {
    decls.push(`line-height: ${String(zoneCfg.lineHeight).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.letterSpacing)) {
    decls.push(`letter-spacing: ${String(zoneCfg.letterSpacing).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.fontVariantNumeric)) {
    decls.push(`font-variant-numeric: ${String(zoneCfg.fontVariantNumeric).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.fontFeatureSettings)) {
    decls.push(`font-feature-settings: ${String(zoneCfg.fontFeatureSettings).trim()} !important;`);
  }
  if (isNonEmptyValue(zoneCfg.textTransform)) {
    decls.push(`text-transform: ${String(zoneCfg.textTransform).trim()} !important;`);
  }

  return decls;
}

function hasFontSpecValues(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  return (
    splitFontList(spec.latin).length > 0 ||
    splitFontList(spec.cjk).length > 0 ||
    normalizeWeightMap(spec.latinWeights).length > 0 ||
    normalizeWeightMap(spec.cjkWeights).length > 0 ||
    isNonEmptyValue(spec.fallback) ||
    isNonEmptyValue(spec.cjkScale) ||
    isNonEmptyValue(spec.cjkAscent) ||
    isNonEmptyValue(spec.cjkDescent) ||
    isNonEmptyValue(spec.cjkLineGap) ||
    isNonEmptyValue(spec.cjkUnicodeRange)
  );
}

function resolveInheritedFamilySpec(key, familiesObj, visited = new Set()) {
  if (!key || visited.has(key)) return null;
  const raw = familiesObj[key];
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const parentKey = isNonEmptyValue(raw.inherits) ? String(raw.inherits).trim() : '';
  if (!parentKey || !Object.prototype.hasOwnProperty.call(familiesObj, parentKey) || parentKey === key) {
    return raw;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(key);
  const resolvedParent = resolveInheritedFamilySpec(parentKey, familiesObj, nextVisited);
  if (!resolvedParent) return raw;

  const parentObj = typeof resolvedParent === 'string'
    ? { latin: resolvedParent }
    : resolvedParent;

  const hasOwnLatin = splitFontList(raw.latin).length > 0 || normalizeWeightMap(raw.latinWeights).length > 0;
  const hasOwnCjk = splitFontList(raw.cjk).length > 0 || normalizeWeightMap(raw.cjkWeights).length > 0;

  return {
    ...parentObj,
    ...raw,
    latin: hasOwnLatin ? raw.latin : parentObj.latin,
    latinWeights: hasOwnLatin ? raw.latinWeights : parentObj.latinWeights,
    cjk: hasOwnCjk ? raw.cjk : parentObj.cjk,
    cjkWeights: hasOwnCjk ? raw.cjkWeights : parentObj.cjkWeights,
    cjkScale: isNonEmptyValue(raw.cjkScale) ? raw.cjkScale : (!hasOwnCjk ? parentObj.cjkScale : null),
    cjkAscent: isNonEmptyValue(raw.cjkAscent) ? raw.cjkAscent : (!hasOwnCjk ? parentObj.cjkAscent : null),
    cjkDescent: isNonEmptyValue(raw.cjkDescent) ? raw.cjkDescent : (!hasOwnCjk ? parentObj.cjkDescent : null),
    cjkLineGap: isNonEmptyValue(raw.cjkLineGap) ? raw.cjkLineGap : (!hasOwnCjk ? parentObj.cjkLineGap : null),
    cjkUnicodeRange: isNonEmptyValue(raw.cjkUnicodeRange) ? raw.cjkUnicodeRange : parentObj.cjkUnicodeRange,
    fallback: isNonEmptyValue(raw.fallback) ? raw.fallback : parentObj.fallback,
  };
}

function compileFamilyMap(config, allowedKeys = null) {
  const fontFaces = [];
  const rootVars = [];
  const compiledFamilies = {};

  const familiesObj = config.families && typeof config.families === 'object' ? config.families : {};
  const effectiveAllowed = allowedKeys ? new Set(allowedKeys) : null;
  if (effectiveAllowed) {
    // Include inherited ancestors when compiling a subset (e.g. git-tree iframe)
    for (const k of Array.from(effectiveAllowed)) {
      let cur = familiesObj[k];
      const seen = new Set([k]);
      while (cur && typeof cur === 'object' && !Array.isArray(cur) && isNonEmptyValue(cur.inherits)) {
        const parentKey = String(cur.inherits).trim();
        if (!parentKey || seen.has(parentKey) || !Object.prototype.hasOwnProperty.call(familiesObj, parentKey)) break;
        seen.add(parentKey);
        effectiveAllowed.add(parentKey);
        cur = familiesObj[parentKey];
      }
    }
  }

  for (const [key, rawSpec] of Object.entries(familiesObj)) {
    if (effectiveAllowed && !effectiveAllowed.has(key)) continue;
    const safeKey = sanitizeKey(key);
    if (!safeKey) continue;

    // Pure alias inheritance: zero redundant @font-face when child specifies no overrides
    const parentKey =
      rawSpec && typeof rawSpec === 'object' && !Array.isArray(rawSpec) && isNonEmptyValue(rawSpec.inherits)
        ? String(rawSpec.inherits).trim()
        : '';
    if (
      parentKey &&
      parentKey !== key &&
      Object.prototype.hasOwnProperty.call(familiesObj, parentKey) &&
      !hasFontSpecValues(rawSpec)
    ) {
      const resolvedParent = resolveInheritedFamilySpec(parentKey, familiesObj);
      const compiledParent = compileFamily(parentKey, resolvedParent);
      if (compiledParent.stack) {
        const safeParent = sanitizeKey(parentKey);
        const aliasValue = `var(--hakiaura-typo-font-${safeParent}, ${compiledParent.stack})`;
        compiledFamilies[key] = { fontFaces: [], stack: aliasValue };
        rootVars.push(`--hakiaura-typo-font-${safeKey}: ${aliasValue};`);
        continue;
      }
    }

    const effectiveSpec = resolveInheritedFamilySpec(key, familiesObj);
    const compiled = compileFamily(key, effectiveSpec);
    compiledFamilies[key] = compiled;
    if (compiled.fontFaces.length > 0) {
      fontFaces.push(...compiled.fontFaces);
    }
    if (compiled.stack) {
      rootVars.push(`--hakiaura-typo-font-${safeKey}: ${compiled.stack};`);
    }
  }

  return { fontFaces, rootVars, compiledFamilies };
}

function compileZoneBlocks(config, definitions, compiledFamilies) {
  const ruleBlocks = [];
  const zonesObj = config.zones && typeof config.zones === 'object' ? config.zones : {};

  for (const def of definitions) {
    const zoneCfg = getZoneConfig(zonesObj, def.path);
    if (!zoneCfg || typeof zoneCfg !== 'object') continue;

    if (def.mode === 'global-ui') {
      const resolvedFamily = resolveFamilyValue(zoneCfg.family, compiledFamilies);
      if (resolvedFamily) {
        ruleBlocks.push(
          [
            ':root,',
            'html,',
            'body,',
            'body[data-agy-font],',
            'body[data-agy-font="inter"],',
            'body[data-agy-font="google-sans"] {',
            `  --font-sans: ${resolvedFamily} !important;`,
            `  --default-font-family: ${resolvedFamily} !important;`,
            '}',
            'html body,',
            'html body[data-agy-font] {',
            `  font-family: ${resolvedFamily} !important;`,
            '}',
          ].join('\n'),
        );
      }
      const extraDecls = buildZoneDeclarations({ ...zoneCfg, family: null }, compiledFamilies);
      if (extraDecls.length > 0) {
        ruleBlocks.push(`${def.selectors.join(',\n')} {\n  ${extraDecls.join('\n  ')}\n}`);
      }
      continue;
    }

    if (def.mode === 'global-code') {
      const resolvedFamily = resolveFamilyValue(zoneCfg.family, compiledFamilies);
      if (resolvedFamily) {
        ruleBlocks.push(
          [
            ':root,',
            'html,',
            'body,',
            'body[data-agy-font] {',
            `  --font-mono: ${resolvedFamily} !important;`,
            `  --default-mono-font-family: ${resolvedFamily} !important;`,
            `  --editor-font-family: ${resolvedFamily} !important;`,
            '}',
          ].join('\n'),
        );
      }
      const decls = buildZoneDeclarations(zoneCfg, compiledFamilies);
      if (decls.length > 0) {
        ruleBlocks.push(`${def.selectors.join(',\n')} {\n  ${decls.join('\n  ')}\n}`);
      }
      continue;
    }

    const decls = buildZoneDeclarations(zoneCfg, compiledFamilies);
    if (decls.length > 0) {
      ruleBlocks.push(`/* [${def.path}] ${def.description} */\n${def.selectors.join(',\n')} {\n  ${decls.join('\n  ')}\n}`);
    }
  }

  return ruleBlocks;
}

export function compileTypography(config) {
  if (!config || typeof config !== 'object' || config.enabled === false) {
    return '';
  }

  const { fontFaces, rootVars, compiledFamilies } = compileFamilyMap(config);
  const ruleBlocks = compileZoneBlocks(config, ZONE_DEFINITIONS, compiledFamilies);

  const sections = [];
  if (fontFaces.length > 0) {
    sections.push(fontFaces.join('\n\n'));
  }
  if (rootVars.length > 0) {
    sections.push(`:root {\n  ${rootVars.join('\n  ')}\n}`);
  }
  if (ruleBlocks.length > 0) {
    sections.push(ruleBlocks.join('\n\n'));
  }

  if (sections.length === 0) return '';
  return `/* Generated by hakiaura typography compiler */\n${sections.join('\n\n')}\n`;
}

export const PLUGIN_BASE_TYPOGRAPHY_FAMILIES = ['ui', 'stats', 'code'];

export function compilePluginBaseTypography(config) {
  if (!config || typeof config !== 'object' || config.enabled === false) {
    return '';
  }

  const familiesObj = config.families && typeof config.families === 'object' ? config.families : {};
  const allowedKeys = PLUGIN_BASE_TYPOGRAPHY_FAMILIES.filter((key) =>
    Object.prototype.hasOwnProperty.call(familiesObj, key),
  );
  if (allowedKeys.length === 0) return '';

  const { fontFaces, rootVars } = compileFamilyMap(config, allowedKeys);
  const sections = [];
  if (fontFaces.length > 0) {
    sections.push(fontFaces.join('\n\n'));
  }
  if (rootVars.length > 0) {
    sections.push(`:root {\n  ${rootVars.join('\n  ')}\n}`);
  }
  if (sections.length === 0) return '';
  return `/* Generated by hakiaura typography compiler (plugin iframe base tokens) */\n${sections.join('\n\n')}\n`;
}

export function compileGitTreeTypography(config) {
  if (!config || typeof config !== 'object' || config.enabled === false) {
    return '';
  }

  const zonesObj = config.zones && typeof config.zones === 'object' ? config.zones : {};
  const familiesObj = config.families && typeof config.families === 'object' ? config.families : {};
  const usedFamilyKeys = new Set();

  for (const def of GIT_TREE_ZONE_DEFINITIONS) {
    const zoneCfg = getZoneConfig(zonesObj, def.path);
    if (!zoneCfg || typeof zoneCfg !== 'object') continue;
    if (isNonEmptyValue(zoneCfg.family)) {
      const famName = String(zoneCfg.family).trim();
      if (Object.prototype.hasOwnProperty.call(familiesObj, famName)) {
        usedFamilyKeys.add(famName);
      }
    }
  }

  const { fontFaces, rootVars, compiledFamilies } = compileFamilyMap(config, usedFamilyKeys);
  const ruleBlocks = compileZoneBlocks(config, GIT_TREE_ZONE_DEFINITIONS, compiledFamilies);
  if (ruleBlocks.length === 0) return '';

  const sections = [];
  if (fontFaces.length > 0) {
    sections.push(fontFaces.join('\n\n'));
  }
  if (rootVars.length > 0) {
    sections.push(`:root {\n  ${rootVars.join('\n  ')}\n}`);
  }
  sections.push(ruleBlocks.join('\n\n'));

  return `/* Generated by hakiaura typography compiler (git-tree iframe) */\n${sections.join('\n\n')}\n`;
}

const FORBIDDEN_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainConfigObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// User overrides are partial: plain objects merge recursively, while arrays,
// scalars and explicit null replace the base value (null = inherit / disabled).
export function mergeTypographyConfig(base, override) {
  if (!isPlainConfigObject(base)) return override;
  if (!isPlainConfigObject(override)) return override;

  const merged = {};
  for (const [key, value] of Object.entries(base)) {
    if (FORBIDDEN_CONFIG_KEYS.has(key)) continue;
    merged[key] = value;
  }
  for (const [key, value] of Object.entries(override)) {
    if (FORBIDDEN_CONFIG_KEYS.has(key)) continue;
    if (isPlainConfigObject(value) && isPlainConfigObject(base[key])) {
      merged[key] = mergeTypographyConfig(base[key], value);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

function readTypographyJsonFile(filePath, label) {
  const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const config = parseJsonc(raw);
  if (!isPlainConfigObject(config)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return config;
}

export function loadTypographyConfig(filePath, overridePath = null) {
  if (!filePath || !existsSync(filePath)) {
    return { ok: false, missing: true, error: `Config file not found: ${filePath}`, config: null };
  }
  let base;
  try {
    base = readTypographyJsonFile(filePath, 'Base typography config');
  } catch (err) {
    return {
      ok: false,
      missing: false,
      error: `Failed to parse base ${filePath}: ${err?.message || String(err)}`,
      config: null,
      hasOverride: false,
    };
  }
  if (!overridePath || !existsSync(overridePath)) {
    return { ok: true, missing: false, error: null, config: base, hasOverride: false };
  }
  try {
    const override = readTypographyJsonFile(overridePath, 'User typography override');
    return {
      ok: true,
      missing: false,
      error: null,
      config: mergeTypographyConfig(base, override),
      hasOverride: true,
    };
  } catch (err) {
    return {
      ok: false,
      missing: false,
      error: `Failed to parse user override ${overridePath}: ${err?.message || String(err)}`,
      config: null,
      hasOverride: true,
    };
  }
}

export function loadAllTypographyCss(filePath, overridePath = null) {
  const loaded = loadTypographyConfig(filePath, overridePath);
  if (!loaded.ok) {
    if (!loaded.missing) {
      console.warn(`[hakiaura] ${loaded.error}`);
    }
    return {
      ok: false,
      missing: loaded.missing,
      error: loaded.error,
      hostCss: '',
      gitTreeCss: '',
      pluginBaseCss: '',
      hasOverride: Boolean(loaded.hasOverride),
    };
  }
  try {
    const hostCss = compileTypography(loaded.config);
    const gitTreeCss = compileGitTreeTypography(loaded.config);
    const pluginBaseCss = compilePluginBaseTypography(loaded.config);
    return {
      ok: true,
      missing: false,
      error: null,
      hostCss,
      gitTreeCss,
      pluginBaseCss,
      hasOverride: loaded.hasOverride,
    };
  } catch (err) {
    const msg = err?.message || String(err);
    console.warn(`[hakiaura] Failed to compile typography config: ${msg}`);
    return {
      ok: false,
      missing: false,
      error: msg,
      hostCss: '',
      gitTreeCss: '',
      pluginBaseCss: '',
      hasOverride: loaded.hasOverride,
    };
  }
}

export function loadTypographyCss(filePath, overridePath = null) {
  const all = loadAllTypographyCss(filePath, overridePath);
  return {
    ok: all.ok,
    missing: all.missing,
    error: all.error,
    css: all.hostCss,
  };
}


function execFontCommand(command, args) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      command,
      args,
      {
        timeout: SYSTEM_FONTS_TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          if (stderr) err.stderr = String(stderr);
          rejectPromise(err);
          return;
        }
        resolvePromise(String(stdout || ''));
      },
    );
  });
}

function normalizeFontNames(list) {
  const seen = new Set();
  const fonts = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = String(raw ?? '').replace(/\0/g, '').trim();
    if (!name || name.length > 200) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    fonts.push(name);
  }
  fonts.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return fonts;
}

function extractMacSystemFontNames(payload) {
  const names = [];
  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!node || typeof node !== 'object') return;
    for (const key of ['family', 'typeface_family']) {
      if (typeof node[key] === 'string') names.push(node[key]);
    }
    if (typeof node._name === 'string' && !node._name.includes('/') && !/\.[a-z0-9]{2,5}$/i.test(node._name)) {
      names.push(node._name);
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') visit(value);
    }
  };
  visit(payload);
  return names;
}

export async function enumerateSystemFonts() {
  if (process.platform === 'win32') {
    const script = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
      'Add-Type -AssemblyName System.Drawing;',
      '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
    ].join(' ');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded];
    let stdout;
    try {
      stdout = await execFontCommand('powershell.exe', args);
    } catch (err) {
      if (err?.code === 'ENOENT') stdout = await execFontCommand('pwsh.exe', args);
      else throw err;
    }
    return normalizeFontNames(stdout.split(/\r?\n/));
  }
  if (process.platform === 'darwin') {
    try {
      const stdout = await execFontCommand('system_profiler', ['SPFontsDataType', '-json']);
      const parsed = JSON.parse(stdout);
      const names = normalizeFontNames(extractMacSystemFontNames(parsed));
      if (names.length > 0) return names;
    } catch {}
    const stdout = await execFontCommand('fc-list', [':', 'family']);
    const names = [];
    for (const line of stdout.split(/\r?\n/)) {
      const cleaned = line.split(':')[0];
      for (const part of cleaned.split(',')) names.push(part);
    }
    return normalizeFontNames(names);
  }
  const stdout = await execFontCommand('fc-list', ['--format=%{family}\n']);
  const names = [];
  for (const line of stdout.split(/\r?\n/)) {
    for (const part of line.split(',')) names.push(part);
  }
  return normalizeFontNames(names);
}

export function readSystemFontsCache() {
  if (!existsSync(SYSTEM_FONTS_CACHE_FILE)) return null;
  try {
    const raw = readFileSync(SYSTEM_FONTS_CACHE_FILE, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw);
    if (!data || data.version !== SYSTEM_FONTS_CACHE_VERSION || data.platform !== process.platform) return null;
    if (!Array.isArray(data.fonts)) return null;
    const fonts = normalizeFontNames(data.fonts);
    if (fonts.length === 0) return null;
    return {
      ok: true,
      fonts,
      platform: data.platform,
      updatedAt: Number(data.updatedAt) || 0,
      cached: true,
    };
  } catch {
    return null;
  }
}

let systemFontsInFlight = null;

export async function collectSystemFonts(force = false) {
  if (!force) {
    const cached = readSystemFontsCache();
    if (cached) return cached;
  }
  if (!force && systemFontsInFlight) return systemFontsInFlight;
  const task = (async () => {
    try {
      const fonts = await enumerateSystemFonts();
      if (fonts.length === 0) throw new Error('No installed fonts were returned by the system query');
      const updatedAt = Date.now();
      try {
        atomicWriteJson(SYSTEM_FONTS_CACHE_FILE, {
          version: SYSTEM_FONTS_CACHE_VERSION,
          platform: process.platform,
          fonts,
          updatedAt,
        });
      } catch {}
      return { ok: true, fonts, platform: process.platform, updatedAt, cached: false };
    } catch (err) {
      const cached = readSystemFontsCache();
      if (cached) return { ...cached, warning: err?.message || String(err) };
      return { ok: false, fonts: [], platform: process.platform, error: err?.message || String(err) };
    }
  })();
  systemFontsInFlight = task;
  try {
    return await task;
  } finally {
    if (systemFontsInFlight === task) systemFontsInFlight = null;
  }
}
