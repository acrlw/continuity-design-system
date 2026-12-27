// The display and SVG use the same curvature law and entrance angle.
// degree and pieces select the screen fit. segs counts cubics per SVG transition.
export const DEFAULT_CORNER_PROFILE = Object.freeze({
  law: 'poly-g3',
  alpha: 27,
  degree: 7,
  pieces: 2,
  segs: 4
});
