// Public entry. Import this module in a project, or copy standalone/smooth-corner.js.
export { DEFAULT_CORNER_PROFILE } from './geometry/defaults.js';
export { SMOOTH_LAWS } from './geometry/laws.js';
export { getCornerCacheInfo } from './geometry/cache.js';
export { getCapsuleAngleLimit } from './geometry/capsule-angle.js';
export { HIGH_ORDER_FITS, resolveHighOrderCorner, resolveHighOrderCapsule } from './geometry/high-order.js';
export { solveCriticalG3K, buildSingleCubicG3 } from './geometry/single-cubic.js';
export { getUnit4C1A4C, getUnitCapsuleData, getFittedCornerSamples, getLawKFactor, getUnitCorner4C1A4C } from './geometry/unit.js';
export { resolveSmoothCapsule, buildSmoothCapsulePath, buildSmoothRectPath } from './geometry/path.js';
export { buildClosedFormOffsetRectPath, getSmoothInsetLimit, buildExactOffsetCapsulePath, buildExactOffsetRectPath } from './geometry/offset.js';
export { alignCornerOrigin } from './surfaces/placement.js';
export { applyAnalyticSmoothMask } from './surfaces/mask.js';
export { bindSmoothGroup } from './surfaces/group.js';
