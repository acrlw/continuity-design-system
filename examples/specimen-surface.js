// Uses the exact same area and batch implementations as the public modules.
(function mountSurfaceComparison() {
  const demo=$('#surface-proof'), dom=$('#proof-dom'), batch=$('#proof-batch');
  const aligned=$('#proof-aligned'), modes=$$('#proof-mode button');
  const phase=$('#proof-phase'), apply=$('#proof-apply'), translate=$('#proof-translate');
  // A preview link never writes preferences. Apply both fields together and
  // accept only profiles that actually shipped with this build.
  const preset=scPreviewProfile;
  let pieces=preset?.pieces??CORNER_DEFAULTS.pieces;
  let method=preset?.degree??CORNER_DEFAULTS.degree;
  let layer=null, samples=[], geometry='', visible=false, scheduled=0;
  let previousShift=null, comparingPlacement=true;
  let law=preset?.law??CORNER_DEFAULTS.law, alpha=preset?.alpha??CORNER_DEFAULTS.alpha;
  const cfg=()=>({degree:method,pieces,law,alpha,capsuleAlpha:alpha,fitMode:'arc',optimize:true,
    smoothCapsule:true,pixelCoverage:true,nest:'offset'});
  const inspectStroke=mountStrokeInspection(cfg);
  createCustomSelect('#proof-target-host',{
    id:'proof-target',options:highOrderOptions,value:law+'@'+alpha,size:'sm',full:true,
    onChange:key=>{
      const [id,angle]=key.split('@');
      law=id;alpha=Number(angle);
      if(!highOrderControls(findHighOrderFit(law,alpha),method,pieces)){
        method=7;pieces=2;
        showToast('该组合不可用，已切换为两段七次');
      }
      markMethod(cfg());
      release();schedule();
    }
  });
  function updateStatus() {
    const applied=Object.entries(cfg()).every(([k,v])=>pageCornerCfg[k]===v);
    const status=applied?'全站已用此曲线':'全站使用此曲线';
    if(apply.textContent!==status)apply.textContent=status;
    if(apply.getAttribute('aria-disabled')!==String(applied))apply.setAttribute('aria-disabled',String(applied));
    const info=layer?.info();
    const note=$('#proof-backend');
    const title=info?.backend==='webgl2'?'WebGL 2':info?.reason?'面积缓存 · 回退':'面积缓存';
    if(note.textContent!==title)note.textContent=title;
    note.title=info?.reason?'图形上下文不可用，按同一曲线计算覆盖面积。':'';
  }
  function mask(el,shape,opts,t,stroke) {
    const {w,h,d,capsule}=shape;
    const tile=smoothCoverageTile(w,h,d,opts,capsule,t,stroke);
    if (tile) applySmoothCoverage(el,tile,'sc-outline sc-ring');
    else applySmoothVector(el,smoothDisplayPath(controlSurfacePath(w,h,d,opts,capsule,t)),!!stroke,'sc-outline sc-ring');
    return !!tile;
  }
  function configure(width,height,ratio) {
    const opts=cfg();
    const step=x=>Math.round(x*ratio)/ratio;
    let [cw,ch]=SC_EXAMPLE_SIZES.compact;
    let short=resolveHighOrderCapsule(cw,ch,opts);
    // A custom law with just one fitted angle may need a wider example.
    if(!short) {
      const [cx,cy]=findHighOrderFit(law,alpha).circleCenter;
      cw=Math.ceil(ch*(1+cx)/cy);
      short=resolveHighOrderCapsule(cw,ch,opts);
    }
    const gap=step(14), h=40, n=width>=320?2:1;
    const w=step(Math.min(132,(width-cw-24)/n-gap)),d=18;
    const left=step((width-n*(w+gap)-cw)/2);
    const stroke=parseColorToRgb(getComputedStyle(dom).color).map(c=>c/255);
    const items=Array.from({length:n+1},(_,i)=>{
      const short=i===n, H=short?ch:h;
      return {x:step(left+i*(w+gap)),y:step((height-H)/2),w:short?cw:w,h:H,
        d,capsule:i>0,strokeWidth:1,gap:4,stroke,fill:[...stroke,.12]};
    });
    $('#proof-compact').textContent='短胶囊 '+cw+' × '+ch+' px · '+scAngle(short.alpha);
    // Both columns start on the grid, even if their containing blocks
    // have fractional positions. The slider then moves a complete group.
    const grid=plane=>{
      const {x,y}=plane.getBoundingClientRect();
      return {originX:x,originY:y,dpr:ratio};
    };
    // A previously applied shift may be fractional on a new display.
    aligned.style.transform='';
    const beforeGrid=grid(dom), afterGrid=grid(aligned);
    let area=true;
    dom.replaceChildren();
    aligned.replaceChildren();
    samples=items.map(item=>{
      const box=document.createElement('span'), child=document.createElement('span');
      box.className='proof-box';child.className='proof-interior';
      const {w,h,strokeWidth,gap}=item, inset=strokeWidth+gap;
      box.style.cssText='width:'+w+'px;height:'+h+'px';
      placeCornerFrame(box,item.x,item.y,beforeGrid);
      box.dataset.scAlpha=String(item===items.at(-1)?short.alpha:alpha);
      box.dataset.scDegree=String(method);
      box.dataset.scPieces=String(pieces);
      child.style.inset=inset+'px';
      box.append(child);dom.append(box);
      area=mask(box,item,opts,0,strokeWidth)&&area;
      area=mask(child,{...item,w:w-2*inset,h:h-2*inset,d:d-inset},opts,inset,0)&&area;
      if(comparingPlacement){
        // Reuse the identical masks. Only the outer placement may differ.
        const twin=box.cloneNode(true);
        placeCornerFrame(twin,item.x,item.y,afterGrid);
        aligned.append(twin);
      }
      return {box,item};
    });
    $('#proof-dom-kind').textContent=area?'面积蒙版':'含矢量裁剪';
    if(!comparingPlacement) layer??=createCornerLayer(batch,opts);
    const {peak}=measureCornerFit({...opts,alpha:short.alpha,steps:1024});
    const e=peak*100;
    const digits=e>0&&e<.00001?e.toExponential(3).replace(/e-(\d+)/,(_,n)=>
      ' × 10⁻'+n.replace(/\d/g,i=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[i])):e.toFixed(Math.min(12,Math.max(0,3-Math.floor(Math.log10(e)))));
    $('#proof-error').textContent='短胶囊最大曲率误差 '+digits+'%';
    $('#proof-error').title='沿一侧缓和曲线，比较同一弧长处的曲率，以原式峰值为基准。与屏幕像素误差分开计算。';
  }
  function show() {
    scheduled=0;
    if (!visible) return;
    inspectStroke();
    const other=comparingPlacement?aligned:batch;
    const width=Math.min(dom.clientWidth,other.clientWidth), height=other.clientHeight, dpr=window.devicePixelRatio||1;
    if (width<160 || !height) return;
    const key=[width,height,dpr,method,pieces,law,alpha,getComputedStyle(dom).color].join('/');
    if (geometry!==key) {
      configure(width,height,dpr);
      geometry=key;
      previousShift=null;
    }
    const shift=phase.valueAsNumber/dpr, transform=shift?'translate('+shift+'px,'+shift+'px)':'';
    for(const {box} of samples)box.style.transform=transform;
    if(comparingPlacement){
      // This is a preview of two resting positions, not a per-frame rule.
      // The shared starting position above is already on a device pixel.
      const stop=alignCornerOrigin(shift,shift,{dpr});
      aligned.style.transform=stop.x?'translate('+stop.x+'px,'+stop.y+'px)':'';
      $('#proof-before').textContent=phase.valueAsNumber.toFixed(2)+' 设备像素';
      $('#proof-after').textContent=(stop.x*dpr).toFixed(2)+' 设备像素';
      $('#proof-note').textContent=phase.valueAsNumber%1===0?
        '两组起点都在像素边界上。点「半像素」观察直边的清晰度。':
        '停下时，外框起点对齐到最近的像素边界。描边与填色一起移动，留白不变。';
      updateStatus();
      return;
    }
    // A rigid translation keeps the surface and its pixels. When each item
    // moves in canvas coordinates the shader must evaluate the new positions.
    const together=translate.getAttribute('aria-checked')==='true';
    batch.style.transform=together?transform:'';
    const offset=together?0:shift;
    if(previousShift!==offset){
      layer.draw(samples.map(({item})=>offset?{...item,x:item.x+offset,y:item.y+offset}:item),
        {width:batch.clientWidth,height,dpr,pixelAlign:together});
      previousShift=offset;
    }
    updateStatus();
  }
  function schedule() {
    if (visible&&!scheduled) scheduled=requestAnimationFrame(show);
  }
  function release() {
    layer?.destroy();layer=null;geometry='';
    // 离屏后不再重新测量。旧的绝对定位样本会在窗口收窄时撑开页面。
    if(!visible){
      dom.replaceChildren();
      aligned.replaceChildren();
      samples=[];
    }
  }
  const markMethod=scModelSelector('#proof-method','proof-model',cfg(),null,(degree,count)=>{
    method=degree;pieces=count;
    release();schedule();
  });
  function readPhase(){
    const text=phase.valueAsNumber.toFixed(2)+' 设备像素';
    $('#proof-reading').value=text;
    phase.setAttribute('aria-valuetext',text);
    schedule();
  }
  phase.addEventListener('input',readPhase);
  readPhase();
  for(const button of $$('[data-proof-shift]'))button.addEventListener('click',()=>{
    phase.value=button.dataset.proofShift;
    phase.dispatchEvent(new Event('input',{bubbles:true}));
  });
  for(const mode of modes)mode.addEventListener('click',()=>{
    const align=mode.dataset.proofMode==='align';
    if(comparingPlacement===align)return;
    comparingPlacement=align;
    for(const button of modes)scSelectButton(button,button===mode);
    $('#proof-before-title').textContent=align?'对齐前':'独立控件';
    $('#proof-before').hidden=!align;
    $('#proof-dom-kind').hidden=align;
    $('#proof-alignment').hidden=!align;
    $('#proof-rendering').hidden=align;
    if(!align)$('#proof-note').textContent='开启「整层平移」会移动已画好的画布。关闭后按新位置重绘，保留小数。';
    release();schedule();
  });
  translate.addEventListener('click',()=>{
    translate.setAttribute('aria-checked',String(translate.getAttribute('aria-checked')!=='true'));
    schedule();
  });
  apply.addEventListener('click',()=>{
    if (apply.getAttribute('aria-disabled')==='true') return;
    setPageCorner(cfg(),{fromLab:true});
    updateStatus();
    showToast('已更新全站控件，第 01 节 SVG 参数保持不变');
  });
  // Inspect the geometry actually used for each laid-out control. An element
  // can keep the law and degree but use a smaller angle on a narrow cap.
  const check=$('#proof-check');
  let pending=0;
  function requestedProfile() {
    const {law,degree}=pageCornerCfg;
    const title=highOrderLabels[law]??cornerMenuLabels[law]??SMOOTH_LAWS[law].label;
    const method=degree>3?scDegreeLabel(degree,pageCornerCfg.pieces):surfaceTopology(pageCornerCfg);
    const angle=degree===3?'':pageCornerCfg.alpha===pageCornerCfg.capsuleAlpha?
      ' · '+scAngle(pageCornerCfg.alpha):' · 矩形 '+scAngle(pageCornerCfg.alpha)+' · 胶囊上限 '+scAngle(pageCornerCfg.capsuleAlpha);
    $('#proof-active').textContent=title+angle+' · '+method;
  }
  function inspect() {
    pending=0;
    if(!check.open)return;
    if(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame){
      pending=setTimeout(inspect,120);
      return;
    }
    const selected=curveKey(pageCornerCfg),degree=pageCornerCfg.degree;
    let total=0,same=0,circles=0,mask=0,vector=0,adjusted=0;
    const exceptions=[];
    for(const el of document.querySelectorAll(SMOOTH_SELECTOR)){
      if(!(el instanceof HTMLElement)||el.matches('input,img,textarea,select,canvas,video')||
         !el.offsetWidth||!el.offsetHeight||el.checkVisibility?.({visibilityProperty:true})===false)continue;
      const shape=el._scGeometry;
      const area=(el.style.webkitMaskBoxImageSource||el.style.webkitMaskBoxImage||
        el.style.maskBorderSource||'').includes('url(');
      const path=el.style.clipPath.startsWith('path(')||el.id==='flame-window'&&
        !!el.querySelector('.flame-edge[d]')||!!el.querySelector(':scope > .ds-track');
      if(shape?.law==='circle'&&shape.cap&&Math.abs(shape.w-shape.h)<.001&&(area||path)){
        circles++;
        continue;
      }
      total++;
      if(area)mask++;
      else if(path)vector++;
      const matchesFit=degree>3 ? shape?.pieces===pageCornerCfg.pieces : shape?.segs===pageCornerCfg.segs &&
        shape?.fitMode===pageCornerCfg.fitMode && shape?.optimize===pageCornerCfg.optimize;
      if(shape&&matchesFit&&shape.law===selected&&shape.degree===degree&&(area||path)){
        same++;
        if(shape.alpha!==(shape.cap?pageCornerCfg.capsuleAlpha:pageCornerCfg.alpha))adjusted++;
      }else if(exceptions.length<4){
        const name=el.getAttribute('aria-label')||el.title||el.textContent.trim().slice(0,16)||el.id||el.tagName;
        exceptions.push(name+'（'+el.offsetWidth+' × '+el.offsetHeight+'）');
      }
    }
    const summary=['面积蒙版 '+mask,'矢量轮廓 '+vector];
    if(circles)summary.push('正圆 '+circles);
    if(adjusted)summary.push('接入角随尺寸调整 '+adjusted);
    $('#proof-matched').textContent=same+' / '+total+' 个控件沿用全站轮廓';
    $('#proof-routes').replaceChildren(...summary.map(text=>{
      const stat=document.createElement('span');
      stat.textContent=text;
      return stat;
    }));
    const other=$('#proof-exceptions');
    other.hidden=!exceptions.length;
    other.textContent=exceptions.length?'其他轮廓或未识别的控件有 '+(total-same)+' 个，包括'+exceptions.join('、')+'。':'';
    requestedProfile();
  }
  function queueInspection() {
    clearTimeout(pending);
    if(check.open)pending=setTimeout(inspect,120);
  }
  check.addEventListener('toggle',queueInspection);
  $('#proof-recheck').onclick=queueInspection;
  $('#proof-copy').onclick=()=>copyText(JSON.stringify(pageCornerCfg,null,2),'已复制全站圆角配置',
    {kind:'JSON',name:'corner-profile.json',mime:'application/json'});
  demo.addEventListener('cornerprofilechange',event=>{
    if(event.detail?.reset){
      ({law,alpha,pieces,degree:method}=CORNER_DEFAULTS);
      SELECT_INSTANCES.get('proof-target').setValue(law+'@'+alpha);
      markMethod(cfg());
      release();schedule();
    }
    updateStatus();requestedProfile();queueInspection();
  });
  window.addEventListener('resize',queueInspection);
  markMethod(cfg());
  if(preset){
    setPageCorner(cfg(),{fromLab:true});
    if(location.hash==='#surface-proof')check.open=true;
  }
  updateStatus();requestedProfile();
  // A restored WebGL canvas replaces the fallback canvas after it was detached.
  new MutationObserver(updateStatus).observe(batch,{childList:true});
  new MutationObserver(schedule).observe(document.documentElement,{
    attributes:true,attributeFilter:['data-theme','data-contrast','data-vision']
  });
  new ResizeObserver(schedule).observe(dom);
  window.addEventListener('resize',schedule);
  new IntersectionObserver(entries=>{
    // Loading a hash target can deliver the pre-scroll and final position together.
    visible=entries.at(-1).isIntersecting;
    if (visible) schedule(); else release();
  },{rootMargin:'120px'}).observe(demo);
  updateStatus();
})();
