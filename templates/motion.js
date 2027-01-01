const selectionMotionBindings=new WeakMap();
// A toolbar can inset the painted face without clipping the native hit area.
function toolFace(button) {
  return button.firstElementChild?.classList.contains('ds-tool-face') ? button.firstElementChild : button;
}

/**
 * Single-selection toolbars. Load base.css first. The active button, keyboard
 * target and live data all change immediately. Only an inert background moves.
 */
export function bindSelectionMotion(host, {item='button,[role="tab"]',selected='.active,[aria-checked="true"],[aria-selected="true"],[aria-pressed="true"]',fill=null,outline=null}={}) {
  selectionMotionBindings.get(host)?.destroy();
  const doc=host.ownerDocument, win=doc.defaultView, root=doc.documentElement;
  const media=win.matchMedia('(prefers-reduced-motion: reduce)');
  const forced=win.matchMedia('(forced-colors: active)');
  const reduced=()=>root.dataset.motion==='reduced'||(!root.dataset.motion&&media.matches)||forced.matches;
  const active=()=>{
    const choices=[...host.children].filter(el=>el.matches(item)&&el.matches(selected)&&!el.hidden&&!el.disabled);
    return choices.length===1?choices[0]:null;
  };
  let previous=active(), layer=null, tween=null, destination=null;
  // A container or font change can move the destination even within a wrapped layout.
  // Observe only while the moving background exists.
  const resize=win.ResizeObserver&&new win.ResizeObserver(()=>{
    if(!layer)return;
    const target=toolFace(destination).getBoundingClientRect();
    const box=host.getBoundingClientRect();
    if(Math.abs(target.width-parseFloat(layer.style.width))>.25||
       Math.abs(target.height-parseFloat(layer.style.height))>.25||
       Math.abs(target.x-box.x-host.clientLeft+host.scrollLeft-parseFloat(layer.style.left))>.25||
       Math.abs(target.y-box.y-host.clientTop+host.scrollTop-parseFloat(layer.style.top))>.25)stop();
  });
  const stop=()=>{
    if(!layer)return;
    const a=tween,paint=layer;
    resize?.disconnect();
    layer=null;tween=null;
    host.removeAttribute('data-gliding');
    destination?.removeAttribute('data-travel-target');destination=null;
    if(a){a.onfinish=a.oncancel=null;a.cancel();}
    paint.remove();
  };
  const sync=records=>{
    const current=active();
    // A reflow may change the frame without a window resize or a new selection.
    if(records.some(r=>r.target===host&&r.attributeName==='data-sc-wrapped')){
      previous=current;
      return stop();
    }
    if(current===previous)return;
    const old=previous;previous=current;
    if(!old||!current||!host.contains(old)||!host.isConnected||reduced()||doc.hidden||!win.Element.prototype.animate)return stop();
    const origin=toolFace(old).getBoundingClientRect(), b=toolFace(current).getBoundingClientRect();
    const sameRow=Math.abs(origin.y-b.y)<.5;
    const sameColumn=Math.abs(origin.x-b.x)<.5||Math.abs(origin.x+origin.width/2-b.x-b.width/2)<.5;
    // Keep travel on one axis when a second key press changes direction.
    const painted=layer?.getBoundingClientRect();
    const onAxis=painted&&(sameRow?Math.abs(painted.y-b.y):Math.abs(painted.x-origin.x))<.5;
    const a=onAxis?painted:origin;
    // The toolbar owns the pixel origin. Rounding its children separately
    // would change their inset, including at the first frame of a glide.
    const dx=a.x-b.x,dy=a.y-b.y;
    const box=host.getBoundingClientRect();
    stop();
    if(!a.width||!b.width||!a.height||!b.height||box.bottom<0||box.top>win.innerHeight||
        (!sameRow&&!sameColumn)||Math.abs(a.height-b.height)>.5||Math.hypot(dx,dy)<.25||
        Math.abs(box.width-host.offsetWidth)>1||Math.abs(box.height-host.offsetHeight)>1)return;
    const style=win.getComputedStyle(toolFace(current)), group=win.getComputedStyle(host);
    const cssDuration=group.getPropertyValue('--dur-fast').trim()||'160ms';
    const duration=parseFloat(cssDuration)*(cssDuration.endsWith('ms')?1:1000);
    if(!Number.isFinite(duration)||duration<=0)return;
    const easing=group.getPropertyValue('--ease').trim()||'cubic-bezier(.22,1,.36,1)';
    const color=fill?fill(current,style):style.backgroundColor;
    if(!color||color==='transparent'||color==='rgba(0, 0, 0, 0)')return;
    const paint=doc.createElement('span');
    paint.className='ds-selection-paint';
    paint.setAttribute('aria-hidden','true');
    // Only the straight middle may stretch. Incompatible shapes switch in place.
    const equal=Math.abs(a.width-b.width)<.1;
    const mask=style.webkitMaskBoxImage;
    const slices=style.getPropertyValue('-webkit-mask-box-image-width').trim().split(/\s+/);
    const side=parseFloat(slices[1]||slices[0]);
    const first={transform:'translate('+dx+'px,'+dy+'px)'},last={transform:'translate(0px,0px)'};
    const hasTile=mask&&mask.includes('url(');
    if(hasTile&&equal){
      paint.style.webkitMaskBoxImage=mask;
    }else if(outline&&(!equal||!style.clipPath||style.clipPath==='none')){
      const start=outline(current,a.width,b.height),end=outline(current,b.width,b.height);
      // Do not interpolate unrelated curves. The caller supplies paths with
      // the same ends and winding, differing only in the length of the straight.
      if(!start||!end||start.replace(/[^a-z]/gi,'')!==end.replace(/[^a-z]/gi,''))return;
      // A short middle option may have fallen back to a different angle.
      // In that case interpolating its cap would stretch the curved part.
      const reach=d=>parseFloat(d.slice(1));
      if(Math.abs(reach(start)-reach(end))>.015)return;
      // Keep the sampled cap when the stretchable middle is entirely straight.
      // On very short buttons the last fraction of a curve may cross the slice.
      if(hasTile&&side>=Math.max(reach(start),reach(end))&&2*side<=Math.min(a.width,b.width)+.01){
        paint.style.webkitMaskBoxImage=mask;
      }else{
        first.clipPath='path("'+start+'")';last.clipPath='path("'+end+'")';
        if(!win.CSS.supports('clip-path',first.clipPath))return;
      }
    }else if(hasTile){
      return;
    }else if(style.clipPath&&style.clipPath!=='none'){
      if(!equal)return;
      paint.style.clipPath=style.clipPath;
    }else paint.style.borderRadius=style.borderRadius;
    Object.assign(paint.style,{backgroundColor:color,height:b.height+'px',width:b.width+'px',
      top:(b.y-box.y-host.clientTop+host.scrollTop)+'px',left:(b.x-box.x-host.clientLeft+host.scrollLeft)+'px'});
    if(!equal){first.width=a.width+'px';last.width=b.width+'px';}
    layer=paint;destination=current;
    current.dataset.travelTarget='';
    host.dataset.gliding='';
    host.append(paint);
    resize?.observe(host);resize?.observe(current);
    try{
      tween=paint.animate([first,last],{duration,easing,fill:'both'});
      tween.onfinish=tween.oncancel=()=>{if(layer===paint)stop();};
    }catch{stop();}
  };
  host.setAttribute('data-selection-motion','');
  const mo=new win.MutationObserver(sync);
  mo.observe(host,{attributes:true,subtree:true,childList:true,attributeFilter:['aria-checked','aria-selected','aria-pressed','class','disabled','hidden','data-sc-wrapped']});
  const pref=new win.MutationObserver(stop);
  pref.observe(root,{attributes:true,attributeFilter:['data-motion','data-theme','data-density','data-font','data-arch','data-corner']});
  for(const q of [media,forced])q.addEventListener('change',stop);
  win.addEventListener('resize',stop);doc.addEventListener('visibilitychange',stop);
  win.addEventListener('beforeprint',stop);
  const api={finish:stop,destroy(){
    if(selectionMotionBindings.get(host)!==api)return;
    selectionMotionBindings.delete(host);
    stop();mo.disconnect();pref.disconnect();
    for(const q of [media,forced])q.removeEventListener('change',stop);
    win.removeEventListener('resize',stop);doc.removeEventListener('visibilitychange',stop);
    win.removeEventListener('beforeprint',stop);
    host.removeAttribute('data-selection-motion');
  }};
  selectionMotionBindings.set(host,api);
  return api;
}
