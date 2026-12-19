// node scripts/measure-join.mjs [angle in degrees] [setback in px]
import { inspectJoin } from './lib/join-study.mjs';

const [angle = '20', setback = '54'] = process.argv.slice(2);
const alpha = Number(angle), d = Number(setback);
if (!(alpha >= 4 && alpha <= 45 && d > 0 && Number.isFinite(d))) {
  throw new RangeError('Use 4 ≤ angle ≤ 45 and a positive, finite setback.');
}
const rows = [false, true].map(optimize => {
  const { series, ...summary } = inspectJoin({ alpha, d, optimize });
  return summary;
});
console.log(JSON.stringify(rows, null, 2));
