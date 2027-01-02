// Keep the public examples tied to their explicit law and drawing units.
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_CORNER_PROFILE, getFittedCornerSamples } from '../src/smooth-corner.js';

const setback = 54;
const defaults = getFittedCornerSamples();
const exponential = getFittedCornerSamples('exp-default', 27, 80, 4, 'arc', true);
const radius = (sample, digits) => (setback * sample.RPerD).toFixed(digits);
const check = process.argv.includes('--check');

function sync(name, replacements) {
  const path = new URL('../' + name, import.meta.url);
  const original = readFileSync(path, 'utf8');
  let result = original;
  for (const [pattern, value] of replacements) {
    if (!pattern.test(result)) throw new Error('Check the example in ' + name + ' for ' + pattern);
    result = result.replace(pattern, (_, prefix) => prefix + value);
  }
  if (result === original) return;
  if (check) throw new Error(name + ' does not match the geometry. Run npm run examples:sync');
  writeFileSync(path, result);
}

if (DEFAULT_CORNER_PROFILE.law !== 'poly-g3' || DEFAULT_CORNER_PROFILE.alpha !== 27)
  throw new Error('Update the default law and angle in the examples before recalculating them.');
sync('README.md', [[/(起弯距离为 54 px，圆弧半径约为 )[\d.]+/, radius(defaults,2)]]);
sync('README.en.md', [[/(setback is 54 px and the circular arc has a radius of about )[\d.]+/, radius(defaults,2)]]);
sync('docs/api.md', [
  [/(A circular arc of radius approximately )[\d.]+/, radius(defaults,5)],
  [/^(\| Corner arc length \|[^|]+\| )[\d.]+/m, (setback * exponential.length).toFixed(5)],
  [/^(\| Model radius[^|]+\|[^|]+\| )[\d.]+/m, radius(exponential,5)],
  [/^(\| Estimated peak curvature \|[^|]+\| )[\d.]+/m, (exponential.maxKPerD / setback).toFixed(5)],
]);
