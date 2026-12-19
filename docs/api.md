# Continuous Corners API

The geometry functions are ES module exports. They work without a browser and return SVG path data or numbers. The two [DOM adapters](#dom-adapters) require a browser. See the [TypeScript declarations](../src/smooth-corner.d.ts) for every field and return type.

Continuous Corners is the geometry module of Continuity Design System. The examples use paths relative to this document.

```js
import { buildSmoothRectPath, buildSmoothCapsulePath } from '../src/smooth-corner.js';

const card = buildSmoothRectPath(240, 96, { d: 32, alpha: 27 });
const badge = buildSmoothCapsulePath(112, 36, { alpha: 32 });
```

Assign either string to the `d` attribute of an SVG `<path>` or pass it to `new Path2D(path)`. The origin is the top left. Positive x runs right and positive y runs down. Width, height, corner extent and inset use the same units. Each nonempty path is closed.

## Continuous UI

Use [the UI adapter](../src/continuous-ui.js) together with [base.css](../templates/base.css) for a whole screen. Apply the same geometry to cards, panels, chips, tabs, their states, control tracks and focus rings. Keep dots and round thumbs circular. [Section 06](../specimen.html#surface-tabs) is a working tab example with arrow keys, Home and End.

```js
import { bindContinuousUI } from '../src/continuous-ui.js';

const ui = bindContinuousUI(document, { alpha: 27, capsuleAlpha: 27 });
ui.refresh({ alpha: 20 }); // Subsequent changes merge with the current options.
// At teardown call ui.destroy().
```

A classic [offline build](../src/continuous-ui.global.js) exposes `window.ContinuityUI.bindContinuousUI`. Choose one build per page. Rerun `npm run build:ui` after editing either source.

- Pass a document or mounted element. The adapter watches sizes and added or removed controls. The host owns values, ARIA attributes and input events. Refresh after changing layout classes or setting a range value programmatically.
- Automatic selectors include `[role="tablist"]`, `.ds-card`, `.ds-btn`, `[role="tab"]`, `.ds-tab`, `.ds-toolbar`, `.ds-option-list`, `.ds-badge`, `.ds-switch`, `.ds-check` and `.ds-range`. Groups own their direct buttons. Avoid a second binding on a managed surface.
- Mark other elements with `data-continuous="16"` (extent in CSS px), `data-continuous="capsule"` or `data-continuous="off"` (skip subtree). Use a wrapper with `data-continuous-stroke="1"` for text fields. The adapter replaces ordinary borders. Set `--ct-stroke` and `--ct-focus` to customize the colors. Keep outside shadows and floating panels outside the clipped element.
- The [options](../src/continuous-ui.d.ts) include the curve parameters, rectangle extent `d` (default 12), `capsuleAlpha` and `pixelCoverage`. Pass `smoothCapsule: false` to compare ordinary semicircular caps. A switch track or toolbar with a circular end button limits the requested entry angle to 12°. The round thumb keeps 2 px of axial clearance. Diagonal clearance varies. Forced colors and browsers without path clipping use the base styles.

## Rectangles

`buildSmoothRectPath(w, h, options?) → string`

`d` measures the distance from the sharp vertex along either adjacent side to the start of the smooth corner. For a 240 × 96 box, `d: 32` leaves 32 units of straight edge on each short side. At `d: 48` those straight segments disappear. The circular comparison law has its own [radius conversion](#laws-and-fitting).

| Option | Default | Behavior |
| --- | --- | --- |
| `d` | `32`, or `5` for `micro` | Clamped to `[0, min(w,h)/2]`. Zero gives square corners. |
| `law` | `'exp-default'` | Curvature profile or direct construction. |
| `alpha` | `27` | Entry angle in degrees, clamped to 4–45 for rectangles. At 45° the central arc disappears for ramp and single-cubic laws. |
| `segs` | `4` | Positive integer. The default uses four cubics on each side of an arc. |
| `fitMode` | `'arc'` | Retain a circular interval when available. Use `'pure'` to fit that interval with cubics. |
| `optimize` | `true` | Select optimized fits where available. Some constructions use fixed controls regardless of this flag. |
| `n` | omitted | Exponent for `'squircle-4'`. Pass `4` explicitly for the current fit at exponent four. |
| `strict` | `false` | Reject an invalid box, out-of-range extent or applicable angle with `RangeError`. |

Supply finite positive dimensions and finite option values. In default mode a nonpositive dimension returns `''`. Strict mode checks the angle for `circle` as well as the ramp and single-cubic laws. It skips that check for `micro`, `bump` and `squircle-4`. Callers still need to validate law names, fit modes, segment counts and exponents when reading external input.

## Capsules

`buildSmoothCapsulePath(w, h, options?) → string`

`resolveSmoothCapsule(w, h, options?) → ResolvedCapsule`

Both orientations work. The short side sets the cap height, so omit `d`. The other curve options have the same defaults as rectangles. The entry angle spans 0.5–88° for ramp laws and `cubic-g2`, or 0.5–60° for the two G3 variants. The circular, whole-peak and superellipse caps have fixed geometry for a given short side and profile.

```js
import { resolveSmoothCapsule, buildSmoothCapsulePath } from '../src/smooth-corner.js';

const options = { alpha: 45 };
const cap = resolveSmoothCapsule(53, 40, options);
const path = buildSmoothCapsulePath(53, 40, options);
// cap.adjusted is true. The pair needs about 68.56 units at 45°.
// The 53-unit box fits an effective angle of 19°.
```

| Field | Meaning |
| --- | --- |
| `minimumLength` | Required long side for both caps after clamping the requested angle and before fitting to the box. |
| `adjusted` | The angle was clamped or the requested pair did not fit. |
| `aEff` | Effective angle in degrees for angle-driven laws. Zero denotes a circular cap. Use `u.kind` to identify fixed profiles. |
| `Dcap` | Actual length of one cap. The straight span is `max(w,h) - 2 * Dcap`. |
| `R`, `u` | Scale and normalized cap data. A central circular interval has radius `R`. |

The resolver reduces the angle in half-degree steps when necessary. If even 0.5° cannot fit, it falls back to semicircles. With `strict: true`, an out-of-range applicable angle or insufficient space throws `RangeError`. The resolver always requires finite positive dimensions. The path builder returns `''` for nonpositive dimensions in default mode.

## Insets

Use `getSmoothInsetLimit(w, h, options?)` on the **outer box** first. It returns a distance based on the tightest curvature of the fitted outline. Set `capsule: true` for a capsule. Nonpositive dimensions yield zero. The rectangle branch clamps the extent independently of `strict`.

Keep `T` nonnegative and comfortably below the limit. When the inset reaches the local radius of curvature, the parallel curve can develop a cusp. The implementation allows a numerical safety margin near that boundary. A nonempty path alone does not certify uniform spacing.

| Function | Dimensions supplied | Other arguments |
| --- | --- | --- |
| `buildExactOffsetRectPath` | **Outer** width and height | `T, outerD, lawKey?, alpha?, segs?, fitMode?, optimize?, n?` |
| `buildExactOffsetCapsulePath` | **Inner** width and height | `T, outerH?, options?`. The fourth argument is retained for compatibility and ignored. |
| `buildClosedFormOffsetRectPath` | **Outer** width and height | `T, outerD, options?`. Single-cubic approximation for `cubic-g3` and `cubic-g3-k5` in arc mode. |

All three return paths in **inner coordinates**. Translate the inner path by `(T, T)` when drawing it in the outer viewport. A separate inner viewport already placed at that offset needs no extra translation.

```js
import {
  buildExactOffsetRectPath, buildExactOffsetCapsulePath, getSmoothInsetLimit,
} from '../src/smooth-corner.js';

const T = 3;
const rect = { d: 32, law: 'exp-soft', alpha: 30 };
const pill = { law: 'exp-default', alpha: 30 };
const limit = Math.min(
  getSmoothInsetLimit(240, 96, rect),
  getSmoothInsetLimit(140, 48, { ...pill, capsule: true }),
);
if (T >= limit * 0.999) throw new RangeError('Choose a smaller inset');

const cardInner = buildExactOffsetRectPath(240, 96, T, rect.d, rect.law, rect.alpha);
const pillInner = buildExactOffsetCapsulePath(140 - 2*T, 48 - 2*T, T, undefined, pill);
// Both paths start in a local box inset three units on every side.
```

The two `buildExactOffset…` functions trace the inward normals of the fitted outer cubics and fit the result adaptively. Circular intervals retain their centers. The cubic approximation tests interior distances against 0.0015 drawing units and has a subdivision limit. This is a numerical fit. Both functions return `''` for an empty inner box. At unsafe offsets the rectangle can fall back to a similar corner with reduced extent, and the capsule can be rebuilt at the inner size.

`buildClosedFormOffsetRectPath` defaults to `{ law: 'cubic-g3', alpha: 27, fitMode: 'arc' }`. It preserves the circle center and solves one new cubic per side. It returns `null` for unsupported laws, pure mode, an empty inner box or an infeasible construction. This shortcut can vary in thickness along the shoulder.

`getLawKFactor(lawKey?, alphaDeg?, n?) → number` gives the diagonal correction used for similar corners. For example, `max(0, outerD - T * factor)` estimates an inner extent when matching the diagonal is sufficient.

## Laws and fitting

`SMOOTH_LAWS` maps each `SmoothLaw` key to its display label, construction kind and function `F`. Only the ramp and whole-peak entries use `F` as a source curvature profile over normalized arc length. To inspect actual fitted curvature, use [sampling](#curvature-sampling).

| Keys | Construction |
| --- | --- |
| `exp-default`, `exp-soft`, `exp-steep` | Exponential ramps with parameters √3/2, 0.45 and 2 respectively. |
| `poly-g2`, `poly-g3`, `poly-g4`, `poly-g5` | Linear, cubic, quintic and seventh-degree curvature ramps. |
| `cubic-g2`, `cubic-g3`, `cubic-g3-k5` | In arc mode each shoulder uses one cubic regardless of `segs`. The G3 variants use a solved shift or a requested shift of 0.2. |
| `bump` | A symmetric curvature peak across the quadrant. No circular plateau. |
| `squircle-4` | Equal-axis Lamé superellipse with adjustable exponent `n`. |
| `circle` | A rectangle fillet matched to the diagonal of `exp-default` at the same `alpha`. At 27° its radius is about `0.70634 * d`. Capsule ends are semicircles. |
| `micro` | Rectangle fillet of radius `d`, default 5. Capsule ends are semicircles. |

For a rectangle with ramp shoulders, `segs: 4` and `fitMode: 'arc'` gives four cubics, one arc and four mirrored cubics per 90° turn. In pure mode the usual count per corner is `2 * max(1, round(segs / 2))`. The same half-count rule applies to `bump` in pure mode. For an angle-driven capsule in pure mode, each 90° quadrant uses at least two cubics and normally uses `segs`. Circular profiles keep their arc commands in either mode.

Use `{ law: 'squircle-4', n: 4, fitMode: 'pure', segs: 4 }` for a four-cubic superellipse quadrant. Omitting `n` preserves the older exponent-four fit for longer segment counts. In rectangle arc mode the longer counts are **per half**. The dedicated 2C and 3C requests count the entire quadrant in either mode. For explicit exponents the following safeguards apply.

| Finite exponent | Result |
| --- | --- |
| `n < 2.005` | Circular arcs, with rectangle radius `d`. |
| `2.005 ≤ n < 2.05` | At least four cubics. A three-segment rectangle request in arc mode uses six. |
| `2.05 ≤ n < 2.206` | A two-segment request uses three cubics. |
| `2.206 ≤ n ≤ 8` | The two- and three-cubic constructions are both available. |
| `n > 8` | Clamped to 8. |

Nonfinite numeric exponents fall back to 4. A finite exponent between slider ticks is preserved within these bounds. The `optimize` flag affects selected ramp and whole-peak fits. Superellipses use their own fitting routines. The precomputed default exponential shoulder at 27° can also be shared by both settings.

## Curvature sampling

`getFittedCornerSamples(lawKey?, alpha?, samples?, segs?, fitMode?, optimize?, n?)` samples a single **rectangle** corner, including both endpoints. The default is 80 intervals and 81 points. Use a positive integer for `samples`. The count changes the sampling density independently of the number of fitted cubics.

```js
import { getFittedCornerSamples } from '../src/smooth-corner.js';

const w = 240, D = 32;
const fit = getFittedCornerSamples('exp-default', 27, 80, 4, 'arc', true);
const points = fit.pts.map(({ dx, dy, th, k }, i) => ({
  x: w - D * dx, y: D * dy,
  distance: D * fit.length * i / (fit.pts.length - 1),
  angle: th, curvature: k / D,
}));
```

Use the effective positive extent `D` after clamping. Here `dx` measures leftward from the sharp top-right vertex and `dy` measures downward. `th` is the clockwise tangent angle in radians. The inward unit normal is `(-sin(th), cos(th))`. Plot the comb outward by subtracting a scaled multiple of this normal from the point.

The fit contains normalized arc length `length`, peak curvature `maxKPerD` and `RPerD`. Multiply length and radius by `D` and divide curvature by `D`. `RPerD` uses the model radius when available and otherwise the reciprocal peak curvature. Use `D / maxKPerD` for the minimum fitted radius. Sampling interpolates a numerical arc-length table for the cubics and evaluates the arc analytically. A sparse sample may miss the peak.

## Unit geometry and single cubics

Treat the unit data, sample arrays and law table as read-only. The module reuses cached values across calls.

- `getUnit4C1A4C(lawKey?, alphaDeg?, segsPerRamp?, fitMode?, optimize?, n?)` returns the entry-side controls `cubics` in `{dx,dy}` coordinates, the normalized radius `R`, clamped angle `aRad`, arc sweep `betaRad` and `maxKPerD`. `getUnitCorner4C1A4C` is an alias. For the three-cubic superellipse, `quadrant` preserves the full unsplit middle cubic. The half view splits it at the diagonal.
- `getUnitCapsuleData` takes the same arguments. Its control points use `{x,y}` from the beginning of the upper shoulder. Multiply by `R = min(w,h) / (2 * denom)` to obtain lengths. `spanPerR * R` gives one cap's extent. `betaFull` is the full cap arc sweep in radians. This low-level function treats an angle below 0.5° as circular. Use `resolveSmoothCapsule` for the size-dependent result.
- `solveCriticalG3K(s, fOverR = 1 + s)` solves for a center shift. The input `s` is the entry angle divided by 45°. The solver clamps its angle parameter to 0.001–1.5.
- `buildSingleCubicG3(alphaRad, shiftK = null)` accepts **radians** and clamps to the equivalent of 0.5–60°. A null shift selects the critical value. Explicit shifts are bounded by the construction. `P0` through `P3` use leftward offsets from the vertex. `raw` contains 161 samples with x increasing along the incoming edge. The returned `k` is the shift parameter, while `raw[i].k` is curvature. `raw[i].slope` encodes the sign of its derivative.

## DOM adapters

### One element

`applyAnalyticSmoothMask(el, options?) → void` applies a clip or mask at the current layout size. Call it after mounting. An absent element or missing CSS `clip-path: path(...)` support causes an early return. Provide a CSS fallback for those browsers.

```js
import { applyAnalyticSmoothMask } from '../src/smooth-corner.js';

const panel = document.querySelector('.panel');
if (panel) {
  const paint = () => applyAnalyticSmoothMask(panel, {
    d: 18, strokeWidth: 1, stroke: '#456', pixelCoverage: false,
  });
  paint();
  const observer = new ResizeObserver(paint);
  observer.observe(panel);
  // Call observer.disconnect() when removing this panel.
}
```

| Mask option | Default | Behavior |
| --- | --- | --- |
| `d` | `12` or `5` for `micro` | Rectangle extent for this element. |
| `capsule` | `false` | Derive the cap from the short side. |
| `strokeWidth`, `stroke` | `0`, `'currentColor'` | Inside width in CSS pixels and stroke color. |
| `inset` | `0` | Derive this shape from a parent larger by twice the inset on each axis. The rectangle parent uses `d + inset`. |
| `grouped` | `false` | Preserve fractional box dimensions at fractional device pixel ratios. |
| `pixelCoverage` | `true` | Use a coverage mask where available, with a flattened vector fallback. False uses the original path directly. |

The adapter adds `sc-active`, resets the native radius and border width, and manages inline clipping and mask styles. A visible stroke can add a child marked `data-smooth-outline` and change static positioning to relative. Use an element that can contain children. Keep shadows or focus effects that must extend beyond the clip on a wrapper. Disconnecting a resize observer only stops updates.

### Groups

`bindSmoothGroup(group, init?) → SmoothGroup` expects a mounted `.ds-toolbar` for a horizontal capsule or `.ds-option-list` for a vertical stack of rectangles. Other selectors throw `TypeError`. Use direct `<button>` children and uniform padding. The adapter reads top padding as the inset for all sides.

```js
import { bindSmoothGroup } from '../src/smooth-corner.js';

const toolbar = document.querySelector('.ds-toolbar');
if (toolbar) {
  const group = bindSmoothGroup(toolbar, { strokeWidth: 1, alpha: 30 });
  group.refresh({ alpha: 24 });
  const first = toolbar.querySelector(':scope > button');
  if (first) {
    const highlight = group.outline(first, first.offsetWidth, first.offsetHeight);
    // Use highlight as the local SVG path for a moving selection.
  }
  // Call group.destroy() on unmount.
}
```

- Groups accept the shared curve options plus `d`, `strokeWidth`, `stroke` and `pixelCoverage`. The frame stroke defaults to `var(--border-hairline,currentColor)` with zero width. Option lists derive `d` from padding and the profile, then constrain it to the visible items. Toolbars use the available end widths.
- `refresh(changes?)` merges changes and remeasures. The binding watches size, direct child changes and device pixel ratio. Refresh manually after layout changes the observers miss.
- `outline(button, w, h)` uses the toolbar's shared cap profile. It returns `''` for an inactive binding, a non-child, or a group without a measured toolbar profile.
- `destroy()` removes observers, listeners and generated outlines and restores managed styles. Rebinding the same group destroys the previous binding.

The application owns keyboard behavior, selection, focus visibility and accessible names. For supported focused buttons the adapter provides `data-sc-focus` and `--sc-focus-edge`. You can use them to style an inner focus ring while keeping a fallback for other cases.

```css
:is(.ds-toolbar, .ds-option-list) > button {
  position: relative;
}
:is(.ds-toolbar, .ds-option-list) > button:focus-visible:not([data-sc-focus]) {
  box-shadow: inset 0 0 0 2px currentColor;
}
:is(.ds-toolbar, .ds-option-list) > button[data-sc-focus]:focus-visible::after {
  content: "";
  position: absolute;
  inset: 0;
  background: currentColor;
  clip-path: var(--sc-focus-edge);
  pointer-events: none;
}
```
