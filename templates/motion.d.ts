export interface SelectionMotionOptions {
  /** Matches direct children only. */
  item?: string;
  /** Exactly one visible, enabled item must match this selector. */
  selected?: string;
  fill?: (item: HTMLElement, computed: CSSStyleDeclaration) => string;
  /** Use the geometry binding's outline callback for variable-width capsules. */
  outline?: (item: HTMLElement, width: number, height: number) => string;
}

export interface SelectionMotionBinding {
  /** Remove the transient background, keeping the current selection. */
  finish(): void;
  /** Stop all observers and restore the host. */
  destroy(): void;
}

/** Observe selection changes. The host retains control of selection and focus. */
export function bindSelectionMotion(
  host: HTMLElement, options?: SelectionMotionOptions
): SelectionMotionBinding;
