// Compile with --strict --noEmit and the ES2022 and DOM libraries.
import { createCornerLayer, measureCornerFit } from 'continuity-design-system/batch';
import { bindSelectionMotion } from 'continuity-design-system/motion';
import { bindContinuousUI } from 'continuity-design-system/ui';
import { getCornerCacheInfo } from 'continuity-design-system/standalone';
import {
  HIGH_ORDER_FITS, resolveHighOrderCorner, resolveHighOrderCapsule, getCapsuleAngleLimit,
  SMOOTH_LAWS,
  alignCornerOrigin,
  applyAnalyticSmoothMask,
  bindSmoothGroup,
  buildClosedFormOffsetRectPath,
  buildExactOffsetCapsulePath,
  buildExactOffsetRectPath,
  buildSingleCubicG3,
  buildSmoothCapsulePath,
  buildSmoothRectPath,
  getFittedCornerSamples,
  getLawKFactor,
  getSmoothInsetLimit,
  getUnit4C1A4C,
  getUnitCapsuleData,
  getUnitCorner4C1A4C,
  resolveSmoothCapsule,
  solveCriticalG3K,
  type CapsuleOptions,
  type CurveOptions,
  type RectOptions,
  type SmoothLaw,
} from 'continuity-design-system';

function expectType<T>(_value: T): void {}

const binding = bindContinuousUI(document, { toolbarCorners: 'continuous' });
const motion = bindSelectionMotion(document.createElement('nav'), { outline: binding.outline });
motion.finish();
motion.destroy();
binding.destroy();
expectType<number>(getCornerCacheInfo().sources.hits);
expectType<{x:number; y:number}>(alignCornerOrigin(12.5,8.25,{dpr:1.25,originX:10.1,originY:4}));
// @ts-expect-error Public snapshots are immutable.
getCornerCacheInfo().units.hits++;

const curve = { law: 'squircle-4', n: 3.5, segs: 8, fitMode: 'pure' } satisfies CurveOptions;
const rect = { ...curve, d: 32, strict: true } satisfies RectOptions;
const pill = { law: 'exp-soft', alpha: 42, optimize: true } satisfies CapsuleOptions;

expectType<string>(buildSmoothRectPath(200, 80, rect));
expectType<string>(buildSmoothCapsulePath(40, 100, pill));
expectType<number>(getSmoothInsetLimit(200, 80, rect));
expectType<number>(getSmoothInsetLimit(40, 100, { ...pill, capsule: true }));
expectType<string>(buildExactOffsetRectPath(200, 80, 2, rect.d, rect.law, 27, 8, 'pure', true, rect.n));
expectType<string>(buildExactOffsetCapsulePath(36, 96, 2, undefined, pill));
const approximate = buildClosedFormOffsetRectPath(200, 80, 2, 32, { law: 'cubic-g3-k5' });
expectType<string | null>(approximate);
// @ts-expect-error A closed-form offset may be infeasible.
expectType<string>(approximate);

const resolved = resolveSmoothCapsule(80, 40, pill);
expectType<number>(resolved.Dcap + resolved.minimumLength + resolved.aEff + resolved.R);
expectType<boolean>(resolved.adjusted);
expectType<number>(resolved.u.denom);
const cap = getUnitCapsuleData('bump').cubics.at(0);
if (cap) expectType<number>(cap.p0.x + cap.p1.y + cap.th0 + cap.k1);

const corner = getUnit4C1A4C('squircle-4', 27, 3, 'pure', true, 4);
expectType<ReturnType<typeof getUnitCorner4C1A4C>>(corner);
expectType<number | undefined>(corner.quadrant?.at(0)?.p3.dx);
const samples = getFittedCornerSamples('poly-g4', 20, 100);
expectType<number>(samples.length + samples.RPerD + samples.maxKPerD);
for (const pt of samples.pts) {
  expectType<number>(pt.dx + pt.dy + pt.th + pt.k);
  // @ts-expect-error Cached samples are shared across calls.
  pt.k = 0;
}

const law: SmoothLaw = 'cubic-g3';
const cubic = buildSingleCubicG3(Math.PI / 6, SMOOTH_LAWS[law].shiftK);
expectType<number>(solveCriticalG3K(2 / 3) + cubic.P3.y + cubic.kStar);
expectType<number | undefined>(cubic.raw.at(0)?.s);
expectType<number>(getLawKFactor(law));
expectType<number>(SMOOTH_LAWS['exp-default'].F(0.5));

declare const element: HTMLElement;
declare const button: HTMLButtonElement;
applyAnalyticSmoothMask(null);
applyAnalyticSmoothMask(element, { ...curve, inset: 2, pixelCoverage: false, strokeWidth: 1 });
const group = bindSmoothGroup(element, { ...pill, stroke: '#111' });
group.refresh({ segs: 16 });
expectType<string>(group.outline(button, 72, 32));
group.destroy();

// @ts-expect-error Capsules derive their extent from their short axis.
buildSmoothCapsulePath(90, 40, { d: 8 });
// @ts-expect-error The rectangle offset takes positional law parameters.
buildExactOffsetRectPath(200, 80, 2, 32, curve);
// @ts-expect-error Unknown law.
getUnit4C1A4C('invalid/id');
// @ts-expect-error Unknown fit mode.
buildSmoothRectPath(100, 60, { fitMode: 'cubic' });
// @ts-expect-error The group adapter needs a mounted element.
bindSmoothGroup('.ds-toolbar');

const profile = { degree: 7, law: 'poly-g3', alpha: 27 } as const;
const quartic = { degree:4, pieces:3, law:'poly-g3', alpha:27 } as const;
expectType<number>(measureCornerFit(quartic).segments);
expectType<number | undefined>(resolveHighOrderCapsule(80,64,quartic)?.pieces);
createCornerLayer(element,quartic).destroy();
applyAnalyticSmoothMask(element,{degree:5,pieces:2});
bindContinuousUI(element,quartic);
// @ts-expect-error Four cubics for SVG use segs, not pieces.
measureCornerFit({degree:5,pieces:4});
const layer = createCornerLayer(element, profile);
expectType<number>(layer.draw([{w: 140, h: 44, stroke: [0.1,0.2,0.9], strokeWidth: 1, gap: 4}]));
expectType<number>(layer.draw([{x:.15, y:.75, w:80, h:64, capsule:true}], { pixelAlign:true }));
expectType<string | null>(layer.info().backend);
expectType<number>(measureCornerFit(profile).points[0].delta);
expectType<number | undefined>(resolveHighOrderCorner(120, 40, profile)?.R);
expectType<number>(HIGH_ORDER_FITS[0].alpha);
const adaptive = resolveHighOrderCapsule(80,64,{ ...profile, straight:4 });
expectType<'preset' | 'hermite' | undefined>(adaptive?.source);
expectType<number | undefined>(adaptive?.straight);
expectType<number>(getCapsuleAngleLimit(80,64,{law:'poly-g3',straight:4}));
expectType<readonly number[]>(layer.info().angles);
createCornerLayer(element,{...profile,strict:true}).destroy();
applyAnalyticSmoothMask(element, profile);
bindContinuousUI(element, profile);
layer.destroy();
// @ts-expect-error Degree and cubic segment count are separate settings.
createCornerLayer(element, { degree: 16 });

import * as lite from 'continuity-design-system/lite';
import { bindContinuousUI as bindLite } from 'continuity-design-system/lite/ui';
expectType<string>(lite.buildSmoothRectPath(144,36,{law:'poly-g3',d:12}));
expectType<number>(lite.getSmoothInsetLimit(144,36,{capsule:true}));
const liteBinding=bindLite(element,{degree:7,pieces:2});
liteBinding.refresh({law:'poly-g3',segs:8});
// @ts-expect-error The lightweight entry never switches to another law.
liteBinding.refresh({law:'exp-default'});
// @ts-expect-error Superellipse exponents require the full entry.
lite.buildSmoothRectPath(144,36,{n:4});
// @ts-expect-error The lightweight path entry is not a custom fit registry.
lite.buildSmoothCapsulePath(144,36,{law:'blend'});
// @ts-expect-error Offsets cannot silently switch to a different law.
lite.buildExactOffsetRectPath(144,36,3,12,'circle');
liteBinding.destroy();
