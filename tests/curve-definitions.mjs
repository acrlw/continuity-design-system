// Fixtures live outside src so a test can never add an option to the published menu.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { compileCurves } from '../scripts/lib/curve-definitions.mjs';

const dir = mkdtempSync(join(tmpdir(), 'curves-'));
const save = (name, source) => writeFileSync(join(dir, name), source);
const power = `export default {
  id: 'power-law', kind: 'ramp', label: '幂次缓和',
  parameters: { exponent: { label: '指数', min: 1, max: 4, step: 0.1, default: 2 } },
  F(u, { exponent }) { return u ** exponent; }
};`;
const peak = `export default {
  id: 'cosine-peak', kind: 'whole', label: '余弦单峰',
  F: t => { const angle = 2 * Math.PI * t; return (1 - Math.cos(angle)) / 2; }
};`;

try {
  assert.equal(compileCurves(join(dir, 'missing')), '[]');
  save('helper.js', 'throw Error("Helpers must never run during compilation");');
  assert.equal(compileCurves(dir), '[]');

  mkdirSync(join(dir, 'peaks'));
  save('a.js', power);
  save('peaks/b.mjs', peak);
  const declared = [];
  const generated = compileCurves(dir, curve => declared.push(curve));
  assert.deepEqual(declared.map(c => c.id), ['cosine-peak', 'power-law']);
  assert.equal(declared[1].parameters.exponent.default, 2);
  const [a, b] = new Script(generated).runInNewContext();
  assert.equal(a.F(0.5), 1);
  assert.equal(b.F(0.5, { exponent: 3 }), 0.125);
  save('a.js', '// Comments must not appear in the bundle.\n' + power);
  assert.equal(compileCurves(dir), generated);
  save('a.js', power.replace('{ exponent }', 'params').replace('** exponent', '** params.exponent'));
  assert.equal(new Script(compileCurves(dir)).runInNewContext()[1].F(0.5, { exponent: 4 }), 0.0625);

  const marker = join(dir, 'side-effect');
  const write = 'require("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "no")';
  for (const source of [
    peak, power.replace('power-law', 'Not an ID'), power.replace('default: 2', 'default: 1.05'),
    power.replace('step: 0.1', 'step: 0.7'), power.replace('min: 1', 'min: -1'),
    power.replace('max: 4', 'max: 1e999'), power.replace('ramp', 'whole'),
    power.replace('幂次缓和', '</script>'), power.replace('kind:', "id: 'other', kind:"),
    'export default function curve() {}', 'export { curve as default } from "./helper.js";',
    write + ';' + power,
    ...['u ** exponent + u * (1 - u) * 10', 'u ** ((exponent - 3) ** 2)', 'u / (exponent - 4)', 'u ** exponent + 1',
      'Math.random()', 'globalThis', 'Math.constructor("return this")()', 'u = 2', write]
      .map(expr => power.replace('u ** exponent', expr))
  ]) {
    save('a.js', source);
    assert.throws(() => compileCurves(dir), /a\.js|b\.mjs/);
  }
  assert.ok(!existsSync(marker));
  console.log('Curve definitions passed discovery, generation and validation checks');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
