import type { SmoothLaw } from './smooth-corner.js';

/** sRGB components and optional opacity, all from 0 to 1. */
export type CornerColor = readonly [number,number,number,number?];

export interface CornerItem {
  x?: number;
  y?: number;
  w: number;
  h: number;
  /** Distance from the box corner to the end of a straight edge, in CSS px. */
  d?: number;
  capsule?: boolean;
  strokeWidth?: number;
  /** Empty space between the inside stroke and the fill, in CSS px. */
  gap?: number;
  /** Defaults to opaque black. */
  stroke?: CornerColor;
  /** Defaults to transparent when stroked, otherwise opaque black. */
  fill?: CornerColor;
}

export interface CornerLayerOptions {
  /** Use poly-g3 or a law and angle in HIGH_ORDER_FITS. */
  law?: SmoothLaw;
  alpha?: number;
  /** Defaults to 7. Degree 3 uses area tiles. 4–7 use a shared WebGL 2 draw with area fallback. */
  degree?: 3 | 4 | 5 | 6 | 7;
  /** Polynomial pieces per high-order transition. Defaults to two. SVG uses segs. */
  pieces?: 1 | 2 | 3;
  /** Segments per transition for degree 3 only. */
  segs?: 4 | 8 | 16;
  /** Reject insufficient capsule length instead of adjusting the angle. */
  strict?: boolean;
  backend?: 'area' | 'auto' | 'webgl2';
  /** Maximum RGBA payload of retained tiles. Defaults to 16 MiB. */
  cacheBytes?: number;
}

export interface CornerLayer {
  /** Replace the frame and return the number of visible controls. */
  draw(items: readonly CornerItem[], size?: {
    width?: number; height?: number; dpr?: number;
    /** Snap each outer origin on the canvas grid for a resting frame. Defaults to false for motion. */
    pixelAlign?: boolean;
  }): number;
  info(): Readonly<{
    backend: 'webgl2' | 'area' | null;
    reason: string | null;
    degree: 3 | 4 | 5 | 6 | 7;
    pieces: 1 | 2 | 3 | 4 | 8 | 16;
    law: SmoothLaw;
    alpha: number;
    count: number;
    /** Effective angles of consecutive batches, in drawing order. */
    angles: readonly number[];
    bytes: number;
    tiles: number;
    hits: number;
    misses: number;
  }>;
  destroy(): void;
}

/** Adds an aria-hidden canvas inside a positioned host. Does not own input or focus. */
export function createCornerLayer(host: HTMLElement, options?: CornerLayerOptions): CornerLayer;

/** One transition only. Lengths are in radii, k is curvature times R.
 * Each side of a shared knot is sampled. Angles are in radians. */
export function measureCornerFit(options?: Pick<CornerLayerOptions,'law'|'alpha'|'degree'|'pieces'|'segs'> & {
  steps?: number;
}): {
  law: SmoothLaw; alpha: number; degree: 3 | 4 | 5 | 6 | 7; segments: number;
  length: number; actualLength: number; peak: number; at: number; rms: number;
  points: Array<{s:number; x:number; y:number; k:number; reference:number; delta:number; piece:number; angle:number}>;
};
