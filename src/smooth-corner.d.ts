/** Source curvature profiles. Use getFittedCornerSamples to inspect the fitted path. */
interface LawDefinition<K extends string> {
  readonly label: string;
  readonly kind: K;
  readonly F: K extends 'circle' | 'micro' ? (u?: number) => number : (u: number) => number;
}

interface CustomCurve<K extends 'ramp' | 'whole'> extends LawDefinition<K> {
  readonly custom: true;
  readonly id: string;
  readonly parameters: Readonly<Record<string, Readonly<{
    label: string; min: number; max: number; step: number; default: number;
  }>>>;
  readonly defaults: Readonly<Record<string, number>>;
}

export const SMOOTH_LAWS: {
  readonly 'exp-default': LawDefinition<'ramp'>;
  readonly 'exp-soft': LawDefinition<'ramp'>;
  readonly 'exp-steep': LawDefinition<'ramp'>;
  readonly 'poly-g2': LawDefinition<'ramp'>;
  readonly 'poly-g3': LawDefinition<'ramp'>;
  readonly 'poly-g4': LawDefinition<'ramp'>;
  readonly 'poly-g5': LawDefinition<'ramp'>;
  readonly bump: LawDefinition<'whole'>;
  readonly 'cubic-g2': LawDefinition<'cubic_g2'>;
  readonly 'cubic-g3': LawDefinition<'cubic_g3'> & { readonly shiftK: null };
  readonly 'cubic-g3-k5': LawDefinition<'cubic_g3'> & { readonly shiftK: 0.2 };
  readonly 'squircle-4': LawDefinition<'squircle'> & { readonly n: 4 };
  readonly circle: LawDefinition<'circle'>;
  readonly micro: LawDefinition<'micro'>;
// BEGIN generated profiles
// END generated profiles
};

export type SmoothLaw = keyof typeof SMOOTH_LAWS;
export type FitMode = 'arc' | 'pure';

/** Shared target. degree selects the display fit and segs counts cubics per SVG transition. */
export const DEFAULT_CORNER_PROFILE: Readonly<{
  law: 'poly-g3'; alpha: 27; degree: 7; pieces: 2; segs: 4;
}>;

export interface CurveOptions {
  /** Default 'poly-g3'. */
  law?: SmoothLaw;
  /** Parameters declared by the selected custom curve. Unspecified values use its defaults. */
  params?: Readonly<Record<string, number>>;
  /** Entry angle in degrees. Default 27. */
  alpha?: number;
  /** Lamé exponent for 'squircle-4'. Pass 4 explicitly to use the current fit at n = 4. */
  n?: number;
  /** Integer from 1 to 1024. Default 4. Counts depend on the shape, law and fit mode. */
  segs?: number;
  /** Default 'arc'. */
  fitMode?: FitMode;
  /** Use optimized fits where available. Default true. */
  optimize?: boolean;
}

export interface RectOptions extends CurveOptions {
  /** Corner extent along each adjacent side. Default 32, or 5 for 'micro'. */
  d?: number;
  /** Throw RangeError for invalid dimensions, extent or applicable angle. */
  strict?: boolean;
}

export interface CapsuleOptions extends CurveOptions {
  /** Throw RangeError if the requested angle or cap span does not fit. */
  strict?: boolean;
}

export interface InsetOptions extends RectOptions {
  /** Measure a capsule instead of a rectangle. The capsule determines its own extent. */
  capsule?: boolean;
}

/** Closed SVG path in the box's local coordinates. */
export function buildSmoothRectPath(w: number, h: number, options?: RectOptions): string;
export function buildSmoothCapsulePath(w: number, h: number, options?: CapsuleOptions): string;

export interface ResolvedCapsule {
  readonly u: UnitCapsule;
  /** Scale of the normalized cap. Equals the arc radius when a circular arc is present. */
  readonly R: number;
  /** Actual extent of one cap along the long axis. */
  readonly Dcap: number;
  /** Actual entry angle in degrees for angle-driven laws. */
  readonly aEff: number;
  /** Long side needed by the requested cap pair before adapting to the box. */
  readonly minimumLength: number;
  readonly adjusted: boolean;
}

/** Largest supported angle leaving at least straight CSS px on each long side. Returns 0 for a semicircular end. */
export function getCapsuleAngleLimit(w: number, h: number, options?: Pick<CurveOptions,'law'|'params'> & {straight?: number}): number;

/** Requires finite positive dimensions even when strict is false. */
export function resolveSmoothCapsule(w: number, h: number, options?: CapsuleOptions): ResolvedCapsule;

/** Use outer dimensions. Keep the inset strictly below this limit with a numerical margin. */
export function getSmoothInsetLimit(w: number, h: number, options?: InsetOptions): number;

/** Outer dimensions in, inner-local path out. Translate by (T,T) inside the outer box. */
export function buildExactOffsetRectPath(
  w: number, h: number, T: number, outerD: number, lawKey?: SmoothLaw,
  alpha?: number, segs?: number, fitMode?: FitMode, optimize?: boolean, n?: number, params?: CurveOptions['params']
): string;

/** Inner dimensions in, inner-local path out. The legacy outerH slot is ignored. */
export function buildExactOffsetCapsulePath(
  w: number, h: number, T: number, outerH?: number, options?: CurveOptions
): string;

/** Single-cubic approximation. Returns null for unsupported or infeasible cases. */
export function buildClosedFormOffsetRectPath(
  w: number, h: number, T: number, outerD: number,
  options?: Pick<CurveOptions, 'law' | 'alpha' | 'fitMode'>
): string | null;

/** Diagonal extent correction for a similar inner corner. */
export function getLawKFactor(lawKey?: SmoothLaw, alphaDeg?: number, n?: number, params?: CurveOptions['params']): number;

/** Unit offsets measured leftward and downward from the top-right vertex. */
export interface CornerPoint {
  readonly dx: number;
  readonly dy: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Cubic<P = Point> {
  readonly p0: P;
  readonly p1: P;
  readonly p2: P;
  readonly p3: P;
}

export interface UnitCorner {
  readonly kind: '4c1a4c' | 'pure' | 'whole' | 'squircle' | 'circle' | 'micro';
  /** Entry side only, up to the circular arc or diagonal. */
  readonly cubics: readonly Cubic<CornerPoint>[];
  /** Unsplit 90-degree control net for a three-cubic superellipse. */
  readonly quadrant?: readonly Cubic<CornerPoint>[];
  readonly aRad: number;
  readonly betaRad: number;
  readonly R: number;
  readonly maxKPerD: number;
}

export function getUnit4C1A4C(
  lawKey?: SmoothLaw, alphaDeg?: number, segsPerRamp?: number,
  fitMode?: FitMode, optimize?: boolean, n?: number, params?: CurveOptions['params']
): UnitCorner;
export const getUnitCorner4C1A4C: typeof getUnit4C1A4C;

export interface CornerCacheStats {
  readonly size: number;
  readonly limit: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
}
/** Per-module snapshot. The source cache is shared across segmentation choices. */
export function getCornerCacheInfo(): Readonly<{
  sources: CornerCacheStats;
  units: CornerCacheStats;
}>;

export interface CapsuleCubic extends Cubic {
  readonly th0: number;
  readonly th1: number;
  readonly k0: number;
  readonly k1: number;
}

export interface UnitCapsule {
  readonly kind: 'smooth' | 'pure' | 'whole' | 'squircle' | 'circle';
  readonly cubics: readonly CapsuleCubic[];
  readonly aRad: number;
  readonly betaFull: number;
  readonly X1: number;
  readonly Y1: number;
  readonly denom: number;
  readonly spanPerR: number;
}

export function getUnitCapsuleData(
  lawKey?: SmoothLaw, alphaDeg?: number, segsPerRamp?: number,
  fitMode?: FitMode, optimize?: boolean, n?: number, params?: CurveOptions['params']
): UnitCapsule;

export interface CornerSample extends CornerPoint {
  /** Tangent angle in radians. */
  readonly th: number;
  /** Curvature at unit extent. Divide by the effective extent for physical curvature. */
  readonly k: number;
}

export interface FittedCornerSamples {
  readonly pts: readonly CornerSample[];
  readonly RPerD: number;
  readonly maxKPerD: number;
  readonly length: number;
}

/** Sample one normalized 90-degree corner at samples + 1 positions. Use 1 to 262144 intervals. */
export function getFittedCornerSamples(
  lawKey?: SmoothLaw, alpha?: number, samples?: number, segs?: number,
  fitMode?: FitMode, optimize?: boolean, n?: number, params?: CurveOptions['params']
): FittedCornerSamples;

export interface SingleCubicSample extends Point {
  readonly s: number;
  readonly th: number;
  readonly k: number;
  readonly speed: number;
  readonly slope: number;
}

export interface SingleCubicG3 {
  readonly P0: Point;
  readonly P1: Point;
  readonly P2: Point;
  readonly P3: Point;
  readonly D1: number;
  readonly X1: number;
  readonly Y1: number;
  readonly ell1: number;
  readonly maxK: number;
  readonly aRad: number;
  readonly raw: readonly SingleCubicSample[];
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly k: number;
  readonly kStar: number;
  readonly delta: number;
  readonly denom: number;
  readonly spanPerR: number;
}

/** s = alphaRad / (pi / 4). Default fOverR = 1 + s. */
export function solveCriticalG3K(s: number, fOverR?: number): number;
/** Pass radians here. Omitting shiftK or passing null selects the critical shift. */
export function buildSingleCubicG3(alphaRad: number, shiftK?: number | null): SingleCubicG3;

/** Align a stationary outer frame in CSS px. Keep all nested offsets relative to it. */
export function alignCornerOrigin(x: number, y: number, options?: {
  /** Defaults to the current device pixel ratio, or 1 outside a browser. */
  dpr?: number;
  /** Viewport position of the local origin in CSS px. Defaults to (0, 0). */
  originX?: number;
  originY?: number;
}): { x: number; y: number };

export interface GroupOptions extends CurveOptions {
  /** Display profile (default 7). Degrees 4–7 use G³ joins for available profiles. */
  degree?: 3 | 4 | 5 | 6 | 7;
  /** Polynomial pieces per high-order transition. Defaults to two. SVG uses segs. */
  pieces?: 1 | 2 | 3;
  d?: number;
  /** Multirow frames. The default adds a short terminal transition before offsetting. */
  toolbarCorners?: 'continuous' | 'parallel' | 'balanced';
  /** Override alpha for toolbar capsules, including items in wrapped rows. */
  capsuleAlpha?: number;
  /** Use semicircular ends for toolbar capsules when false. */
  smoothCapsule?: boolean;
  /** Inside stroke width in CSS pixels. Default 0. */
  strokeWidth?: number;
  stroke?: string;
  /** Enable coverage masks when supported. Default true. */
  pixelCoverage?: boolean;
}

export interface MaskOptions extends Omit<GroupOptions, 'capsuleAlpha' | 'smoothCapsule' | 'toolbarCorners'> {
  capsule?: boolean;
  /** Retain fractional dimensions at non-integer device pixel ratios. */
  grouped?: boolean;
  /** Distance from a larger parent outline in CSS pixels. */
  inset?: number;
}

export const HIGH_ORDER_FITS: ReadonlyArray<Readonly<{law: SmoothLaw; alpha: number; label: string}>>;

export interface HighOrderCorner {
  /** Precomputed optimizer result or direct construction from the integral. */
  readonly source: 'preset' | 'hermite';
  readonly law: SmoothLaw;
  readonly alpha: number;
  readonly w: number;
  readonly h: number;
  readonly degree: 4 | 5 | 6 | 7;
  readonly pieces: 1 | 2 | 3;
  readonly capsule: boolean;
  readonly vertical: boolean;
  readonly inset: number;
  /** From a box corner to the straight-edge contact. */
  readonly span: number;
  /** Outer arc radius, then the visible radius after inset. */
  readonly R: number;
  readonly radius: number;
}

/** Returns null for an unsupported fit, size or offset. Defaults to degree 7. */
export function resolveHighOrderCorner(w: number, h: number, options?: MaskOptions): HighOrderCorner | null;

export interface HighOrderCapsule extends HighOrderCorner {
  readonly requestedAlpha: number;
  readonly adjusted: boolean;
  readonly straight: number;
}

/** Reduce the angle to fit, retaining the requested degree. Null if no high-order cap fits. */
export function resolveHighOrderCapsule(w: number, h: number, options?: MaskOptions & {straight?: number}): HighOrderCapsule | null;

// Allow geometry-only consumers to omit the DOM library from their TypeScript project.
type BrowserElement<K extends string> =
  typeof globalThis extends Record<K, { prototype: infer T }> ? T : never;

/** Apply once after layout. Call again when the element changes size. */
export function applyAnalyticSmoothMask(
  el: BrowserElement<'HTMLElement'> | null | undefined, options?: MaskOptions
): void;

export interface SmoothGroup {
  refresh(changes?: GroupOptions): void;
  outline(button: BrowserElement<'HTMLElement'>, w: number, h: number): string;
  destroy(): void;
}

/** Bind a mounted .ds-toolbar or .ds-option-list and its direct button children. */
export function bindSmoothGroup(
  group: BrowserElement<'HTMLElement'>, init?: GroupOptions
): SmoothGroup;
