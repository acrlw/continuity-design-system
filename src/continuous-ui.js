import { DEFAULT_CORNER_PROFILE, bindSmoothGroup } from './smooth-corner.js';
import { applySmoothMasks, resizeSmoothMask } from './surfaces/mask.js';
import { createResizePreview } from './surfaces/stretch.js';
import { controlSurfacePath } from './surfaces/coverage.js';
import { curveKey } from './geometry/laws.js';

// Pair with templates/base.css. Only the documented controls and explicitly marked
// surfaces are owned here. Keep popovers and outer shadows outside clipped elements.
const uiRoots = new WeakMap();
const uiGroups = '.ds-toolbar,.ds-option-list';
const uiTargets = uiGroups + ',.ds-check,.ds-range,.ds-switch,.ds-badge,.ds-tab,.ds-btn,.ds-card,[role="tablist"],[role="tab"],[data-continuous]';

function edgeMask(width, height, options, thickness, inset) {
  const d = controlSurfacePath(width - 2 * inset, height - 2 * inset, options.d, { ...options, law: curveKey(options) }, false, 0);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height +
    '"><path transform="translate(' + inset + ' ' + inset + ')" fill="none" stroke="white" stroke-width="' +
    thickness + '" d="' + d + '"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

function saveSurface(el) {
  const wasActive = el.classList.contains('sc-active');
  const wasPieces = el.getAttribute('data-sc-pieces');
  const wasDegree = el.getAttribute('data-sc-degree'), wasAlpha = el.getAttribute('data-sc-alpha');
  const styles = ['clip-path', '-webkit-mask-box-image', 'border-radius', 'border-width', 'position', '--ct-check-edge']
    .map(name => [name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]);
  return () => {
    for (const [name, value, priority] of styles) {
      if (value) el.style.setProperty(name, value, priority);
      else el.style.removeProperty(name);
    }
    if (!wasActive) el.classList.remove('sc-active');
    if (wasDegree === null) el.removeAttribute('data-sc-degree');
    else el.setAttribute('data-sc-degree',wasDegree);
    if (wasPieces === null) el.removeAttribute('data-sc-pieces');
    else el.setAttribute('data-sc-pieces',wasPieces);
    if (wasAlpha === null) el.removeAttribute('data-sc-alpha');
    else el.setAttribute('data-sc-alpha',wasAlpha);
    el.querySelector(':scope > [data-smooth-outline]')?.remove();
    delete el._scMaskSig;
  };
}

// The browser owns the thumb and the larger hit area. Clip only the painted rail.
function mountRail(input, win) {
  const rail = input.ownerDocument.createElement('span');
  rail.className = 'ct-rail';
  input.before(rail);
  rail.append(input);
  const sync = () => {
    const min = input.min === '' ? 0 : Number(input.min);
    const max = input.max === '' ? 100 : Number(input.max);
    const fraction = max > min ? (input.valueAsNumber - min) / (max - min) : 0;
    rail.style.setProperty('--ct-value', 100 * Math.max(0, Math.min(1, fraction)) + '%');
  };
  const observer = new win.MutationObserver(sync);
  observer.observe(input, { attributes: true, attributeFilter: ['min', 'max', 'value', 'step', 'style'] });
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  return {
    paint(options) {
      sync();
      const width = parseFloat(win.getComputedStyle(input).width);
      if (width > 0) {
        const path = controlSurfacePath(width, 4, 2, { ...options, law: curveKey(options), alpha: options.capsuleAlpha }, true, 0);
        rail.style.setProperty('--ct-rail', 'path("' + path + '")');
        if (input.matches(':focus-visible')) {
          rail.style.setProperty('--ct-focus-ring', edgeMask(width, 26, { ...options, d: 8 }, 2, 1));
        }
      }
    },
    destroy() {
      observer.disconnect();
      input.removeEventListener('input', sync);
      input.removeEventListener('change', sync);
      if (input.parentNode === rail) rail.replaceWith(input);
      else rail.remove();
    }
  };
}

function mountSurface(el, win) {
  if (el.matches('input.ds-range')) return mountRail(el, win);
  const restore = saveSurface(el);
  return {
    paint(options, masks) {
      const mode = el.dataset.continuous;
      const check = el.matches('.ds-check'), toggle = el.matches('.ds-switch');
      const capsule = mode === 'capsule' || (mode == null && el.matches('.ds-switch,.ds-badge'));
      const d = mode?.trim() && Number.isFinite(+mode) ? +mode : check ? 4.5 : options.d ?? 12;
      const alpha = toggle ? Math.min(12, options.capsuleAlpha) :
        capsule ? options.capsuleAlpha : options.alpha;
      const focus = el.matches(':focus-visible') ||
        (el.hasAttribute('data-continuous-stroke') && !!el.querySelector(':scope > :focus-visible'));
      const strokeWidth = focus ? 2 : Number(el.dataset.continuousStroke) || 0;
      const stroke = focus ? 'var(--ct-focus,var(--accent-fg,Highlight))' : 'var(--ct-stroke,var(--border-strong))';
      const profile = { ...options, alpha, d, capsule };
      if (capsule && options.smoothCapsule === false) profile.law = 'circle';
      // A checkbox cannot host the SVG stroke layer. Its pseudo-element paints
      // the same inside edge, leaving the browser's input and check mark intact.
      if (check) {
        el.style.setProperty('--ct-check-edge', edgeMask(16, 16, profile, focus ? 4.4 : 2.8, 0));
      }
      masks.push({ el, options: { ...profile, strokeWidth: check ? 0 : strokeWidth, stroke } });
    },
    destroy: restore
  };
}

/**
 * Bind a Document or a mounted subtree. Use data-continuous="16" for an extent
 * in CSS pixels, "capsule" for caps, or "off" to exclude an entire subtree.
 * The host application owns selection, ARIA state and keyboard behavior.
 */
export function bindContinuousUI(root = document, init = {}) {
  uiRoots.get(root)?.destroy();
  const doc = root.ownerDocument || root;
  const win = doc.defaultView;
  const options = { ...DEFAULT_CORNER_PROFILE, capsuleAlpha: DEFAULT_CORNER_PROFILE.alpha, ...init };
  const managed = new Map();
  const preview = createResizePreview(root);
  const forced = win.matchMedia('(forced-colors: active)');
  const supported = win.CSS?.supports('clip-path', 'path("M0 0L1 0L0 1Z")');
  let frame = 0, disposed = false;
  const paint = elements => {
    const masks = [];
    for (const el of elements) {
      preview.clear(el);
      managed.get(el)?.paint?.(options, masks);
    }
    applySmoothMasks(masks);
  };
  const resize = win.ResizeObserver && new win.ResizeObserver(entries => {
    const changed = [], ratio = win.devicePixelRatio;
    for (const entry of entries) {
      // When a breakpoint switches to intrinsic sizing, release containment
      // outside this observer delivery so text can reflow without a loop.
      const paint = entry.target._scMaskSig, box = entry.borderBoxSize?.[0];
      if (paint?.sized && box && Math.round(box.blockSize * ratio) !== Math.round(paint.h * ratio)
          && entry.target.computedStyleMap().get('height')?.unit !== 'px') {
        schedule();
        continue;
      }
      if (!resizeSmoothMask(entry, ratio, preview)) changed.push(entry.target);
    }
    preview.settle();
    if (changed.length) paint(changed);
  });
  const release = el => {
    preview.clear(el);
    resize?.unobserve(el);
    managed.get(el).destroy();
    managed.delete(el);
  };
  const refresh = changes => {
    if (disposed) return;
    Object.assign(options, changes);
    const nodes = new Set();
    if (supported && !forced.matches) {
      if (root.matches?.(uiTargets)) nodes.add(root);
      for (const el of root.querySelectorAll(uiTargets)) {
        if (el.matches('button,[role="tab"]') && el.parentElement?.matches(uiGroups)) continue;
        nodes.add(el);
      }
      for (const el of nodes) {
        if (el.closest('[data-continuous="off"]') ||
            (el.classList.contains('sc-active') && !managed.has(el))) nodes.delete(el);
      }
    }
    for (const [el, binding] of managed) {
      if (!nodes.has(el) || !!binding.refresh !== el.matches(uiGroups)) release(el);
    }
    // Finish each group of independent controls before measuring a nested toolbar or list.
    const surfaces = [];
    for (const el of nodes) {
      if (el.matches(uiGroups)) {
        paint(surfaces);
        surfaces.length = 0;
        // A resize can change the shape without a new root scan.
        if (managed.has(el)) managed.get(el).refresh(options);
        else managed.set(el, bindSmoothGroup(el, options));
      } else {
        if (!managed.has(el)) {
          managed.set(el, mountSurface(el, win));
          resize?.observe(el, { box: 'border-box' });
        }
        surfaces.push(el);
      }
    }
    paint(surfaces);
  };
  const schedule = () => {
    if (!frame && !disposed) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
  };
  // The observer already reports resized controls. A display change can leave
  // their CSS dimensions intact while invalidating the device-pixel masks.
  let ratio = win.devicePixelRatio;
  const viewport = () => {
    if (!resize || ratio !== win.devicePixelRatio) schedule();
    else preview.viewport(managed.keys());
    ratio = win.devicePixelRatio;
  };
  const focus = event => {
    const surface = event.target.closest(uiTargets);
    if (surface) paint([surface]);
  };
  // Selection only changes paint. ResizeObserver still covers a button whose
  // active style changes its size. Container classes can reveal entire subtrees.
  const bindingClasses = (str, button) => (str || '').split(/\s+/)
    .filter(c => c && c !== 'sc-active' && !(button && c === 'active')).join(' ');
  const affectsTargets = el => managed.has(el) || el.matches?.(uiTargets) || !!el.querySelector?.(uiTargets);
  const observer = new win.MutationObserver(records => {
    if (records.some(record => {
      if (record.type === 'attributes') {
        if (record.attributeName === 'class') {
          const button = resize && record.target.matches('button,[role="tab"]');
          if (bindingClasses(record.oldValue, button) === bindingClasses(record.target.getAttribute('class'), button)) return false;
        }
        return affectsTargets(record.target);
      }
      return [...record.addedNodes, ...record.removedNodes].some(node =>
        node.matches?.(uiTargets) || node.querySelector?.(uiTargets));
    })) schedule();
  });
  observer.observe(root, {
    subtree: true, childList: true, attributes: true, attributeOldValue: true,
    attributeFilter: ['data-continuous', 'data-continuous-stroke', 'data-selection-motion', 'role', 'hidden', 'open', 'class']
  });
  root.addEventListener('focusin', focus);
  root.addEventListener('focusout', focus);
  root.addEventListener('reset', schedule);
  forced.addEventListener('change', schedule);
  win.addEventListener('resize', viewport);
  if (doc.fonts?.status === 'loading') doc.fonts.ready.then(schedule);
  doc.fonts?.addEventListener?.('loadingdone', schedule);
  const api = {
    refresh,
    outline: (button, w, h) => managed.get(button.parentElement)?.outline?.(button, w, h) || '',
    destroy() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      resize?.disconnect();
      preview.finish();
      if (frame) win.cancelAnimationFrame(frame);
      root.removeEventListener('focusin', focus);
      root.removeEventListener('focusout', focus);
      root.removeEventListener('reset', schedule);
      forced.removeEventListener('change', schedule);
      win.removeEventListener('resize', viewport);
      doc.fonts?.removeEventListener?.('loadingdone', schedule);
      for (const el of managed.keys()) release(el);
      uiRoots.delete(root);
    }
  };
  uiRoots.set(root, api);
  refresh();
  return api;
}
