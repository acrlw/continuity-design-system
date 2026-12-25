/* Run before stylesheets so a saved night theme is applied before first paint. */
(function () {
  'use strict';
  const root = document.documentElement;
  const scope = root.dataset.readerKey || 'continuity-reader';
  const key = scope+'.theme';
  const choices = ['system', 'light', 'dark'];
  const system = matchMedia('(prefers-color-scheme: dark)');
  /* design-system charts */
  const schemes = [["apple-porcelain","瓷白清透"],["swiss-editorial","纸感出版"],["muted-stone","石膏浅灰"],["botanical-moss","松烟青苔"],["humanist-ink","宣纸黛青"],["tech-humanist","钛灰青蓝"],["studio-dark","深空暗色"],["vivid-bauhaus","克莱因锐白"]];
  const palettes = {
    "apple-porcelain":{"ink":"#1d1d1f","muted":"#5a5d66","paper":"#f8f9fb","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d9dadc","gridAxis":"#b2b3b5"},
    "studio-dark":{"ink":"#eff1f5","muted":"#a8b0bf","paper":"#252b38","blue":"#4ea8de","copper":"#f28b50","teal":"#34d399","rose":"#e39cc2","amber":"#fbbf24","sky":"#7dd3fc","grid":"#414752","gridAxis":"#666a74"},
    "swiss-editorial":{"ink":"#1c1a17","muted":"#575249","paper":"#f6f3ed","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d7d5cf","gridAxis":"#b0aea9"},
    "muted-stone":{"ink":"#2b2a28","muted":"#63615c","paper":"#f5f3f0","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d9d7d4","gridAxis":"#b4b3b0"},
    "botanical-moss":{"ink":"#1f2620","muted":"#525d53","paper":"#f3f5ee","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d5d8d1","gridAxis":"#afb3ac"},
    "humanist-ink":{"ink":"#23201c","muted":"#5d554a","paper":"#f6f1e7","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d8d4cb","gridAxis":"#b2aea6"},
    "tech-humanist":{"ink":"#1c232b","muted":"#525d69","paper":"#f4f6f8","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d6d8db","gridAxis":"#afb2b6"},
    "vivid-bauhaus":{"ink":"#11131a","muted":"#494d5c","paper":"#f5f6f9","blue":"#0072b2","copper":"#d55e00","teal":"#009e73","rose":"#cc79a7","amber":"#e69f00","sky":"#56b4e9","grid":"#d5d6da","gridAxis":"#acadb2"}
  };
  const series = [{"light":"#0072b2","dark":"#4ea8de","dash":[],"marker":"circle"},{"light":"#d55e00","dark":"#f28b50","dash":[6,3],"marker":"square"},{"light":"#009e73","dark":"#34d399","dash":[2,2],"marker":"diamond"},{"light":"#cc79a7","dark":"#e39cc2","dash":[4,2],"marker":"triangle"},{"light":"#e69f00","dark":"#fbbf24","dash":[8,3,2,3],"marker":"cross"},{"light":"#56b4e9","dark":"#7dd3fc","dash":[10,3],"marker":"ring"}];
  const strokes = {"gridline":{"width":1.0,"opacity":0.14},"axis":{"width":1.0,"opacity":0.32},"referenceLine":{"width":1.35,"opacity":0.65,"dash":[4,3]},"secondaryData":{"width":1.75,"opacity":0.8},"primaryData":{"width":2.4,"opacity":1.0}};
/* end charts */
  const keys = ['blue','copper','teal','rose','amber','sky'];
  // Small type needs more contrast than a data stroke on the plot background.
  const labelInk = {blue:'#005a8d', copper:'#914100', teal:'#00654a', rose:'#853d6a', amber:'#805200', sky:'#005c84'};
  function textColor(color) {
    if (resolved !== 'light' || typeof color !== 'string') return color;
    return labelInk[colorKey(color)] || color;
  }
  function seriesFor(color) {
    return series[keys.indexOf(colorKey(color))];
  }
  const daylight='apple-porcelain', night='studio-dark';
  const paperKey=scope+'.day-paper', archKey=scope+'.architecture';
  const layouts=[['craft','纯平明度'],['editorial','瑞士图纸'],['hairline','经典描边']];
  const isPaper=value=>value!==night && schemes.some(([id])=>id===value);
  const flowKey=scope+'.flow';
  const flows=[['linear','单栏阅读'],['margin','宽边注释']];
  const defaultFlow=root.dataset.defaultFlow==='linear'?'linear':'margin';
  let flow=defaultFlow;
  const isLayout=value=>layouts.some(([id])=>id===value);
  let preference = 'system', paper=daylight, architecture='craft';
  let resolved, scheme, printing=false;
  function load() {
    try {
      const mode=localStorage.getItem(key), saved=localStorage.getItem(paperKey), arch=localStorage.getItem(archKey);
      preference=choices.includes(mode)?mode:'system';
      paper=isPaper(saved)?saved:daylight;
      const savedFlow=localStorage.getItem(flowKey);
      flow=flows.some(([id])=>id===savedFlow)?savedFlow:defaultFlow;
      architecture=isLayout(arch)?arch:'craft';
    } catch (_) { /* A private view can use in-memory settings. */ }
  }
  function save(name,value) {
    try { localStorage.setItem(name,value); } catch (_) { /* Storage may be disabled. */ }
  }
  load();
  const palette = {};
  const swatch = new Map([['#146c68','teal'],['#bb713f','copper'],['#6f7ea2','blue'],['#9b657f','rose']]);
  for (const table of Object.values(palettes)) {
    for (const [part,value] of Object.entries(table)) swatch.set(value,part);
  }
  function apply() {
    const next = printing ? 'light' : preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    const tone = printing ? daylight : next==='dark' ? night : paper;
    const changed = scheme!==tone;
    resolved=next; scheme=tone;
    root.dataset.theme = next;
    root.dataset.themePreference = preference;
    root.dataset.paper = printing ? daylight : paper;
    root.dataset.flow = printing ? 'linear' : flow;
    root.dataset.arch = printing ? 'craft' : architecture;
    Object.assign(palette, palettes[tone]);
    Object.entries(palette).forEach(([name,color])=>root.style.setProperty('--lab-'+name,color));
    document.dispatchEvent(new CustomEvent('notes:preferencechange'));
    if (changed) dispatchEvent(new CustomEvent('notes:themechange',{detail:{theme:next,scheme,printing}}));
  }
  function set(value) {
    if (!choices.includes(value)) return;
    preference=value; save(key,value); apply();
  }
  function setScheme(value) {
    if (value!==night && !isPaper(value)) return;
    if (value!==night) { paper=value; save(paperKey,paper); }
    // Stay in automatic mode when the selected paper matches system lightness.
    const mode=value===night?'dark':'light';
    if (resolved!==mode) set(mode);
    else apply();
  }
  function setLayout(value) {
    if (!isLayout(value)) return;
    architecture=value; save(archKey,value); apply();
  }

  function colorKey(color) {
    return typeof color==='string' ? swatch.get(color.toLowerCase()) : null;
  }
  function mapColor(color) { return palette[colorKey(color)] || color; }
  function fillLabel(ctx, ...args) {
    const paint=ctx.fillStyle, ink=textColor(mapColor(paint));
    if (paint!==ink) ctx.fillStyle=ink;
    ctx.fillText(...args);
    if (paint!==ink) ctx.fillStyle=paint;
  }
  window.NoteTheme = Object.freeze({
    schemes, setScheme, layouts, setLayout, flows,
    get flow() { return flow; },
    setFlow(value) {
      if (!flows.some(([id])=>value===id)) return;
      flow=value; save(flowKey,value); apply();
    },
    get scheme() { return scheme; }, get layout() { return architecture; },
    set, palette, colorKey, textColor, fillLabel, seriesFor, series, strokes, mapColor,
    get preference() { return preference; }, get resolved() { return resolved; }
  });
  apply();
  system.addEventListener('change', () => { if (preference === 'system') apply(); });
  addEventListener('storage', event => {
    if (![key,paperKey,archKey,flowKey,null].includes(event.key)) return;
    load(); apply();
  });
  addEventListener('beforeprint', () => { printing = true; apply(); });
  addEventListener('afterprint', () => { printing = false; apply(); });
})();
