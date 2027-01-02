import { DEFAULT_CORNER_PROFILE, bindSmoothGroup } from './smooth-corner.js';
import { applySmoothMasks, resizeSmoothMask, smoothBoxSize } from './surfaces/mask.js';
import { concentricRectInset } from './surfaces/layout.js';
import { checkedCornerLaw, finiteCornerValue } from './geometry/inputs.js';
import { createResizePreview } from './surfaces/stretch.js';
import { controlSurfacePath } from './surfaces/coverage.js';
import { curveKey } from './geometry/laws.js';

// Pair with templates/base.css. Only the documented controls and explicitly marked
// surfaces are owned here. Keep popovers and outer shadows outside clipped elements.
const uiRoots = new WeakMap();
const uiGroups = '.ds-toolbar,.ds-option-list';
const uiTargets = uiGroups + ',.ds-check,.ds-range,.ds-switch,.ds-badge,.ds-tab,.ds-btn,.ds-card,[role="tablist"],[role="tab"],[data-continuous]';

function edgeMask(width, height, options, thickness, inset, color = 'white') {
  const d = controlSurfacePath(width - 2 * inset, height - 2 * inset, options.d, { ...options, law: curveKey(options) }, false, 0);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height +
    '"><path transform="translate(' + inset + ' ' + inset + ')" fill="none" stroke="' + color + '" stroke-width="' +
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

// A framework must always be able to remove the input from its original parent.
// A declared rail clips a CSS gradient. A bare input paints the same path as a
// background so a clip never cuts its native thumb or its enlarged hit area.
function railHost(input) {
  return input.parentElement?.matches('.ct-rail') ? input.parentElement : null;
}

function mountRail(input, win) {
  const rail = railHost(input);
  const host = rail || input;
  const marked = host.hasAttribute('data-ct-bound');
  host.setAttribute('data-ct-bound','');
  const props = rail ? ['--ct-value','--ct-rail','--ct-focus-ring'] : ['--ct-range-image','--ct-focus-ring'];
  const saved = props.map(k => [k,host.style.getPropertyValue(k),host.style.getPropertyPriority(k)]);
  let path, width, signature;
  const color = (css,key) => css.getPropertyValue(key).trim().replace(/[<>&"]/g,'');
  const sync = () => {
    const min = input.min === '' ? 0 : Number(input.min);
    const max = input.max === '' ? 100 : Number(input.max);
    const fraction = max > min ? (input.valueAsNumber - min) / (max - min) : 0;
    const value = 100 * Math.max(0, Math.min(1, fraction || 0)) + '%';
    if (rail) rail.style.setProperty('--ct-value',value);
    else if (path) {
      const css = win.getComputedStyle(input);
      const ink = color(css,'--range-ink') || color(css,'--accent');
      const rest = color(css,'--surface-soft');
      const next = [path,width,value,ink,rest].join('|');
      if (signature === next) return;
      signature = next;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' 4" preserveAspectRatio="none">'+
        '<linearGradient id="track"><stop offset="'+value+'" stop-color="'+ink+'"/>'+
        '<stop offset="'+value+'" stop-color="'+rest+'"/></linearGradient>'+
        '<path fill="url(#track)" d="'+path+'"/></svg>';
      input.style.setProperty('--ct-range-image','url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
    }
  };
  const observer = new win.MutationObserver(sync);
  observer.observe(input, { attributes: true, attributeFilter: ['min','max','value','step','disabled'] });
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  return {
    rail,
    paint(options) {
      const css = win.getComputedStyle(input);
      width = parseFloat(css.width);
      if (!(width > 0)) return;
      const caps = { ...options, law: options.smoothCapsule === false ? 'circle' : curveKey(options), alpha: options.capsuleAlpha };
      path = controlSurfacePath(width, 4, 2, caps, true, 0);
      if (rail) rail.style.setProperty('--ct-rail', 'path("' + path + '")');
      // The focus modality can change without a second focusin.
      const ink = rail ? 'white' : color(css,'--accent-fg') || color(css,'--accent');
      host.style.setProperty('--ct-focus-ring', edgeMask(width, 26, { ...options, d: 8 }, 2, 1, ink));
      sync();
    },
    destroy() {
      observer.disconnect();
      input.removeEventListener('input', sync);
      input.removeEventListener('change', sync);
      if (!marked) host.removeAttribute('data-ct-bound');
      for (const [key,value,priority] of saved) {
        if (value) host.style.setProperty(key,value,priority);
        else host.style.removeProperty(key);
      }
    }
  };
}

function controlSetback(el, options) {
  const value=el.dataset.continuous;
  return value?.trim() && Number.isFinite(+value) ? +value : el.matches('.ds-check') ? 4.5 : options.d ?? 12;
}

// Skip layout-only rows (for example a dialog's header and actions). A
// separately painted control is a boundary, even inside another card.
const insetParent=el=>el.parentElement?.closest(uiTargets);

// Only marked controls follow a frame. A row may touch its top and right
// edges, or move to the bottom and span the whole frame after text wraps.
function inheritedInset(el, options, win, managed) {
  // Line height can be fractional. Snapping it before inferring CSS scale
  // would change even a whole-pixel inset when the message wraps.
  const size=node=>smoothBoxSize(node,win.getComputedStyle(node),false,false);
  let node=el, inset=0, room=Infinity;
  while (node.dataset.continuous==='inset') {
    const parent=insetParent(node);
    if (!managed.has(parent) || !parent.matches('.ds-card,[data-continuous]') ||
        parent.matches('[data-continuous="capsule"],.ds-toolbar,.ds-option-list')) return;
    const outer=parent.getBoundingClientRect(), inner=node.getBoundingClientRect();
    const box=size(parent);
    if (!(outer.width>0 && outer.height>0 && inner.width>0 && inner.height>0)) return;
    const x=Math.min(inner.left-outer.left,outer.right-inner.right)*box.w/outer.width;
    const y=Math.min(inner.top-outer.top,outer.bottom-inner.bottom)*box.h/outer.height;
    if (x<=0 || y<=0 || Math.abs(x-y)>.1) return;
    const gap=Math.round((x+y)*512)/1024;
    inset+=gap;
    const {w,h}=size(node);
    // A descendant may fit even when a short intermediate layer cannot.
    // Check the entire chain before deriving any contour from its root.
    room=Math.min(room,w/2,h/2)+gap;
    node=parent;
    if (node.dataset.continuous!=='inset') {
      const d=Math.min(controlSetback(node,options),box.w/2,box.h/2);
      return concentricRectInset(d,inset,2*(room-inset),options);
    }
  }
}

function mountSurface(el, win, managed) {
  if (el.matches('input.ds-range')) return mountRail(el, win);
  const restore = saveSurface(el);
  return {
    paint(options, masks) {
      const mode = el.dataset.continuous;
      const check = el.matches('.ds-check'), toggle = el.matches('.ds-switch');
      const capsule = mode === 'capsule' || (mode == null && el.matches('.ds-switch,.ds-badge'));
      const d = controlSetback(el, options);
      const alpha = toggle ? Math.min(12, options.capsuleAlpha) :
        capsule ? options.capsuleAlpha : options.alpha;
      const focus = el.matches(':focus-visible') ||
        (el.hasAttribute('data-continuous-stroke') && !!el.querySelector(':scope > :focus-visible'));
      const panel = el.matches('.ds-card,.ds-btn:not(.ds-btn-primary,.ds-btn-danger,.ds-btn-ghost,[aria-pressed=true])');
      const width = Number(el.dataset.continuousStroke ?? (panel ? 1 : 0));
      const strokeWidth = focus ? 2 : Number.isFinite(width) ? Math.max(0,width) : 0;
      const strokeGap = focus && el.matches('.ds-btn-primary,.ds-btn-danger,[role=tab][aria-selected=true],.ds-tab[aria-selected=true]') ? 2 : 0;
      const stroke = focus ? 'var(--ct-focus,var(--accent-fg,Highlight))' : 'var(--ct-stroke,var(--border-strong))';
      const profile = { ...options, alpha, d, capsule };
      if (mode==='inset') Object.assign(profile,inheritedInset(el,options,win,managed));
      if (capsule && options.smoothCapsule === false) profile.law = 'circle';
      // A checkbox cannot host the SVG stroke layer. Its pseudo-element paints
      // the same inside edge, leaving the browser's input and check mark intact.
      if (check) {
        el.style.setProperty('--ct-check-edge', edgeMask(16, 16, profile, focus ? 4.4 : 2.8, 0));
      }
      masks.push({ el, options: { ...profile, strokeWidth: check ? 0 : strokeWidth, stroke, strokeGap } });
    },
    destroy: restore
  };
}

/**
 * Bind a Document or a mounted subtree. Use data-continuous="16" for an extent
 * in CSS pixels, "inset" to follow an adjacent frame, "capsule" for caps,
 * or "off" to exclude an entire subtree.
 * The host application owns selection, ARIA state and keyboard behavior.
 */
export function bindContinuousUI(root = document, init = {}) {
  function validate({law,alpha,n,segs,fitMode='arc',optimize=true,params,capsuleAlpha,d,degree,pieces}) {
    checkedCornerLaw(curveKey({law,params}),alpha,n,segs,fitMode,optimize);
    finiteCornerValue(capsuleAlpha,'capsuleAlpha');
    if (d!==undefined) finiteCornerValue(d,'d');
    if (![3,4,5,6,7].includes(degree) || ![1,2,3].includes(pieces))
      throw new RangeError('Expected degree 3–7 and pieces 1–3.');
  }
  const doc = root.ownerDocument || root;
  const win = doc.defaultView;
  const options = { ...DEFAULT_CORNER_PROFILE, capsuleAlpha: DEFAULT_CORNER_PROFILE.alpha, ...init };
  validate(options);
  uiRoots.get(root)?.destroy();
  const managed = new Map();
  const insets = new Set();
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
    const changed = new Set(), ratio = win.devicePixelRatio;
    for (const entry of entries) {
      // When a breakpoint switches to intrinsic sizing, release containment
      // outside this observer delivery so text can reflow without a loop.
      const paint = entry.target._scMaskSig, box = entry.borderBoxSize?.[0];
      if (paint?.sized && box && Math.round(box.blockSize * ratio) !== Math.round(paint.h * ratio)
          && entry.target.computedStyleMap?.().get('height')?.unit !== 'px') {
        schedule();
        continue;
      }
      if (!resizeSmoothMask(entry, ratio, preview)) changed.add(entry.target);
    }
    preview.settle();
    if (insets.size) {
      const resized=new Set(entries.map(entry=>entry.target));
      for (const el of insets) {
        for (let node=el; insets.has(node);) {
          node=insetParent(node);
          if (resized.has(node)) { changed.add(el); break; }
        }
      }
    }
    if (changed.size) paint(changed);
  });
  const release = el => {
    preview.clear(el);
    resize?.unobserve(el);
    managed.get(el).destroy();
    managed.delete(el);
  };
  const refresh = changes => {
    if (disposed) return;
    if (changes) {
      validate({...options,...changes});
      Object.assign(options, changes);
    }
    insets.clear();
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
      const changedRail = el.matches('input.ds-range') ? binding.rail !== railHost(el) : 'rail' in binding;
      if (!nodes.has(el) || !!binding.refresh !== el.matches(uiGroups) || changedRail) release(el);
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
        if (el.dataset.continuous==='inset') insets.add(el);
        if (!managed.has(el)) {
          managed.set(el, mountSurface(el, win, managed));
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
        if (record.attributeName === 'aria-selected' || record.attributeName === 'aria-pressed') {
          if (managed.has(record.target) && !record.target.matches(uiGroups)) paint([record.target]);
          return false;
        }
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
    attributeFilter: ['data-continuous', 'data-continuous-stroke', 'data-selection-motion', 'data-theme', 'aria-pressed', 'aria-selected', 'role', 'hidden', 'open', 'class']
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
      insets.clear();
      uiRoots.delete(root);
    }
  };
  uiRoots.set(root, api);
  refresh();
  return api;
}
