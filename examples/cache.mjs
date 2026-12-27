// Run with node examples/cache.mjs. Reading the counters does not warm either cache.
import { buildSmoothRectPath, getCornerCacheInfo } from '../src/smooth-corner.js';

const cases = [[4, 120], [8, 120], [16, 120], [4, 360]];
const rows = cases.map(([segs, width]) => {
  buildSmoothRectPath(width, 64, { d: 24, alpha: 27, segs });
  const { sources, units } = getCornerCacheInfo();
  return {
    segments: segs,
    width,
    integrations: sources.misses,
    reusedSources: sources.hits,
    builtShapes: units.misses,
    reusedShapes: units.hits
  };
});
console.table(rows);
