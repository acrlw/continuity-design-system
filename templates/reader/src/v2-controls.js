/* Continuity Reader · form controls, focus outlines and reading preferences. */
(() => {
  'use strict';

  function installControls(corners, embedded = false, setupFields) {
    const root = document.documentElement;
    const adapter={};
/* @reader-slot editor */
    const extraLists=adapter.moreLists||'';
    const html = (tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      if (tag === 'button') el.type = 'button';
      return el;
    };
    const svg = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);
    const icon = (name,size=18) => {
      const icons = {
        appearance:'M12 3.25a8.75 8.75 0 1 1 0 17.5 8.75 8.75 0 1 1 0-17.5Z M12 3.25a8.75 8.75 0 0 1 0 17.5Z',
        check:'m4.7 12.7 4.6 4.6L19.5 7',
        down:'m6 9 6 6 6-6', right:'m9 5 7 7-7 7', left:'m15 5-7 7 7 7',
        close:'m6 6 12 12M6 18 18 6',
        math:'M18.5 5C17 2.4 13 2.7 12 6l-3.3 12.1C8 21 5 21.6 3.8 19.4M7 10h9M14.2 14l6 6m0-6-6 6',
        swatches:'M12 3a9 9 0 0 0 0 18h1.4c2.9 0 2.9-3.3 1.4-4.5-1.1-.9-.5-2.5 1-2.5H18c4.5 0 4-11-6-11Zm-4.6 8.5h.08m1.8-4h.08M14 7h.08m3.1 3h.08',
        layout:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 9h18M9 9v11',
        flow:'M3 5h11M3 10h11M3 15h11M3 20h7M18 5h3m-3 4h3m-3 4h3',
        corners:'M4 20v-5C4 7 7 4 15 4h5M4 4h2m-2 0v2m6 14v-4a6 6 0 0 1 6-6h4',
        cjk:'M3 7h18M12 3.5V7m5 0c-1.4 6.6-6.8 11.4-13 13.5M7 7c1.3 5.9 6.2 11 13 13.5',
      };
      const el=svg('svg'), p=svg('path');
      el.setAttribute('aria-hidden','true'); el.setAttribute('viewBox','0 0 24 24');
      el.setAttribute('width',size); el.setAttribute('height',size);
      el.setAttribute('fill',name==='appearance'?'currentColor':'none');
      el.setAttribute('fill-rule','evenodd');
      p.setAttribute('d',icons[name]); p.setAttribute('stroke','currentColor');
      // Convert the target stroke back to the icon's 24-unit grid.
      const weight=1.5+Math.max(0,size-16)/16;
      p.setAttribute('stroke-width',String(24*weight/size));
      p.setAttribute('stroke-linecap','round'); p.setAttribute('stroke-linejoin','round');
      el.append(p);
      return el;
    };

    // Keep the 1px outline and the fill on one path. A 2px stroke on that
    // path is clipped only once by the outer shape. The shadow lives outside.
    const supported=!!window.ResizeObserver && CSS.supports('clip-path','path("M0 0L1 1Z")');
    const contours=new WeakMap();
    function paint(node,w,h) {
      const shape=contours.get(node);
      if (!shape || !supported) return;
      shape.visible=!!(w&&h);
      if (!shape.visible) return;
      // Keep the actual size. The menu and its inset rows share one origin.
      shape.w=w; shape.h=h;
      const curve=corners.path(w,h,shape.d);
      if (curve===shape.curve) return;
      shape.curve=curve;
      node.style.setProperty('--note-outline','path("'+curve+'")');
      node.setAttribute('data-smooth','');
      shape.line?.setAttribute('d',curve);
      if (shape.shadow) {
        // Cast from a sibling so the glass still samples the actual page.
        // Even-odd excludes the exact same curve from the shadow's interior.
        const box='M-128 -128H'+(w+128)+'V'+(h+128)+'H-128Z';
        shape.shadow.style.setProperty('--cast-shape','path("'+curve+'")');
        shape.shadow.style.clipPath='path(evenodd,"'+box+curve+'")';
      }
    }
    const sizes=supported && new ResizeObserver(entries=>{
      for (const entry of entries) {
        const el=entry.target, box=entry.borderBoxSize?.[0];
        paint(el,box?.inlineSize??el.offsetWidth,box?.blockSize??el.offsetHeight);
      }
    });
    function shape(node,d,border=false,shadow=null) {
      node.dataset.controlShape='';
      if (!supported) return node;
      const spec={d,shadow};
      if (border) {
        const frame=svg('svg'), line=svg('path');
        frame.classList.add('note-edge'); frame.setAttribute('aria-hidden','true');
        frame.setAttribute('fill','none'); line.setAttribute('stroke-width','2');
        frame.append(line); node.append(frame); spec.line=line;
      }
      contours.set(node,spec); sizes.observe(node,{box:'border-box'});
      return node;
    }
    if (!embedded) addEventListener('note:cornerschange',()=>{
      // Active controls only. ResizeObserver handles closed panels on reopen.
      for (const el of document.querySelectorAll('[data-control-shape]')) {
        const spec=contours.get(el);
        if (spec?.w && spec.visible) paint(el,spec.w,spec.h);
      }
      layout();
    });
    // A hint belongs only on the side that still has hidden content. Resize
    // alone misses fonts and content that change the width of the text
    // without changing the width of its container.
    const watched=new WeakSet(), pending=new Set();
    function edges(el,scrolling=false) {
      const width=el.clientWidth;
      if (!width) return;
      const end=el.scrollWidth-width, x=el.scrollLeft;
      const sides=end<=1?'':[x>1?'left':'',end-x>1?'right':''].join(' ').trim();
      if (scrolling && sides===el.dataset.scrollEdges) return;
      if (el.matches('.table-wrap')) {
        if (end>1) el.tabIndex=0;
        else el.removeAttribute('tabindex');
      }
      // Keep the vertical thumb opaque. Only a classic scrollbar occupies space.
      let rail=0;
      if (sides && el.scrollHeight>el.clientHeight+1 && el.offsetWidth>width) {
        const s=getComputedStyle(el);
        rail=Math.max(0,el.offsetWidth-width-parseFloat(s.borderLeftWidth)-parseFloat(s.borderRightWidth));
      }
      if (rail!==(parseFloat(el.style.getPropertyValue('--fade-rail'))||0)) {
        if (rail) el.style.setProperty('--fade-rail',rail+'px');
        else el.style.removeProperty('--fade-rail');
      }
      if (!sides) {
        if (el.hasAttribute('data-scroll-edges')) el.removeAttribute('data-scroll-edges');
      } else if (el.dataset.scrollEdges!==sides) el.dataset.scrollEdges=sides;
    }
    const widths=window.ResizeObserver && new ResizeObserver(entries=>{
      for (const {target} of entries) edges(target);
    });
    function scrollHint(el) {
      if (!el) return;
      if (!watched.has(el)) {
        watched.add(el);
        widths?.observe(el);
        el.addEventListener('scroll',()=>edges(el,true),{passive:true});
      }
      if (!pending.size) requestAnimationFrame(()=>{
        for (const node of pending) if (node.isConnected) edges(node);
        pending.clear();
      });
      pending.add(el);
    }

    const style=html('style');
    style.id='note-control-styles';
    style.textContent=`
    :root {
      --nc-text:var(--ink,var(--text)); --nc-surface:var(--paper,var(--canvas));
      --nc-muted:var(--muted); --nc-line:var(--line,var(--border));
      --nc-fill:var(--fill,var(--accent)); --nc-hover:var(--hover,var(--control-hover));
      --nc-selected:var(--tint,var(--accent-soft)); --nc-sans:var(--sans,inherit);
      --nc-shade:var(--toolbar-shadow,drop-shadow(0 12px 22px #202b4030));
      --nc-out:var(--ease,cubic-bezier(.22,1,.36,1));
    }
    @media screen and (forced-colors:none) {
      [data-scroll-edges] {
        --fade-left:0px; --fade-right:0px;
        --fade-end:calc(100% - var(--fade-rail,0px));
        mask-image:linear-gradient(to right, transparent, #000 var(--fade-left),
            #000 calc(var(--fade-end) - var(--fade-right)), transparent var(--fade-end), #000 var(--fade-end)),
            linear-gradient(#000 0 0);
        mask-size:100% 100%,100% 8px;
        mask-position:0 0,0 100%;
        mask-repeat:no-repeat;
      }
      [data-scroll-edges~="right"] { --fade-right:16px; }
      [data-scroll-edges~="left"]:not(pre) { --fade-left:16px; }
      /* A listing has a pinned gutter. Fade the source next to its rule
         instead of fading the numbers at the outer edge of the viewport. */
      pre[data-scroll-edges~="left"]>.code-gutter::after {
        content:""; position:absolute; left:100%; top:0; bottom:0; width:10px;
        margin-left:1px; pointer-events:none;
        background:linear-gradient(to right,var(--source-paper),transparent);
      }
    }
    :root [data-smooth] { border-radius:0!important; clip-path:var(--note-outline); }
    :root svg.note-edge {
      position:absolute; display:block; z-index:1; inset:0; pointer-events:none;
      width:100%; height:100%; max-width:none; margin:0; overflow:hidden;
      color:var(--nc-line); stroke:currentColor; transition:color 90ms var(--nc-out);
    }
    :root button.note-choice {
      display:inline-flex; align-items:center; justify-content:space-between; gap:8px;
      min-width:0; min-height:34px; padding:5px 10px 5px 12px;
      position:relative; text-align:left; cursor:pointer; color:var(--nc-text);
      border:0; background:var(--nc-surface); border-radius:9px;
      font-family:var(--nc-sans); line-height:1.48; box-sizing:border-box;
      transition:background-color 90ms var(--nc-out);
    }
    :root button.note-choice:hover { background:color-mix(in srgb,var(--nc-surface) 85%,var(--nc-hover)); }
    :root button.note-choice:hover>.note-edge { color:color-mix(in srgb,var(--nc-text) 28%,transparent); }
    :root button.note-choice[aria-expanded=true]>.note-edge { color:var(--nc-fill); }
    :root button.note-choice>.note-choice-name { min-width:0; overflow-wrap:anywhere; }
    :root .note-choice>.note-choice-arr { flex:none; color:var(--nc-muted); transition:transform 160ms var(--nc-out); }
    :root .note-choice[aria-expanded=true]>.note-choice-arr { transform:rotate(180deg); color:var(--accent); }
    :root .note-options-wrap,:root .note-tip-wrap {
      position:fixed; width:max-content; max-width:calc(100% - 24px);
      z-index:calc(var(--z-popover,120) + 15); margin:0; padding:0; filter:var(--nc-shade);
      font-family:var(--nc-sans); font-size:13px; line-height:1.45;
      box-sizing:border-box; letter-spacing:normal; text-align:left;
    }
    :root :is(.note-options-wrap,.note-tip-wrap)[popover] {
      inset:auto; margin:0; padding:0; border:none; overflow:visible;
      color:var(--nc-text); background:transparent;
    }

    :root .note-scroll-position:not([hidden]) {
      position:absolute; right:1px; width:2px; border-radius:2px;
      background:var(--scroll-thumb-hover); pointer-events:none; z-index:2;
    }
    :root .reading-preferences>.note-scroll-position:not([hidden]) { width:3px; right:3px; }
    :root .note-options {
      position:relative; box-sizing:border-box; padding:4px;
      border-radius:11px; overflow:hidden; color:var(--nc-text);
      background:var(--nc-surface);
      /* A live slider can pass directly beneath these rows in a narrow view.
         Opaque fill keeps its marks from showing through WebKit's clipped layer. */
    }
    :root .note-options-list {
      display:flex; flex-direction:column; gap:2px; overflow-y:auto; overflow-x:hidden;
      overscroll-behavior:contain; scroll-behavior:auto; scrollbar-gutter:auto;
    }
    :root .note-option {
      display:flex; align-items:center; justify-content:space-between; gap:16px;
      padding:6px 11px; min-height:34px; flex:none; font:inherit; color:inherit;
      box-sizing:border-box; position:relative; cursor:pointer; border-radius:7px;
      background:none; overflow-wrap:anywhere; transition:background-color 90ms var(--nc-out);
    }
    :root .note-option>svg { flex:none; visibility:hidden; color:var(--accent); }
    :root .note-option[aria-selected=true]>svg { visibility:visible; }
    /* Preserve 4px outside and 2px between rows. A hairline is decoration,
       never an extra layout row. Suppress both neighbours of an active item. */
    :root :is(.note-options-list,.note-font-list,.note-rows${extraLists})>:is(button,.note-option) {
      position:relative; transition:background-color var(--dur-fast,160ms) var(--nc-out);
    }
    :root :is(.note-options-list,.note-font-list,.note-rows${extraLists})>:not([hidden])~:is(button,.note-option)::before {
      content:''; pointer-events:none; position:absolute; inset-inline:var(--row-rule,11px) 11px;
      top:0; height:1px; background:var(--hair,var(--border-subtle));
    }
    :root :is(.note-options-list,.note-font-list,.note-rows${extraLists})>:is(:hover,:active,:focus-visible,[data-active],[aria-current=true],[aria-selected=true],[aria-checked=true])::before,
    :root :is(.note-options-list,.note-font-list,.note-rows${extraLists})>:is(:hover,:active,:focus-visible,[data-active],[aria-current=true],[aria-selected=true],[aria-checked=true])+:is(button,.note-option)::before {
      opacity:0;
    }
    @media (hover:hover) {
      :root :is(.note-font-list,.note-rows${extraLists})>button:enabled:hover {
        background:color-mix(in srgb,var(--nc-text) 6%,transparent);
      }
    }
    :root .note-option[data-active] { background:color-mix(in srgb,var(--nc-text) 6%,transparent); }
    :root :is(.note-options-list,.note-font-list,.note-rows${extraLists})>:is(button,.note-option):active {
      background:color-mix(in srgb,var(--nc-text) 10%,transparent);
    }
    :root :is(.note-options-list,.note-font-list${extraLists})>:is(button,.note-option):is([aria-selected=true],[aria-checked=true],[aria-current=true]) {
      background:var(--nc-selected); color:var(--accent);
    }
    :root .note-rows { --row-rule:47px; }
    @media (forced-colors:active) {
      :root :is(.note-font-list${extraLists})>button:is([aria-checked=true],[aria-current=true]) { text-decoration:underline; }
    }
    :root .note-option[aria-disabled=true] { color:var(--nc-muted); opacity:.6; cursor:default; }
    :root .note-tip-wrap { max-width:min(320px,calc(100% - 24px)); pointer-events:none; z-index:var(--z-toast,300); }
    :root .note-tip {
      padding:7px 11px; font-size:12px; background:var(--nc-text); color:var(--nc-surface);
      overflow-wrap:anywhere; line-height:1.55; border-radius:8px;
    }
    :root .note-focus { z-index:calc(var(--z-toast,300) + 10); position:fixed; pointer-events:none; overflow:visible; }
    :root .note-focus>path { fill:none; stroke:var(--nc-fill); stroke-width:8; }
    :root .note-focus>path:last-child { stroke:var(--nc-surface); stroke-width:4; }
    /* A path-clipped control already has a precise outline. Draw half of
       one 4px stroke inside it, preserving the gaps between adjacent rows. */
    :root .note-focus[data-inset]>path { stroke-width:4; }
    :root .note-focus[data-inset]>path:last-child { display:none; }
    :root .note-focus[data-inset][data-filled]>path { stroke:var(--on-fill,var(--on-accent,Canvas)); }
    :root[data-note-pointer] :focus,:root [data-note-ring]:focus { outline:none!important; }
    :root :is(button,input[type=checkbox],input[type=radio],input[type=range],input[type=search],textarea) {
      -webkit-appearance:none; appearance:none; -webkit-tap-highlight-color:transparent;
    }
    :root :is(input[type=checkbox],input[type=radio]) {
      margin:0; width:16px; height:16px; min-width:16px; min-height:16px; flex:none;
      box-sizing:border-box; padding:0; border:none; border-radius:5px; cursor:pointer;
      background:var(--nc-surface); box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--faint,var(--nc-muted)) 84%,var(--nc-surface));
      transition:background-color 90ms var(--nc-out); vertical-align:middle;
    }
    :root input[type=checkbox]:hover { box-shadow:inset 0 0 0 1.4px var(--nc-fill); }
    :root input[type=checkbox]:checked {
      background:var(--nc-fill) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='white' stroke-width='1.95' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 6 2.6 2.6L10 3'/%3E%3C/svg%3E") no-repeat center;
      box-shadow:none;
    }
    :root[data-theme=dark] input[type=checkbox]:checked {
      background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%230b1e36' stroke-width='1.95' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 6 2.6 2.6L10 3'/%3E%3C/svg%3E");
    }
    :root input[type=radio] { border-radius:50%; }
    :root input[type=radio]:checked { box-shadow:inset 0 0 0 5px var(--nc-fill); }
    :root input[type=range] {
      --nc-rail:color-mix(in srgb,var(--nc-text) 18%,var(--nc-surface));
      --nc-track:linear-gradient(to right,var(--nc-fill) var(--nc-pct,0%),var(--nc-rail) var(--nc-pct,0%));
      width:100%; min-width:0; margin:0; padding:0; border:0; height:26px; cursor:pointer;
      background:none; box-shadow:none; display:block;
    }
    :root input[type=range]::-webkit-slider-runnable-track { height:4px; border-radius:10px; background:var(--nc-track); }
    :root input[type=range]::-moz-range-track { height:4px; border-radius:10px; background:var(--nc-track); }
    :root input[type=range]::-webkit-slider-thumb {
      appearance:none; -webkit-appearance:none; width:15px; height:15px; margin-top:-5.5px; box-sizing:border-box;
      border-radius:50%; background:var(--nc-surface); border:1.5px solid var(--nc-fill);
      box-shadow:0 1px 4px rgba(0,0,0,.14); transition:transform 120ms var(--nc-out);
    }
    :root input[type=range]::-moz-range-thumb {
      width:15px; height:15px; box-sizing:border-box; border-radius:50%; background:var(--nc-surface);
      border:1.5px solid var(--nc-fill); box-shadow:0 1px 4px rgba(0,0,0,.14); transition:transform 120ms var(--nc-out);
    }
    @media (hover:hover) and (prefers-reduced-motion:no-preference) {
      :root input[type=range]::-webkit-slider-thumb:hover { transform:scale(1.1); }
      :root input[type=range]::-moz-range-thumb:hover { transform:scale(1.1); }
    }
    @media (prefers-reduced-motion:reduce) {
      :root input[type=range]::-webkit-slider-thumb { transition:none; }
      :root input[type=range]::-moz-range-thumb { transition:none; }
      :root :is(.note-option,.note-choice,.note-edge) { transition:none!important; }
    }
    :root input[type=range]:active::-webkit-slider-thumb { transform:scale(1.1); }
    :root input[type=range]:active::-moz-range-thumb { transform:scale(1.1); }
    :root input[type=range]:disabled { cursor:default; opacity:.5; }
    :root input[type=search]::-webkit-search-cancel-button,
    :root input[type=search]::-webkit-search-decoration { display:none; -webkit-appearance:none; }
    :root input[type=number] { appearance:textfield; -moz-appearance:textfield; }
    :root input::-webkit-inner-spin-button,:root input::-webkit-outer-spin-button,
    :root textarea::-webkit-resizer { -webkit-appearance:none; display:none; }
    @keyframes note-fade { from { opacity:0; } to { opacity:1; } }
    @keyframes note-reveal { from { opacity:0; transform:translateY(-3px) } to { opacity:1; transform:translateY(0) } }
    @media (prefers-reduced-motion:no-preference) {
      :root .note-options-wrap { animation:note-fade var(--dur-fast,160ms) var(--nc-out); }
      :root .note-tip-wrap { animation:note-reveal var(--dur-fast,160ms) var(--nc-out); }
    }
    @media (max-width:600px),(pointer:coarse) {
      :root .note-option,:root button.note-choice { min-height:44px; }
      :root input[type=range] { height:44px; }
    }
    @media (forced-colors:active) {
      :root { --nc-surface:Canvas; --nc-fill:Highlight; --nc-text:CanvasText; --nc-selected:Canvas; }
      :root .note-option[data-active] { outline:2px solid Highlight; outline-offset:-4px; }
      :root .note-option[aria-selected=true] { text-decoration:underline; }
      :root input:is([type=checkbox],[type=radio],[type=range]),:root .note-focus { forced-color-adjust:none; }
    }
    @media print { :root :is(.note-options-wrap,.note-tip-wrap,.note-focus) { display:none!important; } :root [data-smooth] { clip-path:none; } }
    `;
    document.head.append(style);


    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    const viewport=()=>({w:document.documentElement.clientWidth,h:window.innerHeight});
    function placeFloatingFrame(el,x,y) {
      // The sandboxed editor can run without the optional geometry library.
      const p=window.NoteDesignShapes?.alignCornerOrigin?.(x,y)??{x,y};
      el.style.left=p.x+'px';
      el.style.top=p.y+'px';
    }
    const expanded=(button,state)=>button.setAttribute('aria-expanded',String(state));
    let active=null, serial=0;

    // macOS and mobile browsers can hide the system scrollbar completely.
    // Use the surrounding inset for a non-interactive position indicator,
    // and leave classic scrollbars alone when they already occupy space.
    function scrollPosition(view, inset=12) {
      const mark=html('span','note-scroll-position');
      mark.setAttribute('aria-hidden','true');
      mark.hidden=true;
      view.parentNode.append(mark);
      function place() {
        const height=view.clientHeight, range=view.scrollHeight-height;
        const track=height-2*inset;
        const visible=track>18 && range>1 && view.offsetWidth-view.clientWidth<2;
        if (mark.hidden===visible) mark.hidden=!visible;
        if (!visible) return;
        const size=Math.max(16,track*height/view.scrollHeight);
        const ratio=clamp(view.scrollTop/range,0,1);
        mark.style.top=(view.offsetTop+inset+(track-size)*ratio)+'px';
        mark.style.height=size+'px';
      }
      const sizes=window.ResizeObserver && new ResizeObserver(place);
      function measure() {
        sizes?.disconnect();
        sizes?.observe(view);
        for (const row of view.children) sizes?.observe(row);
        place();
      }
      const changes=new MutationObserver(measure);
      changes.observe(view,{childList:true});
      view.addEventListener('scroll',place,{passive:true});
      measure();
      return () => {
        view.removeEventListener('scroll',place);
        sizes?.disconnect(); changes.disconnect(); mark.remove();
      };
    }

    function hideList() {
      if (!active) return;
      const {host,trigger}=active;
      active.releasePosition();
      active=null;
      expanded(trigger,false);
      trigger.removeAttribute('aria-controls');
      trigger.removeAttribute('aria-activedescendant');
      host.remove();
    }
    function placeList() {
      if (!active) return;
      const {trigger,host,list}=active;
      const {w,h}=viewport(), rect=trigger.getBoundingClientRect();
      const header=document.querySelector('.site-header');
      const top=Math.max(12,(header?.getBoundingClientRect().bottom||0)+6);
      if (!rect.width || rect.top>h-4 || rect.bottom<top) return hideList();
      host.style.minWidth=Math.min(Math.ceil(rect.width),w-24)+'px';
      const below=h-rect.bottom-18, above=rect.top-top-6;
      const ideal=Math.min(300,list.scrollHeight+8);
      const up=below<ideal && above>below;
      list.style.maxHeight=Math.max(44,Math.floor(Math.min(ideal,up?above:below))-8)+'px';
      const y=up?rect.top-6-host.offsetHeight:rect.bottom+6;
      placeFloatingFrame(host,clamp(rect.left,12,w-host.offsetWidth-12),clamp(y,top,h-host.offsetHeight-12));
    }
    function highlight(i,scroll=true) {
      const a=active, el=a.rows[i];
      if (!el || el.getAttribute('aria-disabled')==='true') return;
      a.rows[a.current]?.removeAttribute('data-active');
      a.current=i; el.setAttribute('data-active','');
      a.trigger.setAttribute('aria-activedescendant',el.id);
      if (!scroll) return;
      const box=el.getBoundingClientRect(), area=a.list.getBoundingClientRect();
      if (box.top<area.top) a.list.scrollTop-=area.top-box.top;
      else if (box.bottom>area.bottom) a.list.scrollTop+=box.bottom-area.bottom;
    }
    function commit(i) {
      if (!active) return;
      const {trigger,items,select}=active;
      if (!items[i] || items[i][2]) return;
      hideList(); trigger.focus({preventScroll:true});
      select(items[i][0]);
    }

    // A modal makes body siblings inert, even if they have a high z-index.
    // Keep floating controls in their owning dialog's accessibility tree.
    function floatAbove(node,owner) {
      const dialog=owner.closest('dialog[open]');
      const parent=dialog||document.body;
      if(node.parentNode!==parent)parent.append(node);
      if(dialog&&typeof node.showPopover==='function'&&!node.matches(':popover-open')){
        node.setAttribute('popover','manual');node.showPopover();
      }
    }

    // A button and an ARIA listbox are the only interactive controls. The list
    // is attached to body so a Canvas clip-path cannot crop it. Keep focus on
    // the trigger while arrows browse. Esc dismisses without changing the value.
    function choice(id,name,options,onChange) {
      const trigger=shape(html('button','note-choice'),12,true);
      const label=html('span','note-choice-name'), arrow=icon('down',16);
      const number=++serial;
      arrow.classList.add('note-choice-arr');
      trigger.id=id; trigger.prepend(label,arrow);
      trigger.setAttribute('aria-label',name);
      trigger.setAttribute('role','combobox');
      trigger.setAttribute('aria-haspopup','listbox');
      trigger.setAttribute('aria-autocomplete','none');
      expanded(trigger,false);
      const entries=()=>typeof options==='function'?options():options;
      const update=()=>{
        const text=entries().find(item=>String(item[0])===trigger.value)?.[1]??'';
        if (label.textContent!==text) label.textContent=text;
        trigger.setAttribute('aria-valuetext',text);
      };
      // An external control can update the value when a preset, slider or
      // animation advances. HTMLButtonElement.value reflects its attribute.
      trigger.value=String(entries()[0]?.[0]??''); update();
      new MutationObserver(update).observe(trigger,{attributeFilter:['value']});
      function select(value) {
        if (trigger.value===String(value)) return;
        trigger.value=String(value); update();
        onChange(trigger.value);
      }
      function show() {
        hideList(); hideTip();
        const items=entries();
        if (!items.length || trigger.disabled) return;
        trigger.focus({preventScroll:true});
        const host=html('div','note-options-wrap');
        const shell=shape(html('div','note-options'),16,true);
        const list=html('div','note-options-list');
        list.setAttribute('role','listbox'); list.setAttribute('aria-label',name);
        list.id='note-list-'+number; trigger.setAttribute('aria-controls',list.id);
        const rows=items.map(([key,text,disabled],i)=>{
          const item=shape(html('div','note-option'),[16,4]);
          item.setAttribute('role','option'); item.id=list.id+'-'+i;
          item.setAttribute('aria-selected',String(trigger.value===String(key)));
          if (disabled) item.setAttribute('aria-disabled','true');
          item.append(html('span','',text),icon('check',17)); list.append(item);
          item.addEventListener('pointermove',event=>{
            if (event.pointerType==='mouse' && active?.list===list) highlight(i,false);
          });
          item.addEventListener('click',event=>{
            event.stopPropagation();
            if (active?.list===list) commit(i);
          });
          return item;
        });
        host.addEventListener('mousedown',event=>event.preventDefault());
        shell.prepend(list); host.append(shell); floatAbove(host,trigger);
        expanded(trigger,true);
        active={trigger,host,list,rows,items,select,current:-1,releasePosition:scrollPosition(list)};
        placeList();
        if (active) {
          const index=items.findIndex(item=>String(item[0])===trigger.value && !item[2]);
          highlight(index>=0?index:items.findIndex(item=>!item[2]));
        }
      }
      trigger.addEventListener('click',e=>{
        e.preventDefault(); e.stopPropagation();
        if (trigger===active?.trigger) hideList(); else show();
      });
      let prefix='', last=0;
      trigger.addEventListener('keydown',e=>{
        if (e.isComposing || e.metaKey || e.ctrlKey) return;
        const open=active?.trigger===trigger;
        const key=e.key;
        if (key==='Tab') { if (open) hideList(); return; }
        const printable=key.length===1 && key!==' ' && !e.altKey;
        const arrows=['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'];
        if (!printable && !arrows.includes(key) && !['Enter',' ','Escape'].includes(key)) return;
        if (key==='Escape' && !open) return;
        e.preventDefault(); e.stopPropagation();
        if (key==='Escape' || (key==='ArrowUp' && e.altKey && open)) { hideList(); return; }
        if (key==='Enter' || key===' ') {
          if (open) commit(active.current); else show();
          return;
        }
        if (!open) show();
        if (!active) return;
        if (printable) {
          const now=performance.now();
          prefix=(now-last>650?'':prefix)+key.toLowerCase(); last=now;
          highlight(active.items.findIndex((row)=>!row[2] && row[1].toLowerCase().startsWith(prefix)));
        } else {
          const indexes=active.items.map((row,i)=>row[2]?-1:i).filter(i=>i>=0);
          if (key==='Home'||key==='End') highlight(key==='Home'?indexes[0]:indexes.at(-1));
          else if (open) {
            const step=(key.startsWith('Page')?5:1)*(key.endsWith('Up')?-1:1);
            highlight(indexes[clamp(indexes.indexOf(active.current)+step,0,indexes.length-1)]);
          }
        }
      });
      return trigger;
    }
    function outside(e) {
      if (active && !active.trigger.contains(e.target) && !active.host.contains(e.target)) hideList();
    }
    document.addEventListener('focusin',outside,true);
    document.addEventListener('pointerdown',outside,true);
    window.addEventListener('blur',hideList);
    window.addEventListener('pagehide',hideList);

    // Cross-platform range progress. Input events, playback, presets and new
    // min/max values can all move the same handle without a change event.
    const sliders=new WeakSet();
    function progress(el) {
      const lo=Number(el.min||0), span=Number(el.max||100)-lo;
      const f=span>0?clamp((el.valueAsNumber-lo)/span,0,1):0;
      const pct='calc('+(f*100).toFixed(4)+'% + '+(8-16*f).toFixed(4)+'px)';
      if (el.style.getPropertyValue('--nc-pct')!==pct) el.style.setProperty('--nc-pct',pct);
    }
    function track(el) {
      if (sliders.has(el)) return;
      sliders.add(el);
      const value=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      // Bind only this slider. Do not patch browser prototypes or emit input
      // events when an animation is merely refreshing its view.
      if (!Object.hasOwn(el,'value')) Object.defineProperty(el,'value',{
        configurable:true,
        get(){return value.get.call(this);},
        set(next){value.set.call(this,next);progress(this);}
      });
      el.addEventListener('input',()=>progress(el));
      new MutationObserver(()=>progress(el)).observe(el,{attributeFilter:['min','max','step','value']});
      progress(el);
    }
    function instantSwitch(input) {
      if (input.closest('.ds-switch')) return;
      const box=html('span','ds-switch'), track=svg('svg'), rail=svg('rect'), thumb=svg('circle');
      box.dataset.roundTrack='';
      for (const [el,attrs] of [
        [track,{'class':'ds-track',viewBox:'0 0 40 22',width:40,height:22,'aria-hidden':'true',focusable:'false'}],
        [rail,{width:40,height:22,rx:11}], [thumb,{cx:11,cy:11,r:9}]
      ]) for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,value);
      track.append(rail,thumb);
      input.setAttribute('role','switch');
      const sync=()=>input.setAttribute('aria-checked',String(input.checked));
      input.addEventListener('change',sync);
      sync();
      input.before(box);
      box.append(input,track);
    }
    function decorate(node) {
      if (node.matches('input[type=range]')) track(node);
      else if (node.matches('input[type=checkbox]')) {
        if (node.closest('[data-note-switch]') || (adapter.switches && node.closest(adapter.switches))) instantSwitch(node);
        else shape(node,6);
      }
    }
    const inputs='input[type=range],input[type=checkbox]';
    function fields(container) {
      container.querySelectorAll(inputs).forEach(decorate);
      new MutationObserver(changes=>{
        for (const c of changes) for (const item of c.addedNodes) {
          if (item.nodeType!==1||item.tagName==='SPAN'||item.namespaceURI!==root.namespaceURI) continue;
          if (item.matches(inputs)) decorate(item);
          else if (item.childElementCount) item.querySelectorAll(inputs).forEach(decorate);
        }
      }).observe(container,{childList:true,subtree:true});
    }


    // A fixed SVG keeps the focus outline out of flow. Smooth controls have
    // 2px inside their own contour. Unclipped targets use a 2px gap + 2px ring.
    let ring, ringTarget, frame=0;
    // A reused control can change from a 32px to a 44px hit target while
    // hidden. Re-read the contour after the surface observers have painted it.
    const ringSize=supported ? new ResizeObserver(()=>layout()) : null;
    function removeRing() {
      ringSize?.disconnect();
      if (ringTarget) ringTarget.removeAttribute('data-note-ring');
      ringTarget=null; ring?.remove();
    }
    function positionRing() {
      const target=ringTarget;
      if (!target) return;
      if (target!==document.activeElement || !target.isConnected || !target.getClientRects().length) return removeRing();
      const node=target.matches('.directory-search input,.code-window pre'+(adapter.parentOutline||''))?target.parentElement:target;
      const r=node.getBoundingClientRect(), w=r.width, h=r.height;
      if (!w||!h) return removeRing();
      const crop=node.parentElement?.closest('.note-settings-body,.sidebar-inner'+extraLists);
      let visible='';
      if (crop) {
        const rect=crop.getBoundingClientRect();
        if (r.bottom<=rect.top || r.top>=rect.bottom) { ring.remove(); return; }
        if(r.top<rect.top||r.bottom>rect.bottom) {
          const top=Math.max(-6,rect.top-r.top),bottom=Math.max(-6,r.bottom-rect.bottom);
          visible='inset('+top+'px -6px '+bottom+'px)';
        }
      }
      ring.style.clipPath=visible;
      if (node.closest('main') && r.bottom<(document.querySelector('.site-header')?.offsetHeight||0)) {
        ring.remove(); return;
      }
      if (!ring.isConnected) (node.closest('dialog[open]')||document.body).append(ring);
      // Floating surfaces may use their own local palette.
      const panel=node.closest('[data-theme]:not(:root)');
      const theme=panel?getComputedStyle(panel):null;
      for(const [token,source] of [['--nc-fill','--fill'],['--nc-surface','--paper'],['--on-fill','--on-fill']]){
        if(theme)ring.style.setProperty(token,theme.getPropertyValue(source));
        else ring.style.removeProperty(token);
      }
      const outline=node.style.getPropertyValue('--note-outline');
      const shape=outline.startsWith('path("')?outline.slice(6,-2):corners.path(w,h,node.matches('[role=switch]')?'capsule':Math.min(11,h*.38));
      const clip=ring.querySelector('clipPath path');
      const inset=outline.startsWith('path("')&&(node.hasAttribute('data-smooth')||node.classList.contains('sc-active'));
      ring.toggleAttribute('data-inset',inset);
      ring.toggleAttribute('data-filled',inset&&node.matches('button.primary'+(adapter.filled||'')));
      clip.setAttribute('d',inset?shape:'M-6 -6H'+(w+6)+'V'+(h+6)+'H-6Z '+shape);
      for (const p of ring.querySelectorAll(':scope > path')) p.setAttribute('d',shape);
      Object.assign(ring.style,{left:r.x+'px',top:r.y+'px',width:w+'px',height:h+'px'});
    }
    function focus(el) {
      if (!supported || root.hasAttribute('data-note-pointer') || !(el instanceof HTMLElement)) return;
      if (adapter.ignoreFocus?.(el)) return;
      if (!el.matches('button,input,textarea,summary,canvas,.code-window pre,.equation-preview-jump,.equation-preview-body,.table-wrap,.math.display,a.eq-no,a.series-chapter,a.chapter-card,#toc a,.chapter-navigation a')) return;
      removeRing();
      if (!ring) {
        ring=svg('svg'); ring.classList.add('note-focus'); ring.setAttribute('aria-hidden','true');
        const clip=svg('clipPath'), hole=svg('path');
        clip.id='note-ring-cut'; hole.setAttribute('clip-rule','evenodd');
        clip.append(hole); ring.append(clip);
        for (let i=0;i<2;i++) {
          const path=svg('path'); path.setAttribute('clip-path','url(#note-ring-cut)'); ring.append(path);
        }
      }
      ringTarget=el; el.dataset.noteRing=''; ringSize.observe(el); positionRing(); layout();
    }
    function layout() {
      if (frame || (!active && !ringTarget)) return;
      frame=requestAnimationFrame(()=>{frame=0; placeList(); positionRing();});
    }
    // Chromium can clear :active one frame *after* a touch click. If
    // Space is already down, keyup then loses its default activation. Only
    // recover that exact hand-off. Leave normal keys and taps to the input.
    let touchSpace=null;
    document.addEventListener('pointerdown',e=>{
      touchSpace=e.pointerType==='touch'?e.target.closest?.('input[type=checkbox]'):null;
      if (!root.hasAttribute('data-note-pointer')) root.dataset.notePointer='';
      removeRing(); hideTip();
    },true);
    document.addEventListener('keyup',e=>{
      if (!touchSpace || e.key!==' ')return;
      const box=touchSpace;
      touchSpace=null;
      if (box===e.target && box===document.activeElement && !box.matches(':active') &&
          !e.defaultPrevented && !e.isComposing && !box.disabled) {
        e.preventDefault(); box.click();
      }
    });
    document.addEventListener('keydown',e=>{
      if (['Meta','Shift','Alt','Control'].includes(e.key)) return;
      if (!e.repeat && (e.key!==' ' || e.target!==touchSpace || !touchSpace?.matches(':active')))touchSpace=null;
      root.removeAttribute('data-note-pointer');
      if (!ringTarget) focus(document.activeElement);
      // Drag and resize handles also move in response to the arrow keys.
      layout();
      hideTip();
    },true);
    document.addEventListener('focusin',e=>focus(e.target),true);
    document.addEventListener('focusout',()=>{removeRing();hideTip();},true);
    window.addEventListener('blur',()=>{removeRing();hideTip();});
    window.addEventListener('focus',()=>focus(document.activeElement));
    window.addEventListener('resize',()=>{hideTip();layout();});
    document.addEventListener('scroll',e=>{
      if (active?.list===e.target) return;
      hideTip();layout();
    },{capture:true,passive:true});

    // Concise custom hints for icon buttons. Never expose the native title
    // bubble over another popover or toolbar.
    let hint=null, hover=null, timer=0;
    function hideTip() {
      clearTimeout(timer); hint?.remove(); hint=hover=null;
    }
    document.addEventListener('pointerover',e=>{
      if (e.pointerType!=='mouse' || active) return;
      const node=e.target.closest?.('[data-note-tip]');
      if (node===hover) return;
      hideTip();
      if (!node || !node.dataset.noteTip || node.disabled) return;
      hover=node;
      timer=setTimeout(()=>{
        if (!node.isConnected || !node.matches(':hover') || node.getAttribute('aria-expanded')==='true') return;
        const message=node.dataset.noteTip.trim();
        if (!message) return;
        hint=html('div','note-tip-wrap'); hint.setAttribute('aria-hidden','true');
        hint.append(shape(html('div','note-tip',message.length>180?message.slice(0,179)+'…':message),12));
        floatAbove(hint,node);
        const pos=node.getBoundingClientRect(), {w,h}=viewport();
        placeFloatingFrame(hint,clamp(pos.left+pos.width/2-hint.offsetWidth/2,8,w-hint.offsetWidth-8),
          Math.max(8,pos.bottom+hint.offsetHeight+14<h?pos.bottom+7:pos.top-hint.offsetHeight-7));
      },500);
    });
    document.addEventListener('pointerout',e=>{
      if (hover && (!(e.relatedTarget instanceof Node) || !hover.contains(e.relatedTarget))) hideTip();
    });
    if (document.readyState==='loading') {
      document.addEventListener('DOMContentLoaded',start,{once:true});
    } else start();

    function start() {
      if (embedded) {
        fields(document.body);
        adapter.start?.();
      } else document.querySelectorAll(adapter.fields||'[data-note-fields]').forEach(fields);
    }

    return {choice,shape,icon,html,hideList,fields,hideTip,expanded,layout,scrollHint,scrollPosition,extra:adapter.api};
  }


  const controls=installControls(window.NoteCorners);
  const {choice,shape,icon,html,expanded,hideList,hideTip,layout}=controls;
  // Read names from the same registry as the renderer. Use a shorter label
  // for the narrow preference row and distinguish the three cubic families.
  function cornerPicker(api) {
    const names={'cubic-g3':'G²/G³ 贝塞尔 · k*','cubic-g3-k5':'G² 贝塞尔 · k = 1/5',
      'cubic-g2':'G² 单段贝塞尔','squircle-4':'超椭圆','circle':'传统圆弧'};
    const choices=Object.entries(api.laws).map(([id,law])=>[id,names[id]||law.label.split('（')[0]]);
    const element=html('div','note-corners'), rows={};
    const samples=html('div','corner-samples');
    samples.setAttribute('aria-hidden','true');
    samples.append(shape(html('span','','矩形'),26),shape(html('span','','胶囊'),'capsule'));
    element.append(samples);
    function row(key,name,input) {
      const line=html('div','corner-field'), label=html('label','',name);
      input.id='corner-'+key; label.htmlFor=input.id;
      line.append(label,input); element.append(line);
      rows[key]={line,input};
    }
    function select(key,name,items) {
      row(key,name,choice('corner-'+key,name,items,value=>{
        api.setProfile({[key]:key==='segs'?Number(value):value});
        refresh();
      }));
    }
    function slider(key,name,min,max,step) {
      const input=html('input'), value=html('output');
      Object.assign(input,{type:'range',min,max,step});
      row(key,name,input);
      rows[key].value=value;
      value.htmlFor.add(input.id);
      rows[key].line.append(value);
      input.addEventListener('input',()=>api.setProfile({[key]:input.valueAsNumber}));
    }
    function toggle(key,name) {
      const input=html('input'); input.type='checkbox';
      row(key,name,input);
      input.addEventListener('change',()=>{api.setProfile({[key]:input.checked}); refresh();});
    }
    const isWholeFit=()=>api.laws[api.profile.law].kind==='squircle' && api.profile.fitMode==='pure';
    select('law','圆角曲线',choices);
    slider('alpha','矩形接入角',4,45,.5);
    slider('n','超椭圆指数',2,8,.05);
    select('fitMode','拟合方式',[['arc','分段拟合'],['pure','整角拟合']]);
    select('segs','曲线段数',()=> (isWholeFit()?[2,3,4,8,16]:[4,8,16]).map(n=>[n,n+' 段']));
    toggle('optimize','优化曲率');
    toggle('capsule','胶囊沿用当前曲线');
    slider('capsuleAlpha','胶囊接入角',.5,88,.5);
    toggle('antialias','工具栏像素抗锯齿');
    const reset=shape(html('button','corner-reset','恢复默认圆角'),12);
    reset.addEventListener('click',()=>{api.resetProfile(); refresh();});
    element.append(reset);
    controls.fields(element);
    function refresh() {
      const p=api.profile, kind=api.laws[p.law].kind;
      const cubic=kind==='cubic_g3'||kind==='cubic_g2', angle=cubic||kind==='ramp';
      const fit=angle||kind==='whole'||kind==='squircle';
      const segmented=fit&&(!cubic||p.fitMode==='pure');
      const show={law:true,alpha:angle,n:kind==='squircle',fitMode:fit,segs:segmented&&!api.highOrder,
        optimize:segmented&&kind!=='squircle',capsule:kind!=='circle',
        capsuleAlpha:angle&&p.capsule,antialias:true};
      const limit=kind==='cubic_g3'?'60':'88';
      if (rows.capsuleAlpha.input.max!==limit) rows.capsuleAlpha.input.max=limit;
      const caption=p.fitMode==='pure'?'整角段数':'每侧段数';
      const segs=rows.segs.line.firstChild;
      if (segs.textContent!==caption) segs.textContent=caption;
      for (const [key,{line,input,value}] of Object.entries(rows)) {
        if (line.hidden===show[key]) line.hidden=!show[key];
        if (input.type==='checkbox') input.checked=p[key];
        else if (input.value!==String(p[key])) input.value=p[key];
        if (value) {
          const text=p[key]+(key==='n'?'':'°');
          if (value.textContent!==text) value.textContent=text;
        }
      }
    }
    return {choices,element,refresh,first:rows.law.input};
  }

  function appearance() {
    const header=document.querySelector('.header-actions');
    const fonts=window.NoteMathFonts, theme=window.NoteTheme;
    if (!header || !theme) return;
    const toggle=html('button','appearance-toggle');
    toggle.append(icon('appearance'),html('span','','外观'));
    toggle.setAttribute('aria-label','阅读外观');
    toggle.setAttribute('aria-haspopup','dialog'); toggle.setAttribute('aria-controls','note-appearance');
    expanded(toggle,false); header.append(toggle);

    // Keep day/night and type controls independent. Place the panel outside
    // the header's blur/stacking context and return to the row just used.
    const wrap=html('div','appearance-wrap'), shadow=html('div','appearance-shadow');
    shadow.setAttribute('aria-hidden','true');
    const panel=shape(html('section','reading-preferences'),28,true,shadow);
    const top=html('div','note-settings-head'), title=html('strong','note-settings-title','阅读外观');
    title.id='note-settings-title'; panel.id='note-appearance';
    panel.setAttribute('role','dialog'); panel.setAttribute('aria-labelledby',title.id);
    const back=shape(html('button','note-back'),[28,12]);
    back.append(icon('left',15),html('span','','返回'));
    const close=shape(html('button','note-close'),[28,12]);
    close.setAttribute('aria-label','关闭阅读外观'); close.append(icon('close',17));
    const body=html('div','note-settings-body'), home=html('div','note-settings-home');
    const modes=html('div','note-modes'); modes.id='reading-theme';
    modes.setAttribute('role','radiogroup'); modes.setAttribute('aria-label','阅读模式');
    const rows=shape(html('div','note-rows'),[28,8]);
    const detail=html('div','note-settings-detail');
    const list=shape(html('div','note-font-list'),[28,8]);
    const hint=html('p','note-setting-hint');
    const status=html('span','note-font-status'); status.setAttribute('role','status');
    detail.append(list,hint); home.append(modes,rows); body.append(home,detail,status);
    top.append(back,title,close); panel.prepend(top,body);
    wrap.hidden=back.hidden=detail.hidden=true; wrap.append(shadow,panel); document.body.append(wrap);
    controls.scrollPosition(body,16);
    const picker=cornerPicker(window.NoteCorners);
    detail.prepend(picker.element);
    const groups={
      ...(fonts?.choices?.length && typeof fonts.set==='function' && {
        math:{id:'reading-math-font',name:'公式字体',icon:'math',choices:fonts.choices,
              get:()=>fonts.fontFamily||'original',set:value=>fonts.set(value)}
      }),
      ...(fonts?.cjkChoices?.length && typeof fonts.setCjk==='function' && {
        cjk:{id:'reading-cjk-font',name:'中文字体',icon:'cjk',choices:fonts.cjkChoices,
             get:()=>fonts.cjkFontFamily||fonts.cjkChoices[0][0],set:value=>fonts.setCjk(value)}
      }),
      palette:{id:'reading-palette',name:'阅读配色',icon:'swatches',choices:theme.schemes,
               get:()=>theme.scheme,set:theme.setScheme},
      layout:{id:'reading-layout',name:'版面风格',icon:'layout',choices:theme.layouts,
              get:()=>theme.layout,set:theme.setLayout},
      flow:{id:'reading-flow',name:'正文排版',icon:'flow',choices:theme.flows,
            get:()=>theme.flow,set:theme.setFlow},
      corners:{id:'reading-corners',name:'圆角与轮廓',icon:'corners',choices:picker.choices,
               get:()=>window.NoteCorners.profile.law}
    };
    let current=null;
    // A radio group uses one tab stop. Arrows preview each choice, a click or
    // Enter returns to the overview.
    function radio(group,key,caption) {
      const button=shape(html('button','note-radio'),group===modes?18:[28,12]);
      button.setAttribute('role','radio'); button.setAttribute('aria-label',caption);
      button.dataset.value=key;
      group.append(button);
      return button;
    }
    function buttons(group) { return Array.from(group.querySelectorAll('[role="radio"]')); }
    function check(group,value) {
      buttons(group).forEach(b=>{
        const selected=b.dataset.value===value;
        b.setAttribute('aria-checked',String(selected)); b.tabIndex=selected?0:-1;
      });
    }
    function rove(group,e) {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const items=buttons(group), i=items.indexOf(e.target);
      const delta=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1;
      const target=items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+delta+items.length)%items.length];
      const key=target.dataset.value;
      if (group===modes) theme.set(key); else current.set(key);
      target.focus({preventScroll:true});
      reveal(target);
    }
    function reveal(button) {
      const r=button.getBoundingClientRect(), b=body.getBoundingClientRect();
      if (r.top<b.top+5) body.scrollTop-=b.top-r.top+5;
      else if (r.bottom>b.bottom-5) body.scrollTop+=r.bottom-b.bottom+5;
      layout();
    }
    modes.addEventListener('keydown',e=>rove(modes,e));
    list.addEventListener('keydown',e=>rove(list,e));
    for (const [mode,caption] of [['system','跟随系统'],['light','日间模式'],['dark','夜间模式']]) {
      const btn=radio(modes,mode,caption);
      const view=shape(html('span','note-miniature'),[18,6],true);
      view.setAttribute('aria-hidden','true');
      // Two halves of the same reading page. System shows both appearances.
      for (const side of ['left','right']) {
        const page=html('span','note-mini-half '+side), canvas=html('span','note-mini-page');
        canvas.append(html('i','mini-bar'),html('i','mini-side'),html('i','mini-title'),html('i','mini-lines'));
        page.append(canvas); view.append(page);
      }
      btn.append(view,html('span','note-mode-caption',caption));
      btn.addEventListener('click',()=>{theme.set(mode); btn.focus({preventScroll:true});});
    }
    for (const config of Object.values(groups)) {
      const button=config.row=shape(html('button','note-preference-row'),[28,12]);
      button.id=config.id; button.setAttribute('aria-controls','note-font-options');
      const symbol=shape(html('span','note-preference-icon'),10);
      symbol.append(icon(config.icon,18));
      const value=config.value=html('span','note-preference-value');
      button.append(symbol,html('span','note-preference-name',config.name),value,icon('right',16));
      rows.append(button);
      button.addEventListener('click',()=>enter(config));
    }
    function paletteSample(id) {
      const sample=shape(html('span','note-palette'),9,true);
      sample.dataset.scheme=id;
      sample.setAttribute('aria-hidden','true');
      for(const part of ['ink','accent','soft']) sample.append(html('i',part));
      return sample;
    }
    detail.id='note-font-options'; list.setAttribute('role','radiogroup');
    function update() {
      check(modes,theme.preference);
      for (const g of Object.values(groups)) {
        const label=g.choices.find(([key])=>key===g.get())?.[1]||'';
        if (g.value.textContent!==label) g.value.textContent=label;
      }
      if (current===groups.corners) picker.refresh();
      else if (current) check(list,current.get());
      const sample=groups.palette.value.querySelector('.note-palette') || paletteSample(theme.scheme);
      sample.dataset.scheme=theme.scheme;
      if (!sample.parentNode) groups.palette.value.prepend(sample);
      status.textContent=fonts?.status||''; status.hidden=!status.textContent;
      layout();
    }
    function resetView() {
      if (current===groups.corners) update();
      current=null;
      home.hidden=false; back.hidden=detail.hidden=true;
      title.textContent='阅读外观'; panel.dataset.view='home'; body.scrollTop=0;
    }
    function enter(config) {
      current=config; list.replaceChildren(); title.textContent=config.name;
      panel.dataset.view=config.id; list.setAttribute('aria-label',config.name);
      const editing=config===groups.corners;
      picker.element.hidden=!editing;
      list.hidden=editing;
      home.hidden=true; back.hidden=detail.hidden=false; body.scrollTop=0;
      hint.textContent=config===groups.flow?'宽屏时，旁注排在对应小节的右侧。屏幕较窄时，旁注移入正文，按需展开。':
        config===groups.palette?'选择深空暗色会进入夜间模式。切回日间时会恢复上次的日间配色。':
        config===groups.layout?'调整内容分区的底色与分隔线，保留当前字体。':'';
      hint.hidden=!hint.textContent;
      if (editing) {
        picker.refresh();
        picker.first.focus({preventScroll:true});
        layout();
        return;
      }
      for (const [key,text] of config.choices) {
        const btn=radio(list,key,text);
        if (config===groups.palette) btn.append(paletteSample(key));
        if (config===groups.layout) {
          const sample=html('span','note-layout-sample');
          sample.setAttribute('aria-hidden','true');
          sample.append(html('i'),html('i'));
          btn.append(sample);
        }
        btn.append(html('span','note-font-name',text),icon('check',18));
        btn.addEventListener('click',()=>{config.set(key); leave();});
      }
      check(list,config.get());
      const selected=list.querySelector('[aria-checked=true]');
      selected.focus({preventScroll:true}); reveal(selected);
    }
    function leave() {
      const row=current?.row;
      resetView();
      if (row) { row.focus({preventScroll:true}); reveal(row); }
    }
    function show() {
      hideList(); hideTip(); resetView(); update();
      expanded(toggle,true);
      wrap.hidden=false;
      modes.querySelector('[aria-checked=true]').focus({preventScroll:true});
      layout();
    }
    function dismiss(returnFocus) {
      wrap.hidden=true; expanded(toggle,false);
      if (returnFocus) toggle.focus({preventScroll:true});
      resetView();
    }
    toggle.addEventListener('click',()=>wrap.hidden?show():dismiss(true));
    back.addEventListener('click',leave);
    close.addEventListener('click',()=>dismiss(true));
    function outside(e) {
      if (e.target.closest?.('.note-options-wrap') && panel.querySelector('.note-choice[aria-expanded=true]')) return;
      if (!wrap.hidden && !panel.contains(e.target) && !toggle.contains(e.target)) dismiss(false);
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    window.addEventListener('pagehide',()=>dismiss(false));
    document.addEventListener('keydown',e=>{
      if (wrap.hidden || e.isComposing) return;
      if (panel.querySelector('.note-choice[aria-expanded=true]')) {
        if (e.key==='Escape') return;
        if (e.key==='Tab'||e.key==='Backspace') hideList();
      }
      if (e.key==='Escape'||e.key==='Backspace') {
        e.preventDefault(); e.stopPropagation();
        if (current) leave(); else dismiss(true);
      } else if (e.key==='Tab') {
        const stops=Array.from(panel.querySelectorAll('button,input')).filter(b=>b.tabIndex>=0 && b.getClientRects().length);
        const i=stops.indexOf(document.activeElement);
        // macOS can skip every button under the system Tab preference.
        // Cycle through the panel explicitly in both directions.
        e.preventDefault();
        const next=stops[i<0?0:(i+(e.shiftKey?-1:1)+stops.length)%stops.length];
        next.focus({preventScroll:true});
        if (body.contains(next)) reveal(next);
      }
    },true);
    addEventListener('note:cornerschange',()=>{
      if (wrap.hidden) return;
      if (current===groups.corners) picker.refresh();
      else update();
    });
    for (const key of ['notes:preferencechange','notes:mathfontchange','notes:fontstatus']) {
      document.addEventListener(key,update);
    }
    update();
  }

  // Keep a single Tab stop even when none of the preset values is selected.
  function exclusive(group, label) {
    const options=[...group.querySelectorAll(':scope > button')];
    if (!options.length) return ()=>{};
    group.setAttribute('role','radiogroup');
    group.setAttribute('aria-label',label);
    options.forEach(b=>b.setAttribute('role','radio'));
    group.addEventListener('keydown',e=>{
      if (e.altKey||e.metaKey||e.ctrlKey||e.isComposing) return;
      const visible=options.filter(b=>!b.disabled&&!b.hidden);
      const n=visible.length, i=visible.indexOf(e.target);
      if (i<0) return;
      const where={ArrowLeft:(i+n-1)%n,ArrowUp:(i+n-1)%n,
        ArrowRight:(i+1)%n,ArrowDown:(i+1)%n,Home:0,End:n-1};
      const target=visible[where[e.key]];
      if (!target) return;
      e.preventDefault(); e.stopPropagation();
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      if (target.getAttribute('aria-checked')!=='true') target.click();
    });
    return selected=>{
      const tab=selected||options.find(b=>!b.disabled&&!b.hidden);
      options.forEach(b=>{
        const yes=String(b===selected), index=b===tab?0:-1;
        if (b.getAttribute('aria-checked')!==yes) b.setAttribute('aria-checked',yes);
        if (b.tabIndex!==index) b.tabIndex=index;
      });
    };
  }


  window.NoteControls=Object.freeze({
    choice,appearance,exclusive,fields:controls.fields,scrollHint:controls.scrollHint,
    scrollPosition:controls.scrollPosition,...controls.extra
  });
})();
