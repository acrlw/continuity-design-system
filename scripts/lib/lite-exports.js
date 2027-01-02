// Public boundary of standalone/lite.js. Internal calls can still use a circle
// for the degenerate capsule and for smoothCapsule:false.
function liteLaw(law = 'poly-g3') {
  if (law !== 'poly-g3') throw new RangeError(
    'The lite entry supports only poly-g3. Use continuity-design-system or continuity-design-system/ui for other curves.');
}
function liteOptions(options) {
  liteLaw(options?.law);
  if (options?.params !== undefined || options?.n !== undefined)
    throw new RangeError('Curve parameters require the full continuity-design-system entry.');
  return options;
}
function liteRect(w,h,options) {
  return buildSmoothRectPath(w,h,liteOptions(options));
}
function liteCapsule(w,h,options) {
  return buildSmoothCapsulePath(w,h,liteOptions(options));
}
function liteInset(w,h,options) {
  return getSmoothInsetLimit(w,h,liteOptions(options));
}
function liteOffsetRect(w,h,t,d,law,alpha,segs,fitMode,optimize,n,params) {
  liteOptions({law,n,params});
  return buildExactOffsetRectPath(w,h,t,d,law,alpha,segs,fitMode,optimize);
}
function liteOffsetCapsule(w,h,t,outerH,options) {
  return buildExactOffsetCapsulePath(w,h,t,outerH,liteOptions(options));
}
function liteBinding(root,init) {
  const binding=bindContinuousUI(root,liteOptions(init));
  return { ...binding, refresh(changes) { binding.refresh(liteOptions(changes)); } };
}
export {
  DEFAULT_CORNER_PROFILE, alignCornerOrigin,
  liteRect as buildSmoothRectPath,
  liteCapsule as buildSmoothCapsulePath,
  liteInset as getSmoothInsetLimit,
  liteOffsetRect as buildExactOffsetRectPath,
  liteOffsetCapsule as buildExactOffsetCapsulePath,
  liteBinding as bindContinuousUI
};
