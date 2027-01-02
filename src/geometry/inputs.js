import { resolveSmoothLaw } from './laws.js';

// Validate before cache lookup or allocation. Keep the API's finite angle and
// setback clamping separate from the stricter replay rules for saved designs.
export const MAX_CORNER_SEGS = 1024;
export const MAX_CORNER_SAMPLES = 262144;

export function finiteCornerValue(value, field) {
  if (!Number.isFinite(value)) throw new RangeError(field + ' 必须是有限数。');
}

export function checkCornerCount(value, max, field) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new RangeError(field + ' 需要 1 到 ' + max + ' 之间的整数。');
}

export function checkCornerFit(segs, fitMode, prefix = '') {
  checkCornerCount(segs, MAX_CORNER_SEGS, prefix ? prefix + 'fitSegments' : 'segs');
  if (fitMode !== 'arc' && fitMode !== 'pure')
    throw new RangeError(prefix + 'fitMode 只能是 arc 或 pure。');
}

export function checkedCornerLaw(key, alpha, n, segs, fitMode, optimize) {
  finiteCornerValue(alpha, 'alpha');
  if (n != null) finiteCornerValue(n, 'n');
  checkCornerFit(segs, fitMode);
  if (typeof optimize !== 'boolean') throw new TypeError('optimize 需要布尔值。');
  const law = typeof key === 'string' && resolveSmoothLaw(key);
  if (!law) throw new RangeError('Unknown curvature law. 请使用内置曲线或已注册的曲线标识。');
  return law;
}

export function checkCornerBox(w, h) {
  finiteCornerValue(w, 'width');
  finiteCornerValue(h, 'height');
}
