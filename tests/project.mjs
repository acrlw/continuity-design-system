import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as corners from '../src/smooth-corner.js';
import { renderLegendSwatchSvg } from '../templates/chart-theme.js';
import { embedGeometry } from '../scripts/lib/inline-geometry.mjs';
import { inspectJoin } from '../scripts/lib/join-study.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// A publishing tool can validate an in-memory draft without overwriting a checkout.
const input = process.argv.includes('--stdin') ? readFileSync(0, 'utf8') : undefined;
const read = file => file === 'specimen.html' && input !== undefined
  ? input : readFileSync(path.join(root, file), 'utf8');
if (input !== undefined) {
  assert.ok(embedGeometry(input, read('standalone/smooth-corner.js')) === input, 'Rebuild the embedded geometry');
}
const pkg = JSON.parse(read('package.json'));
const spec = JSON.parse(read('spec.json'));
const lock = JSON.parse(read('package-lock.json'));
for (const version of [lock.version, lock.packages[''].version, spec.version, JSON.parse(read('tokens/smooth-corners.json')).meta.version])
  assert.equal(version, pkg.version, 'synchronize the package, lock file, specification and geometry tokens');
assert.deepEqual(spec.media, JSON.parse(read('rules/media.json')));
assert.deepEqual(spec.toolbar, JSON.parse(read('tokens/motion-and-layers.json')).toolbar);
assert.deepEqual(spec.scale, JSON.parse(read('tokens/primitives.json')).typography.scale);
const sizes = JSON.parse(read('tokens/design-settings.json')).typography.fontSize;
const dtcgSizes = JSON.parse(read('tokens/design-tokens.dtcg.json')).typography.fontSize;
const styleSources = [read('templates/base.css'), read('specimen.html')];
for (const [role, { size }] of Object.entries(spec.scale)) {
  assert.equal(sizes[role].$value, size, role);
  const { value, unit } = dtcgSizes[role].$value;
  assert.equal(String(value) + unit, size, role);
  assert.ok(styleSources.every(css => css.includes('--type-' + role + ': ' + size + ';')), role);
}
const dataviz = JSON.parse(read('tokens/dataviz.json'));
const vizSeries = dataviz.categorical.okabeItoSafe;
assert.equal(vizSeries.length, 6, 'Expected 6 categorical Okabe-Ito series');
assert.equal(new Set(vizSeries.map(s => s.dash)).size, vizSeries.length, 'Categorical dash patterns must be unique');
assert.equal(new Set(vizSeries.map(s => s.marker)).size, vizSeries.length, 'Categorical markers must be unique');
for (let i = 0; i < vizSeries.length; i++) {
  const svg = renderLegendSwatchSvg(i);
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), 'Valid SVG swatch for series ' + i);
  assert.ok(svg.includes(vizSeries[i].hex), 'Swatch color must match tokens/dataviz.json for series ' + i);
  if (vizSeries[i].dash === 'none') assert.ok(!svg.includes('stroke-dasharray='), 'Solid series must omit dasharray');
  else assert.ok(svg.includes('stroke-dasharray="' + vizSeries[i].dash + '"'), 'Swatch dash must match tokens/dataviz.json for series ' + i);
}
const lineOnly = renderLegendSwatchSvg({ color: '#111111', dash: [6, 3], marker: 'none' });
assert.ok(lineOnly.includes('stroke-dasharray="6 3"') && !/<(circle|rect|path)\b/.test(lineOnly), 'Line-only swatch should omit marker');
assert.equal(read('templates/reader/LICENSE'), read('LICENSE'), 'Reader license differs from the project license');
assert.equal(pkg.license, lock.packages[''].license);
assert.equal(pkg.main, pkg.exports['.'].import);
assert.equal(pkg.types, pkg.exports['.'].types);
const declared = [...read(pkg.types).matchAll(/^export (?:function|const) (\w+)/gm)].map(m => m[1]);
assert.deepEqual(declared.sort(), Object.keys(corners).sort(), 'Runtime and declaration exports differ');
const api = read('docs/api.md');
for (const name of declared) assert.ok(api.includes(name), 'Missing API entry ' + name);

// Verify the first-join experiment against the numbers printed in the two
// READMEs. Peak-to-end drop and a whole-interval sign check are distinct tests.
const baseline = inspectJoin({ optimize: false });
const optimized = inspectJoin();
for (const row of [baseline, optimized]) {
  assert.ok(row.positionGap < 1e-12 && row.angleGap < 1e-15 && row.curvatureGap < 1e-15);
  assert.equal(row.nondecreasing, row.optimize);
  assert.ok(row.slopeRight > 0);
}
assert.ok(baseline.slopeLeft < 0 && optimized.slopeLeft > 0);
assert.equal(baseline.dropPercent.toFixed(2), '2.18');
assert.equal(optimized.dropPercent, 0);
for (const file of ['README.md', 'README.en.md']) {
  const text = read(file);
  for (const value of [baseline.peak.s, baseline.join.s, optimized.join.s]) {
    assert.ok(text.includes(value.toFixed(3)), 'Update join coordinates in ' + file);
  }
  assert.ok(text.includes(baseline.dropPercent.toFixed(2)+'%'), 'Update peak drop in ' + file);
}
assert.deepEqual(corners.getUnit4C1A4C('exp-default', 27, 4, 'arc', true).cubics,
  corners.getUnit4C1A4C('exp-default', 27, 4, 'arc', false).cubics);

// The default display and the three SVG fits start from the same curvature law.
const shape = spec.defaults.shape;
const options = {
  law: shape.cornerLaw, fitMode: shape.fitMode, segs: shape.fitSegments,
  alpha: shape.entryAngleDeg, optimize: shape.optimize,
};
assert.deepEqual(options, { law: 'poly-g3', fitMode: 'arc', segs: 4, alpha: 27, optimize: true });
assert.deepEqual(corners.DEFAULT_CORNER_PROFILE, {law:shape.cornerLaw,alpha:shape.entryAngleDeg,degree:7,pieces:shape.displayPiecesPerRamp,segs:shape.fitSegments});
assert.ok(Object.isFrozen(corners.DEFAULT_CORNER_PROFILE));
assert.equal(shape.displayDegree,7);
assert.equal(shape.displayTopology,'两段七次（接点 G³）');
assert.equal(shape.arcAngleDeg,36);
assert.equal(shape.capsuleAngleDeg, 27);
assert.equal(shape.pixelCoverage, true);
for (const file of ['design-settings', 'design-tokens.dtcg']) {
  const settings = JSON.parse(read('tokens/' + file + '.json')).smoothCorner;
  assert.equal(settings.law?.$value ?? settings.$extensions['design.continuity'].law, shape.cornerLaw);
  assert.equal(settings.displayDegree.$value, shape.displayDegree);
  assert.equal(settings.displayPiecesPerRamp.$value, 2);
  assert.equal(settings.alphaDeg.$value, shape.entryAngleDeg);
  assert.equal(settings.capsuleAlphaDeg.$value, shape.capsuleAngleDeg);
  assert.equal(settings.segmentsPerRamp.$value, shape.fitSegments);
  assert.equal(settings.segmentsPerCorner.$value, 2 * shape.fitSegments);
}
const runtimeDefaults = JSON.parse(read('tokens/smooth-corners.json')).defaults;
assert.deepEqual(runtimeDefaults.svgOptions, [4, 8, 16]);
assert.equal(runtimeDefaults.svgSegs, shape.fitSegments);
for (const [key, value] of Object.entries(corners.DEFAULT_CORNER_PROFILE)) {
  assert.equal(runtimeDefaults.runtime[key], value, 'Runtime default for ' + key);
}
const unit = corners.getUnit4C1A4C();
assert.ok(Math.abs(unit.aRad * 180 / Math.PI - shape.entryAngleDeg) < 1e-9);
assert.ok(Math.abs(corners.getUnitCapsuleData().aRad * 180 / Math.PI - shape.capsuleAngleDeg) < 1e-9);
assert.equal(shape.segmentsPerCorner, 2 * unit.cubics.length);
assert.equal(shape.topology, [unit.cubics.length + 'C', '1A', unit.cubics.length + 'C'].join('+'));
assert.ok(Math.abs(unit.betaRad * 180 / Math.PI - shape.arcAngleDeg) < 1e-9);
for (const alpha of [undefined, 20]) {
  const implicit = alpha === undefined ? {} : { alpha };
  assert.equal(corners.buildSmoothRectPath(240, 96, implicit),
    corners.buildSmoothRectPath(240, 96, { ...options, d: 32, ...implicit }));
  assert.equal(corners.buildSmoothCapsulePath(160, 48, implicit),
    corners.buildSmoothCapsulePath(160, 48, { ...options, alpha: shape.capsuleAngleDeg, ...implicit }));
}

// Use repository-relative names to catch case mismatches even on case-insensitive filesystems.
const files = new Set();
const ignored = new Set(['node_modules', 'tmp', 'dist', 'coverage', 'playwright-report', 'test-results']);
function collect(dir) {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || ignored.has(entry.name)) continue;
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(name);
    else if (entry.isFile()) files.add(name);
  }
}
collect('');

// Inspect static markup only. Retain external script tags but skip generated HTML inside scripts.
function parseDocument(file) {
  let text = read(file).replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  const anchors = new Set(), links = [];
  if (file.endsWith('.md')) {
    text = text.replace(/^ {0,3}(```|~~~).*?^\s*\1\s*$/gms, '');
    for (const [, heading] of text.matchAll(/^#{1,6}\s+(.+)$/gm)) {
      const base = heading.trim().toLowerCase().replace(/<[^>]+>/g, '')
        .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '').replaceAll(' ', '-');
      let slug = base;
      for (let i = 1; anchors.has(slug); i++) slug = base + '-' + i;
      anchors.add(slug);
    }
    text = text.replace(/`[^`\n]+`/g, '');
    for (const [, link] of text.matchAll(/\]\(\s*<?([^>\s)]+)>?(?:\s+"[^"]*")?\s*\)/g)) links.push(link);
  }
  for (const [, tag, attrs] of text.matchAll(/<([a-z][\w:-]*)\b([^>]*)>/gi)) {
    for (const [, key, , value] of attrs.matchAll(/\s(id|href|src|name)\s*=\s*(["'])(.*?)\2/gi)) {
      const attr = key.toLowerCase();
      if (attr === 'id' || (attr === 'name' && tag.toLowerCase() === 'a')) anchors.add(value);
      if (attr === 'href' || attr === 'src') links.push(value);
    }
  }
  return { text, anchors, links };
}

const docs = new Map();
for (const file of files) {
  if (/\.(md|html)$/i.test(file)) docs.set(file, parseDocument(file));
}
const specimen = docs.get('specimen.html');
const review = JSON.parse(read('rules/interface-checks.json'));
const ids = new Set();
for (const check of review.checks) {
  assert.ok(!ids.has(check.id) && /^[a-z]+[.][a-z]+$/.test(check.id), check.id);
  ids.add(check.id);
  assert.ok(Object.hasOwn(review.levels, check.level), check.id);
  for (const key of ['scope','bad','good','exception','verify'])
    assert.ok(check[key]?.trim(), check.id+' '+key);
  assert.notEqual(check.bad, check.good);
  assert.ok(specimen.anchors.has(check.example), check.example);
}
// These are separate decisions. A centred hit box cannot establish optical alignment.
for (const id of ['curve.handoff', 'curve.inset', 'theme.scope', 'type.alignment', 'type.capsule',
  'toolbar.label', 'toolbar.hit', 'toolbar.optics', 'control.feedback', 'focus.recovery', 'layout.density'])
  assert.ok(ids.has(id), 'Missing interface review check: ' + id);
for (const medium of ['ui', 'ux']) {
  for (const rule of ['interface-review', 'iconography'])
    assert.ok(spec.media[medium].rules.includes(rule), medium + ' must route to ' + rule);
}
const sections = [...specimen.text.matchAll(/<section\b[^>]*\bid="(sec-[^"]+)"/g)].map(m => m[1]);
const toc = [...specimen.text.matchAll(/<a class="toc-link\b[^"]*" href="#(sec-[^"]+)"/g)].map(m => m[1]);
assert.equal(sections.length, 19);
assert.equal(new Set(sections).size, 19, 'Section IDs must be unique');
assert.deepEqual(toc, sections, 'Contents must follow the section order');
assert.deepEqual(sections.slice(0, 5), ['sec-corner', 'sec-export', 'sec-color', 'sec-type', 'sec-space']);
assert.equal(sections[14], 'sec-pdf');
assert.equal(spec.source, 'specimen.html#' + sections[14]);
for (const cls of ['toc-num', 'sec-num']) {
  const numbers = [...specimen.text.matchAll(new RegExp('<span class="' + cls + ' num">([0-9]+)</span>', 'g'))];
  assert.deepEqual(numbers.map(m => m[1]), sections.map((_, i) => String(i + 1).padStart(2, '0')), cls);
}
assert.deepEqual([...specimen.text.matchAll(/data-efmt="([^"]+)"/g)].map(m => m[1]), ['svg', 'react', 'css', 'tailwind']);
assert.ok(docs.get('index.html').links.includes('./specimen.html'));
assert.ok(docs.get('playground.html').links.includes('./specimen.html#sec-corner'));
for (const link of ['./playground.html', './docs/handbook.pdf', './SKILL.md', './standalone/smooth-corner.js']) {
  assert.ok(specimen.links.includes(link), 'Missing specimen entry ' + link);
}

const pages = 'https://acrlw.github.io/continuity-design-system/';
for (const file of ['README.md', 'README.en.md']) {
  const links = docs.get(file).links;
  for (const address of ['specimen.html', 'specimen.html?settings=corners#sec-ui', 'specimen.html#sec-corner']) {
    assert.ok(links.includes(pages + address), 'Missing live specimen link in ' + file + ' → ' + address);
  }
}
const problems = new Set();
function check(source, link) {
  if (!link || /[{}$]/.test(link)) return;
  if (/^(?:file:|[a-z]:[\\/]|~\/)/i.test(link)) {
    problems.add(source + ' contains a machine-local link');
    return;
  }
  // Validate links to our own Pages site against the tracked documents and their anchors.
  if (link.startsWith(pages)) return check('index.html', link.slice(pages.length) || 'index.html');
  // External URLs, host routes and GitHub repository navigation are outside the source tree.
  if (/^(?:[a-z][\w+.-]*:|\/)/i.test(link)) return;
  if (/^(?:\.\.\/)+(?:issues|pulls|releases|actions|discussions|wiki|archive|tree|blob|raw)(?:[/?#]|$)/i.test(link)) return;
  const [address, hash] = link.split('#');
  const file = decodeURIComponent(address.split('?')[0]);
  const target = file ? path.join(path.dirname(source), file) : source;
  if (!files.has(target)) {
    if ([...files].some(name => name.startsWith(target + '/')) || target === '.') return;
    problems.add(source + ' → missing ' + target);
    return;
  }
  if (!hash || !docs.has(target)) return;
  const id = decodeURIComponent(hash).replace(/^user-content-/, '');
  if (target.endsWith('.md') && id === 'readme') return;
  if (!docs.get(target).anchors.has(id)) problems.add(source + ' → missing ' + target + '#' + id);
}
for (const [file, doc] of docs) for (const link of doc.links) check(file, link);
check('spec.json', spec.source);
for (const medium of Object.values(spec.media)) {
  for (const start of medium.start) check('spec.json', start);
  for (const rule of medium.rules) check('spec.json', 'rules/' + rule + '.md');
}
assert.equal(problems.size, 0, [...problems].join('\n'));
console.log('Project checks passed · ' + declared.length + ' exports · ' + sections.length + ' sections · ' + docs.size + ' documents');
