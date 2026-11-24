/*!
 * @local/dsh-mermaid-fence — Client entry (DSH lazy-CJS factory format).
 *
 * Layers over the language-keyed Chat slot `conversation.chat.markdown.fence`
 * with key `mermaid`. While the fence streams or when syntax fails, it keeps
 * the host's native code block (`children`). Once Mermaid renders, it presents
 * a cohesive diagram card: a subtle header naming the diagram type with zoom
 * controls, fullscreen inspection (`<dialog>` top-layer), an inline
 * Diagram/Source switch, and a copy button over a finely gridded canvas tuned
 * to the host's active light or dark theme tokens.
 *
 * Mermaid itself ships as the package-local chunk `client.mermaid.js` and is
 * fetched through `require.async` on first use only.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-mermaid-fence',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const SLOT = 'conversation.chat.markdown.fence';
    const LAYER_ID = '@local/dsh-mermaid-fence/layer';
    const NS = 'dsh-mermaid-fence';
    const LOADING_HINT_MS = 300;
    const COPIED_MS = 1500;
    const ZOOM_STEPS = [50, 75, 100, 125, 150, 175, 200, 250, 300];

    // Runtime copy registered under namespace NS. Keys stay identical across locales.
    const MESSAGES = {
      zh: {
        diagram: '图表',
        loading: '正在渲染图表…',
        renderFailed: '图表语法有误，已显示源码',
        loadFailed: '图表引擎加载失败，已显示源码',
        tabDiagram: '图表',
        tabSource: '源码',
        viewSwitch: '视图切换',
        copy: '复制源码',
        copied: '已复制',
        copyFailed: '复制失败',
        zoomIn: '放大',
        zoomOut: '缩小',
        zoomReset: '重置缩放',
        expand: '全屏查看',
        closeExpand: '关闭全屏',
        'type.flowchart': '流程图',
        'type.sequence': '时序图',
        'type.class': '类图',
        'type.state': '状态图',
        'type.er': 'ER 图',
        'type.journey': '用户旅程图',
        'type.gantt': '甘特图',
        'type.pie': '饼图',
        'type.requirement': '需求图',
        'type.gitGraph': 'Git 提交图',
        'type.mindmap': '思维导图',
        'type.quadrant': '象限图',
        'type.timeline': '时间线',
        'type.sankey': '桑基图',
        'type.xychart': 'XY 图',
        'type.block': '区块图',
        'type.packet': '数据包图',
        'type.kanban': '看板',
        'type.architecture': '架构图',
        'type.c4': 'C4 架构图',
        'type.radar': '雷达图',
        'type.treemap': '矩形树图',
        'type.zenuml': 'ZenUML 图',
        'type.info': '示意图',
      },
      en: {
        diagram: 'Diagram',
        loading: 'Rendering diagram…',
        renderFailed: 'Diagram syntax error; showing source.',
        loadFailed: 'Diagram engine failed to load; showing source.',
        tabDiagram: 'Diagram',
        tabSource: 'Source',
        viewSwitch: 'Switch view',
        copy: 'Copy source',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        zoomReset: 'Reset zoom',
        expand: 'Expand diagram',
        closeExpand: 'Close expanded view',
        'type.flowchart': 'Flowchart',
        'type.sequence': 'Sequence diagram',
        'type.class': 'Class diagram',
        'type.state': 'State diagram',
        'type.er': 'ER diagram',
        'type.journey': 'User journey',
        'type.gantt': 'Gantt chart',
        'type.pie': 'Pie chart',
        'type.requirement': 'Requirement diagram',
        'type.gitGraph': 'Git graph',
        'type.mindmap': 'Mindmap',
        'type.quadrant': 'Quadrant chart',
        'type.timeline': 'Timeline',
        'type.sankey': 'Sankey diagram',
        'type.xychart': 'XY chart',
        'type.block': 'Block diagram',
        'type.packet': 'Packet diagram',
        'type.kanban': 'Kanban',
        'type.architecture': 'Architecture diagram',
        'type.c4': 'C4 diagram',
        'type.radar': 'Radar chart',
        'type.treemap': 'Treemap',
        'type.zenuml': 'ZenUML diagram',
        'type.info': 'Diagram',
      },
    };

    // Root sets no margins (host fence block spaces it). All colors read host
    // tokens first with neutral fallbacks.
    const CSS = `
.dsh-mermaid-fence {
  --dmf-accent: var(--dsw-alias-state-business-primary, var(--dsw-static-deepseek-500, #4176e6));
  --dmf-card-bg: var(--dsw-alias-bg-layer-1, #ffffff);
  --dmf-card-border: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.09));
  --dmf-divider: var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.05));
  --dmf-header-bg: var(--dsw-alias-markdown-code-block-banner, var(--dsw-alias-markdown-code-block, #f8f9fb));
  --dmf-canvas-bg: var(--dsw-alias-bg-layer-1, #ffffff);
  --dmf-dot: rgba(15, 23, 42, 0.06);
  --dmf-seg-track: rgba(15, 23, 42, 0.055);
  --dmf-seg-thumb: var(--dsw-alias-bg-layer-1, #ffffff);
  --dmf-seg-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  --dmf-card-shadow: 0 1px 3px rgba(15, 23, 42, 0.035);
  --dmf-radius: var(--dsw-radius-lg, 10px);
}
body[data-ds-dark-theme] .dsh-mermaid-fence {
  --dmf-card-bg: var(--dsw-alias-markdown-code-block, #1b1b1c);
  --dmf-card-border: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.11));
  --dmf-divider: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.06));
  --dmf-header-bg: var(--dsw-alias-bg-layer-1, #232324);
  --dmf-canvas-bg: var(--dsw-alias-markdown-code-block, #191a1f);
  --dmf-dot: rgba(255, 255, 255, 0.05);
  --dmf-seg-track: rgba(255, 255, 255, 0.07);
  --dmf-seg-thumb: var(--dsw-alias-bg-layer-3, #353638);
  --dmf-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  --dmf-card-shadow: none;
}
@supports (color: color-mix(in srgb, red 10%, blue)) {
  body[data-ds-dark-theme] .dsh-mermaid-fence {
    --dmf-canvas-bg: color-mix(in srgb, var(--dsw-alias-bg-base, #151517) 55%, var(--dsw-alias-bg-layer-1, #232324));
    --dmf-header-bg: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #232324) 75%, var(--dsw-alias-bg-layer-2, #2c2c2e));
  }
}
.dsh-mermaid-fence__card {
  border: 1px solid var(--dmf-card-border);
  border-radius: var(--dmf-radius);
  background: var(--dmf-card-bg);
  box-shadow: var(--dmf-card-shadow);
  overflow: hidden;
}
.dsh-mermaid-fence__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 5px 10px 5px 14px;
  box-sizing: border-box;
  background: var(--dmf-header-bg);
  border-bottom: 1px solid var(--dmf-divider);
  font: 12px/18px var(--dsw-font-family, -apple-system, BlinkMacSystemFont, sans-serif);
  color: var(--dsw-alias-label-secondary, inherit);
  user-select: none;
}
.dsh-mermaid-fence__title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-mermaid-fence__glyph {
  flex: none;
  width: 15px;
  height: 15px;
  color: var(--dmf-accent);
}
.dsh-mermaid-fence__controls {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
}
.dsh-mermaid-fence__zoom {
  display: inline-flex;
  align-items: center;
  gap: 1px;
}
.dsh-mermaid-fence__sep {
  width: 1px;
  height: 13px;
  background: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.2));
  margin: 0 2px;
}
.dsh-mermaid-fence__icon-btn,
.dsh-mermaid-fence__zoom-pct {
  appearance: none;
  margin: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  border-radius: var(--dsw-radius-sm, 5px);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.dsh-mermaid-fence__icon-btn {
  width: 24px;
  height: 24px;
  padding: 0;
}
.dsh-mermaid-fence__icon-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.dsh-mermaid-fence__zoom-pct {
  height: 22px;
  min-width: 38px;
  padding: 0 4px;
  font: 11px/1 var(--dsw-font-family, sans-serif);
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, inherit);
}
.dsh-mermaid-fence__zoom-pct[data-scaled="true"] {
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 500;
}
.dsh-mermaid-fence__icon-btn:not(:disabled):hover,
.dsh-mermaid-fence__zoom-pct:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-mermaid-fence__icon-btn[data-feedback="copied"] {
  color: var(--dsw-static-green-500, var(--dmf-accent));
}
.dsh-mermaid-fence__icon-btn[data-feedback="failed"] {
  color: var(--dsw-alias-state-error-primary, var(--dsw-static-red-500, #ef4444));
}
.dsh-mermaid-fence__seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 6px;
  background: var(--dmf-seg-track);
  gap: 1px;
}
.dsh-mermaid-fence__seg-btn {
  appearance: none;
  margin: 0;
  border: 0;
  height: 20px;
  padding: 0 8px;
  border-radius: 4.5px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, inherit);
  font: 500 11.5px/20px var(--dsw-font-family, sans-serif);
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease, box-shadow 0.12s ease;
}
.dsh-mermaid-fence__seg-btn:hover {
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-mermaid-fence__seg-btn[aria-pressed="true"] {
  background: var(--dmf-seg-thumb);
  color: var(--dsw-alias-label-primary, inherit);
  box-shadow: var(--dmf-seg-shadow);
}
.dsh-mermaid-fence__icon-btn:focus-visible,
.dsh-mermaid-fence__zoom-pct:focus-visible,
.dsh-mermaid-fence__seg-btn:focus-visible {
  outline: 1.5px solid var(--dmf-accent);
  outline-offset: 1px;
}
.dsh-mermaid-fence__canvas {
  padding: 20px 22px;
  background-color: var(--dmf-canvas-bg);
  background-image: radial-gradient(circle, var(--dmf-dot) 1px, transparent 1px);
  background-size: 18px 18px;
  background-position: -1px -1px;
  overflow: auto;
}
.dsh-mermaid-fence__canvas > svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
.dsh-mermaid-fence__canvas > svg[aria-roledescription="pie"]:not([data-dmf-zoomed="true"]) {
  max-width: 440px !important;
}
.dsh-mermaid-fence__source-pane {
  margin: 0;
  padding: 14px 18px 16px;
  background: var(--dsw-alias-markdown-code-block, var(--dmf-card-bg));
  color: var(--dsw-alias-label-primary, inherit);
  font: var(--dsw-font-markdown-code-block, 12.5px/1.65 var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace));
  overflow-x: auto;
  counter-reset: dmf-line;
}
.dsh-mermaid-fence__source-line {
  display: block;
  position: relative;
  min-height: 1.6em;
  padding-inline-start: 3ch;
  white-space: pre;
  counter-increment: dmf-line;
}
.dsh-mermaid-fence__source-line::before {
  content: counter(dmf-line);
  position: absolute;
  inset-inline-start: 0;
  width: 2ch;
  text-align: end;
  color: var(--dsw-alias-label-tertiary, inherit);
  opacity: 0.7;
  user-select: none;
}
/* Top-layer fullscreen dialog inside component tree */
.dsh-mermaid-fence__dialog {
  width: min(92vw, 1280px);
  height: min(88vh, 880px);
  max-width: 94vw;
  max-height: 90vh;
  margin: auto;
  padding: 0;
  border: 1px solid var(--dmf-card-border);
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dmf-card-bg);
  color: var(--dsw-alias-label-primary, inherit);
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}
.dsh-mermaid-fence__dialog[open] {
  display: flex;
  flex-direction: column;
}
.dsh-mermaid-fence__dialog::backdrop {
  background: rgba(10, 14, 22, 0.52);
  backdrop-filter: blur(3px);
}
.dsh-mermaid-fence__dialog-body {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: safe center;
  justify-content: safe center;
  padding: 28px 32px;
  background-color: var(--dmf-canvas-bg);
  background-image: radial-gradient(circle, var(--dmf-dot) 1px, transparent 1px);
  background-size: 18px 18px;
  overflow: auto;
}
.dsh-mermaid-fence__dialog-body > svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: auto;
}
.dsh-mermaid-fence__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 6px;
}
.dsh-mermaid-fence__status {
  padding: 1px 7px;
  border-radius: var(--dsw-radius-sm, 4px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.08));
  color: var(--dsw-alias-label-tertiary, inherit);
  font: 11px/18px var(--dsw-font-family, sans-serif);
}
.dsh-mermaid-fence__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`;

    // Crisp 14-15px stroke icons matching DSH's native toolbar aesthetic.
    const GLYPH = h('svg', { className: 'dsh-mermaid-fence__glyph', viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('rect', { x: 5.25, y: 1.75, width: 5.5, height: 3.5, rx: 1, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('rect', { x: 1.5, y: 10.75, width: 5.25, height: 3.5, rx: 1, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('rect', { x: 9.25, y: 10.75, width: 5.25, height: 3.5, rx: 1, stroke: 'currentColor', strokeWidth: 1.4 }),
      h('path', {
        d: 'M8 5.25V8M8 8H4.125V10.75M8 8H11.875V10.75',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      }));

    const ICON_MINUS = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('path', { d: 'M3.75 8H12.25', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }));

    const ICON_PLUS = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('path', { d: 'M8 3.75V12.25M3.75 8H12.25', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }));

    const ICON_EXPAND = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('path', {
        d: 'M9.75 2.75H13.25V6.25M13 3L9.25 6.75M6.25 13.25H2.75V9.75M3 13L6.75 9.25',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      }));

    const ICON_CLOSE = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('path', {
        d: 'M4 4L12 12M12 4L4 12',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
      }));

    const ICON_COPY = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.6, stroke: 'currentColor', strokeWidth: 1.35 }),
      h('path', {
        d: 'M10.5 5.5V3.9C10.5 3.13 9.87 2.5 9.1 2.5H3.9C3.13 2.5 2.5 3.13 2.5 3.9V9.1C2.5 9.87 3.13 10.5 3.9 10.5H5.5',
        stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
      }));

    const ICON_CHECK = h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
      h('path', {
        d: 'M3.25 8.5L6.5 11.75L12.75 4.75',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      }));

    let library = null;
    let chain = Promise.resolve();
    let counter = 0;

    const listeners = new Set();
    let readThemeKey = () => 'light';

    function useThemeKey() {
      const [themeKey, setThemeKey] = useState(readThemeKey);
      useEffect(() => {
        listeners.add(setThemeKey);
        return () => { listeners.delete(setThemeKey); };
      }, []);
      return themeKey;
    }

    function schemeFromKey(themeKey) {
      return String(themeKey).endsWith(':dark') || themeKey === 'dark' ? 'dark' : 'light';
    }

    function loadMermaid() {
      if (library === null) {
        library = require.async('./client.mermaid.js').then((mod) => {
          const mermaid = mod && mod.default !== undefined ? mod.default : mod;
          if (!mermaid || typeof mermaid.render !== 'function') {
            throw new Error('Mermaid chunk did not export render()');
          }
          return mermaid;
        }).catch((error) => {
          library = null;
          throw error;
        });
      }
      return library;
    }

    function variantOf(meta) {
      const info = String(meta || '').toLowerCase();
      if (/(colorful|vibrant|多彩)/.test(info)) return 'colorful';
      if (/(plain|neutral|minimal|素色|简洁)/.test(info)) return 'plain';
      return 'brand';
    }

    /** Map Mermaid's internal `diagramType` IDs (e.g. `flowchart-v2`) to clean locale keys. */
    function normalizeType(raw) {
      const id = String(raw || '').trim();
      if (!id) return '';
      const lower = id.toLowerCase();
      if (lower.startsWith('flowchart') || lower === 'graph') return 'flowchart';
      if (lower.startsWith('sequence')) return 'sequence';
      if (lower.startsWith('statediagram') || lower === 'state') return 'state';
      if (lower.startsWith('classdiagram') || lower === 'class') return 'class';
      if (lower === 'er' || lower.startsWith('erdiagram')) return 'er';
      if (lower.startsWith('gitgraph')) return 'gitGraph';
      if (lower.startsWith('quadrant')) return 'quadrant';
      if (lower.startsWith('xychart')) return 'xychart';
      if (lower.startsWith('sankey')) return 'sankey';
      if (lower.startsWith('requirement')) return 'requirement';
      if (lower.startsWith('block')) return 'block';
      if (lower.startsWith('packet')) return 'packet';
      if (lower.startsWith('architecture')) return 'architecture';
      if (lower.startsWith('c4')) return 'c4';
      if (lower.startsWith('radar')) return 'radar';
      if (lower.startsWith('treemap')) return 'treemap';
      if (lower.startsWith('mindmap')) return 'mindmap';
      if (lower.startsWith('timeline')) return 'timeline';
      if (lower.startsWith('journey')) return 'journey';
      if (lower.startsWith('gantt')) return 'gantt';
      if (lower.startsWith('pie')) return 'pie';
      if (lower.startsWith('kanban')) return 'kanban';
      if (lower.startsWith('zenuml')) return 'zenuml';
      return id.replace(/-(v\d+|beta|elk)$/i, '');
    }

    function parseColor(value) {
      const text = String(value || '').trim();
      let match = /^#([0-9a-f]{6})$/i.exec(text);
      if (match) return [0, 2, 4].map((at) => parseInt(match[1].slice(at, at + 2), 16));
      match = /^#([0-9a-f]{3})$/i.exec(text);
      if (match) return [0, 1, 2].map((at) => parseInt(match[1][at] + match[1][at], 16));
      match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
      if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];
      return null;
    }

    function mix(a, b, amount, fallback) {
      const ca = parseColor(a);
      const cb = parseColor(b);
      if (!ca || !cb) return fallback;
      const ch = ca.map((v, i) => Math.round(v * amount + cb[i] * (1 - amount)));
      return `rgb(${ch[0]}, ${ch[1]}, ${ch[2]})`;
    }

    /**
     * Build a calm, architectural diagram palette from DSH's active tokens:
     * - Crisp elevated neutral cards for standard process/state nodes
     * - Soft DeepSeek brand-blue accents for actors, terminals, and storage shapes
     * - Soft warm-amber accents for decision diamonds and callout notes
     * - Quiet slate connectors, dashed lifelines, and unclipped pill edge labels
     */
    function palette(el, scheme) {
      const style = el ? getComputedStyle(el) : null;
      const token = (name, fallback) => (style && style.getPropertyValue(name).trim()) || fallback;
      const dark = scheme === 'dark';

      const baseBg = token('--dsw-alias-bg-base', dark ? '#151517' : '#ffffff');
      const layer1 = token('--dsw-alias-bg-layer-1', dark ? '#232324' : '#ffffff');
      const canvasBg = dark ? mix(baseBg, layer1, 0.55, '#191a1f') : layer1;

      const ink = token('--dsw-alias-label-primary', dark ? '#e6eaf2' : '#1e293b');
      const inkSoft = token('--dsw-alias-label-secondary', dark ? '#a9b2c0' : '#475569');
      const inkMuted = token('--dsw-alias-label-tertiary', dark ? '#7c8594' : '#64748b');

      const brand = token('--dsw-static-deepseek-500', '#4176e6');
      const brandBright = token('--dsw-static-deepseek-400', '#7aaaff');
      const stateDot = dark ? brandBright : brand;

      // Standard node: crisp elevated card over the canvas
      const nodeFill = dark ? mix('#ffffff', canvasBg, 0.055, '#242730') : '#ffffff';
      const nodeBorder = dark ? mix(brandBright, canvasBg, 0.24, '#3e4759') : '#c2cee0';

      // Subgraph / cluster: subtle recessed mist container
      const clusterFill = dark ? mix('#ffffff', canvasBg, 0.024, '#1d2027') : '#f6f8fc';
      const clusterBorder = dark ? '#343c4c' : '#cfd9e8';

      // Brand-accented shapes (actors, cylinders, stadiums, start/end states)
      const accentFill = dark ? mix(brand, canvasBg, 0.22, '#1f2b42') : token('--dsw-static-deepseek-50', '#eff5ff');
      const accentBorder = dark ? mix(brandBright, canvasBg, 0.65, '#5584eb') : token('--dsw-static-deepseek-400', '#6d98f4');

      // Warm-amber shapes (decision diamonds & sequence notes)
      const amber = token('--dsw-static-amber-500', '#f59e0b');
      const warmFill = dark ? mix(amber, canvasBg, 0.16, '#2d2517') : token('--dsw-static-amber-100', '#fffbeb');
      const warmBorder = dark ? mix(amber, canvasBg, 0.62, '#b88224') : token('--dsw-static-amber-400', '#e5a536');

      // Connectors, lifelines & edge pills
      const edgeColor = dark ? '#8290a5' : '#64748b';
      const lifeline = dark ? '#363f50' : '#cbd5e1';
      const pillFill = dark ? mix('#ffffff', canvasBg, 0.045, '#222630') : '#ffffff';
      const pillBorder = dark ? '#384152' : '#dde4ee';

      // Harmonious categorical series for pie / mindmap / gitGraph / timeline / gantt
      const series = dark
        ? ['#5b8def', '#2dd4bf', '#a78bfa', '#fbbf24', '#38bdf8', '#f472b6', '#34d399', '#94a3b8']
        : [brand, '#14b8a6', '#8b5cf6', '#f59e0b', '#0ea5e9', '#ec4899', '#10b981', '#64748b'];

      const nodeShadow = dark
        ? 'drop-shadow(0 1px 2px rgba(0,0,0,0.28))'
        : 'drop-shadow(0 1px 2px rgba(15,23,42,0.05))';

      return {
        variables: {
          fontSize: '13.5px',
          background: canvasBg,
          mainBkg: nodeFill,
          primaryColor: nodeFill,
          primaryTextColor: ink,
          primaryBorderColor: nodeBorder,
          nodeBkg: nodeFill,
          nodeBorder,
          nodeTextColor: ink,
          textColor: ink,
          titleColor: ink,
          lineColor: edgeColor,
          defaultLinkColor: edgeColor,
          edgeLabelBackground: 'transparent',
          clusterBkg: clusterFill,
          clusterBorder,
          secondaryColor: accentFill,
          secondaryTextColor: ink,
          secondaryBorderColor: accentBorder,
          tertiaryColor: warmFill,
          tertiaryTextColor: ink,
          tertiaryBorderColor: warmBorder,
          // Sequence diagram variables
          actorBkg: accentFill,
          actorBorder: accentBorder,
          actorTextColor: ink,
          actorLineColor: lifeline,
          signalColor: edgeColor,
          signalTextColor: inkSoft,
          noteBkgColor: warmFill,
          noteBorderColor: warmBorder,
          noteTextColor: ink,
          labelBoxBkgColor: clusterFill,
          labelBoxBorderColor: nodeBorder,
          labelTextColor: inkSoft,
          loopTextColor: inkSoft,
          activationBkgColor: accentFill,
          activationBorderColor: accentBorder,
          sequenceNumberColor: canvasBg,
          // State / Class / ER variables
          labelColor: ink,
          altBackground: clusterFill,
          attributeBackgroundColorOdd: nodeFill,
          attributeBackgroundColorEven: clusterFill,
          // Pie & categorical series variables
          pie1: series[0],
          pie2: series[1],
          pie3: series[2],
          pie4: series[3],
          pie5: series[4],
          pie6: series[5],
          pie7: series[6],
          pie8: series[7],
          pieStrokeColor: canvasBg,
          pieStrokeWidth: '2px',
          pieOuterStrokeWidth: '0px',
          pieOuterStrokeColor: canvasBg,
          pieOpacity: '0.93',
          pieTitleTextColor: ink,
          pieSectionTextColor: '#ffffff',
          pieLegendTextColor: inkSoft,
          cScale0: series[0],
          cScale1: series[1],
          cScale2: series[2],
          cScale3: series[3],
          cScale4: series[4],
          cScale5: series[5],
          cScale6: series[6],
          cScale7: series[7],
          git0: series[0],
          git1: series[1],
          git2: series[2],
          git3: series[3],
          git4: series[4],
          git5: series[5],
          git6: series[6],
          git7: series[7],
          gitBranchLabel0: '#ffffff',
          gitBranchLabel1: '#ffffff',
          gitBranchLabel2: '#ffffff',
          gitBranchLabel3: '#1e293b',
        },
        css: [
          // Strip Mermaid's heavy default drop-shadows and allow edge pill badges to breathe outside tight foreignObjects
          'svg [filter],svg [style*="drop-shadow"],svg [style*="filter"]{filter:none!important;}',
          'svg foreignObject{overflow:visible!important;}',
          // Standard rectangular nodes: crisp rounded cards with micro-elevation
          `.node rect.basic,.statediagram-state rect.basic{rx:8px;ry:8px;fill:${nodeFill}!important;stroke:${nodeBorder}!important;stroke-width:1.25px!important;filter:${nodeShadow}!important;}`,
          // Decision diamonds: warm amber semantic highlight
          `.node polygon.label-container{fill:${warmFill}!important;stroke:${warmBorder}!important;stroke-width:1.3px!important;stroke-linejoin:round;filter:${nodeShadow}!important;}`,
          // Cylinders, stadiums & neo outer-path shapes (excluding state start/end markers): soft brand-blue highlight
          `.node:not([id*="root_end"]):not([id*="root_start"]) > path.label-container,.node:not([id*="root_end"]):not([id*="root_start"]) .outer-path > path:not([fill="none"]){fill:${accentFill}!important;}`,
          `.node:not([id*="root_end"]):not([id*="root_start"]) > path.label-container,.node:not([id*="root_end"]):not([id*="root_start"]) .outer-path > path:not([stroke="none"]){stroke:${accentBorder}!important;stroke-width:1.25px!important;}`,
          // State start & end bullseye markers: crisp brand accent
          `circle.state-start{fill:${stateDot}!important;stroke:${stateDot}!important;}`,
          `.node[id*="root_end"] .outer-path > path:first-child{fill:${canvasBg}!important;}`,
          `.node[id*="root_end"] .outer-path > path:not([stroke="none"]){stroke:${stateDot}!important;stroke-width:1.5px!important;}`,
          `.node[id*="root_end"] > path:not([fill="none"]),.node[id*="root_end"] g > path:last-child:not([fill="none"]){fill:${stateDot}!important;}`,
          // Subgraphs & composite clusters: rounded dashed mist containers
          `.cluster rect,.statediagram-cluster rect{rx:10px;ry:10px;fill:${clusterFill}!important;stroke:${clusterBorder}!important;stroke-width:1.2px!important;stroke-dasharray:5 3;filter:none!important;}`,
          `.cluster .nodeLabel,.cluster-label .nodeLabel{color:${inkSoft}!important;font-weight:600!important;font-size:12px!important;}`,
          // Edges, transitions & arrowheads: calm architectural slate
          `.flowchart-link,.edgePath .path,.transition{stroke:${edgeColor}!important;stroke-width:1.4px!important;}`,
          `.marker path,.marker circle,marker path{fill:${edgeColor}!important;stroke:${edgeColor}!important;}`,
          // Edge labels: flex-centered container + crisp rounded pill on the inner span
          `.edgeLabel .labelBkg{background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important;}`,
          `.edgeLabel span.edgeLabel{display:inline-flex!important;align-items:center!important;background:${pillFill}!important;border:1px solid ${pillBorder}!important;border-radius:999px!important;padding:1px 7px!important;line-height:1.35!important;color:${inkSoft}!important;font-size:11.5px!important;font-weight:500!important;box-shadow:${dark ? 'none' : '0 1px 2px rgba(15,23,42,0.04)'};}`,
          `.edgeLabel span.edgeLabel p{color:inherit!important;font:inherit!important;margin:0!important;}`,
          // Sequence diagram refinements: brand actor headers, quiet dashed lifelines, haloed labels
          `rect.actor{rx:8px;ry:8px;fill:${accentFill}!important;stroke:${accentBorder}!important;stroke-width:1.25px!important;filter:${nodeShadow}!important;}`,
          `text.actor > tspan{fill:${ink}!important;font-weight:600!important;font-size:13.5px!important;}`,
          `.actor-line{stroke:${lifeline}!important;stroke-width:1.15px!important;stroke-dasharray:4 4!important;}`,
          `.messageLine0,.messageLine1{stroke:${edgeColor}!important;stroke-width:1.35px!important;}`,
          `.messageText{fill:${inkSoft}!important;font-size:12.5px!important;stroke:none!important;paint-order:stroke;stroke:${canvasBg};stroke-width:3px;stroke-linejoin:round;}`,
          `.loopLine{stroke:${nodeBorder}!important;stroke-width:1.15px!important;stroke-dasharray:4 3!important;}`,
          `.labelBox{rx:4px;ry:4px;fill:${clusterFill}!important;stroke:${nodeBorder}!important;}`,
          `.labelText,.labelText > tspan{fill:${inkSoft}!important;font-weight:600!important;font-size:11.5px!important;}`,
          `.loopText,.loopText > tspan{fill:${inkSoft}!important;font-weight:500!important;font-size:12px!important;paint-order:stroke;stroke:${canvasBg};stroke-width:4px;stroke-linejoin:round;}`,
          `rect.note{rx:6px;ry:6px;fill:${warmFill}!important;stroke:${warmBorder}!important;stroke-width:1.2px!important;filter:none!important;}`,
          `.noteText,.noteText > tspan{fill:${ink}!important;font-size:12.5px!important;}`,
          // Pie chart clean background-matched slice separators & zero outer black stroke
          `.pieCircle{stroke:${canvasBg}!important;stroke-width:2.2px!important;}`,
          `.pieOuterCircle{stroke:none!important;fill:none!important;}`,
          `.pieTitleText{fill:${ink}!important;font-size:14px!important;font-weight:600!important;}`,
          `.slice{fill:#ffffff!important;font-size:12px!important;font-weight:600!important;}`,
          `.legend text{fill:${inkSoft}!important;font-size:12.5px!important;}`,
          `.legend rect{rx:3px;ry:3px;stroke:none!important;}`,
          // ER & Class diagram crispness
          `.er.entityBox,.classGroup rect{rx:6px;ry:6px;stroke:${nodeBorder}!important;}`,
          `.er.relationshipLine{stroke:${edgeColor}!important;stroke-width:1.3px!important;}`,
          `.er.relationshipLabelBox{fill:${pillFill}!important;opacity:1!important;}`,
          `.mindmap-node rect,.mindmap-node path{filter:${nodeShadow}!important;}`,
          `text.sectionTitle{fill:${inkMuted}!important;}`,
        ].join('\n'),
      };
    }

    function enqueue(mermaid, code, scheme, fontFamily, el, variant) {
      const task = chain.then(async () => {
        const look = variant === 'brand' ? palette(el, scheme) : null;
        const cleanPlainCss = variant === 'plain' ? 'svg [filter]{filter:none!important;}' : undefined;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          theme: variant === 'brand' ? 'base' : variant === 'plain' ? 'neutral' : 'default',
          themeVariables: look ? { ...look.variables, fontFamily } : { fontFamily },
          themeCSS: look ? look.css : cleanPlainCss,
          flowchart: {
            padding: 12,
            nodeSpacing: 34,
            rankSpacing: 38,
            subGraphTitleMargin: { top: 8, bottom: 10 },
            useMaxWidth: true,
          },
          sequence: {
            mirrorActors: false,
            wrap: false,
            width: 140,
            actorMargin: 58,
            boxMargin: 10,
            boxTextMargin: 6,
            noteMargin: 10,
            messageMargin: 34,
            bottomMarginAdj: 8,
            height: 42,
            useMaxWidth: true,
          },
          state: {
            padding: 12,
            useMaxWidth: true,
          },
          pie: {
            textPosition: 0.72,
            useMaxWidth: true,
          },
        });
        const id = `dsh-mermaid-${++counter}`;
        const { svg, bindFunctions, diagramType } = await mermaid.render(id, code);
        return { svg, bind: bindFunctions, type: normalizeType(diagramType) };
      });
      chain = task.catch(() => {});
      return task;
    }

    function message(error) {
      return error && typeof error.message === 'string' ? error.message : String(error);
    }

    function copyText(value) {
      try {
        return navigator.clipboard.writeText(value);
      } catch (error) {
        return Promise.reject(error);
      }
    }

    function typeName(text, type) {
      if (!type) return text('diagram');
      const key = `type.${type}`;
      const name = text(key);
      return name === key ? text('diagram') : name;
    }

    /**
     * Fix Chromium `<foreignObject>` viewport clipping on cluster titles and
     * pill edge labels, and replace Mermaid's inline black pie slice borders.
     */
    function polishMountedSvg(host) {
      const svg = host ? host.querySelector('svg') : null;
      if (!svg) return;
      for (const fo of svg.querySelectorAll('.cluster-label foreignObject, .edgeLabel foreignObject')) {
        if (fo.dataset.dmfPadded) continue;
        const w = parseFloat(fo.getAttribute('width') || '0');
        const hgt = parseFloat(fo.getAttribute('height') || '0');
        if (w <= 0 || hgt <= 0) continue;
        fo.dataset.dmfPadded = '1';
        const isCluster = Boolean(fo.closest('.cluster-label'));
        const padX = isCluster ? 28 : 22;
        const padY = 8;
        fo.setAttribute('x', String(parseFloat(fo.getAttribute('x') || '0') - padX / 2));
        fo.setAttribute('y', String(parseFloat(fo.getAttribute('y') || '0') - padY / 2));
        fo.setAttribute('width', String(w + padX));
        fo.setAttribute('height', String(hgt + padY));
        const inner = fo.firstElementChild;
        if (inner && inner.style) {
          inner.style.display = 'flex';
          inner.style.alignItems = 'center';
          inner.style.justifyContent = 'center';
          inner.style.width = '100%';
          inner.style.height = '100%';
          inner.style.maxWidth = 'none';
        }
      }
      if (svg.getAttribute('aria-roledescription') === 'pie') {
        for (const slice of svg.querySelectorAll('path.pieCircle, .pieCircle')) {
          slice.style.setProperty('stroke', 'var(--dmf-canvas-bg)', 'important');
          slice.style.setProperty('stroke-width', '2.2px', 'important');
        }
        for (const outer of svg.querySelectorAll('.pieOuterCircle')) {
          outer.style.setProperty('stroke', 'none', 'important');
          outer.style.setProperty('fill', 'none', 'important');
        }
      }
      for (const endNode of svg.querySelectorAll('.node[id*="root_end"]')) {
        const outerFill = endNode.querySelector('.outer-path > path:not([fill="none"])');
        if (outerFill) outerFill.style.setProperty('fill', 'var(--dmf-canvas-bg)', 'important');
        const outerStroke = endNode.querySelector('.outer-path > path[fill="none"]');
        if (outerStroke) {
          outerStroke.style.setProperty('stroke', 'var(--dmf-accent)', 'important');
          outerStroke.style.setProperty('stroke-width', '1.6px', 'important');
        }
        for (const inner of endNode.querySelectorAll('.outer-path > g > path')) {
          inner.style.setProperty('fill', 'var(--dmf-accent)', 'important');
          inner.style.setProperty('stroke', 'var(--dmf-accent)', 'important');
        }
      }
    }

    /** Apply vector-crisp zoom sizing to the mounted `<svg>` inside `host`. */
    function applySvgZoom(host, zoom, fitNaturalInModal) {
      const svg = host ? host.querySelector('svg') : null;
      if (!svg) return;
      let naturalWidth = Number(svg.dataset.dmfNaturalWidth || 0);
      if (!naturalWidth) {
        const vb = svg.getAttribute('viewBox');
        if (vb) {
          const parts = vb.trim().split(/[\s,]+/).map(Number);
          if (parts.length === 4 && parts[2] > 0) naturalWidth = parts[2];
        }
        if (!naturalWidth) {
          const m = /max-width:\s*([\d.]+)px/i.exec(svg.getAttribute('style') || '');
          if (m) naturalWidth = Number(m[1]);
        }
        if (naturalWidth > 0) svg.dataset.dmfNaturalWidth = String(naturalWidth);
      }
      if (zoom === 100 || !naturalWidth) {
        delete svg.dataset.dmfZoomed;
        svg.style.width = fitNaturalInModal && naturalWidth ? `${naturalWidth}px` : '';
        svg.style.maxWidth = naturalWidth ? `min(100%, ${naturalWidth}px)` : '100%';
        return;
      }
      svg.dataset.dmfZoomed = 'true';
      const style = getComputedStyle(host);
      const innerWidth = Math.max(
        160,
        host.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0'),
      );
      const isPie = svg.getAttribute('aria-roledescription') === 'pie' && !fitNaturalInModal;
      const cap = isPie ? Math.min(naturalWidth, 440, innerWidth) : Math.min(naturalWidth, innerWidth);
      const scaled = Math.round((cap * zoom) / 100);
      svg.style.width = `${scaled}px`;
      svg.style.maxWidth = 'none';
    }

    function escapeCssId(id) {
      if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(id);
      return String(id).replace(/([^a-zA-Z0-9_-])/g, '\\$1');
    }

    function rewriteScopedCss(cssText, idMap) {
      let out = String(cssText).replace(/url\(\s*(['"]?)#([^)'"]+)\1\s*\)/g, (full, q, refId) => (
        idMap.has(refId) ? `url(${q}#${idMap.get(refId)}${q})` : full
      ));
      out = out.replace(/\[\s*id\s*=\s*(['"])([^'"]+)\1\s*\]/g, (full, q, refId) => (
        idMap.has(refId) ? `[id=${q}${idMap.get(refId)}${q}]` : full
      ));
      out = out.replace(/(^|[{}])([^{}]+)(?=\{)/g, (full, delim, selectorPart) => {
        if (selectorPart.trimStart().startsWith('@')) return full;
        const rewritten = selectorPart.replace(
          /#((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[-\w\u00A0-\uFFFF])+)/g,
          (sel, rawIdent) => {
            const unescaped = rawIdent.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex, ch) => (
              hex ? String.fromCodePoint(parseInt(hex, 16)) : ch
            ));
            const mapped = idMap.get(unescaped);
            return mapped ? `#${escapeCssId(mapped)}` : sel;
          },
        );
        return delim + rewritten;
      });
      return out;
    }

    /**
     * Parse and mount a copy of the SVG into the fullscreen dialog with all
     * element IDs, internal `#id` / `url(#id)` references, and `<style>` ID
     * selectors rewritten on the real DOM tree (never touching label text).
     */
    function mountScopedSvg(host, rawSvg, prefix) {
      const staging = document.createElement('div');
      staging.innerHTML = String(rawSvg);

      const idMap = new Map();
      for (const el of staging.querySelectorAll('[id]')) {
        const oldId = el.getAttribute('id');
        if (oldId) {
          const newId = `${prefix}${oldId}`;
          idMap.set(oldId, newId);
          el.setAttribute('id', newId);
        }
      }

      if (idMap.size > 0) {
        for (const el of staging.querySelectorAll('*')) {
          for (const attr of el.attributes) {
            const { name, value } = attr;
            if (!value || name === 'id') continue;
            if ((name === 'href' || name === 'xlink:href') && value.startsWith('#')) {
              const mapped = idMap.get(value.slice(1));
              if (mapped) el.setAttribute(name, `#${mapped}`);
            } else if (name === 'aria-labelledby' || name === 'aria-describedby') {
              const next = value.split(/\s+/).map((tok) => idMap.get(tok) || tok).join(' ');
              if (next !== value) el.setAttribute(name, next);
            } else if (value.includes('url(#') || value.includes("url('#") || value.includes('url("#')) {
              const next = value.replace(/url\(\s*(['"]?)#([^)'"]+)\1\s*\)/g, (full, q, refId) => (
                idMap.has(refId) ? `url(${q}#${idMap.get(refId)}${q})` : full
              ));
              if (next !== value) el.setAttribute(name, next);
            }
          }
        }
        for (const styleEl of staging.querySelectorAll('style')) {
          if (styleEl.textContent) {
            styleEl.textContent = rewriteScopedCss(styleEl.textContent, idMap);
          }
        }
      }

      host.replaceChildren(...staging.childNodes);
    }

    function MermaidFenceLayer({ code, streaming, meta, children, t }) {
      const rootRef = useRef(null);
      const canvasRef = useRef(null);
      const dialogRef = useRef(null);
      const modalCanvasRef = useRef(null);
      const themeKey = useThemeKey();
      const scheme = schemeFromKey(themeKey);
      const text = typeof t === 'function' ? t : (key) => MESSAGES.en[key] || key;

      const [state, setState] = useState(() => ({ phase: 'source', notice: null, svg: '', bind: undefined, type: '' }));
      const [view, setView] = useState('diagram');
      const [zoom, setZoom] = useState(100);
      const [expanded, setExpanded] = useState(false);
      const [modalZoom, setModalZoom] = useState(100);
      const [hintVisible, setHintVisible] = useState(false);
      const [copyState, setCopyState] = useState('idle');

      useEffect(() => {
        if (state.notice !== 'loading') {
          setHintVisible(false);
          return undefined;
        }
        const timer = setTimeout(() => { setHintVisible(true); }, LOADING_HINT_MS);
        return () => { clearTimeout(timer); };
      }, [state.notice]);

      useEffect(() => {
        if (copyState === 'idle') return undefined;
        const timer = setTimeout(() => { setCopyState('idle'); }, COPIED_MS);
        return () => { clearTimeout(timer); };
      }, [copyState]);

      useEffect(() => {
        if (streaming) {
          setState((prev) => (prev.phase === 'source' && prev.notice === null
            ? prev
            : { phase: 'source', notice: null, svg: '', bind: undefined, type: '' }));
          return undefined;
        }
        let alive = true;
        let stage = 'load';
        setState((prev) => (prev.phase === 'diagram'
          ? { ...prev, phase: 'refreshing', notice: 'loading' }
          : { phase: 'source', notice: 'loading', svg: '', bind: undefined, type: '' }));
        loadMermaid()
          .then((mermaid) => {
            stage = 'render';
            const root = rootRef.current;
            const fontFamily = root ? getComputedStyle(root).fontFamily : undefined;
            return enqueue(mermaid, code, scheme, fontFamily, root, variantOf(meta));
          })
          .then(({ svg, bind, type }) => {
            if (alive) setState({ phase: 'diagram', notice: null, svg, bind, type });
          })
          .catch((error) => {
            console.warn('[dsh-mermaid-fence] keeping the code block:', message(error));
            if (!alive) return;
            const notice = stage === 'load' ? 'loadFailed' : 'renderFailed';
            setState((prev) => (prev.phase === 'refreshing'
              ? { ...prev, phase: 'diagram', notice }
              : { phase: 'source', notice, svg: '', bind: undefined, type: '' }));
          });
        return () => { alive = false; };
      }, [code, streaming, themeKey, meta]);

      useEffect(() => {
        const host = canvasRef.current;
        if (!host || !state.svg || view !== 'diagram') return undefined;
        host.innerHTML = state.svg;
        polishMountedSvg(host);
        if (typeof state.bind === 'function') state.bind(host);
        applySvgZoom(host, zoom, false);
        return () => { host.innerHTML = ''; };
      }, [state.svg, state.bind, view]);

      useEffect(() => {
        const host = canvasRef.current;
        if (!host || view !== 'diagram') return;
        applySvgZoom(host, zoom, false);
      }, [zoom, view]);

      useEffect(() => {
        const dlg = dialogRef.current;
        if (!dlg) return undefined;
        if (expanded) {
          if (!dlg.open && typeof dlg.showModal === 'function') {
            try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
          }
        } else if (dlg.open && typeof dlg.close === 'function') {
          dlg.close();
        }
        const onClose = () => { setExpanded(false); };
        dlg.addEventListener('close', onClose);
        return () => { dlg.removeEventListener('close', onClose); };
      }, [expanded]);

      useEffect(() => {
        const host = modalCanvasRef.current;
        if (!host || !expanded || !state.svg) return undefined;
        mountScopedSvg(host, state.svg, 'dmf-modal-');
        polishMountedSvg(host);
        if (typeof state.bind === 'function') state.bind(host);
        applySvgZoom(host, modalZoom, true);
        return () => { host.innerHTML = ''; };
      }, [expanded, state.svg, state.bind]);

      useEffect(() => {
        const host = modalCanvasRef.current;
        if (!host || !expanded) return;
        applySvgZoom(host, modalZoom, true);
      }, [modalZoom, expanded]);

      const onCopy = () => {
        copyText(code).then(
          () => { setCopyState('copied'); },
          (error) => {
            console.warn('[dsh-mermaid-fence] copy failed:', message(error));
            setCopyState('failed');
          },
        );
      };

      const stepVal = (setter, dir) => {
        setter((cur) => {
          const idx = ZOOM_STEPS.indexOf(cur);
          if (idx === -1) return 100;
          return ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + dir))];
        });
      };

      const notice = state.notice === null
        ? ''
        : state.notice === 'loading'
          ? (hintVisible ? text('loading') : '')
          : text(state.notice);

      const drawn = state.phase === 'diagram' || state.phase === 'refreshing';
      if (drawn) {
        const label = typeName(text, state.type);
        const copyLabel = copyState === 'copied'
          ? text('copied')
          : copyState === 'failed'
            ? text('copyFailed')
            : text('copy');
        const lines = String(code || '').replace(/\n$/, '').split('\n');

        return h('div', { className: 'dsh-mermaid-fence', ref: rootRef },
          h('div', { className: 'dsh-mermaid-fence__card', role: 'group', 'aria-label': label },
            h('div', { className: 'dsh-mermaid-fence__header' },
              h('span', { className: 'dsh-mermaid-fence__title' }, GLYPH, label),
              h('div', { className: 'dsh-mermaid-fence__controls' },
                view === 'diagram'
                  ? h(React.Fragment, null,
                    h('div', { className: 'dsh-mermaid-fence__zoom' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-mermaid-fence__icon-btn',
                        onClick: () => { stepVal(setZoom, -1); },
                        disabled: zoom <= ZOOM_STEPS[0],
                        title: text('zoomOut'),
                        'aria-label': text('zoomOut'),
                      }, ICON_MINUS),
                      h('button', {
                        type: 'button',
                        className: 'dsh-mermaid-fence__zoom-pct',
                        onClick: () => { setZoom(100); },
                        'data-scaled': zoom !== 100 ? 'true' : undefined,
                        title: text('zoomReset'),
                        'aria-label': `${text('zoomReset')} (${zoom}%)`,
                      }, `${zoom}%`),
                      h('button', {
                        type: 'button',
                        className: 'dsh-mermaid-fence__icon-btn',
                        onClick: () => { stepVal(setZoom, 1); },
                        disabled: zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1],
                        title: text('zoomIn'),
                        'aria-label': text('zoomIn'),
                      }, ICON_PLUS)),
                    h('button', {
                      type: 'button',
                      className: 'dsh-mermaid-fence__icon-btn',
                      onClick: () => { setModalZoom(100); setExpanded(true); },
                      title: text('expand'),
                      'aria-label': text('expand'),
                    }, ICON_EXPAND),
                    h('span', { className: 'dsh-mermaid-fence__sep', 'aria-hidden': 'true' }))
                  : null,
                h('div', { className: 'dsh-mermaid-fence__seg', role: 'group', 'aria-label': text('viewSwitch') },
                  h('button', {
                    type: 'button',
                    className: 'dsh-mermaid-fence__seg-btn',
                    'aria-pressed': view === 'diagram',
                    onClick: () => { setView('diagram'); },
                  }, text('tabDiagram')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-mermaid-fence__seg-btn',
                    'aria-pressed': view === 'source',
                    onClick: () => { setView('source'); },
                  }, text('tabSource'))),
                h('button', {
                  type: 'button',
                  className: 'dsh-mermaid-fence__icon-btn',
                  onClick: onCopy,
                  'data-feedback': copyState === 'idle' ? undefined : copyState,
                  title: copyLabel,
                  'aria-label': copyLabel,
                }, copyState === 'copied' ? ICON_CHECK : ICON_COPY),
                h('span', {
                  className: 'dsh-mermaid-fence__sr-only',
                  role: 'status',
                  'aria-live': 'polite',
                }, copyState === 'idle' ? '' : copyLabel))),
            view === 'diagram'
              ? h('div', { className: 'dsh-mermaid-fence__canvas', ref: canvasRef })
              : h('pre', { className: 'dsh-mermaid-fence__source-pane' },
                h('code', null, lines.map((ln, idx) => h('span', {
                  key: idx,
                  className: 'dsh-mermaid-fence__source-line',
                }, ln || ' '))))),
          h('dialog', {
            className: 'dsh-mermaid-fence__dialog',
            ref: dialogRef,
            'aria-label': label,
            onClick: (ev) => {
              if (ev.target === dialogRef.current) setExpanded(false);
            },
          },
          expanded
            ? h(React.Fragment, null,
              h('div', { className: 'dsh-mermaid-fence__header' },
                h('span', { className: 'dsh-mermaid-fence__title' }, GLYPH, label),
                h('div', { className: 'dsh-mermaid-fence__controls' },
                  h('div', { className: 'dsh-mermaid-fence__zoom' },
                    h('button', {
                      type: 'button',
                      className: 'dsh-mermaid-fence__icon-btn',
                      onClick: () => { stepVal(setModalZoom, -1); },
                      disabled: modalZoom <= ZOOM_STEPS[0],
                      title: text('zoomOut'),
                      'aria-label': text('zoomOut'),
                    }, ICON_MINUS),
                    h('button', {
                      type: 'button',
                      className: 'dsh-mermaid-fence__zoom-pct',
                      onClick: () => { setModalZoom(100); },
                      'data-scaled': modalZoom !== 100 ? 'true' : undefined,
                      title: text('zoomReset'),
                      'aria-label': `${text('zoomReset')} (${modalZoom}%)`,
                    }, `${modalZoom}%`),
                    h('button', {
                      type: 'button',
                      className: 'dsh-mermaid-fence__icon-btn',
                      onClick: () => { stepVal(setModalZoom, 1); },
                      disabled: modalZoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1],
                      title: text('zoomIn'),
                      'aria-label': text('zoomIn'),
                    }, ICON_PLUS)),
                  h('span', { className: 'dsh-mermaid-fence__sep', 'aria-hidden': 'true' }),
                  h('button', {
                    type: 'button',
                    className: 'dsh-mermaid-fence__icon-btn',
                    onClick: onCopy,
                    'data-feedback': copyState === 'idle' ? undefined : copyState,
                    title: copyLabel,
                    'aria-label': copyLabel,
                  }, copyState === 'copied' ? ICON_CHECK : ICON_COPY),
                  h('button', {
                    type: 'button',
                    className: 'dsh-mermaid-fence__icon-btn',
                    onClick: () => { setExpanded(false); },
                    title: text('closeExpand'),
                    'aria-label': text('closeExpand'),
                  }, ICON_CLOSE))),
              h('div', { className: 'dsh-mermaid-fence__dialog-body', ref: modalCanvasRef }))
            : null));
      }

      // Streaming or syntax/load failure: keep the host's native code block untouched.
      return h('div', { className: 'dsh-mermaid-fence', ref: rootRef },
        h('div', { className: 'dsh-mermaid-fence__source' }, children),
        notice
          ? h('div', { className: 'dsh-mermaid-fence__bar' },
            h('span', { className: 'dsh-mermaid-fence__status', role: 'status' }, notice))
          : null);
    }

    function snapshotKey(snapshot) {
      const active = snapshot && snapshot.active;
      const scheme = active && active.colorScheme === 'dark' ? 'dark' : 'light';
      const id = active && typeof active.id === 'string' ? active.id : '';
      return id ? `${id}:${scheme}` : scheme;
    }

    function apply(ctx) {
      readThemeKey = () => {
        try {
          return snapshotKey(ctx.theme.getTheme());
        } catch {
          return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark' : 'light';
        }
      };
      ctx.on('theme/change', (snapshot) => {
        const next = snapshotKey(snapshot);
        for (const listener of listeners) listener(next);
      });

      for (const [locale, dict] of Object.entries(MESSAGES)) {
        ctx.effect(() => ctx.locale.register(NS, locale, dict), `dsh-mermaid-fence: ${locale} dictionary`);
      }

      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-plugin', '@local/dsh-mermaid-fence');
        style.setAttribute('data-dsh-mermaid-fence', '');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'dsh-mermaid-fence: styles');

      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT, key: 'mermaid', id: LAYER_ID, locale: NS,
      }, MermaidFenceLayer));
    }

    return {
      inject: ['slots', 'theme', 'locale'],
      apply,
    };
  },
});
