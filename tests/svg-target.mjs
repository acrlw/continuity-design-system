// Measure the serialized SVG against the defining curvature law, with no
// fitted reference curve. The other ramps are rotations and reflections.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSmoothRectPath, buildSmoothCapsulePath } from '../src/geometry/path.js';
import { smoothCubicPoint } from '../src/geometry/bezier.js';

const shape = JSON.parse(readFileSync(new URL('../spec.json', import.meta.url))).defaults.shape;
const d = parseFloat(shape.cardExtent);
const alpha = 27 * Math.PI / 180;

// R κ = 3 u² − 2 u³, u = s / (2 α R). Integrating once gives the exact
// tangent direction. Continue on the circle if the fit runs slightly long.
const turn = u => u > 1 ? alpha * (2 * u - 1) : alpha * u ** 3 * (2 - u);
const curvature = u => u >= 1 ? 1 : u * u * (3 - 2 * u);
function advance(p, ds, length) {
  const a = turn(p.s / length), b = turn((p.s + ds / 2) / length), c = turn((p.s + ds) / length);
  p.x += ds / 6 * (Math.cos(a) + 4 * Math.cos(b) + Math.cos(c));
  p.y += ds / 6 * (Math.sin(a) + 4 * Math.sin(b) + Math.sin(c));
  p.s += ds;
}

// Size the analytic reference independently of the radius written to SVG.
const end = {x: 0, y: 0, s: 0};
for (let i = 0; i < 4096; i++) advance(end, 2 * alpha / 4096, 2 * alpha);
const cx = end.x - Math.sin(alpha), cy = end.y + Math.cos(alpha);

function measure(path, radius, span, segs) {
  const [ramp, arc] = path.split(' A ');
  assert.ok(Math.abs(parseFloat(arc) - radius) < 1e-8);
  const [start, ...commands] = ramp.split(' C ');
  assert.equal(commands.length, segs);
  const point = pair => {
    const [x, y] = pair.split(',').map(Number);
    return {x, y};
  };
  let p0 = point(start.split(' ').at(-1));
  const target = {x: 240 - span, y: 0, s: 0}, length = 2 * alpha * radius;
  let maxPosition = 0, maxK = 0;
  for (const command of commands) {
    const [p1, p2, p3] = command.split(' ').map(point);
    const at = t => smoothCubicPoint({p0, p1, p2, p3}, t);
    let prev = at(0);
    const steps = 1024;
    for (let i = 0; i <= steps; i++) {
      const p = at(i / steps);
      if (i) {
        const mid = at((i - .5) / steps);
        advance(target, (prev.speed + 4 * mid.speed + p.speed) / (6 * steps), length);
      }
      maxPosition = Math.max(maxPosition, Math.hypot(p.x - target.x, p.y - target.y));
      maxK = Math.max(maxK, Math.abs(radius * p.k - curvature(target.s / length)));
      prev = p;
    }
    p0 = p3;
  }
  assert.ok(Math.abs(target.s - length) < .001);
  return {maxPosition, maxK};
}

for (const capsule of [false, true]) {
  const build = capsule ? buildSmoothCapsulePath : buildSmoothRectPath;
  const height = capsule ? 64 : 140;
  const radius = capsule ? height / (2 * cy) : d / (cx + cy);
  // The cap ends at the rightmost point of the circle. A corner ends after a reflected ramp.
  const span = capsule ? radius * (cx + 1) : d;
  for (const segs of [4, 8, 16]) {
    const opts = {law: 'poly-g3', alpha: 27, d, segs};
    const path = build(240, height, opts);
    assert.equal(path, build(240, height, {d, segs}));
    assert.equal((path.match(/ A /g) || []).length, capsule ? 2 : 4);
    const {maxPosition, maxK} = measure(path, radius, span, segs);
    console.log(`${capsule ? 'Capsule' : 'Card'} ${segs}C vs integral, max ΔP ${maxPosition.toPrecision(6)} px, max R|Δκ| ${(100 * maxK).toPrecision(6)}%`);
    const [positionLimit, curvatureLimit] = {4: [2e-4, .0013], 8: [8e-6, .0003], 16: [2e-6, .00015]}[segs];
    assert.ok(maxPosition < positionLimit && maxK < curvatureLimit);
  }
}
