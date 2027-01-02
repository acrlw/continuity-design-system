# Continuity Design System

**[Live specimen](https://acrlw.github.io/continuity-design-system/specimen.html)** · [Compare corner profiles](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui) · [Handbook PDF](https://acrlw.github.io/continuity-design-system/docs/handbook.pdf) · [Reader demo](https://acrlw.github.io/continuity-design-system/templates/reader/preview/window.html) · [AI agents](#use-continuity-with-an-ai-agent) · [API](docs/api.md) · [中文](README.md)

Continuity is a design system for building interfaces with **curvature-continuous corners**. Designers can compare shapes, colors and typography on working controls and export SVG paths and design tokens. Developers can use the same JavaScript library to draw buttons, tabs, cards and capsules.

A tab strip illustrates how the geometry works. The outer edge defines the turn. The selection and keyboard focus ring follow inward offsets of that contour, keeping the layers aligned as the selection moves or the control changes width.

[![Section 01. An 80 × 64 px capsule fits a 14.81792° transition. Each degree-seven segment shares a color with its curvature comb and curvature plot.](docs/specimen.png)](https://acrlw.github.io/continuity-design-system/specimen.html?capsule=80x64#sec-corner)

## Explore the specimen

The [full specimen](https://acrlw.github.io/continuity-design-system/specimen.html) has 19 sections in Chinese. To work offline, [download the source](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip), extract it and open `specimen.html` in a browser.

| Task | Where to start |
| --- | --- |
| [Adjust a corner](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner) | Section 01 shows a single corner, a 1024 × 1024 px square or a capsule. The default square uses a 373 px setback and a 27° entry angle based on the iOS app icon template. Click a value to enter a decimal. Press Enter or leave the field to apply, or press Escape to cancel. Use 撤销 to undo an edit. 重置 resets the preview only. |
| [Inspect the outline](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner) | Section 01 starts with a clean outline and point inspection off. Choose 曲率分析 beside the heading to inspect joins, the inner contour and the curvature comb. Return to 轮廓预览 to hide guides while keeping your geometry and layer settings. |
| [Switch fits](https://acrlw.github.io/continuity-design-system/specimen.html?compare=fits#sec-corner) | Choose 高阶拟合 to select a degree and piece count in the error table. Choose SVG to preview the download path and adjust its cubic segments. Enable 内框 to pick a nesting method below the inset control. |
| [Export icons and outlines](https://acrlw.github.io/continuity-design-system/specimen.html#sec-export) | [Try the guided export](https://acrlw.github.io/continuity-design-system/specimen.html#task-icon). Square SVGs default to the project mark on a white background. Choose a grid template or a single solid path in section 02. Section 01 uses the same SVG choice for copy and download. Capsules, CSS, Tailwind and React use the outline alone. React recalculates it on resize. |
| [Compare corners on controls](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui) | Choose a profile under **圆角曲线**. Watch the tabs, focus rings and buttons change together. Rectangles and capsules have independent entry angles. |

The global selector includes 12 built-in curve profiles and two circular references. A circular arc meets a straight edge tangentially, but curvature jumps from zero to `1/R`. The default cubic polynomial raises curvature from zero to the arc curvature with zero slope at both ends. The [bilingual geometry tool](https://acrlw.github.io/continuity-design-system/playground.html) covers nine of the profiles.

Copy [the example](examples/blend.mjs) to `src/algorithms/blend.mjs` and run `npm run fit -- blend --write` to compare 4C, 8C and 16C in section 01 of the specimen. Repeat the command after editing the profile. See [custom profiles](docs/api.md#custom-profiles) and [the fitting guide](docs/fitting.md).

## Use Continuity with an AI agent

Clone this repository or [download and extract the ZIP](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip). Give the agent access to the entire directory. Ask it to start with [SKILL.md](SKILL.md) and follow the references for your task. If your tool supports skills, load the entire folder containing `SKILL.md` as `continuity-design-system`. In Codex, invoke it with `$continuity-design-system`.

> Read `SKILL.md` at the root of the Continuity repository. Use the `ui` guidelines to build a settings panel with Account and Notifications tabs. Draw the frame, selection and focus ring with Continuous Corners. Deliver a working page and verify arrow key navigation and the layout at 320 px wide.

Run `node scripts/brief.mjs ui` from the repository root to print a JSON brief with design settings, relevant guidelines, example files and acceptance checks. Replace `ui` with `ux`, `print`, `blog`, `graphic` or `video` for other tasks. The script has no external dependencies. Without Node.js, the agent can read `defaults` and `media` in [spec.json](spec.json) directly.

To review an existing interface, choose UI or UX in section 15, check **走查已有界面** and copy the prompt. The [review guide](rules/interface-review.md) helps you reproduce an issue with the same content and viewport. Both briefs include [toolbar](https://acrlw.github.io/continuity-design-system/specimen.html#demo-format) hit areas and tooltip timing you can adjust for the target device and input method.

[Section 15](https://acrlw.github.io/continuity-design-system/specimen.html#sec-pdf) offers sample prompts and global settings snapshots. To reuse the palette from section 03 and your appearance settings, download JSON or DTCG there and attach it to your request. Run `node scripts/brief.mjs ui --settings ./tokens.json` with the path to that file.

## Publish long-form writing with Continuity Reader

[Read the sample essay](https://acrlw.github.io/continuity-design-system/templates/reader/preview/window.html) · [Template and configuration](templates/reader/README.md) · [Editorial guide](templates/reader/SPEC.md)

Write each article as an HTML fragment. The builder creates a table of contents, section links and previous and next links. Put each note after the paragraph it explains. A superscript takes the reader to the note, and its number returns them to the passage. Notes open in the margin by default and collapse in place on narrow screens. Readers can switch to one column and choose fonts, colors and corner profiles.

Run these commands in your writing project with the design system in its `continuity-design-system` directory. The builder runs offline with Python 3.10 or later. The sample essays and reading controls are in Simplified Chinese.

```sh
READER=continuity-design-system/templates/reader
python3 -B "$READER/site.py" init content
python3 -B "$READER/site.py" build content public
```

Open `public/index.html` to read the result. Replace the samples in `content/` and repeat the build command. Keep article slugs and the preference key stable across updates.

> Use Continuity Reader to publish the supplied articles as an offline blog. Keep each derivation in the text and place supplementary examples beside the relevant passage. Check collapsed notes on small screens, keyboard navigation and dark mode. Deliver the editable articles and the static site.

## Use Continuity in a project

For fixed artwork, generate an SVG once with `node examples/static-icon.mjs > icon.svg` using the [build-time example](examples/static-icon.mjs). For responsive shapes using only `poly-g3`, import paths from `continuity-design-system/lite` or use `continuity-design-system/lite/ui` for controls. Choose the full entries for switching curves, using custom fits and analyzing curvature. See [Choosing an entry](docs/api.md#choosing-an-entry).

### Apply continuous corners to existing controls

Include [the base styles](templates/base.css) and [the browser build](src/continuous-ui.global.js). To try this example, save it as an HTML file at the repository root.

```html
<link rel="stylesheet" href="./templates/base.css">
<button type="button" data-continuous="16"
        style="background:var(--accent);color:var(--accent-ink);padding:12px 24px">
  Save changes
</button>
<script src="./src/continuous-ui.global.js"></script>
<script>
  const ui = ContinuityUI.bindContinuousUI(document)
</script>
```

`data-continuous="16"` sets a 16 px setback. The [UI adapter](docs/api.md#continuous-ui) recognizes controls such as `role="tab"`, `.ds-btn` and `.ds-card`. It updates clipping, strokes and focus rings as elements resize. Your application handles selection and keyboard behavior. Call `ui.destroy()` on unmount.

For an action that follows a rectangular frame, mark the action with [`data-continuous="inset"`](docs/api.md#following-a-container). A layout-only header or action row can sit between them. Equal insets on adjacent sides let the action follow the outer curve as the layout wraps.

### Screen profiles and shared drawing

[The stroke comparison in section 07](https://acrlw.github.io/continuity-design-system/specimen.html#surface-proof) compares target laws, degrees and subpixel motion. `bindContinuousUI(document)` defaults to `poly-g3` at 27° with two seventh-degree Béziers per transition. This leaves a 36° arc in each rectangular corner and 126° in each capsule end. Switch tracks cap the angle at 12°. Short capsules use the largest angle that fits, up to the requested angle. The [80 × 64 px example](https://acrlw.github.io/continuity-design-system/specimen.html?capsule=80x64#sec-corner) uses 14.81792° and retains G³ joins between two degree-seven pieces per transition. For dense decoration, use [`createCornerLayer`](docs/api.md#decorative-batches). See [generation and coverage](docs/rendering.md) for the fitting workflow.

[Compare fits](https://acrlw.github.io/continuity-design-system/specimen.html?compare=fits#sec-corner) with one to three pieces of degree four through seven per transition. [Inspect the toolbar corner](https://acrlw.github.io/continuity-design-system/specimen.html?profile=poly-g3@27&pieces=3&degree=4#proof-inspection) to measure stroke coverage on the straight, transition and circular portions. The outline check counts controls using the requested profile, reports angle adjustments and identifies exceptions.

### Generate SVG paths

[Continuous Corners](src/smooth-corner.js) is the public entry point. The [source modules](src/geometry/unit.js) and [fitting data](docs/fitting.md) are maintained separately. For a single file, copy [the standalone build](standalone/smooth-corner.js). Neither version requires third-party runtime dependencies. Run this ES module from the repository root to generate the `d` attributes of two SVG paths.

```js
import { buildSmoothRectPath, buildExactOffsetRectPath } from './src/smooth-corner.js'

const outer = buildSmoothRectPath(316, 198, { d: 54, alpha: 27 })
const inner = buildExactOffsetRectPath(316, 198, 16, 54)
```

The setback `d` measures the distance along the edge from the sharp vertex to the start of the turn. Here the setback is 54 px and the circular arc has a radius of about 36.20 px. Translate the inner path by `(16, 16)` to align both turns at `x = 262` on their top edges. Check [`getSmoothInsetLimit`](docs/api.md#insets) before applying a variable inset.

## Geometry and fitting

Screen and SVG geometry are fitted independently to the same curvature function of arc length. The screen fit matches position, tangent, curvature and its derivative with respect to arc length (G³). SVG keeps the arc and defaults to four cubic Béziers per transition (G²). Sections 01 and 02 also offer 8C and 16C without changing the display fit.

**Why measure curvature inside each segment?** Both fits in the [20° experiment](docs/join-analysis.md) satisfy G². With equally spaced knots, curvature peaks at 6.826 px and falls **2.18%** by the first join at 6.948 px. The optimized fit moves the join to 5.975 px and recomputes the handles. Curvature then increases monotonically across all four entry segments.

[![Two fits with the same segment count. The plot on the right shows the local drop in curvature immediately before the first join.](docs/continuous-corners.svg)](docs/join-analysis.md)

To reproduce the comparison, open [the canvas](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner), choose **常用组合 → 20° 首接点** and toggle **优化拟合**. You can also run `node scripts/measure-join.mjs 20 54`. At the default angle of 27°, both settings preserve the original control points and produce the same path.

[Geometry specification](rules/shape-and-corners.md) · [Profiles and fitting](docs/api.md#laws-and-fitting) · [Capsules](docs/api.md#capsules) · [Normal offsets](docs/api.md#insets) · [Accuracy tests](tests/corner-fit.mjs)

## Design references and examples

The urban shade study uses one illustrative dataset across an [interactive comparison](https://acrlw.github.io/continuity-design-system/examples/interface.html), a [web and print article](https://acrlw.github.io/continuity-design-system/examples/article.html), a [poster](https://acrlw.github.io/continuity-design-system/examples/post.svg) and a [15-second storyboard](https://acrlw.github.io/continuity-design-system/examples/storyboard.html). The examples and design guidelines are in Chinese.

| Area | Resources |
| --- | --- |
| Visual design | [Eight themes](tokens/themes) · [Typography](rules/typography.md) · [Icons](rules/iconography.md) · [Charts and notation](rules/dataviz-math.md) |
| Interaction | [Components](rules/components.md) · [Keyboard and focus](rules/accessibility-and-focus.md) · [Motion](rules/motion-and-layers.md) · [Error recovery](rules/microcopy-and-recovery.md) |
| Publishing | [A4 preview](https://acrlw.github.io/continuity-design-system/specimen.html#sec-pdf) · [Print](rules/pdf-print.md) · [Cross-media layouts](rules/cross-media.md) · [Templates](templates) |
| Integration | [Default settings](spec.json) · [Design tokens](tokens/design-tokens.dtcg.json) · [Type declarations](src/smooth-corner.d.ts) · [Agent instructions](SKILL.md) |

## Development

Run `npm test` with Node.js 22.12 or later. Use `npm run test:dense` to check entry angles and superellipse exponents at smaller intervals. See [Contributing](CONTRIBUTING.md) for browser tests and handbook builds.

## License

The code, documentation and Continuity Reader are available under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Section 2 excludes Anthropic and the related parties it defines. Section 2(c) covers independent users’ choice of tools.

Include the license when redistributing this work or substantial portions of it. The restrictions in Section 2 carry forward. Third-party dependencies and assets retain their own licenses.
