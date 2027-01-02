import type { RectOptions, CapsuleOptions, InsetOptions, CurveOptions, FitMode } from './smooth-corner.js';
import type { ContinuousUIOptions, ContinuousUIBinding } from './continuous-ui.js';

export { DEFAULT_CORNER_PROFILE, alignCornerOrigin } from './smooth-corner.js';

type DefaultCurve<T> = Omit<T, 'law' | 'params' | 'n'> & {
  law?: 'poly-g3';
  params?: never;
  n?: never;
};
export type LiteRectOptions = DefaultCurve<RectOptions>;
export type LiteCapsuleOptions = DefaultCurve<CapsuleOptions>;
export type LiteUIOptions = DefaultCurve<ContinuousUIOptions>;
export interface LiteUIBinding extends Omit<ContinuousUIBinding, 'refresh'> {
  refresh(changes?: LiteUIOptions): void;
}

export function buildSmoothRectPath(w: number, h: number, options?: LiteRectOptions): string;
export function buildSmoothCapsulePath(w: number, h: number, options?: LiteCapsuleOptions): string;
export function getSmoothInsetLimit(w: number, h: number, options?: DefaultCurve<InsetOptions>): number;
/** Outer dimensions. Translate by (T,T) when placing the result. */
export function buildExactOffsetRectPath(
  w: number, h: number, T: number, outerD: number, law?: 'poly-g3',
  alpha?: number, segs?: number, fitMode?: FitMode, optimize?: boolean
): string;
/** Inner dimensions. The legacy outerH slot is ignored. */
export function buildExactOffsetCapsulePath(
  w: number, h: number, T: number, outerH?: number, options?: DefaultCurve<CurveOptions>
): string;
export function bindContinuousUI(root?: Document | HTMLElement, init?: LiteUIOptions): LiteUIBinding;
