# Continuous Corners API

[Choose an entry](#choosing-an-entry) · [Rectangles](#rectangles) · [Capsules](#capsules) · [Laws and fitting](#laws-and-fitting) · [Custom profiles](#custom-profiles) · [Insets](#insets) · [Curvature sampling](#curvature-sampling) · [Unit geometry](#unit-geometry-and-single-cubics) · [Continuous UI](#continuous-ui) · [Nested controls](#following-a-container) · [High-order profiles](#high-order-screen-profiles) · [Batch rendering](#decorative-batches) · [DOM adapters](#dom-adapters)

The [geometry module](../src/smooth-corner.js) constructs a corner in normalized coordinates and scales it to the requested box. The path builders return closed SVG path data. Use the same string for the `d` attribute of an SVG `<path>` or the argument to `new Path2D(path)`. The modules target Node.js 22.12+ and browsers with JSON import attributes. To copy a single file or avoid JSON imports, use the generated [standalone module](../standalone/smooth-corner.js). It has the same public exports.

Examples resolve imports from the `docs/` directory. The [type declarations](../src/smooth-corner.d.ts) specify the options, control points and return types. Coordinates start at the top left, with x increasing to the right and y increasing downward. All distances in a call use the same units. Public angle options use degrees. Fields ending in `Rad` and sample angles `th` use radians.

`DEFAULT_CORNER_PROFILE` is the frozen default shared by the geometry module, UI bindings, canvas layer and specimen. The target is `poly-g3` with `alpha: 27`. Screen controls use `degree: 7, pieces: 2`, two seventh-degree curves per transition with G³ joins. SVG export fits the same target independently with `segs: 4`, `8` or `16` cubic curves per transition (default 4). Both retain the middle arc. Changing `segs` leaves the seventh-degree fit unchanged.

## Choosing an entry

| Task | Import | What reaches the page |
| --- | --- | --- |
| Fixed artwork | Run [the icon example](../examples/static-icon.mjs) at build time | SVG with editable settings and no client JavaScript |
| Default rectangles and capsules | `continuity-design-system/lite` | `buildSmoothRectPath`, `buildSmoothCapsulePath`, both exact offset builders, `getSmoothInsetLimit`, `alignCornerOrigin` and `DEFAULT_CORNER_PROFILE` |
| Responsive controls using the default curve | `continuity-design-system/lite/ui` | `bindContinuousUI`, with the same high-order choices, coverage masks, strokes, keyboard focus and group layout as the full UI entry |
| Additional curves, custom fits, sampling or experiments | `continuity-design-system` and `continuity-design-system/ui` | All installed profiles and the full public APIs |

Both lite imports refer to [one generated module](../standalone/lite.js). It also exports `bindContinuousUI` for direct offline imports. Use a bundler to remove unused functions. For a single fixed icon, run `node examples/static-icon.mjs > icon.svg` from the checkout. Uniform scaling preserves its proportions. Rebuild the path if the aspect ratio changes.

The lite entry accepts only the default law (`poly-g3`). It rejects a different law, `n` or `params`, including on `refresh()`. Use the full entry when users can switch curves. The lite adapter retains the internal circle used for degenerate caps and the explicit `smoothCapsule: false` setting. See the [lite declarations](../src/lite.d.ts) for the exact signatures. Run `npm run test:bundles` to compare two minified ESM imports at a time.

## Rectangles

`buildSmoothRectPath(w, h, options?) → string`

```js
import { buildSmoothRectPath } from '../src/smooth-corner.js';

const outline = buildSmoothRectPath(316, 198, {
  d: 54, law: 'poly-g3', alpha: 27, fitMode: 'arc', segs: 4,
});
```

The top edge starts turning 54 units before the top-right vertex, at `(262, 0)`. Each shoulder turns through 27°. A circular arc of radius approximately 36.20093 supplies the remaining 36°. The path contains 32 cubic Bézier commands and four circular arcs across the four corners.

| Option | Default | Meaning |
| --- | --- | --- |
| `d` | `32`, or `5` for `micro` | Setback along each edge from the sharp vertex. Clamped to `[0, min(w, h) / 2]`. Zero gives square corners. The `circle` law applies a [radius conversion](#laws-and-fitting). |
| `law` | `'poly-g3'` | Curvature profile or geometric construction. |
| `alpha` | `27` | Turn of one shoulder, from 4° to 45°. For a ramp or single-cubic construction, the central arc spans `90° − 2α`. |
| `fitMode` | `'arc'` | Preserve the central arc where applicable. `'pure'` approximates the full turn with cubics. Circular profiles retain arcs. |
| `segs` | `4` | Integer from 1 to 1,024. The [counting convention](#segment-counts) depends on shape, law and representation. |
| `optimize` | `true` | Use calibrated fits where available. |
| `n` | omitted | Lamé exponent for `'squircle-4'`. Specify `n: 4` for the current exponent-four fit. |
| `strict` | `false` | Throw `RangeError` for an invalid box, setback or applicable angle. |

Use finite, positive dimensions. In default mode, nonpositive dimensions produce `''` and the builder clamps the setback and angle. Strict mode checks `alpha` for the ramp, single-cubic and `circle` laws. It skips that check for `micro`, `bump` and `squircle-4`. Both modes reject unknown laws, invalid fit modes, nonfinite geometric inputs and invalid segment counts with `RangeError`. Finite exponents are normalized as described below. Check application-specific limits when accepting input. In contrast, the optional high-order queries return `null` for unsupported fits.

## Capsules

`buildSmoothCapsulePath(w, h, options?) → string`

`resolveSmoothCapsule(w, h, options?) → ResolvedCapsule`

The short side sets the cap height for either orientation. Omit `d`. Other options use the rectangle defaults. A ramp or `cubic-g2` accepts 0.5°–88°. The two shifted-center constructions accept 0.5°–60°. The `bump`, superellipse and circular caps are independent of the requested angle.

```js
import { resolveSmoothCapsule, buildSmoothCapsulePath } from '../src/smooth-corner.js';

const options = { alpha: 45 };
const cap = resolveSmoothCapsule(53, 40, options);
const outline = buildSmoothCapsulePath(53, 40, options);
console.log(cap.minimumLength.toFixed(2), cap.adjusted, cap.aEff.toFixed(5));
// 67.04 true 19.53738
```

At the requested 45°, the two caps need 67.04 units of width. The resolver finds the largest angle that fits 53 units by solving for the extent of each cap. At about 19.53738° each cap occupies 26.5 units and the two transitions meet. If 0.5° still exceeds the available length, the resolver uses semicircular caps.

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

`optimize` selects calibrated fits for supported ramp and whole-peak counts and for selected all-cubic representations. The `exp-default` exponential shoulder at 27° can reuse the same control points in both settings. Run `node scripts/measure-join.mjs 20 54` from the repository root to compare the first join at 20° and a setback of 54 px. Superellipses have a separate fitting procedure.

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

From a source checkout with dependencies installed (`npm ci`) and Python 3 available, run the following commands. The fitter uses the same [definition](../examples/blend.mjs) as the specimen.

```sh
mkdir -p src/algorithms
cp -n examples/blend.mjs src/algorithms/blend.mjs
npm run fit -- blend --write
npm run fit -- blend --param mix=0.75 --write
npm run fit -- --check
```

Reload `specimen.html`, select **多项式混合缓和** and drag **混合比例**. At 0 the source curvature is cubic. At 1 it is quintic. The two runs fit the default (0.5) and 0.75. With `optimize: true`, the geometry module uses a dedicated table at each fitted setting for 4C, 8C and 16C. Other slider settings use the live fitter. The CLI rejects off-grid settings.

After changing `F`, run `npm run fit -- blend --write` to refit the default and all previously fitted settings that remain valid. Omit `--write` for an in-memory preview or use `--out NEW_DIRECTORY` to inspect candidate files. `npm run fit -- --list` shows profile IDs and saved settings. `npm run fit -- --check` checks fingerprints, tables and generated files without fitting. See [fitting and caching](fitting.md) for the objective and historical data.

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

`npm run build:ui` alone registers a new profile for live fitting. It assembles existing fits and rejects obsolete data. The builder writes the profile and fit registries, declarations, browser bundle, offline specimen and `spec.json` profile metadata. Keep the module and `spec.json` from the same build when using a section 15 snapshot. The snapshot contains the ID and values under `shape.cornerLaw` and `shape.params`. It does not contain executable code.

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

The function samples one fitted 90° rectangle corner at equal intervals of arc length, including both endpoints. Use 1 to 262,144 integer intervals. Results above 4,096 intervals bypass the unit cache to bound retained memory. The default `samples = 80` yields 81 points. Use a positive integer. Increasing `samples` changes the plot density and leaves the control points unchanged.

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

Treat the law table, unit geometry and samples as read-only. Calls can return shared cached objects. See [fitting and caching](fitting.md) for the data formats, cache keys and a reproducible example.

- `getCornerCacheInfo()` returns two immutable snapshots. `sources` counts integrated target curves (24 entries), shared across segment counts. `units` counts normalized geometry, derived factors and fitted samples (512 entries). Each reports `size`, `limit`, `hits`, `misses` and `evictions`. Counts measure individual lookups, so one API call can produce multiple hits. Both caches evict the least recently used entry. Each loaded module or worker has independent state.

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

For offline pages, the [classic script](../src/continuous-ui.global.js) exposes `alignCornerOrigin`, `bindContinuousUI` and `bindSelectionMotion` on `window.ContinuityUI`. Load one build per page. The host application controls values, accessible names, ARIA state and keyboard behavior.

For a single-selection toolbar, register motion once after mounting. A horizontal or vertical move uses the measured outlines. A diagonal selection, incompatible outlines and reduced motion switch immediately.

```js
import { bindContinuousUI } from 'continuity-design-system/ui';
import { bindSelectionMotion } from 'continuity-design-system/motion';

const ui = bindContinuousUI(document);
const bar = document.querySelector('.ds-toolbar');
const motion = bindSelectionMotion(bar, { outline: ui.outline });
// When unmounting, call motion.destroy() and ui.destroy().
```

[`bindSelectionMotion(host, options)`](../templates/motion.d.ts) observes selection on the host's direct children. Its options are all optional.

| Option | Behavior |
| --- | --- |
| `item` | Selector for candidate children. Defaults to `button,[role="tab"]`. |
| `selected` | Selector for the current item. Defaults to `.active,[aria-checked="true"],[aria-selected="true"],[aria-pressed="true"]`. A move requires a single eligible selection. |
| `fill(item, style)` | Returns the CSS fill color. The default reads the selected item's computed background. |
| `outline(item, width, height)` | Returns a path string in local CSS pixels. Pass the binding's `outline` to follow fitted capsules as their width changes. |

Call `motion.finish()` to remove a transition while keeping the selection. Call `motion.destroy()` to release its observers. Binding a second time on the same host disposes the previous motion binding. The host owns keyboard input, focus and selection.

| Selector | Geometry |
| --- | --- |
| `.ds-card`, `.ds-btn`, `[role="tablist"]`, `[role="tab"]`, `.ds-tab` | Rectangles, default setback 12 CSS px. |
| `.ds-badge`, `.ds-switch` | Capsules. Switch tracks limit the requested angle to 12°. The circular thumb has 2 px clearance on the axes. Diagonal clearance varies. |
| `.ds-toolbar`, `.ds-option-list` | [Groups](#groups) manage the frame and direct `<button>` or `[role="tab"]` children. |
| `.ds-check`, `input.ds-range` | Checkbox with a 4.5 px setback, or a separate 4 px track under the native range input. |
| `data-continuous="16"`, `data-continuous="capsule"` | Standalone surface with a 16 px setback or capsule ends. `data-continuous="off"` excludes a subtree from automatic binding. |
| `data-continuous="inset"` | Follow a rectangular parent at the [measured inset](#following-a-container) when the layout permits. |

The [binding options](../src/continuous-ui.d.ts) extend the curve options with `degree`, `pieces`, `d`, `capsuleAlpha`, `smoothCapsule`, `toolbarCorners` and `pixelCoverage`. The cap angle defaults to 27° independently of `alpha`. Switch tracks cap this at 12°. Short `poly-g3` capsules solve for the largest angle that fits, up to the requested angle, and keep the selected degree and number of pieces. Other high-order targets use a smaller installed fit when available. DOM controls fall back to the SVG geometry when no high-order fit is available. Setting `smoothCapsule: false` selects semicircular ends for badges, switches, capsule surfaces and toolbars. The range track uses its own path.

For a text input, put `data-continuous="12" data-continuous-stroke="1"` on a wrapper. The adapter replaces the ordinary border with an inside stroke. Customize its colors through `--ct-stroke` and `--ct-focus`. Place outer shadows and popovers outside the clip.

The binding watches size changes, inserted or removed controls, `<details>` `open` toggles, class-driven visibility changes (ignoring its own `sc-active` class) and font loading via `document.fonts`. Direct `<button>` and `[role="tab"]` children inside `.ds-toolbar` or `.ds-option-list` are delegated to the group binding rather than mounted twice. `refresh(changes?)` merges changes and rescans the root. Call it after setting a range value programmatically or changing CSS geometry variables. `destroy()` disconnects observers and restores managed styles. Rebinding the same root destroys the previous binding. Forced colors and missing CSS path support leave the base styles in effect.

### Following a container

Apply `data-continuous="inset"` to a control that follows the nearest managed rectangular frame. A plain header, footer or grid row may sit between them. Measure the combined spacing to the frame, including the padding of those wrappers. The following layout fits on one line when possible. When space runs out, the action occupies its own row. The same markup handles both arrangements.

```html
<div class="notice" data-continuous="22">
  <span>Experiment archived. You can restore it from the workspace.</span>
  <button type="button" class="ds-btn" data-continuous="inset">Undo</button>
</div>
```

```css
.notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px;
  background: var(--surface-subtle);
}
.notice > * { flex: 1 1 max-content; min-width: 0; overflow-wrap: anywhere; }
.notice > button { align-self: stretch; min-height: 44px; white-space: normal; }
```

With 8 px padding, the button follows the outer curve at a normal offset of 8 px. Its local setback is 14 px. A further marked child adds its inset to that distance. The adapter measures the nearest horizontal and vertical edges. They must agree within 0.1 CSS px. Use axis-aligned frames and let the parent establish the setback. Unmarked controls keep their own profiles.

The adapter stops at the nearest managed surface. Unequal edge spacing, a capsule or group boundary, reaching the [curvature limit](#insets), or insufficient space on any intermediate short side restores the control’s independent profile. Resize and font changes are observed. Call `ui.refresh()` after moving a child without resizing its box or its parent. Keep unrelated buttons independent.

### Mounting and updating controls

Mount the binding once per root after the host creates the DOM. In React, call it in a layout effect and return the cleanup function. In Vue, use the mounted and before-unmount hooks. The adapter leaves each range input in its original parent. A bare input paints a continuous 4 px track as a background. For frequent updates, declare an optional `.ct-rail` in the host template so that only a CSS percentage changes during a drag.

```html
<label>Zoom <span class="ct-rail"><input type="range" class="ds-range" min="10" max="200" value="80"></span></label>
```

```js
function mountPanel(panel) {
  const ui = bindContinuousUI(panel);
  return {
    setZoom(value) {
      panel.querySelector('.ds-range').value = String(value);
      ui.refresh();  // Direct assignment does not dispatch an input event.
    },
    unmount() { ui.destroy(); }
  };
}
```

The base styles for `.ds-btn` and `.ds-card` reserve the same space with and without enhancement. If you customize a border, include its width in the fallback layout. On a solid primary action, destructive action or selected tab, the 2 px focus line is inset by 2 px along the same contour. Keep a visible fallback for forced colors.

An explicit built-in `data-theme` resets the full palette, including scrollbars, chart colors and the button foreground. An unmarked child inherits the current palette. Font and size overrides stay independent. When binding only a subtree, call `refresh()` after changing a theme on an ancestor outside the observed root.

### Positioning a stationary frame

Use `alignCornerOrigin(x, y, { dpr, originX, originY }?)` when placing a floating control or setting an animation endpoint. It returns the nearest device-pixel origin in local CSS pixels. For a fixed menu anchored to the viewport, the default local origin is (0, 0).

```js
import { alignCornerOrigin } from 'continuity-design-system';

const { x, y } = alignCornerOrigin(anchor.left, anchor.bottom + 6);
menu.style.left = x + 'px';
menu.style.top = y + 'px';
```

For an unscaled parent, pass the viewport coordinates of its local origin as `originX` and `originY`. The default `dpr` is the current device pixel ratio, or 1 outside a browser. All inputs must be finite and `dpr` must be positive.

Align the outer frame once. Keep its size, stroke and all inset coordinates unchanged. Leave normal-flow boxes to browser layout and preserve fractional coordinates during motion. An extra correction transform can blur a surface that the browser has already aligned. Compare the two placements in the [specimen](../specimen.html#surface-proof).

## High-order screen profiles

`HIGH_ORDER_FITS` lists the installed `{ law, alpha, label }` profiles. The six built-in targets at both 27° and 12° cover `poly-g3`, `poly-g4`, `poly-g5`, `exp-default`, `exp-soft` and `exp-steep`. Choose `pieces: 1 | 2 | 3` and `degree: 4 | 5 | 6 | 7` per transition. For example, `{ pieces: 3, degree: 4 }` selects three quartics. At each join position, unit tangent, curvature and the derivative of curvature with respect to arc length agree. The single quartic for `exp-steep` at both 12° and 27° fails the monotonicity check and is omitted. The central arc stays circular.

`resolveHighOrderCorner(w, h, options?)` checks a proposed box without drawing. It defaults to `law: 'poly-g3'`, degree 7, two pieces, `d: 12` and `alpha: 27`. It returns the fitted geometry including `R` (parent radius), `radius` (after inset), `span` and `vertical`, or `null` if the profile or box cannot be used. Pass the visible dimensions and visible setback after an inset. For a capsule set `capsule: true`. Request a compatible fitted arc with `fitMode: 'arc'` and `optimize: true`. This query keeps the requested angle. `resolveHighOrderCorner(80,64,{capsule:true})` returns `null` at 27°.

`getCapsuleAngleLimit(w, h, { law, params, straight }?)` returns the largest supported angle in degrees, computed from the source curve. `straight` gives the minimum length of **each** long straight edge in CSS px. It defaults to zero and must lie in `[0, abs(w-h)]`. The box may be vertical. The result is zero for an angle-independent law or when the smallest supported angle cannot fit.

`resolveHighOrderCapsule(w, h, options?)` adapts the requested angle to the box. It takes the high-order options and `straight`, and returns the geometry above plus `requestedAlpha`, `adjusted` and the achieved `straight`. At a positive `inset` pass the visible, smaller dimensions. The solver adds back both margins before selecting the outer profile.

`source` is `'preset'` for installed fits. Other `poly-g3` angles use `'hermite'`, constructed directly from the integral for 4°–45° rectangles and 0.5°–45° capsules. Two sextics and two septics extend the capsule range to 88°. `resolveHighOrderCapsule` respects the limit of the selected model. The other laws use the largest available installed angle at or below the limit for a supported request. If no high-order result fits, the query returns `null`. A DOM binding can then use the conventional path. High-order elements expose the actual `data-sc-alpha`, `data-sc-pieces` and `data-sc-degree`.

```js
import { getCapsuleAngleLimit, resolveHighOrderCapsule, buildSmoothCapsulePath } from '../src/smooth-corner.js';

const short = resolveHighOrderCapsule(80, 64);
// short.alpha ≈ 14.81792, short.span ≈ 40, short.degree === 7
const withEdge = resolveHighOrderCapsule(80, 64, { straight: 4 });
// withEdge.alpha ≈ 10.99995, withEdge.span ≈ 38
const angle = getCapsuleAngleLimit(80, 64, { straight: 4 });
const svgPath = buildSmoothCapsulePath(80, 64, { alpha: angle, segs: 4 });
```

```js
import { bindContinuousUI } from 'continuity-design-system/ui';
const ui = bindContinuousUI(document, {
  law: 'poly-g3', degree: 7, pieces: 2, alpha: 27, capsuleAlpha: 27
});
// ui.refresh({ degree: 3, segs: 8 });
// ui.destroy();
```

### Decorative batches

```js
import { createCornerLayer, measureCornerFit } from 'continuity-design-system/batch';
const profile = { degree: 5, pieces: 3, law: 'poly-g3', alpha: 27 };
const layer = createCornerLayer(document.querySelector('.decoration'), profile);
const count = layer.draw([
  { x: 8.25, y: 8, w: 128, h: 40, d: 18, strokeWidth: 1, gap: 4,
    stroke: [0.1, 0.35, 0.8], fill: [0.1, 0.35, 0.8, 0.12] }
]);
const { backend, hits, misses } = layer.info();
const { peak, rms, at } = measureCornerFit(profile);
// Redraw on layout or DPR changes. Call layer.destroy() on unmount.
```

The host must be a sized, positioned HTML element. One decoration layer shares one stacking and clipping context. Keep text, keyboard focus and pointer input on real controls above it. The canvas is hidden from accessibility APIs and ignores pointer events. A layer has no idle animation loop.

- `degree` defaults to 7 and `pieces` to 2. Degrees 4–7 select instanced WebGL 2 with automatic same-degree area rendering if the context is unavailable or lost. Explicit `degree: 3` selects cached area tiles with `segs` 4, 8 or 16 for comparisons. `backend: 'area'` forces CPU tiles. `'webgl2'` requests a GPU for a high-order layer and retains the recovery path. Inspect the actual `backend` and `reason` using `info()`.
- A drawing failure falls back to area tiles for that frame. The next `draw()` retries WebGL once at the same pixel size. After two consecutive failures at that size, a new pixel size or a restored context enables another attempt. No retry runs while idle. A successful draw clears the failure reason and releases the area cache.
- `draw(items, {width, height, dpr, pixelAlign}?)` replaces the frame in array order and returns the count intersecting the layer. Dimensions default to host client dimensions in CSS pixels and the window device pixel ratio. `x` and `y` default to 0. `w` and `h` must be positive. A rectangle uses `d`, a capsule uses `capsule: true`. The inward stroke plus gap must stay below the arc radius. Colors are normalized sRGB arrays with an optional fourth opacity component. The default is black fill, or black stroke with a transparent fill when `strokeWidth` is positive.
- `pixelAlign` defaults to `false` for continuous motion. Use `layer.draw(items, {pixelAlign: true})` for independent stationary items. Both renderers align each item's origin to the canvas grid and share it across the stroke and inset fill. If several items form one nested control, [align the group origin](#positioning-a-stationary-frame) once and draw their relative offsets with `pixelAlign: false`.
- One layer uses one law, degree, piece count and requested angle. Short capsules adapt as above. Consecutive items with the same effective angle share one draw, in their original paint order. `info().angles` reports the sequence of these angles. Use `strict: true` to reject angle adjustment. Unsupported profiles and capsules with no usable high-order fit throw a `RangeError`. A control is limited to 4 Mi device pixels including area padding, and a layer to 8192 pixels per side and 16 Mi device pixels overall. Submit only visible controls. `cacheBytes` bounds retained RGBA tile payloads (default 16 MiB, up to 256 entries). Moving an item reuses the tile. Shape, size, stroke, gap and colors affect the key.
- `measureCornerFit({law,alpha,degree,pieces,segs,steps})` defaults to degree 7 and 512 integration intervals per piece (32 to 16384). It returns normalized positions, arc length, tangent angle, signed curvature, target and signed error at each sample. `peak` and `rms` are fractions of the target arc curvature. Multiply by 100 for percent. Multiply `at`, `length` and `actualLength` by the physical radius to get lengths in pixels. The calculation samples a single incoming transition. It does not measure pixel coverage.

See [fitting and rendering](rendering.md) for the source equations, generation commands and coverage checks.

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
| `degree` | `7` | Use 4, 5, 6 or 7 for a [high-order profile](#high-order-screen-profiles), or 3 for the SVG geometry. |
| `pieces` | `2` | Use 1, 2 or 3 Béziers per high-order transition. Cubic SVG export uses `segs` independently. |

**Screen rendering.** With `pixelCoverage: true`, eligible boxes use a shared device-pixel grid for the fill and inside stroke. With `grouped: true`, capsule masks preserve the fractional short side when computing the cap radius. Small masks are cached across elements. Larger stroked panels can use full-size masks without entering the shared cache, up to 8,388,608 device pixels per mask including padding.

At integer device pixel ratios, independent controls can share a three- or nine-slice source image. The corners stay fixed, and the cuts lie on straight edges. A short capsule that needs a new angle, a changed short side, a grouped control or a transformed surface takes the regular measurement path. When animating a transform, declare the transition or `will-change: transform` before binding. Call `refresh()` if you introduce a transform through inline styles after binding.

`bindContinuousUI` handles border-box changes with `ResizeObserver`. A single change keeps the original slices. A second resize batch within 100 ms can temporarily share edge-anchored polygon clips for high-order shapes and their inside strokes. A continuous window resize includes fixed-width controls that move with their columns. During preview the browser may skip offscreen content in explicitly sized block buttons that already clip overflow (`hidden` or `clip`). Stroked buttons and `data-continuous-edge` hosts retain a paint margin for fractional widths even when inline styles set `overflow: hidden`. The original area masks remain in place and resume about 100 ms after resizing stops. Without constructable stylesheets, the sliced images stay active throughout. The lower-level `applyAnalyticSmoothMask` call does not subscribe to resize events.

Mask support, pixel ratio and geometry also affect eligibility. An unstroked element at a fractional pixel ratio normally uses a flattened vector clip. The fractional WebKit sampling path also uses vector outlines for independent 1.5 px selection strokes. Nested toolbar frames and cells retain their shared corner geometry on the area grid, including fractional dimensions. With `pixelCoverage: false` cubic paths retain their commands and higher degrees use screen-space subdivision. For a moving inside stroke, leave overflow visible on the masked host. Apply any additional content clipping to a child so the single edge mask retains its resampling margin. With `base.css` use `data-continuous-edge` on a non-scrolling custom host that needs `overflow: clip` with a margin. Never put that attribute on a scroll container. Both modes leave exported SVG paths and curvature calculations unchanged.

The adapter leaves unrendered or zero-size elements untouched so CSS fallback borders and radii remain intact until layout yields positive dimensions. Once visible, it adds `sc-active` and resets the native border width and radius. A stroke can insert a child marked `data-smooth-outline` and set `position: relative`. Use an element that can contain children (wrap `<details>` in a container if it needs an inside stroke while closed, because browsers slot non-`<summary>` children into hidden details content). Disconnecting a resize observer only stops updates. Use [Continuous UI](#continuous-ui) when unmounting must restore managed styles.

### Groups

`bindSmoothGroup(group, init?) → SmoothGroup`

Pass a mounted `.ds-toolbar` for a responsive toolbar or `.ds-option-list` for a vertical stack of rectangles. Other selectors throw `TypeError`. Use direct `<button>` or `[role="tab"]` children and uniform padding. The adapter reads top padding as the inset on all sides.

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

Groups accept the curve options plus `d`, `strokeWidth`, `stroke` and `pixelCoverage`. The frame stroke defaults to zero width and `var(--border-hairline,currentColor)`. Option lists derive the setback from padding and the profile, then constrain it to visible items. A single-row toolbar uses both end widths to select a shared cap angle. A square end button stays circular and limits the toolbar angle to 12°.

With `templates/base.css`, `.ds-toolbar[role="tablist"]` and `.ds-toolbar-wrap` allow wrapping. The adapter balances visible text buttons within the available width. Eight tabs can form two rows of four. Rows of the same length share column widths. Icons marked `data-icon`, mixed controls and custom grid layouts keep their own sizing. Set `--sc-balance:0` on a toolbar to keep native flex wrapping.

For a left-aligned stack in containers up to 260 CSS px wide, use `.ds-toolbar-adaptive` on the text toolbar and `.ds-toolbar-host` on its parent. Wrapped and stacked toolbars set `data-sc-wrapped` and share a continuous rectangular frame. Text items retain their capsule outlines, including the moving selection and focus ring. The default frame follows the normal offset of the adjacent corners (4 CSS px by default). Returning to one row restores the outer capsule. `capsuleAlpha` and `smoothCapsule` apply to capsules in both layouts. Option lists retain their inset rectangular rows. The [interactive example](../specimen.html#demo-toolbar) keeps the selected tab across layout changes. The application owns tab selection and keyboard events.

The `toolbarCorners` option applies to wrapped text toolbars with aligned, equal-height rows. The narrowest item determines the common cap profile. High-order `continuous` toolbars use a reversed 12° transition (or the selected angle when 12° is unavailable or larger) on the vertical side and offset the button profile outward. The 1° terminal cubic below describes the default cubic renderer.

| Value | Frame construction |
| --- | --- |
| `continuous` (default) | For a smooth circular cap, replace the final 1° before the vertical tangent with a transition to zero curvature. Mirror it in the lower half. Offset each shared corner outward, then connect the two corners on each side with a straight line. The all-cubic version splits the profile at the same tangent and matches its local curvature. |
| `parallel` | Keep the original capsule. Its parallel curve is tangent to the vertical side, with a curvature jump when the original tip curvature is nonzero. |
| `balanced` | Fit an independent symmetric frame by balancing the largest positive and negative clearance errors in 45 directions. |

The exact offset defines the reference geometry. SVG stores circular parts as arcs and approximates the remaining offsets by adaptive cubic subdivision. The 4 px clearance is measured from the edge of the frame before paint to the adjacent item, excluding any inside stroke. An explicit frame `d`, a micro-corner setting, or an incompatible row layout uses independent outlines. The ordinary circular comparison retains semicircular caps.

- `refresh(changes?)` merges changes and measures the group again. The binding watches sizes, direct child changes, child `hidden` toggles and device pixel ratio.
- `outline(button, w, h)` returns the measured selection path for a toolbar item. Both `bindSmoothGroup` and `bindContinuousUI` expose this callback for `bindSelectionMotion(bar, { outline: binding.outline })`. It returns `''` when no toolbar shape is available. The highlight moves horizontally within a row and vertically within a column. Diagonal jumps, incompatible shapes, layout changes and reduced motion switch directly.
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
