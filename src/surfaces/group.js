import { DEFAULT_CORNER_PROFILE } from '../geometry/defaults.js';
import { curveKey } from '../geometry/laws.js';
import { getLawKFactor } from '../geometry/unit.js';
import { toolbarPair } from '../geometry/toolbar.js';
import { fitHighOrderCap } from '../geometry/high-order.js';
import { smoothXY, smoothRectExtent, resolveSmoothCapsule } from '../geometry/path.js';
import { smoothDisplayPath } from './flatten.js';
import { wrappedToolbarExtent, balanceToolbarRows } from './layout.js';
import { controlSurfacePath } from './coverage.js';
import { smoothBoxSize, applyAnalyticSmoothMask } from './mask.js';

// 传入已挂载的水平工具栏或竖排选项列表。只绘制轮廓，选择与键盘语义交由组件维护。
const smoothGroups = new WeakMap();
export function bindSmoothGroup(group, init = {}) {
  if (!group?.matches?.('.ds-toolbar,.ds-option-list')) throw new TypeError('需要 .ds-toolbar 或 .ds-option-list');
  smoothGroups.get(group)?.destroy();
  const options={...DEFAULT_CORNER_PROFILE,fitMode:'arc',strokeWidth:0, ...init};
  const saved=new Map(), win=group.ownerDocument.defaultView;
  const props=['clip-path','-webkit-mask-box-image','border-radius','border-width','position','--sc-slot'];
  let frame=0,observer,children,resolution,disposed=false;
  // 只有当前按钮需要焦点框。内沿沿用累计内缩，外沿由按钮本身的蒙版限定。
  const clearFocus=el=>{
    if(!saved.has(el)||!el.hasAttribute('data-sc-focus'))return;
    el.removeAttribute('data-sc-focus');
    el.style.removeProperty('--sc-focus-edge');
  };
  function paintFocus(el){
    clearFocus(el);
    const geom=saved.get(el)?.shape;
    if(!geom||!win.CSS?.supports('clip-path','path(evenodd,"M0 0H1V1Z")'))return;
    const {w,h,d,options}=geom,sw=2;
    if(Math.min(w,h)<9)return;
    const path=controlSurfacePath(w-2*sw,h-2*sw,Math.max(0,d-sw),options,options.capsule,options.inset+sw);
    if(!path)return;
    const pts=smoothDisplayPath(path,.008).slice(1,-1).split(' ').map(p=>{
      const [x,y]=p.split(',').map(Number);
      return smoothXY(x+sw,y+sw);
    });
    const edge='path(evenodd,"M-2 -2H'+(w+2)+'V'+(h+2)+'H-2ZM'+pts.join(' ')+'Z")';
    if(!win.CSS.supports('clip-path',edge))return;
    el.style.setProperty('--sc-focus-edge',edge);
    el.setAttribute('data-sc-focus','');
  }
  const onFocus=e=>paintFocus(e.target),onBlur=e=>clearFocus(e.target);
  const clearMask=el=>{
    const value=saved.get(el);
    if (!value) return;
    clearFocus(el);
    for(const [key,v,priority] of value.styles){
      if (v)el.style.setProperty(key,v,priority);
      else el.style.removeProperty(key);
    }
    if(!value.active)el.classList.remove('sc-active');
    if(value.degree===null)el.removeAttribute('data-sc-degree');
    else el.setAttribute('data-sc-degree',value.degree);
    if(value.pieces===null)el.removeAttribute('data-sc-pieces');
    else el.setAttribute('data-sc-pieces',value.pieces);
    if(value.alpha===null)el.removeAttribute('data-sc-alpha');
    else el.setAttribute('data-sc-alpha',value.alpha);
    el.querySelector(':scope > [data-smooth-outline]')?.remove();
    delete el._scMaskSig;
    delete value.shape;
  };
  const restore=el=>{
    if (!saved.has(el)) return;
    clearMask(el);
    if (el===group) {
      group.removeAttribute('data-sc-wrapped');
      group.removeAttribute('data-sc-balanced');
    }
    observer?.unobserve(el);
    saved.delete(el);
  };
  const itemSelector=':scope > button, :scope > [role="tab"]';
  const isGroupItem=node=>node?.nodeType===1&&node.matches?.('button,[role="tab"]');
  function refresh(changes) {
    if(disposed)return;
    if(changes)Object.assign(options,changes);
    const nodes=[group,...group.querySelectorAll(itemSelector)];
    for(const el of saved.keys())if(!nodes.includes(el))restore(el);
    for(const el of nodes)if(!saved.has(el)){
      saved.set(el,{active:el.classList.contains('sc-active'),degree:el.getAttribute('data-sc-degree'),pieces:el.getAttribute('data-sc-pieces'),alpha:el.getAttribute('data-sc-alpha'),
        styles:props.map(k=>[k,el.style.getPropertyValue(k),el.style.getPropertyPriority(k)])});
      observer?.observe(el,{box:'border-box'});
    }
    const toolbar=group.classList.contains('ds-toolbar');
    if(toolbar)balanceToolbarRows(group);
    const [frame,...buttons]=nodes.map(el=>{
      const cs=win.getComputedStyle(el);
      const visible=el.getClientRects().length>0&&(!el.checkVisibility||el.checkVisibility());
      const top=visible?el.getBoundingClientRect().top:0;
      return {el,...smoothBoxSize(el,cs,true),gap:parseFloat(cs.paddingTop)||0,visible,top};
    });
    const {w,h,gap}=frame, items=buttons.filter(b=>b.visible&&b.w>0&&b.h>0);
    for(const b of buttons)if(!b.visible||!b.w||!b.h)delete saved.get(b.el).shape;
    if(!frame.visible||!w||!h)return;
    let {law,alpha,n,segs,fitMode,optimize=true,strokeWidth,
      stroke=toolbar?'var(--border-toolbar,color-mix(in srgb,var(--border-hairline,currentColor) 55%,var(--border-strong,currentColor)))':'var(--border-hairline,currentColor)'}=options;
    if(options.params)law=curveKey(options);
    // 工具栏换行后由边缘选项向外推导外框。选项列表仍按外框的法线内缩。
    const wrapped=toolbar&&items.length>1&&
      (Math.max(...items.map(b=>b.top))-Math.min(...items.map(b=>b.top)))>Math.min(...items.map(b=>b.h))*0.5;
    group.toggleAttribute('data-sc-wrapped',wrapped);
    const capsule=toolbar&&!wrapped;
    if(capsule){
      alpha=options.capsuleAlpha??alpha;
      if(options.smoothCapsule===false)law='circle';
    }
    let d=options.d;
    if(capsule){
      // 单个圆形图标不能迫使整条工具栏退化成半圆。
      const ends=items.length?[items[0],items.at(-1)]:[];
      let span=w;
      for (const button of ends) {
        if(button.w<=button.h+.001)alpha=Math.min(alpha,12);
        else span=Math.min(span,button.w+h-button.h);
      }
      const effective=fitHighOrderCap(span,h,{law,alpha,fitMode,optimize,degree:options.degree,pieces:options.pieces})?.alpha
        ??resolveSmoothCapsule(span,h,{law,alpha,n,segs,fitMode,optimize}).aEff;
      if(effective)alpha=effective;
      d=h/2;
    }else if(!wrapped){
      d??=law==='micro'?5:(8.5+gap)*getLawKFactor(law,alpha,n);
      d=smoothRectExtent(w,h,Math.min(d,...items.map(b=>gap+Math.min(b.w,b.h)/2)));
    }
    const opts={law,alpha,n,segs,fitMode,optimize,capsule,grouped:true,pixelCoverage:options.pixelCoverage,degree:options.degree,pieces:options.pieces};
    const inner=wrapped?{...opts,capsule:true,alpha:options.capsuleAlpha??alpha,
      law:options.smoothCapsule===false?'circle':law}:opts;
    if(wrapped){
      const pair=options.d==null && law!=='micro' && toolbarPair(items,gap,inner,options.toolbarCorners);
      if(pair){
        opts.quarter=pair.outer;
        inner.quarter=pair.inner;
        d=pair.outer.D;
      }else d=smoothRectExtent(w,h,options.d??wrappedToolbarExtent(items,gap,opts,inner));
    }
    applyAnalyticSmoothMask(group,{...opts,d,strokeWidth,stroke});
    for(const {el,w,h} of items){
      const circle=toolbar&&Math.abs(w-h)<.001;
      const itemOpts={...inner,law:circle?'circle':inner.law,
        d:toolbar?Math.min(w,h)/2:Math.max(0,d-gap),inset:circle||wrapped?0:gap,strokeWidth:0};
      applyAnalyticSmoothMask(el,itemOpts);
      saved.get(el).shape={w,h,d:smoothRectExtent(w,h,itemOpts.d),options:itemOpts};
      if(el.matches(':focus'))paintFocus(el);
    }
  }
  const schedule=()=>{
    if(!frame&&!disposed)frame=win.requestAnimationFrame(()=>{frame=0;refresh();});
  };
  const changedDpr=()=>{
    resolution?.removeEventListener('change',changedDpr);
    resolution=win.matchMedia('(resolution: '+win.devicePixelRatio+'dppx)');
    resolution.addEventListener('change',changedDpr);
    schedule();
  };
  if(win.ResizeObserver)observer=new win.ResizeObserver(schedule);
  else win.addEventListener('resize',schedule);
  children=new win.MutationObserver(records=>{
    if(records.some(r=>{
      if(r.type==='attributes')return r.target.parentElement===group&&isGroupItem(r.target);
      if(r.target===group)return [...r.addedNodes,...r.removedNodes].some(isGroupItem);
      // 固定列宽时文字更新未必触发 ResizeObserver。忽略绘制轮廓时添加的空图层。
      if(!group.hasAttribute('data-sc-balanced'))return false;
      if(r.type==='childList'&&![...r.addedNodes,...r.removedNodes].some(node=>node.textContent))return false;
      const parent=r.type==='characterData'?r.target.parentElement:r.target;
      return parent?.closest('button,[role="tab"]')?.parentElement===group;
    }))schedule();
  });
  children.observe(group,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden','data-icon']});
  group.addEventListener('focusin',onFocus);
  group.addEventListener('focusout',onBlur);
  // 移动层沿用整组确定的接入角、接点跨度与内缩量。
  function outline(button,w,h){
    if(disposed||button.parentElement!==group||!group.classList.contains('ds-toolbar'))return '';
    const shape=saved.get(button)?.shape;
    if(!shape)return '';
    const {options:opts}=shape;
    return controlSurfacePath(w,h,opts.capsule?h/2:shape.d,opts,opts.capsule,opts.inset);
  }
  const api={refresh,outline,destroy(){
    if(disposed)return;
    disposed=true;
    if(frame)win.cancelAnimationFrame(frame);
    observer?.disconnect();children.disconnect();
    group.removeEventListener('focusin',onFocus);
    group.removeEventListener('focusout',onBlur);
    resolution?.removeEventListener('change',changedDpr);
    win.removeEventListener('resize',schedule);
    for(const el of saved.keys())restore(el);
    smoothGroups.delete(group);
  }};
  smoothGroups.set(group,api);
  changedDpr();
  refresh();
  return api;
}
