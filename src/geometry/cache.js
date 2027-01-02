// All caches are local to one loaded module. Reading a key moves it to the
// newest position so a slider sweep evicts the least recently used item.
export function createGeometryCache(limit) {
  const values = new Map();
  let hits = 0, misses = 0, evictions = 0;
  return Object.freeze({
    get(key) {
      if (!values.has(key)) {
        misses++;
        return undefined;
      }
      hits++;
      const value = values.get(key);
      values.delete(key);
      values.set(key, value);
      return value;
    },
    set(key, value) {
      if (value === undefined) throw new TypeError('Undefined is reserved for cache misses');
      values.delete(key);
      if (values.size >= limit) {
        values.delete(values.keys().next().value);
        evictions++;
      }
      values.set(key, value);
      return value;
    },
    clear: () => values.clear(),
    info: () => Object.freeze({ size: values.size, limit, hits, misses, evictions })
  });
}

// The integrated target is independent of the number of Bézier segments.
// Unit shapes and fitted arc-length queries have their own, larger budget.
const sources = createGeometryCache(24);
const units = createGeometryCache(512);
const sourceIds = new WeakMap();
let sourceSequence = 0;

export function sourceSamples(law, grid, compute) {
  if (!sourceIds.has(law)) sourceIds.set(law, ++sourceSequence);
  const key = sourceIds.get(law) + ':' + grid;
  const cached = sources.get(key);
  if (cached) return cached;
  const result = compute();
  for (const point of result.ramp ?? result.raw) Object.freeze(point);
  for (const list of [result.ramp, result.raw, result.half]) if (list) Object.freeze(list);
  return sources.set(key, Object.freeze(result));
}

export function getCornerCacheInfo() {
  return Object.freeze({ sources: sources.info(), units: units.info() });
}

export const readUnit = units.get;

// 对外返回缓存引用。只在写入时冻结控制点和弧长样本，调用方之间无需深拷贝。
function freezeCubics(cubics) {
  for (const c of cubics) {
    Object.freeze(c.p0); Object.freeze(c.p1);
    Object.freeze(c.p2); Object.freeze(c.p3);
    Object.freeze(c);
  }
  Object.freeze(cubics);
}
export function cacheUnit(key, value) {
  if (value.cubics) freezeCubics(value.cubics);
  if (value.quadrant) freezeCubics(value.quadrant);
  if (value.pts) {
    for (const point of value.pts) Object.freeze(point);
    Object.freeze(value.pts);
  }
  Object.freeze(value);
  // Large, one-off measurements must not displace hundreds of ordinary UI samples.
  if (!value.pts || value.pts.length <= 4097) units.set(key, value);
}
