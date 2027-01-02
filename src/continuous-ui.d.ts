import type { CurveOptions } from './smooth-corner.js';

export interface ContinuousUIOptions extends CurveOptions {
  /** Defaults to 7. Degrees 4–7 use the selected profile when available. */
  degree?: 3 | 4 | 5 | 6 | 7;
  /** Polynomial pieces per high-order transition. Defaults to two. SVG uses segs. */
  pieces?: 1 | 2 | 3;
  /** Standalone rectangle extent in CSS pixels. Defaults to 12. */
  d?: number;
  /** Independent cap angle in degrees. Defaults to 27. Switch tracks stop at 12. */
  capsuleAlpha?: number;
  /** Frames of wrapped toolbars. Defaults to 'continuous'. */
  toolbarCorners?: 'continuous' | 'parallel' | 'balanced';
  /** Set false to compare against ordinary semicircular caps. */
  smoothCapsule?: boolean;
  /** Use coverage masks when available. False requests original vector paths. */
  pixelCoverage?: boolean;
}

export interface ContinuousUIBinding {
  /** Merge options, rescan the root and update measured outlines. */
  refresh(changes?: ContinuousUIOptions): void;
  /** Selection path for a managed toolbar item, suitable for bindSelectionMotion. */
  outline(button: HTMLElement, w: number, h: number): string;
  /** Disconnect observers and restore the mounted controls. */
  destroy(): void;
}

/**
 * Pair with templates/base.css. Handles .ds-toolbar, .ds-option-list, .ds-badge,
 * .ds-check, .ds-range, .ds-switch, .ds-btn, .ds-card, .ds-tab, [role=tablist] and [role=tab].
 * Use data-continuous="12" for other borderless containers or "capsule" for caps.
 * Use data-continuous="inset" on a direct child of a marked rectangle to
 * follow its two adjacent edges when their measured insets agree.
 * data-continuous="off" excludes a subtree. Put text inputs inside a marked
 * wrapper with data-continuous-stroke="1" to draw an inside border.
 * The application owns interaction, value updates and ARIA state.
 */
export function bindContinuousUI(
  root?: Document | HTMLElement,
  init?: ContinuousUIOptions
): ContinuousUIBinding;
