/**
 * Read the active theme again after changing data-theme or data-font.
 * An explicit --series-N or --font-sans override from older charts still wins.
 */
export function readChartTheme(rootEl = document.documentElement) {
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

  return {
    isDark,
    bg:        v('--surface', '#ffffff', '#1e232e'),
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
      { color: seriesColor('--series-4', '#CC79A7', '#E39CC2'), dash: [2, 2],       marker: 'triangle' },
      { color: seriesColor('--series-5', '#E69F00', '#FBBF24'), dash: [8, 3, 2, 3], marker: 'cross'    },
      { color: seriesColor('--series-6', '#56B4E9', '#7DD3FC'), dash: [4, 2],       marker: 'ring'     }
    ],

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
    color: theme.series.map(s => s.color),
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
