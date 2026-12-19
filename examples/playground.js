import {
  buildSmoothRectPath, buildExactOffsetRectPath, getUnit4C1A4C,
  getFittedCornerSamples, getSmoothInsetLimit, getLawKFactor, applyAnalyticSmoothMask
} from '../src/smooth-corner.js';

const W = 320, H = 200;
const $ = selector => document.querySelector(selector);
const controls = $('#settings');
const station = $('#station');
const steps = Number(station.max);
const labels = new Map([...document.querySelectorAll('[data-en]')].map(node => [node, node.textContent]));
const words = (zh, en) => document.documentElement.lang === 'en' ? en : zh;
const point = (x, y) => x.toFixed(3) + ',' + y.toFixed(3);
const path = (id, d) => $(id).setAttribute('d', d);
const hide = (selector, hidden) => $(selector).toggleAttribute('hidden', hidden);
const ns = 'http://www.w3.org/2000/svg';
let requestedInset = $('#t').valueAsNumber;
let state, frame, statusTimer;

// Keep the original 45° inset while replacing the former circular radii.
// Resize only the surfaces whose boxes changed, independently of graph updates.
function fitControls() {
  const scale = getLawKFactor();
  const elements = document.querySelectorAll('main, button, .switch, .switch span, .select-frame, .check, .track, pre');
  function paint(element) {
    const capsule = element.matches('.track');
    // Segment corners follow the parent's constant-distance offset.
    const group = element.matches('.switch span') ? element.closest('.switch') : null;
    const style = getComputedStyle(group || element);
    const inset = group ? parseFloat(style.paddingTop) : 0;
    const d = capsule ? 0 : scale * Number(style.getPropertyValue('--corner')) - inset;
    const strokeWidth = element.matches('main, button, .switch span, .select-frame, .check') ? 1 : 0;
    applyAnalyticSmoothMask(element, {
      d, inset, capsule, strokeWidth, stroke: element.matches('main') ? 'var(--edge)' : 'var(--line,transparent)',
      grouped: true, pixelCoverage: false
    });
  }
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) paint(entry.target);
  });
  for (const element of elements) observer.observe(element, {box: 'border-box'});
}

function updateTracks() {
  for (const input of document.querySelectorAll('.slider input')) {
    const fraction = (input.valueAsNumber - input.min) / (input.max - input.min);
    // Native thumb centers travel from 8px to width - 8px.
    const stop = 'calc(' + fraction * 100 + '% + ' + (8 - 16 * fraction) + 'px)';
    input.previousElementSibling.style.setProperty('--progress', stop);
  }
}

// Repeat the same top-right segment and normals at all four corners.
for (const [target, source] of [['#fans','#comb-fan'], ['#fillets','#fillet']]) {
  for (const transform of [
    '', 'translate(320 -120) rotate(90)', 'translate(320 200) rotate(180)', 'translate(0 320) rotate(270)'
  ]) {
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', source);
    if (transform) use.setAttribute('transform', transform);
    $(target).append(use);
  }
}

function readShape() {
  const law = $('#law').value;
  const squircle = law === 'squircle-4';
  const whole = squircle || law === 'bump';
  const n = squircle ? $('#n').valueAsNumber : undefined;
  const d = $('#d').valueAsNumber;
  const alpha = whole ? 27 : $('#alpha').valueAsNumber;
  if (!squircle && Number(controls.elements.segments.value) < 4) controls.elements.segments.value = '4';
  const segs = Number(controls.elements.segments.value);
  const fitMode = whole ? 'pure' : 'arc';
  const options = { law, d, alpha: whole ? undefined : alpha, segs, fitMode, n };
  const args = [law, alpha, segs, fitMode, true, n];
  const limit = getSmoothInsetLimit(W, H, options);
  const max = Math.min(48, Math.ceil(limit * (1 - 1e-8)) - 1);
  const t = Math.min(requestedInset, max);
  $('#t').max = max;
  $('#t').value = t;

  const unit = getUnit4C1A4C(...args);
  const samples = getFittedCornerSamples(law, alpha, steps, segs, fitMode, true, n);
  const { pts, maxKPerD, length } = samples;
  const arc = unit.betaRad > 1e-10;
  const start = arc ? (1 - unit.betaRad * unit.R / length) / 2 : .5;
  const inArc = i => arc && i / steps >= start && i / steps <= 1 - start;
  const offset = t ? buildExactOffsetRectPath(W, H, t, d, ...args) : '';
  const outer = buildSmoothRectPath(W, H, options);
  return { law, d, alpha, n, segs, whole, squircle, options, limit, t, pts, maxKPerD,
    length: length * d, arc, inArc, offset, outer, gain: Math.min(34, d * .52) };
}

function updateForm() {
  const { d, t, whole, squircle, n, segs, alpha, limit, arc, outer, options } = state;
  hide('label[for="alpha"]', whole);
  hide('label[for="n"]', !squircle);
  for (const input of controls.elements.segments) input.parentElement.hidden = !squircle && +input.value < 4;
  $('fieldset').disabled = n === 2;
  $('#fit-label').textContent = whole ? words('单角三次贝塞尔段数', 'Cubics per corner') : words('每侧三次贝塞尔段数', 'Cubics per ramp');
  $('output[for="d"]').value = d + ' px';
  $('output[for="alpha"]').value = alpha + '°';
  $('output[for="n"]').value = n?.toFixed(2) ?? '';
  $('output[for="t"]').value = t + ' px';
  $('#limit').textContent = (requestedInset > t ? words('已限制内缩。', 'Inset limited. ') : '') +
    words('最小曲率半径 ', 'Min. radius of curvature ') + limit.toFixed(2) + ' px';

  const corner = outer.split(' L ')[0];
  const count = corner.match(/ C /g)?.length || 0;
  const topology = !count ? '1A' : arc ? count / 2 + 'C + 1A + ' + count / 2 + 'C' : count + 'C';
  $('#topology').textContent = topology;
  $('#fit-detail').textContent = fitDetail(state, count);
  $('#description').textContent = words('圆角矩形，单角路径 ', 'Rounded rectangle, path per corner ') + topology + ', d = ' + d + ' px';
  $('#snippet').textContent = "import { buildSmoothRectPath } from './src/smooth-corner.js';\n\n" +
    'const path = buildSmoothRectPath(320, 200, ' + JSON.stringify(options, null, 2) + ');';
  $('#explanation').textContent = words('沿图取点，读取外框的弧长 s 和曲率 κ。',
    'Trace κ along the outer path by arc length s.') +
    ($('#comb').checked ? words('梳齿长度按曲率峰值缩放。', ' Comb lengths are relative to peak κ.') : '');
  showStatus();
}

// The selected count describes the fit request. Explain the commands written to the SVG.
function fitDetail({ n, segs, whole, squircle, arc, alpha }, count) {
  if (n === 2) return words('每角为 90° 圆弧（A）。直边接点处的曲率从 0 跳至 1/d。',
    'Each corner is a 90° arc (A). Curvature jumps from 0 to 1/d at the join.');
  if (squircle && count > segs) return words(`为避免曲率出现额外峰值，已将 ${segs}C 调整为 ${count}C。`,
    `The fit uses ${count}C in place of ${segs}C to avoid an extra curvature peak.`);
  if (whole) return words('三次贝塞尔段（C）覆盖整个 90° 角，曲率在 45° 处达到峰值。',
    'Cubics (C) span the full 90° turn. Curvature peaks at 45°.');
  if (!arc) return words('两侧缓和段在 45° 处相接，中间圆弧的转角为 0°。',
    'The two ramps meet at 45°, leaving no circular arc.');
  const sweep = 90 - 2 * alpha;
  return words(`每侧用 ${segs} 段三次曲线（C）转过 ${alpha}°。中间圆弧（A）占 ${sweep}°。`,
    `Each ramp turns ${alpha}° over ${segs} cubics (C). The arc (A) spans ${sweep}°.`);
}

function normal(p) {
  const { d, gain, maxKPerD } = state;
  const x = W - d * p.dx, y = d * p.dy, r = gain * p.k / maxKPerD;
  return { x, y, tip: point(x + r * Math.sin(p.th), y - r * Math.cos(p.th)) };
}

function drawGeometry() {
  const { d, n, outer, offset, t, pts, inArc, gain, arc } = state;
  const cornerView = $('[name="view"]:checked').value === 'corner';
  const compare = $('#compare').checked;
  const comb = $('#comb').checked;
  const gap = comb ? gain * 1.22 : .15 * d;
  // At d = H/2 the two right corners meet. Use only the first quadrant
  // and the available adjoining edges so the other three never enter the zoom.
  const left = W - 1.65 * d, bottom = Math.min(H - d, 1.45 * d);
  const pad = d * .07;
  const box = cornerView ? [left - pad, -gap - pad, W - left + gap + 2*pad, bottom + gap + 2*pad]
    : [-40, -40, 400, 280];
  const geometry = $('#geometry');
  geometry.setAttribute('viewBox', box.join(' '));
  geometry.classList.toggle('single', cornerView);
  function visiblePath(data, inset = 0) {
    if (!cornerView || !data) return data;
    return 'M ' + (left - inset) + ',0 L ' + data.split(' L ')[0].slice(2) + ' V ' + (bottom - inset);
  }
  hide('#dimensions', cornerView);
  hide('#inner', !t);
  hide('#round', !compare);
  hide('#fans', !comb);
  hide('#arc-key', !arc);
  hide('#ramp-key', n === 2);
  hide('#circle-key', !compare);
  hide('#inset-key', !t);
  path('#outer', visiblePath(outer));
  path('#inner', visiblePath(offset, t));
  $('#inner').setAttribute('transform', 'translate(' + t + ' ' + t + ')');
  if (compare) path('#round', visiblePath(buildSmoothRectPath(W, H, { d, law: 'squircle-4', n: 2 })));

  // Reuse the actual SVG commands, including unrounded control points, for the
  // colored overlays. Arc-length samples are only used for the diagnostic plots.
  const corner = outer.split(' L ')[0];
  const [entry, rest] = corner.split(' A ');
  const from = entry.split(' ').at(-1);
  const middle = rest?.split(' C ')[0];
  const to = middle?.split(' ').at(-1);
  path('#fillet .ramp', n === 2 ? '' : corner);
  path('#fillet .arc', middle ? 'M ' + from + ' A ' + middle : '');
  const joins = new Set([(W - d) + ',0', W + ',' + d]);
  if (middle) { joins.add(from); joins.add(to); }
  path('.joins', [...joins].map(p => 'M' + p + 'h0').join(''));

  if (!comb) return;
  const teeth = ['', ''], lines = ['', ''];
  let last;
  pts.forEach((p, i) => {
    const { x, y, tip } = normal(p);
    const group = +inArc(i);
    if (i % (cornerView ? 6 : 12) === 0) teeth[group] += 'M' + point(x,y) + 'L' + tip;
    if (!i || inArc(i) !== inArc(i - 1)) lines[group] += 'M' + (last || tip);
    lines[group] += 'L' + tip;
    last = tip;
  });
  for (const [i, name] of ['.ramp', '.arc'].entries()) {
    path(name + '.teeth', teeth[i]);
    path(name + '.envelope', lines[i]);
  }
}

function drawPlot() {
  const { pts, maxKPerD, d, length, inArc } = state;
  const plot = $('#plot');
  const right = plot.clientWidth - 10, bottom = plot.clientHeight - 21;
  const x = i => 52 + (right - 52) * i / steps;
  const y = k => bottom - (bottom - 12) * k / maxKPerD;
  state.graph = { x, y };
  const coordinates = pts.map((p,i) => point(x(i), y(p.k)));
  const line = 'M' + coordinates.join('L');
  const center = coordinates.filter((_, i) => inArc(i));
  path('#curve', line);
  path('#arc-curve', center.length ? 'M' + center.join('L') : '');
  path('#area', line + 'V' + bottom + 'H52Z');
  const grid = $('#grid');
  grid.replaceChildren();
  function text(x, y, value, anchor = 'end') {
    const node = document.createElementNS(ns, 'text');
    node.setAttribute('x', x);
    node.setAttribute('y', y);
    node.setAttribute('text-anchor', anchor);
    node.textContent = value;
    grid.append(node);
  }
  const axes = document.createElementNS(ns, 'path');
  axes.setAttribute('d', 'M52 12H' + right + 'M52 ' + bottom + 'H' + right);
  grid.append(axes);
  text(44, 16, (maxKPerD / d).toFixed(4));
  text(44, bottom + 3, '0');
  text(52, bottom + 17, '0', 'middle');
  text(x(steps / 2), bottom + 17, (length / 2).toFixed(1), 'middle');
  text(right, bottom + 17, length.toFixed(1) + ' px');
  drawStation();
}

function drawStation() {
  const { graph, length, d, pts } = state;
  const i = station.valueAsNumber, p = pts[i];
  const { x, y, tip } = normal(p);
  const px = graph.x(i), py = graph.y(p.k);
  path('#cursor path', 'M' + px + ' 4V' + graph.y(0));
  $('#cursor circle').setAttribute('cx', px);
  $('#cursor circle').setAttribute('cy', py);
  $('#probe circle').setAttribute('cx', x);
  $('#probe circle').setAttribute('cy', y);
  $('#probe circle').setAttribute('r', 4.2 / $('#geometry').getScreenCTM().a);
  path('#probe path', $('#comb').checked ? 'M' + point(x,y) + 'L' + tip : '');
  const value = 's ' + (length * i / steps).toFixed(2) + ' px · κ ' + (p.k / d).toFixed(5) + ' px⁻¹';
  $('#reading').textContent = value;
  station.setAttribute('aria-valuetext', value);
}

function render() {
  cancelAnimationFrame(frame);
  frame = null;
  state = readShape();
  updateForm();
  updateTracks();
  drawGeometry();
  drawPlot();
}

function showStatus(message) {
  $('#status').textContent = message || words('仅导出外轮廓（320 × 200 px）', 'Outer path only (320 × 200 px)');
  clearTimeout(statusTimer);
  if (message) statusTimer = setTimeout(showStatus, 2400);
}

function svg() {
  if (frame) render();
  return '<svg xmlns="' + ns + '" width="320" height="200" viewBox="0 0 320 200">\n' +
    '  <path fill="currentColor" d="' + state.outer + '"/>\n</svg>\n';
}

$('#download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([svg()], { type: 'image/svg+xml' }));
  a.download = 'continuous-corners.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
});

$('#copy').addEventListener('click', async () => {
  const content = svg();
  try {
    await navigator.clipboard.writeText(content);
  } catch {
    const input = document.createElement('textarea');
    input.value = content;
    input.readOnly = true;
    input.style.position = 'fixed';
    input.style.top = '0';
    document.body.append(input);
    input.select();
    const done = document.execCommand('copy');
    input.remove();
    $('#copy').focus();
    if (!done) {
      window.prompt(words('请复制以下 SVG', 'Copy the SVG below'), content);
      return;
    }
  }
  showStatus(words('已复制 SVG', 'SVG copied'));
});

$('main').addEventListener('input', e => {
  if (e.target === station) return;
  if (e.target.id === 't') requestedInset = $('#t').valueAsNumber;
  if (!frame) frame = requestAnimationFrame(render);
});
$('#restore').addEventListener('click', () => {
  controls.reset();
  requestedInset = Number($('#t').defaultValue);
  station.value = station.defaultValue;
  for (const input of document.querySelectorAll('.drawing input')) input.checked = input.defaultChecked;
  render();
});
$('#language').addEventListener('click', () => {
  document.documentElement.lang = words('en', 'zh-CN');
  // Preserve the SVG outline mounted alongside a translated text node.
  for (const [node, zh] of labels) node.firstChild.nodeValue = words(zh, node.dataset.en);
  $('#language').firstChild.nodeValue = words('English','中文');
  $('#language').lang = words('en','zh-CN');
  syncLabels();
  render();
});

station.addEventListener('input', drawStation);
station.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const box = $('#plot').getBoundingClientRect();
  station.value = Math.round((e.clientX - box.left - 52) * steps / (box.width - 62));
  drawStation();
});
for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
  station.addEventListener(event, () => hide('#probe', !station.matches(':hover,:focus')));
}
function syncLabels() {
  const base = location.hostname.endsWith('.github.io')
    ? 'https://github.com/acrlw/continuity-design-system/blob/main/' : './';
  $('#readme').href = base + words('README.md', 'README.en.md');
  $('#plot-title').textContent = words('右上角曲率随弧长的变化', 'Top right corner, curvature versus arc length');
  station.setAttribute('aria-label', words('沿右上角弧长取样', 'Sample by arc length along the top right corner'));
}
syncLabels();
render();
fitControls();
new ResizeObserver(drawPlot).observe($('#plot'));
