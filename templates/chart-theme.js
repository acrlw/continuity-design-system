// Essential marks use a separate ink. Preserve the palette for fills, and
// preserve caller-defined CSS expressions when their actual backdrop is unknown.
export function chartStrokeColor(color, surface) {
  const rgb = value => {
    const text = String(value).trim();
    const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(text)?.[1];
    if (hex) return (hex.length===3 ? hex.replace(/./g,'$&$&') : hex)
      .match(/../g).map(x=>parseInt(x,16));
    const css = /^rgb\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})\s*\)$/i.exec(text);
    if (css && css.slice(1).every(v=>+v<=255)) return css.slice(1).map(Number);
  };
  const fg = rgb(color), bg = rgb(surface);
  if (!fg || !bg) return color;
  const luminance = channels => {
    const [r,g,b] = channels.map(c=>c/255).map(c=>c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
    return .2126*r + .7152*g + .0722*b;
  };
  const base = luminance(bg);
  const ratio = value => {
    const ink = luminance(value);
    return (Math.max(ink,base)+.05)/(Math.min(ink,base)+.05);
  };
  if (ratio(fg)>=3) return color;
  const end = ratio([0,0,0]) >= ratio([255,255,255]) ? 0 : 255;
  const mix = t => fg.map(c=>Math.round(c+(end-c)*t/255));
  let lo=0, hi=255;
  while (hi-lo>1) {
    const mid=(lo+hi)>>1;
    if (ratio(mix(mid))>=3) hi=mid;
    else lo=mid;
  }
  return '#' + mix(hi).map(c=>c.toString(16).padStart(2,'0')).join('');
}
// END shared chart ink

/**
 * Read the active theme again after changing data-theme or data-font.
 * An explicit --series-N or --font-sans override from older charts still wins.
 */
export function readChartTheme(rootEl = document.documentElement, surfaceColor) {
  const cs = getComputedStyle(rootEl);
  const isDark = (rootEl.closest?.('[data-theme]') ?? rootEl).dataset.theme === 'studio-dark';
  const v = (name, light, dark = light) =>
    (cs.getPropertyValue(name) || '').trim() || (isDark ? dark : light);
  const seriesColor = (name, light, dark) =>
    v(name, v(name.replace('--series-', '--viz-'), light, dark));
  const phase = (key, label, light, lightSoft, dark, darkSoft) => ({
    solid: v('--prof-' + key, light, dark),
    soft: v('--prof-' + key + '-soft', lightSoft, darkSoft),
    label
  });

  const bg = surfaceColor || v('--surface', '#ffffff', '#1e232e');
  return {
    isDark,
    bg,
    bgSubtle:  v('--surface-subtle', '#f3f5f8', '#252b38'),
    ink:       v('--ink-primary', '#1d1d1f', '#eff1f5'),
    ink2:      v('--ink-secondary', '#5a5d66', '#a8b0bf'),
    ink3:      v('--ink-tertiary', '#8a8e98', '#798295'),
    note:      v('--ink-note', '#676a71', '#abb1bd'),
    grid:      v('--border-hairline', 'rgba(29, 29, 31, 0.085)', 'rgba(255, 255, 255, 0.09)'),
    axis:      v('--border-strong', 'rgba(29, 29, 31, 0.20)', 'rgba(255, 255, 255, 0.20)'),
    accent:    v('--accent', '#0066cc', '#3b9eff'),
    success:   v('--success', '#15803d', '#4ade80'),
    warning:   v('--warning', '#b45309', '#fbbf24'),
    danger:    v('--danger', '#c81e1e', '#f87171'),
    fontSans:  v('--font-sans', v('--font-ui', 'sans-serif')),
    fontMono:  v('--font-mono', 'monospace'),

    // The order, dash arrays and markers match tokens/dataviz.json.
    series: [
      { color: seriesColor('--series-1', '#0072B2', '#4EA8DE'), dash: [],           marker: 'circle'   },
      { color: seriesColor('--series-2', '#D55E00', '#F28B50'), dash: [6, 3],       marker: 'square'   },
      { color: seriesColor('--series-3', '#009E73', '#34D399'), dash: [2, 2],       marker: 'diamond'  },
      { color: seriesColor('--series-4', '#CC79A7', '#E39CC2'), dash: [4, 2],       marker: 'triangle' },
      { color: seriesColor('--series-5', '#E69F00', '#FBBF24'), dash: [8, 3, 2, 3], marker: 'cross'    },
      { color: seriesColor('--series-6', '#56B4E9', '#7DD3FC'), dash: [10, 3],      marker: 'ring'     }
    ].map(item=>({ ...item, stroke:chartStrokeColor(item.color,bg) })),

    profiling: {
      physics: phase('physics', 'Physics / Sim',   '#0F766E', '#CCFBF1', '#2DD4BF', '#153E3B'),
      policy:  phase('policy',  'Policy / CUDA',   '#6D28D9', '#EDE9FE', '#A78BFA', '#322459'),
      render:  phase('render',  'Render / Sensor', '#2563EB', '#DBEAFE', '#3B82F6', '#1E3A5F'),
      sync:    phase('sync',    'DMA / Sync Wait', '#D97706', '#FEF3C7', '#FBBF24', '#453214'),
      hotspot: phase('hotspot', 'Hotspot / Stall', '#BE123C', '#FEE2E2', '#FB7185', '#4C1D24'),
      idle:    phase('idle',    'Idle / Bubble',   '#7C8594', '#F1F5F9', '#64748B', '#2B3240'),
      obs:     phase('obs',     'Observation',     '#0284C7', '#E0F2FE', '#38BDF8', '#0C4A6E')
    },

    rl: {
      rawWidth: 1.0,
      rawOpacity: 0.24,
      bandOpacity: 0.15,
      trendWidth: 2.3,
      targetDash: [5, 3],
      warnZoneOpacity: 0.09
    },

    stroke: { grid: 1, axis: 1, reference: 1.35, secondary: 1.75, primary: 2.4 }
  };
}

export function createEChartsBaseTheme(theme = readChartTheme()) {
  return {
    color: theme.series.map(s => s.stroke || chartStrokeColor(s.color,theme.bg)),
    backgroundColor: 'transparent',
    textStyle: { fontFamily: theme.fontSans, color: theme.ink2, fontSize: 12 },
    grid: { top: 28, right: 20, bottom: 32, left: 46, containLabel: true },
    xAxis: {
      axisLine: { lineStyle: { color: theme.axis, width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: theme.ink2, fontFamily: theme.fontMono, fontSize: 11.5 },
      splitLine: { show: false }
    },
    yAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.ink2, fontFamily: theme.fontMono, fontSize: 11.5 },
      splitLine: { lineStyle: { color: theme.grid, type: 'dashed' } }
    }
  };
}

const DEFAULT_SERIES = [
  { color: '#0072B2', dash: [],           marker: 'circle'   },
  { color: '#D55E00', dash: [6, 3],       marker: 'square'   },
  { color: '#009E73', dash: [2, 2],       marker: 'diamond'  },
  { color: '#CC79A7', dash: [4, 2],       marker: 'triangle' },
  { color: '#E69F00', dash: [8, 3, 2, 3], marker: 'cross'    },
  { color: '#56B4E9', dash: [10, 3],      marker: 'ring'     }
];

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function markerMarkup(marker, cx, cy, size, color, bg) {
  const r = size;
  switch (marker) {
    case 'circle':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
    case 'square':
      return `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" fill="${color}"/>`;
    case 'diamond': {
      const d = +(r * 1.25).toFixed(2);
      return `<path d="M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z" fill="${color}"/>`;
    }
    case 'triangle': {
      const top = +(cy - r * 1.15).toFixed(2);
      const bot = +(cy + r * 0.95).toFixed(2);
      const half = +(r * 1.18).toFixed(2);
      return `<path d="M${cx} ${top}L${cx + half} ${bot}L${cx - half} ${bot}Z" fill="${color}"/>`;
    }
    case 'cross': {
      const d = +(r * 0.95).toFixed(2);
      return `<path d="M${cx - d} ${cy - d}L${cx + d} ${cy + d}M${cx + d} ${cy - d}L${cx - d} ${cy + d}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>`;
    }
    case 'ring':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${bg}" stroke="${color}" stroke-width="1.6"/>`;
    default:
      return '';
  }
}

/**
 * Render an inline SVG legend swatch combining stroke color, dash pattern and marker.
 * Accepts either a series index (0-5) or a `{ color, dash, marker }` descriptor.
 */
export function renderLegendSwatchSvg(seriesOrIndex = 0, options = {}) {
  const {
    width = 26,
    height = 12,
    strokeWidth = 2,
    markerSize = 3.1,
    theme,
    surfaceColor,
    ariaHidden = true
  } = options;
  for (const [key, value] of Object.entries({width, height, strokeWidth, markerSize})) {
    if (!Number.isFinite(value) || value < 0 || (value === 0 && (key === 'width' || key === 'height')))
      throw new RangeError('Invalid legend ' + key);
  }
  let item, resolvedTheme = theme;
  if (typeof seriesOrIndex === 'number') {
    if (!Number.isSafeInteger(seriesOrIndex)) throw new RangeError('Expected an integer series index');
    resolvedTheme ??= typeof document !== 'undefined' ? readChartTheme() : null;
    const list = resolvedTheme?.series ?? DEFAULT_SERIES;
    const idx = ((seriesOrIndex % list.length) + list.length) % list.length;
    item = list[idx];
  } else {
    item = seriesOrIndex || DEFAULT_SERIES[0];
  }
  const surface = surfaceColor || resolvedTheme?.bg;
  const color = escapeAttr((surfaceColor ? chartStrokeColor(item.color,surface) :
    item.stroke || chartStrokeColor(item.color,surface)) || 'currentColor');
  const bg = escapeAttr(surface || 'var(--surface, #ffffff)');
  const dashArr = Array.isArray(item.dash)
    ? item.dash
    : typeof item.dash === 'string' && item.dash !== 'none' && item.dash.trim()
      ? item.dash.trim().split(/\s+/).map(Number)
      : [];
  if (dashArr.some(value => !Number.isFinite(value) || value < 0)) throw new RangeError('Invalid legend dash');
  const dashAttr = dashArr.length ? ` stroke-dasharray="${escapeAttr(dashArr.join(' '))}"` : '';
  const cy = +(height / 2).toFixed(2);
  const cx = +(width / 2).toFixed(2);
  const pad = 1;
  const hiddenAttr = ariaHidden ? ' aria-hidden="true"' : '';
  const marker = markerMarkup(item.marker, cx, cy, markerSize, color, bg);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${hiddenAttr}>` +
    `<line x1="${pad}" y1="${cy}" x2="${width - pad}" y2="${cy}" stroke="${color}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="butt"/>` +
    `${marker}</svg>`;
}
