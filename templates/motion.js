const selectionMotionBindings=new WeakMap();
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
  const stop=()=>{
    if(!layer)return;
    const a=tween,paint=layer;
    layer=null;tween=null;
    host.removeAttribute('data-gliding');
    destination?.removeAttribute('data-travel-target');destination=null;
    if(a){a.onfinish=a.oncancel=null;a.cancel();}
    paint.remove();
  };
  const sync=()=>{
    const current=active();
    if(current===previous)return;
    const old=previous;previous=current;
    if(!old||!current||!host.contains(old)||!host.isConnected||reduced()||doc.hidden||!win.Element.prototype.animate)return stop();
    // Read the painted position on interruption, including any partial travel.
    const a=(layer||old).getBoundingClientRect(), b=current.getBoundingClientRect();
    const box=host.getBoundingClientRect();
    stop();
    if(!a.width||!b.width||!a.height||!b.height||box.bottom<0||box.top>win.innerHeight||
        Math.abs(a.y-b.y)>.5||Math.abs(a.height-b.height)>.5||Math.abs(a.x-b.x)<.25||
        Math.abs(box.width-host.offsetWidth)>1||Math.abs(box.height-host.offsetHeight)>1)return;
    const style=win.getComputedStyle(current), group=win.getComputedStyle(host);
    if(host.hasAttribute('data-sc-wrapped')||group.getPropertyValue('--sc-multi-row').trim()==='1')return;
    const cssDuration=group.getPropertyValue('--dur-fast').trim()||'160ms';
    const duration=parseFloat(cssDuration)*(cssDuration.endsWith('ms')?1:1000);
    if(!Number.isFinite(duration)||duration<=0)return;
    const easing=group.getPropertyValue('--ease').trim()||'cubic-bezier(.22,1,.36,1)';
    const color=fill?fill(current,style):style.backgroundColor;
    if(!color||color==='transparent'||color==='rgba(0, 0, 0, 0)')return;
    const paint=doc.createElement('span');
    paint.className='ds-selection-paint';
    paint.setAttribute('aria-hidden','true');
    // Keep both caps at their original size. A nine-slice mask only stretches
    // the straight middle. For vector masks with incompatible spans, crossfade.
    const equal=Math.abs(a.width-b.width)<.1;
    const mask=style.webkitMaskBoxImage;
    const slices=style.getPropertyValue('-webkit-mask-box-image-width').trim().split(/\s+/);
    const side=parseFloat(slices[1]||slices[0]);
    const first={transform:'translateX('+(a.x-b.x)+'px)'},last={transform:'translateX(0px)'};
    const hasTile=mask&&mask.includes('url(');
    if(hasTile&&equal){
      paint.style.webkitMaskBoxImage=mask;
    }else if(outline&&(!equal||!style.clipPath||style.clipPath==='none')){
      const start=outline(current,a.width,b.height),end=outline(current,b.width,b.height);
      // Do not interpolate unrelated curves. The caller supplies capsules with
      // the same caps and winding, differing only in the length of the straight.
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
    try{
      tween=paint.animate([first,last],{duration,easing,fill:'both'});
      tween.onfinish=tween.oncancel=()=>{if(layer===paint)stop();};
    }catch{stop();}
  };
  host.setAttribute('data-selection-motion','');
  const mo=new win.MutationObserver(sync);
  mo.observe(host,{attributes:true,subtree:true,childList:true,attributeFilter:['aria-checked','aria-selected','aria-pressed','class','disabled','hidden']});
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
