# Continuity Design System

[中文](README.md) · [API reference](docs/api.md) · [Geometry specification (中文)](rules/shape-and-corners.md) · [Interactive specimen (中文)](specimen.html)

Continuity defines a UI corner by how its curvature changes with arc length. [Continuous Corners](src/smooth-corner.js), the geometry module, fits cubic Bézier segments to that profile and can retain a circular arc between the two transitions. A tab strip, its selection and its focus ring can share a contour through successive normal offsets.

## A reversal at a G² join

Matching position, tangent direction and curvature at a join still leaves room for curvature to fall just before it. The example below uses a 316 × 198 px rectangle, a 54 px setback and a 20° entry angle. Both fits use four cubics on each side of the same circular arc.

![The curvature comb and a 16 px normal offset on the left. On the right, the equal-arc fit loses 2.18% of its first segment’s peak curvature before the join.](docs/continuous-corners.svg)

With equally spaced knots on the target transition, curvature reaches a local maximum at 6.826 px and falls **2.18%** by the first join at 6.948 px. The curvature derivative changes sign there. The optimized fit moves the join to 5.975 px and solves for the handles again. Curvature is then nondecreasing throughout all four entry segments.

```sh
node scripts/measure-join.mjs 20 54
```

To reproduce this in [section 04](specimen.html#sec-corner), select **常用组合 → 20° 首接点** and toggle **优化拟合**.

[The measurement script](scripts/lib/join-study.mjs) reads the fitted control points. It samples the drop and separately checks the sign of the curvature derivative over each cubic using [Bernstein subdivision](scripts/lib/curvature.mjs). At 27°, both settings preserve the original control points. See the [measurements and derivation (中文)](docs/join-analysis.md).

## Nested contours

A concentric superellipse illustrates why a border can look heavier in the corners. At exponent 8, reducing both semi-axes by 16 px leaves a 16 px gap on the axes and a 20.75 px gap on the diagonal. For a uniform gap, offset along the normals of the fitted curve and approximate the resulting offset with cubics.

[The spacing test](tests/corner-fit.mjs) reads the exported SVG. For a 4,096 × 3,072 px rectangle with a 1,024 px setback and a 120 px inset, the largest sampled spacing error was approximately 0.00150 px across six exponents and five segment requests.

```js
import {
  buildSmoothRectPath, buildExactOffsetRectPath, getSmoothInsetLimit
} from './src/smooth-corner.js'

const w = 316, h = 198, d = 54, inset = 16
if (inset >= getSmoothInsetLimit(w, h, { d })) {
  throw new RangeError('Inset reaches the minimum radius of curvature')
}
const outer = buildSmoothRectPath(w, h, { d })
const inner = buildExactOffsetRectPath(w, h, inset, d)
```

Run this ES module from the repository root. Each call returns SVG path data. Translate the inner path by `(16, 16)` to place it inside the outer path. Both top edges begin turning at `x = 262`. The setback `d` differs from the arc radius, which is approximately 36.37 px at the default 27° entry angle.

The [UI adapter](docs/api.md#continuous-ui) measures mounted controls and updates clips, strokes and focus rings. Use [base.css](templates/base.css) and call `bindContinuousUI(document)` from [the ES module](src/continuous-ui.js) or `ContinuityUI.bindContinuousUI(document)` from [the offline build](src/continuous-ui.global.js). Mark custom surfaces with `data-continuous="12"` for a 12 px setback. The application manages selection and keyboard behavior.

## Reference implementations

- **Bilingual geometry tool.** Run `python3 -m http.server 8000 --bind 127.0.0.1` in the repository root and open [the local page](http://127.0.0.1:8000/playground.html). [The tool](playground.html) exposes nine profiles and exports SVG.
- **Full design system.** Open [specimen.html](specimen.html) directly. Section 04 has 14 profiles, including circular references. Compare fits locally or apply one across the interface. Section 06 covers [tab and button states](docs/ui-states.png). Section 18 exports settings and code.
- **Design references.** [Handbook (中文)](docs/handbook.pdf), [themes](tokens/themes), [design settings](spec.json), [print and screen examples](rules/cross-media.md) and [agent instructions](SKILL.md).

## Verification

Run `npm test` and `npm run test:dense` with Node.js 22.12 or later. The checks cover join conditions, curvature monotonicity, superellipse radial error, normal spacing and agreement between module and offline paths. Browser testing and the handbook build are documented in [CONTRIBUTING.md](CONTRIBUTING.md).

[MIT License](LICENSE)
