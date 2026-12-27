// The handbook and README share this measured drawing. No browser or font files required.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildSmoothRectPath, buildExactOffsetRectPath, getFittedCornerSamples } from '../src/smooth-corner.js';
import { inspectJoin } from './lib/join-study.mjs';

const d = 54, alpha = 20, gap = 16, w = 316, h = 198;
const base = inspectJoin({ d, alpha, optimize: false });
const fit = inspectJoin({ d, alpha });
const radius = d * getFittedCornerSamples('exp-default', alpha).RPerD;
const outer = buildSmoothRectPath(w, h, { d, alpha, law: 'exp-default' });
const inner = buildExactOffsetRectPath(w, h, gap, d, 'exp-default', alpha);
const ink = '#12283a', gray = '#42596b', blue = '#005ba8', red = '#b34319';
const round = v => +v.toFixed(2);
const label = (x, y, str, size = 20, color = gray, anchor = 'start', weight = 400) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${str}</text>`;
const line = (path, color, width = 1.5, dash = '') =>
  `<path d="${path}" stroke="${color}" stroke-width="${width}" fill="none"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const dot = (x, y, color) =>
  `<circle cx="${round(x)}" cy="${round(y)}" r="6" stroke="#fff" stroke-width="2" fill="${color}"/>`;

// The diagram shows the upper right corner of the actual rectangle. Comb lengths
// are proportional to curvature. The outline and inset use the exported SVG paths.
function corner() {
  const x0 = 162, y0 = 183, scale = 4.5, right = x0 + d * scale;
  const { pts, maxKPerD } = getFittedCornerSamples('exp-default', alpha, 72);
  const teeth = pts.map(({ dx, dy, th, k }) => {
    const x = right - d*dx*scale, y = y0 + d*dy*scale, height = 110*k/maxKPerD;
    return [x, y, x + Math.sin(th)*height, y - Math.cos(th)*height].map(round);
  });
  const focus = x0 + 6.9*scale;
  return [
    '<clipPath id="corner"><rect x="40" y="82" width="498" height="370"/></clipPath>',
    '<g clip-path="url(#corner)">',
    line(`M${x0} 153V${y0}H${right}V${y0+d*scale}H442`, '#90a8bc', 1.5, '5 6'),
    line(teeth.map(([x,y,a,b]) => `M${x} ${y}L${a} ${b}`).join(''), '#6ba8d5', 1.4),
    line('M'+teeth.map(t => t.slice(2).join(' ')).join('L'), blue, 2.4),
    `<g transform="translate(${right-w*scale} ${y0}) scale(${scale})">`,
    `<path fill="#e0edf7" stroke="${ink}" stroke-width=".86" d="${outer}"/>`,
    `<path transform="translate(${gap} ${gap})" fill="white" stroke="#506e83" stroke-width=".48" d="${inner}"/>`,
    '</g></g>',
    line(`M85 183V255M77 183H93M77 255H93`, ink, 2),
    label(99, 226, '16 px', 20, ink),
    dot(x0, y0, ink), dot(x0, y0 + gap*scale, '#506e83'),
    line(`M${focus} 174V125H70`, gray), dot(focus, y0, blue),
    label(70, 113, 's ≈ 7 px', 21, ink),
    label(62, 353, 'd = 54 px', 24, ink, 'start', 600),
    label(62, 385, `R = ${radius.toFixed(2)} px`, 21),
    label(62, 416, 'α = 20°', 21),
    label(42, 505, '4C + 1A + 4C', 22, blue, 'start', 600),
    label(210, 505, 'Exponential profile', 21),
  ].join('\n');
}

// Both traces use the same physical arc-length interval. Only the baseline
// join lies inside this crop. Never draw a spline through the sampled values.
function plot() {
  const X = s => round(664 + 930*(s-6.6));
  const Y = k => round(439 - 420*(k*1000-1.9));
  const grid = [];
  for (let i = 0; i <= 7; i++) {
    const tick = 19+i, y = Y(tick/10000);
    grid.push(line(`M664 ${y}H1222`, '#dae3eb', 1.2), label(648, y+6, (tick/10).toFixed(1), 19, gray, 'end'));
  }
  for (let i = 0; i <= 6; i++) {
    const tick = 66+i, x = X(tick/10);
    grid.push(line(`M${x} 439v7`, gray), label(x, 470, (tick/10).toFixed(1), 19, gray, 'middle'));
  }
  function trace({series}, color, dash) {
    const from = series.findIndex(p => p.s >= 6.6)-1;
    const to = series.findIndex(p => p.s > 7.2)+1;
    return line('M'+series.slice(from,to).map(p => `${X(p.s)} ${Y(p.k)}`).join('L'), color, 4, dash);
  }
  const px = X(base.peak.s), py = Y(base.peak.k);
  const jx = X(base.join.s), jy = Y(base.join.k);
  return [
    label(665, 117, 'κ  (10⁻³ px⁻¹)', 20, gray),
    ...grid, line('M664 145V439H1222', gray),
    '<clipPath id="plot"><rect x="664" y="142" width="558" height="299"/></clipPath>',
    '<g clip-path="url(#plot)">', trace(fit, blue), trace(base, red, '10 6'), '</g>',
    line(`M${px} ${py-8}V${py-49}H${jx}V${jy-8}`, red, 1.7),
    label(round((px+jx)/2), py-63, `−${base.dropPercent.toFixed(2)}%`, 25, red, 'middle', 600),
    dot(px, py, red), dot(jx, jy, red),
    line(`M${jx+6} ${jy+7}l27 35h54`, red),
    label(jx+32, jy+67, 'C1 / C2', 20, red),
    line('M810 110h44', red, 4, '10 6'), label(863, 117, 'Equal arc', 20, red),
    line('M996 110h44', blue, 4), label(1050, 117, 'Optimized', 20, blue),
    label(1222, 509, 'Arc length  s  (px)', 21, gray, 'end')
  ].join('\n');
}

const image = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="550" viewBox="0 0 1280 550" role="img" aria-labelledby="title desc">
<title id="title">Curvature at the first Bézier join</title>
<desc id="desc">At 20 degrees the equal-arc fit loses ${base.dropPercent.toFixed(2)}% of its first segment's peak curvature before the join. The optimized ramp is monotone. Both use four cubics per side and a circular arc.</desc>
<rect width="1280" height="550" fill="white"/>
<g font-family="Helvetica Neue,Arial,sans-serif" font-variant-numeric="tabular-nums">
${line('M567 36V514', '#d4dee6')}
${label(42, 58, 'Curvature comb and normal offset', 28, ink, 'start', 600)}
${label(610, 58, 'Curvature near the equal-arc join', 28, ink, 'start', 600)}
${corner()}
${plot()}
</g>
</svg>
`;
const file = new URL('../docs/continuous-corners.svg', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(file,'utf8') !== image) throw new Error('Stale geometry figure. Run npm run art.');
} else writeFileSync(file, image);
