// The display and SVG use the same curvature law and entrance angle.
// degree selects the screen fit. segs counts cubics per SVG transition.
export const DEFAULT_CORNER_PROFILE = Object.freeze({
  law: 'poly-g3',
  alpha: 27,
  degree: 7,
  segs: 4
});
