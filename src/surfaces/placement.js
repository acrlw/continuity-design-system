// Snap a stationary placement once, before drawing. The containing block can
// itself start between pixels. Keep every offset inside the frame unchanged.
export function alignCornerOrigin(x, y, {
  dpr = globalThis.devicePixelRatio || 1, originX = 0, originY = 0
} = {}) {
  if (!(dpr > 0) || ![dpr, x, y, originX, originY].every(Number.isFinite)) {
    throw new RangeError('Expected finite placement coordinates and a positive device pixel ratio');
  }
  return {
    x: Math.round((originX + x) * dpr) / dpr - originX,
    y: Math.round((originY + y) * dpr) / dpr - originY
  };
}
