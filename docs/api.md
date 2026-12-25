# Continuous Corners API

[Rectangles](#rectangles) · [Capsules](#capsules) · [Laws and fitting](#laws-and-fitting) · [Custom profiles](#custom-profiles) · [Insets](#insets) · [Curvature sampling](#curvature-sampling) · [Unit geometry](#unit-geometry-and-single-cubics) · [Continuous UI](#continuous-ui) · [DOM adapters](#dom-adapters)

The [geometry module](../src/smooth-corner.js) constructs a corner in normalized coordinates and scales it to the requested box. The path builders return closed SVG path data. Use the same string for the `d` attribute of an SVG `<path>` or the argument to `new Path2D(path)`. The geometry functions run in Node.js and in a browser.

Examples resolve imports from the `docs/` directory. The [type declarations](../src/smooth-corner.d.ts) specify the options, control points and return types. Coordinates start at the top left, with x increasing to the right and y increasing downward. All distances in a call use the same units. Public angle options use degrees. Fields ending in `Rad` and sample angles `th` use radians.

## Rectangles

`buildSmoothRectPath(w, h, options?) → string`

```js
import { buildSmoothRectPath } from '../src/smooth-corner.js';

const outline = buildSmoothRectPath(316, 198, {
  d: 54, law: 'exp-default', alpha: 27, fitMode: 'arc', segs: 4,
});
```

The top edge starts turning 54 units before the top-right vertex, at `(262, 0)`. Each shoulder turns through 27°. A circular arc of radius approximately 36.37246 supplies the remaining 36°. The path contains 32 cubic Bézier commands and four circular arcs across the four corners.

| Option | Default | Meaning |
| --- | --- | --- |
| `d` | `32`, or `5` for `micro` | Setback along each edge from the sharp vertex. Clamped to `[0, min(w, h) / 2]`. Zero gives square corners. The `circle` law applies a [radius conversion](#laws-and-fitting). |
| `law` | `'exp-default'` | Curvature profile or geometric construction. |
| `alpha` | `27` | Turn of one shoulder, from 4° to 45°. For a ramp or single-cubic construction, the central arc spans `90° − 2α`. |
| `fitMode` | `'arc'` | Preserve the central arc where applicable. `'pure'` approximates the full turn with cubics. Circular profiles retain arcs. |
| `segs` | `4` | Positive integer. The [counting convention](#segment-counts) depends on shape, law and representation. |
| `optimize` | `true` | Use calibrated fits where available. |
| `n` | omitted | Lamé exponent for `'squircle-4'`. Specify `n: 4` for the current exponent-four fit. |
| `strict` | `false` | Throw `RangeError` for an invalid box, setback or applicable angle. |

Use finite, positive dimensions. In default mode, nonpositive dimensions produce `''` and the builder clamps the setback and angle. Strict mode checks `alpha` for the ramp, single-cubic and `circle` laws. It skips that check for `micro`, `bump` and `squircle-4`. Validate law names, fit modes, counts and exponents separately when accepting external input.

## Capsules

`buildSmoothCapsulePath(w, h, options?) → string`

`resolveSmoothCapsule(w, h, options?) → ResolvedCapsule`

The short side sets the cap height for either orientation. Omit `d`. Other options use the rectangle defaults. A ramp or `cubic-g2` accepts 0.5°–88°. The two shifted-center constructions accept 0.5°–60°. The `bump`, superellipse and circular caps are independent of the requested angle.

```js
import { resolveSmoothCapsule, buildSmoothCapsulePath } from '../src/smooth-corner.js';

const options = { alpha: 45 };
const cap = resolveSmoothCapsule(53, 40, options);
const outline = buildSmoothCapsulePath(53, 40, options);
console.log(cap.minimumLength.toFixed(2), cap.adjusted, cap.aEff);
// 68.56 true 19
```

At the requested 45°, the two caps need 68.56 units of width. The resolver searches for the largest angle that fits 53 units, in half-degree increments. At 19° each cap occupies 26.43943 units, leaving a straight span of about 0.12114. If 0.5° still exceeds the available length, the resolver uses semicircular caps.

| Field | Meaning |
| --- | --- |
| `minimumLength` | Long side required by the pair after angle clamping, before any adjustment for the box. |
| `adjusted` | The resolver clamped an applicable angle or changed the caps to fit. |
| `aEff` | Effective angle for angle-driven caps. A circular cap reports zero. For fixed profiles, inspect `u.kind`. |
| `Dcap` | Actual extent of one cap along the long axis. The straight span is `max(w, h) − 2 × Dcap`. |
| `R`, `u` | Scale and normalized cap geometry. When the cap has a circular interval, its radius is `R`. |

The resolver always requires finite, positive dimensions. The path builder returns `''` for nonpositive dimensions in default mode. With `strict: true`, an invalid box, out-of-range applicable angle or insufficient cap length raises `RangeError`.

## Laws and fitting

`SMOOTH_LAWS` maps each `SmoothLaw` key to a display label, a construction kind and a function `F`. Only `ramp` and `whole` entries define curvature through `F`. The other entries construct geometry directly.

| Law | Construction |
| --- | --- |
| `exp-default`, `exp-soft`, `exp-steep` | Exponential curvature ramps with shape parameters √3/2, 0.45 and 2, respectively. |
| `poly-g2`, `poly-g3`, `poly-g4`, `poly-g5` | Linear, cubic, quintic and seventh-degree curvature ramps. The linear ramp is a clothoid. |
| `bump` | A symmetric curvature peak centered on the diagonal. No circular interval. |
| `cubic-g2` | Single cubic shoulder with a fixed circle center. Curvature can peak above the circular value before the join. |
| `cubic-g3` | Solve a center shift so that the curvature derivative also vanishes at the arc join. |
| `cubic-g3-k5` | Request a center shift coefficient of 1/5, subject to the construction's feasibility bound. |
| `squircle-4` | Equal-axis Lamé superellipse with adjustable exponent `n`. |
| `circle` | Match the diagonal position of `exp-default` at the same `alpha`. At 27° the rectangle fillet radius is about `0.706336 × d`. Capsules use semicircular ends. |
| `micro` | Circular fillet of radius `d` on a rectangle. Capsules use semicircular ends. |

For the ramps, `u` is arc length divided by the shoulder length. The target curvature is `κ(u) = F(u) / R`, where `R` is the radius of the adjoining circle. For an exponential ramp, all derivatives of the target curvature vanish at both ends of the shoulder. The cubic fit targets G² joins, matching position, tangent direction and curvature. A continuous curvature value alone permits a local overshoot or a change of slope in a curvature plot.

`optimize` selects calibrated fits for supported ramp and whole-peak counts and for selected all-cubic representations. The default exponential shoulder at 27° can reuse the same control points in both settings. Run `node scripts/measure-join.mjs 20 54` from the repository root to compare the first join at 20° and a setback of 54 px. Superellipses have a separate fitting procedure.

### Segment counts

`C` denotes one cubic Bézier segment and `A` one SVG arc. The following counts use `segs: 4` and `alpha: 27`. A rectangle corner turns 90°. A capsule end turns 180°.

| Construction | Rectangle, `arc` | Rectangle, `pure` | One cap, `arc` | One cap, `pure` |
| --- | --- | --- | --- | --- |
| Exponential or polynomial ramp | 4C + 1A + 4C | 4C | 4C + 1A + 4C | 8C |
| Single cubic shoulder | 1C + 1A + 1C | 4C | 1C + 1A + 1C | 8C |
| `bump` or superellipse with `n: 4` | 8C | 4C | 8C | 8C |

In `arc` mode, `segs` counts cubics per ramp. A single-cubic construction fixes that count at one. When the rectangle angle reaches 45°, the central arc disappears. In `pure` mode a rectangle normally assigns `max(1, round(segs / 2))` cubics to each half-corner. A capsule normally assigns `max(2, segs)` cubics to each quadrant. Cubic approximations to a circle allow small curvature variations. Choose `arc` when constant curvature over a nonzero interval is required.

### Superellipse limits

Use `{ law: 'squircle-4', n: 4, fitMode: 'pure', segs: 4 }` for four cubics per quadrant. Omitting `n` retains the legacy exponent-four fit for longer counts. For rectangles, counts of four and above refer to a half-corner in `arc` mode. Dedicated 2C and 3C constructions span a full quadrant in either mode.

The symmetric 2C construction fixes zero curvature at the straight edge, the exact diagonal point and zero curvature slope at the diagonal. Near `n = 2` these constraints would cause curvature to fall before the diagonal. The builder increases the segment count in that range.

| Explicit finite exponent | Output |
| --- | --- |
| `n < 2.005` | Circular arcs of radius `d` on rectangles. This includes the circle at `n = 2`. |
| `2.005 ≤ n < 2.05` | At least four cubics per quadrant. A rectangle requesting 3C in `arc` mode uses six. |
| `2.05 ≤ n < 2.206` | A 2C request uses three cubics. |
| `2.206 ≤ n ≤ 8` | Both 2C and 3C are available. |
| `n > 8` | Clamp to 8. |

Nonfinite numeric exponents fall back to 4. The implementation preserves intermediate finite exponents within the stated limits. For the emitted rectangle count, inspect `unit.quadrant?.length ?? 2 * unit.cubics.length` on the [unit geometry](#unit-geometry-and-single-cubics).

## Custom profiles

Copy [the polynomial blend](../examples/blend.mjs) to `src/algorithms/blend.mjs`. Install dependencies once with `npm ci`. Run `npm run build:ui`, then `npm run capture` for the agent specification. Reload `specimen.html`, select **多项式混合缓和** and drag **混合比例**. At 0 the source curvature is cubic. At 1 it is quintic.

```js
const path = buildSmoothRectPath(316, 198, {
  law: 'blend', params: { mix: 0.75 }, d: 54, alpha: 27
});
```

A profile file exports one default object with a stable lowercase `id`, a display `label`, a `kind`, optional `parameters` and the normalized curvature function `F`. The builder scans nested `.js` and `.mjs` files, sorts new entries by ID and leaves named-only helper modules out of the menus. Duplicate IDs stop the build.

| Kind | Function on normalized arc length `u` from 0 to 1 | Entry angle |
| --- | --- | --- |
| `ramp` | Nondecreasing from 0 to 1, e.g. `F: u => u ** 2` | Independent rectangle and capsule controls |
| `whole` | Symmetric about 0.5, increasing from 0 to 1 on the first half, e.g. `F: u => 4 * u * (1 - u)` | No circular plateau or entry angle |

Each of up to four numeric controls declares `label`, `min`, `max`, `step` and `default`. The default and maximum must fall on ticks measured from the minimum. Pass values by name in `params`. Omitted values use the defaults. The geometry functions clamp and round finite values to the slider grid. The public `SMOOTH_LAWS[id].F(u)` uses default parameters.

Use `F(u)` without controls or `F(u, { mix })` with named controls. The compiler accepts arithmetic, comparisons, conditional expressions, local `const` declarations and [selected Math functions](../scripts/lib/curve-definitions.mjs). It rejects imports, side effects and arbitrary JavaScript in a definition. It samples curvature and symmetry before emitting code. Sampling cannot prove continuity for every input. Run `npm run test:dense` and `npm run test:ui` to check the fitted paths and controls. Direct path constructors require a separate geometry implementation.

The builder writes the profile sections of the geometry module and declarations, the browser adapter bundle and the offline specimen. Keep the module and `spec.json` from the same build when using a section 18 snapshot. The snapshot contains the ID and values under `shape.cornerLaw` and `shape.params`. It does not contain executable code.

## Insets

`getSmoothInsetLimit(w, h, options?) → number`

Pass the **outer dimensions** and the same curve options used for the outer path. Set `capsule: true` for a capsule. For an inward offset `T`, the local arc-length scale is `1 − Tκ`. At zero the offset loses regularity. Keep `T` nonnegative and below the returned estimate of the minimum radius of curvature, with a numerical margin. The function returns zero for nonpositive dimensions. Its rectangle branch clamps `d` regardless of `strict`.

| Function | Width and height | Remaining arguments |
| --- | --- | --- |
| `buildExactOffsetRectPath` | **Outer** box | `T, outerD, lawKey?, alpha?, segs?, fitMode?, optimize?, n?, params?` |
| `buildExactOffsetCapsulePath` | **Inner** box | `T, outerH?, options?`. The legacy `outerH` slot is ignored. |
| `buildClosedFormOffsetRectPath` | **Outer** box | `T, outerD, options?`. Available for the two shifted-center single-cubic laws in arc mode. |

The three builders return paths in **inner coordinates**. Translate by `(T, T)` when drawing in the outer viewport. Omit this translation if the inner viewport is already at that offset.

```js
import {
  buildExactOffsetRectPath, buildExactOffsetCapsulePath, getSmoothInsetLimit,
} from '../src/smooth-corner.js';

const T = 16;
const rect = { d: 54, law: 'exp-default', alpha: 27 };
const pill = { law: 'exp-default', alpha: 30 };
const limit = Math.min(
  getSmoothInsetLimit(316, 198, rect),
  getSmoothInsetLimit(140, 48, { ...pill, capsule: true }),
);
if (T >= limit * 0.999) throw new RangeError('Reduce the inset');

const inner = buildExactOffsetRectPath(316, 198, T, rect.d, rect.law, rect.alpha);
const innerPill = buildExactOffsetCapsulePath(140 - 2*T, 48 - 2*T, T, undefined, pill);
```

The top-right corner of `inner` begins at `(246, 0)` in its local box. After translation it begins at `(262, 16)`, directly below the outer corner's start. The circular interval keeps its center and its radius decreases by 16.

**Numerical accuracy.** Both `buildExactOffset…` functions trace the normals of the fitted outer cubics. The resulting parallel curve generally requires another fit. Each candidate cubic is checked at seven interior locations against a distance tolerance of 0.0015 drawing units. Subdivision stops at depth ten, where the fallback preserves endpoint tangents. The tolerance is a local acceptance test. It does not bound the error everywhere.

**Fallbacks.** An empty inner box returns `''`. An unsafe offset may produce a similar rectangle corner with reduced setback or a fresh capsule at the inner size. A nonempty result therefore does not certify a uniform gap. `getLawKFactor(lawKey?, alphaDeg?, n?, params?)` gives the factor in `max(0, outerD − T × factor)` for a similar corner matched along the diagonal.

`buildClosedFormOffsetRectPath` defaults to `{ law: 'cubic-g3', alpha: 27, fitMode: 'arc' }`. It preserves the circle center and solves one cubic per shoulder. Thickness may vary within a shoulder. Unsupported laws, pure mode, an empty inner box and infeasible constructions return `null`.

## Curvature sampling

`getFittedCornerSamples(lawKey?, alpha?, samples?, segs?, fitMode?, optimize?, n?, params?) → FittedCornerSamples`

The function samples one fitted 90° rectangle corner at equal intervals of arc length, including both endpoints. The default `samples = 80` yields 81 points. Use a positive integer. Increasing `samples` changes the plot density and leaves the control points unchanged.

```js
import { getFittedCornerSamples } from '../src/smooth-corner.js';

const w = 316, D = 54;
const fit = getFittedCornerSamples('exp-default', 27, 80, 4, 'arc', true);
const points = fit.pts.map(({ dx, dy, th, k }, i) => ({
  x: w - D * dx, y: D * dy,
  distance: D * fit.length * i / (fit.pts.length - 1),
  angle: th, curvature: k / D,
}));
```

Here `D` is the effective positive setback after clamping. For the top-right corner, `dx` measures leftward from the sharp vertex and `dy` downward. The clockwise tangent angle `th` is in radians. The inward unit normal is `(−sin θ, cos θ)`. To draw a curvature comb, displace each sample outward along the opposite normal by a length proportional to curvature.

| Quantity | Drawing units | Example above |
| --- | --- | --- |
| Corner arc length | `D × fit.length` | 91.41366 |
| Model radius, or reciprocal peak curvature when absent | `D × fit.RPerD` | 36.37246 |
| Estimated peak curvature | `fit.maxKPerD / D` | 0.02749 per unit |

The sampler interpolates a numerical arc-length table for cubic segments and evaluates circular intervals analytically. A sparse comb can miss a short reversal. The [geometry tests](../tests/corner-fit.mjs) evaluate joins from Bézier derivatives. The [monotonicity check](../scripts/lib/curvature.mjs) uses the Bernstein coefficients of the curvature derivative’s numerator, subdividing a segment when the signs are mixed.

## Unit geometry and single cubics

Treat the law table, unit geometry and samples as read-only. Calls can return shared cached objects.

- `getUnit4C1A4C(lawKey?, alphaDeg?, segsPerRamp?, fitMode?, optimize?, n?, params?)` returns the entry-side `cubics` in `{dx, dy}` coordinates at unit setback, the normalized radius `R`, clamped angle `aRad`, arc sweep `betaRad` and `maxKPerD`. `getUnitCorner4C1A4C` is an alias. For a three-cubic superellipse, `quadrant` keeps the middle cubic intact. The half-corner view splits it at the diagonal.
- `getUnitCapsuleData` takes the same arguments. Each point uses `{x, y}` from the start of the upper shoulder. Multiply by `R = min(w, h) / (2 × denom)` to recover distances. One cap occupies `spanPerR × R`. The full arc sweep `betaFull` is in radians. Angles below 0.5° select circular caps at this level. Use `resolveSmoothCapsule` to account for available space.
- `solveCriticalG3K(s, fOverR = 1 + s)` solves for the center shift coefficient. Pass the angle divided by 45° as `s`. The solver clamps this parameter to 0.001–1.5.
- `buildSingleCubicG3(alphaRad, shiftK = null)` takes radians and clamps to the equivalent of 0.5°–60°. A null shift selects the critical value. The construction bounds explicit shifts. `P0` through `P3` measure x leftward from the vertex. The 161 samples in `raw` measure x along the incoming edge. The returned `k` is a shift coefficient. Each sample's `k` is curvature and `slope` gives the sign of the curvature derivative.

## Continuous UI

`bindContinuousUI(root?, init?) → ContinuousUIBinding`

Use the [UI adapter](../src/continuous-ui.js) with [base.css](../templates/base.css) to manage a document or mounted subtree. The root defaults to `document`. The [tab example](../specimen.html#surface-tabs) shows keyboard navigation, the moving selection and the inside focus ring.

```js
import { bindContinuousUI } from '../src/continuous-ui.js';

const ui = bindContinuousUI(document, { alpha: 27, capsuleAlpha: 32 });
ui.refresh({ alpha: 20 }); // The cap angle remains 32°.
// Call ui.destroy() when unmounting the root.
```

For offline pages, the [classic script](../src/continuous-ui.global.js) exposes `window.ContinuityUI.bindContinuousUI`. Load one build per page. The host application controls values, accessible names, ARIA state and keyboard behavior.

| Selector | Geometry |
| --- | --- |
| `.ds-card`, `.ds-btn`, `[role="tablist"]`, `[role="tab"]`, `.ds-tab` | Rectangles, default setback 12 CSS px. |
| `.ds-badge`, `.ds-switch` | Capsules. Switch tracks limit the requested angle to 12°. The circular thumb has 2 px clearance on the axes. Diagonal clearance varies. |
| `.ds-toolbar`, `.ds-option-list` | [Groups](#groups) manage the frame and direct `<button>` or `[role="tab"]` children. |
| `.ds-check`, `input.ds-range` | Checkbox with a 4.5 px setback, or a separate 4 px track under the native range input. |
| `data-continuous="16"`, `data-continuous="capsule"` | Standalone surface with a 16 px setback or capsule ends. `data-continuous="off"` excludes a subtree from automatic binding. |

The [binding options](../src/continuous-ui.d.ts) extend the curve options with `d`, `capsuleAlpha`, `smoothCapsule` and `pixelCoverage`. The cap angle defaults to 27° independently of `alpha`. Setting `smoothCapsule: false` selects semicircular ends for badges, switches, capsule surfaces and toolbars. The range track uses its own path.

For a text input, put `data-continuous="12" data-continuous-stroke="1"` on a wrapper. The adapter replaces the ordinary border with an inside stroke. Customize its colors through `--ct-stroke` and `--ct-focus`. Place outer shadows and popovers outside the clip.

The binding watches size changes, inserted or removed controls, `<details>` `open` toggles, class-driven visibility changes (ignoring its own `sc-active` class) and font loading via `document.fonts`. Direct `<button>` and `[role="tab"]` children inside `.ds-toolbar` or `.ds-option-list` are delegated to the group binding rather than mounted twice. `refresh(changes?)` merges changes and rescans the root. Call it after setting a range value programmatically or changing CSS geometry variables. `destroy()` disconnects observers and restores managed styles. Rebinding the same root destroys the previous binding. Forced colors and missing CSS path support leave the base styles in effect.

## DOM adapters

### One element

`applyAnalyticSmoothMask(el, options?) → void`

Apply a mask or clip after layout. A missing element or missing CSS `clip-path: path(...)` support causes an early return. Reapply on resize.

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
  // Disconnect the observer when removing the panel.
}
```

| Mask option | Default | Meaning |
| --- | --- | --- |
| `d` | `12` or `5` for `micro` | Setback in CSS pixels. |
| `capsule` | `false` | Use the short side to size the cap. |
| `strokeWidth`, `stroke` | `0`, `'currentColor'` | Inside stroke width in CSS pixels and its color. |
| `inset` | `0` | Offset from a parent larger by twice the inset on each axis. Its rectangle setback is `d + inset`. |
| `grouped` | `false` | Preserve fractional box sizes at fractional device pixel ratios. |
| `pixelCoverage` | `true` | Request area coverage masks for eligible elements. |

**Screen rendering.** With `pixelCoverage: true`, eligible boxes use a shared device-pixel grid for the fill and inside stroke. With `grouped: true`, capsule masks preserve the fractional short side when computing the cap radius. Small masks are cached across elements. Larger stroked panels can use full-size masks without entering the shared cache, up to 8,388,608 device pixels per mask including padding.

Mask support, pixel ratio and geometry also affect eligibility. An unstroked element at a fractional pixel ratio uses a flattened vector clip. With `pixelCoverage: false` the adapter passes the original curve commands to CSS path clipping. Both modes leave exported SVG paths and curvature calculations unchanged.

The adapter leaves unrendered or zero-size elements untouched so CSS fallback borders and radii remain intact until layout yields positive dimensions. Once visible, it adds `sc-active` and resets the native border width and radius. A stroke can insert a child marked `data-smooth-outline` and set `position: relative`. Use an element that can contain children (wrap `<details>` in a container if it needs an inside stroke while closed, because browsers slot non-`<summary>` children into hidden details content). Disconnecting a resize observer only stops updates. Use [Continuous UI](#continuous-ui) when unmounting must restore managed styles.

### Groups

`bindSmoothGroup(group, init?) → SmoothGroup`

Pass a mounted `.ds-toolbar` for a horizontal capsule or `.ds-option-list` for a vertical stack of rectangles. Other selectors throw `TypeError`. Use direct `<button>` or `[role="tab"]` children and uniform padding. The adapter reads top padding as the inset on all sides.

```js
import { bindSmoothGroup } from '../src/smooth-corner.js';

const toolbar = document.querySelector('.ds-toolbar');
if (toolbar) {
  const group = bindSmoothGroup(toolbar, { strokeWidth: 1, alpha: 30 });
  group.refresh({ alpha: 24 });
  const first = toolbar.querySelector(':scope > button');
  if (first) {
    const highlight = group.outline(first, first.offsetWidth, first.offsetHeight);
    // Use the returned SVG path for the moving selection.
  }
  // Call group.destroy() when unmounting the toolbar.
}
```

Groups accept the curve options plus `d`, `strokeWidth`, `stroke` and `pixelCoverage`. The frame stroke defaults to zero width and `var(--border-hairline,currentColor)`. Option lists derive the setback from padding and the profile, then constrain it to visible items. A single-row toolbar uses both end widths to select a shared cap angle; a square end button stays circular and limits the toolbar angle to 12°. When a `.ds-toolbar` wraps onto multiple rows or stacks vertically (such as with `.ds-toolbar-wrap` or `.ds-toolbar-adaptive`), the adapter sets `data-sc-wrapped`, removes the shared outer frame mask without altering padding, and paints each visible item as an independent capsule; returning to one row restores the shared frame.

- `refresh(changes?)` merges changes and measures the group again. The binding watches sizes, direct child changes, child `hidden` toggles and device pixel ratio.
- `outline(button, w, h)` returns the toolbar's selection path. It returns `''` for an inactive binding, a non-child, a wrapped toolbar or a group without a measured cap profile.
- `destroy()` removes observers, listeners and generated outlines, then restores managed styles. Rebinding the same group destroys the previous binding.

For eligible focused buttons the adapter sets `data-sc-focus` and `--sc-focus-edge`. The base stylesheet uses them for an inside focus ring. When supplying custom styles, keep a fallback for buttons without a measured path.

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
