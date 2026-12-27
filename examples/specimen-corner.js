// Geometry adapters for the single-file corner studio. SVG is fitted to the
// same law and angle on demand. It is never used to measure a high-order fit.
if (new URLSearchParams(location.search).get('capsule')==='80x64') {
  Object.assign(scState,{view:'capsule',capSize:'compact',colorMode:'pieces',colored:true});
}
function scNumber(value, digits=5) { return String(+value.toFixed(digits)); }
function scAngle(value) {return scNumber(value)+'°';}
function scDegreeLabel(degree) {return degree===7?'两段七次':degree===6?'两段六次':'SVG';}
function scCapSize(compact) {
  const [w,h]=SC_EXAMPLE_SIZES.compact;
  return compact?[scState.compactWidth??w,h]:SC_EXAMPLE_SIZES.wide;
}
// The lower endpoint of the angle slider determines the upper endpoint of
// the run slider. A named single-cubic law uses its own circle centre.
function scMaxRun(law=curveKey(scState)) {
  const [w,h]=scCapSize(true);
  const {spanPerR,denom}=getUnitCapsuleData(law,.5);
  return Math.max(0,w-h*spanPerR/denom);
}
function scSetWidth(width) {
  scState.compactWidth=width;
  if(scState.straight!=null)scState.straight=Math.min(scMaxRun(),scState.straight);
}
function scLimits(law,compact) {
  const [w,h]=scCapSize(compact);
  return {min:.5,max:getCapsuleAngleLimit(w,h,{law})};
}
function scRequest(law,cap,compact) {
  if (!cap) return scState.alpha;
  if (compact && scState.compactAlpha!=null) return scState.compactAlpha;
  if (compact && scState.straight!=null) {
    const run=scMaxRun(law);
    return scState.straight>=run ? .5 : getCapsuleAngleLimit(...scCapSize(true),{law,straight:scState.straight});
  }
  return scState.capsuleAlpha;
}
function scScreenModel(w,h,cap,options,degree) {
  if (!(degree>3) || options.fitMode!=='arc' || !options.optimize) return null;
  const props={...options,degree};
  const shape=cap ? resolveHighOrderCapsule(w,h,props) : resolveHighOrderCorner(w,h,props);
  if (!shape) return null;
  const {alpha,R,span}=shape;
  const fit=findHighOrderFit(options.law,alpha);
  const aRad=alpha*Math.PI/180, ratio=R/span;
  const controls=fit.controls[degree];
  const [X1,Y1]=controls.at(-1).at(-1);
  const unit=cap ? {
    kind:'smooth', X1,Y1,aRad,betaFull:Math.PI-2*aRad,
    polygons:controls.map(pts=>pts.map(([x,y])=>({x,y})))
  } : {
    R:ratio,maxKPerD:1/ratio,aRad,betaRad:Math.PI/2-2*aRad,
    polygons:controls.map(pts=>pts.map(([x,y])=>({dx:1-x*ratio,dy:y*ratio})))
  };
  return {shape,unit,controls,source:shape.source,degree};
}

function scScreenPath(screen, inset=0, innerD=null) {
  const {shape}=screen, {w,h,degree,alpha,capsule,law,span}=shape;
  const inner=innerD!=null;
  const current=inset ? resolveHighOrderCorner(w-2*inset,h-2*inset,{
    law,alpha,degree,capsule,d:inner?innerD:span-inset,inset:inner?0:inset
  }) : shape;
  if (!current) return smoothRoundRect(w-2*inset,h-2*inset,0);
  const points=[];
  eachHighOrderPoint(current,.00035,(x,y)=>points.push(smoothXY(x,y)));
  // Make the start of each straight edge explicit for the single-corner crop.
  const n=points.length/(capsule?2:4), groups=[];
  for(let i=0;i<points.length;i+=n)groups.push(points.slice(i,i+n).join(' '));
  return 'M '+groups.join(' L ')+' Z';
}

function scVertices(c) {return Array.isArray(c)?c:[c.p0,c.p1,c.p2,c.p3];}
function scFirst(c) {return Array.isArray(c)?c[0]:c.p0;}
function scLast(c) {return Array.isArray(c)?c.at(-1):c.p3;}
function scTransform(c,map,reverse=false) {
  const pts=scVertices(c).map(p=>'dx' in p?map(p.dx,p.dy):map(p.x,p.y));
  if(reverse)pts.reverse();
  return pts.length===4?{p0:pts[0],p1:pts[1],p2:pts[2],p3:pts[3]}:pts;
}

// Differentiate the actual control polygon. The display polyline is only
// a stroke: neither its chords nor the exported SVG enter the curvature comb.
function scPolynomialRows(points) {
  const p=points.map(({x,y})=>[x,y]);
  const derivative=pts=>pts.slice(1).map(([x,y],i)=>[(x-pts[i][0])*(pts.length-1),(y-pts[i][1])*(pts.length-1)]);
  const v=derivative(p), a=derivative(v);
  const xy=cornerEvaluator(p), velocity=cornerEvaluator(v), acceleration=cornerEvaluator(a);
  const at=t=>{
    const [x,y]=xy(t),[dx,dy]=velocity(t),[ax,ay]=acceleration(t),speed=Math.hypot(dx,dy);
    return {x,y,speed,tx:dx/speed,ty:dy/speed,th:Math.atan2(dy,dx),k:(dx*ay-dy*ax)/(speed**3)};
  };
  const rows=[], n=128;
  let s=0;
  for(let i=0;i<=n;i++){
    const q=at(i/n);
    if(i)s+=(rows[i-1].speed+4*Math.hypot(...velocity((i-.5)/n))+q.speed)/(6*n);
    q.s=s;rows.push(q);
  }
  rows.evaluate=at;
  return rows;
}

function scControlShape(points,color,focus) {
  const r=focus?6:4.6, d=p=>p.x.toFixed(3)+','+p.y.toFixed(3);
  const lines='M '+points.map(d).join(' L ');
  const dots=points.slice(1,-1).map(p=>'M '+d(p)+' h 0').join(' ');
  return `<g pointer-events="none" fill="none" stroke="${color}">
    <path d="${lines}" stroke-width="1.1" stroke-dasharray="3 2" stroke-opacity="${focus?.85:.5}" vector-effect="non-scaling-stroke"/>
    <path d="${dots}" stroke-width="${r}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <path d="${dots}" stroke="var(--surface)" stroke-width="${r-3}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </g>`;
}

// Curvature and its arc-length derivative at a polynomial boundary.
// Controls are unscaled. Convert the two quantities to px⁻¹ and px⁻² below.
function scBoundary(p,end) {
  const diff=c=>c.slice(1).map(([x,y],i)=>[(x-c[i][0])*(c.length-1),(y-c[i][1])*(c.length-1)]);
  const v=diff(p),a=diff(v),j=diff(a),i=end?-1:0;
  const [dx,dy]=v.at(i),[ax,ay]=a.at(i),[jx,jy]=j.at(i);
  const v2=dx*dx+dy*dy, cross=dx*ay-dy*ax;
  return [cross/v2**1.5,(dx*jy-dy*jx)/v2**2-3*cross*(dx*ax+dy*ay)/v2**3];
}

function scInspectFit(current) {
  const {cap,w,screen,options,degree,end}=current;
  const panel=$('#sc-join-info');
  const comparable=screen || (options.fitMode==='arc' && options.optimize &&
    findHighOrderFit(options.law,options.alpha) && [4,8,16].includes(options.segs));
  panel.hidden=!comparable;
  if(!comparable || $('#sc-pieces').hidden)return;
  const {law,alpha,segs,d}=options;
  const signature=[cap,degree,law,alpha,segs,d].join('/');
  if(panel.dataset.fit===signature)return;
  panel.dataset.fit=signature;
  const R=screen?.shape.R ?? (cap ? end.R : d*getUnit4C1A4C(law,alpha,segs).R);
  const cs=screen?.controls ?? getUnitCapsuleData(law,alpha,segs).cubics.map(c=>scVertices(c).map(p=>[p.x,p.y]));
  let previous=[0,0],dk=0,ds=0;
  function join(values) {
    dk=Math.max(dk,Math.abs(values[0]-previous[0])/R);
    ds=Math.max(ds,Math.abs(values[1]-previous[1])/(R*R));
  }
  for(const c of cs){join(scBoundary(c,false));previous=scBoundary(c,true);}
  join([1,0]);
  const error=measureCornerFit({law,alpha,degree,segs,steps:384}).peak;
  const format=x=>x===0?'0':x<1e-10?'< 10⁻¹⁰':x.toPrecision(3);
  $('#sc-fit-explain').textContent=(screen?.source==='hermite'
    ?'沿原式的弧长平分缓和段，在起点、中点和终点匹配位置、切线、曲率与曲率变化率。'
    :screen?'使用这个角度预先优化的控制点。两段曲线在中间接点共享位置、切线、曲率与曲率变化率。'
    :'SVG 从积分原式独立拟合。各段在接点匹配位置、切线和曲率。')+
    '从直边到圆弧，分别核对每个接点两侧的数值，取最大差。';
  $('#sc-join-metrics').replaceChildren(...[
    ['接点曲率差',format(dk)+' px⁻¹'],
    ['接点曲率变化率差',format(ds)+' px⁻²'],
    ['与原式的最大采样曲率差',format(100*error)+'% 峰值']
  ].map(([label,value])=>{
    const item=document.createElement('div'), n=document.createElement('strong');
    n.textContent=value;item.append(label,n);return item;
  }));
}
function scSelectButton(b,selected) {
  b.classList.toggle('active',selected);
  if(b.getAttribute('aria-pressed')!==String(selected))b.setAttribute('aria-pressed',String(selected));
}
function scAvailableAngles(law) {
  return HIGH_ORDER_FITS.filter(p=>p.law===law).map(p=>p.alpha).sort((a,b)=>a-b);
}

// Two caps without a straight run, drawn from the same integral as the
// angle solver. All the figures use one scale, regardless of screen degree.
function scCompareWidths({compact,w,h,options:{law,alpha}}) {
  if(!$('#sc-cap-rule').open)return;
  const target=resolveSmoothLaw(law),box=$('#sc-cap-comparison');
  box.hidden=!compact||target.kind!=='ramp';
  if(box.hidden)return;
  const list=$('#sc-cap-widths'),key=[law,alpha,w,h].join('/');
  if(list.dataset.layout===key)return;
  list.dataset.layout=key;
  const angles=new Map([12,27,alpha].map(a=>[scAngle(a),a]));
  const caps=Array.from(angles.values()).sort((a,b)=>a-b).map(a=>{
    const {ramp,X1,Y1,aRad}=sampleRamp(target,a,256,88);
    const R=h/(2*(Y1+Math.cos(aRad)));
    const width=2*R*(1+X1-Math.sin(aRad));
    // Keep the circular arc. Only the transitions use sampled points.
    const xy=(i,side,row)=>scNumber(side*ramp[i].x*R,4)+','+scNumber(row===1?ramp[i].y*R:h-ramp[i].y*R,4);
    let path='M0,0';
    for(const side of [1,-1]){
      for(let i=8;i<=256;i+=8)path+=' L'+xy(i,side,side);
      path+=' A'+R+' '+R+' 0 0 1 '+xy(256,side,-side);
      for(let i=248;i>=0;i-=8)path+=' L'+xy(i,side,-side);
    }
    return {a,width,path:path+' Z'};
  });
  const half=Math.max(w,...caps.map(c=>c.width))/2+5;
  list.innerHTML=caps.map(({a,width,path})=>{
    const diff=w-width,short=diff<-.005;
    const note=Math.abs(diff)<.005?'两端恰好相接':short?'还差 '+scNumber(-diff,2)+' px':'直边可留 '+scNumber(diff,2)+' px';
    return `<figure ${a===alpha?'data-current':''} ${short?'data-short':''}>
      <svg aria-hidden="true" viewBox="${-half} -4 ${2*half} ${h+8}">
        <path d="${path}" fill="currentColor" fill-opacity=".08" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="1.5"/>
        <path d="M${-w/2},-4v${h+8} M${w/2},-4v${h+8}" stroke="currentColor" stroke-dasharray="3 3" opacity=".6" vector-effect="non-scaling-stroke"/>
      </svg>
      <figcaption><strong>${a===alpha?'当前 ':''}${scAngle(a)} · ${scNumber(width,2)} px</strong><span>${note}</span></figcaption>
    </figure>`;
  }).join('');
}

function scUpdateMethods(current) {
  const {screen,degree,options,cap,variable,compact,inverse,w,h,end,requested}=current;
  const {law,alpha}=options;
  const continuous=law==='poly-g3';
  const {min,max}=cap&&variable?scLimits(law,compact):{min:4,max:45};
  const choices=scAvailableAngles(law);
  const valid=continuous||choices.some(a=>a>=min && a<=max);
  const fixed=screen&&!continuous;
  for(const btn of $$('#sc-method button')){
    const n=+btn.dataset.sdegree;
    scSelectButton(btn,n===degree);
    btn.disabled=n>3&&!valid;
  }
  const note=$('#sc-method-note');
  note.textContent=screen?(screen.source==='hermite'?'按当前角度构造':'预先拟合')+' · G³ 连续':
    (!valid?'仅支持 SVG · ':'SVG · ')+current.topology;
  $('#sc-toggle-segments').checked=scState.colorMode==='pieces';
  $('#sc-fast-row').hidden=!!screen||resolveSmoothLaw(law)?.kind!=='ramp';
  for(const b of $$('#sc-fast button'))scSelectButton(b,+b.dataset.previewSegs===options.segs);
  $('#sc-a-row').hidden=!variable||!!fixed;
  $('#sc-run-row').hidden=!inverse||!!fixed;
  $('.sc-angle-actions').hidden=!inverse||!!fixed;
  $('#sc-use-limit').hidden=!inverse||!!fixed;
  $('#sc-use-12').hidden=!inverse||!continuous;
  $('#sc-use-12').disabled=max<12;
  $('#sc-width-row').hidden=!inverse;
  if(inverse){
    const input=$('#sc-width');
    if(input.valueAsNumber!==w){input.value=String(w);syncRangeVisual(input);}
    $('#sc-width-val').textContent=w+' px';
  }
  const preset=$('#sc-cap-size [data-size=compact]');
  const [cw,ch]=SC_EXAMPLE_SIZES.compact;
  const size=scCapSize(true).join(' × ');
  if(preset.textContent!==size)preset.textContent=size;
  preset.title='再次点击恢复 '+cw+' × '+ch+' px';
  $('#sc-angle-choices').hidden=!fixed;
  if(fixed){
    const group=$('#sc-presolved');
    if(group.dataset.law!==law){
      group.dataset.law=law;
      group.replaceChildren(...choices.map(a=>{
        const b=document.createElement('button');
        b.type='button';b.dataset.angle=a;b.textContent=scAngle(a);
        b.onclick=()=>scSetAngle(a);
        return b;
      }));
    }
    for(const b of group.children){
      b.disabled=+b.dataset.angle>max;
      scSelectButton(b,+b.dataset.angle===alpha);
    }
  }
  $('#sc-dim-note').hidden=!cap||!variable;
  $('#sc-cap-rule').hidden=!cap||!variable;
  scCompareWidths(current);
  if(cap&&variable){
    const run=Math.max(0,w-2*end.Dcap);
    const auto=compact&&scState.compactAlpha==null&&scState.straight==null;
    $('#sc-angle-reset').hidden=!compact||auto;
    const label=$('#sc-cap-solution');
    const adjusted=Math.abs(requested-alpha)>1e-7;
    const reserve=inverse&&scState.straight>0&&!fixed;
    const arc=end.u.kind==='pure'?'原式圆弧':'中央圆弧';
    label.textContent=(reserve?'保留 '+scNumber(run,2)+' px · ':
      adjusted?'设定 '+scAngle(requested)+' · ':'')+'上限 '+scAngle(reserve?alpha:max)+
      (!inverse||fixed?' · 直边 '+scNumber(run,2)+' px':'');
    label.title='直边为零时的上限 '+scAngle(max)+'。实际接入角 '+scAngle(alpha)+'，'+arc+' '+scAngle(180-2*alpha)+'。';
    $('#sc-cap-math').textContent='当前尺寸 '+w+' × '+h+' px，接入角 '+scAngle(alpha)+
      '，半径 '+scNumber(end.R)+' px。两端各占 '+scNumber(end.Dcap)+' px，剩余直边 '+scNumber(run)+' px，'+arc+'转过 '+scAngle(180-2*alpha)+'。';
    $('#sc-a-val').textContent=scAngle(alpha);
    $('#sc-a').setAttribute('aria-valuetext',(adjusted?'设定 '+scAngle(requested)+'，实际 ':'')+scAngle(alpha));
    $('#sc-a-row label').textContent=adjusted?'实际角':'接入角';
  }else $('#sc-a-row label').textContent='接入角';
  $('#corner-svg').dataset.degree=String(degree);
  $('#corner-svg').dataset.fitSource=screen?.source??'svg';
  $('#corner-svg').dataset.alpha=String(alpha);
  scInspectFit(current);
}

function scSetAngle(angle) {
  if(scState.view!=='capsule')scState.alpha=angle;
  else if(scState.capSize==='compact'){scState.compactAlpha=angle;scState.straight=null;}
  else scState.capsuleAlpha=angle;
  renderSmoothCorner();
}
function scShowMethod(degree) {
  const angles=scAvailableAngles(scState.law);
  scState.degree=angles.length?degree:3;
  scPinnedId=null;scHeldProbe=null;
  if(scState.degree>3){
    scState.fitMode='arc';scState.optimize=true;
    const cap=scState.view==='capsule', compact=cap&&scState.capSize==='compact';
    const wanted=scRequest(scState.law,cap,compact);
    if(scState.law!=='poly-g3' && angles.length && !angles.includes(wanted)){
      const max=cap?scLimits(scState.law,compact).max:45;
      const available=angles.filter(a=>a<=max);
      if(available.length)return scSetAngle(available.reduce((x,y)=>Math.abs(y-wanted)<Math.abs(x-wanted)?y:x));
    }
  }
  renderSmoothCorner();
}
for (const button of $$('#sc-method button')) {
  button.addEventListener('click',()=>scShowMethod(+button.dataset.sdegree));
}
for (const button of $$('#sc-fast button')) {
  button.addEventListener('click',()=>{
    applySurfaceSettings(scState,{segs:+button.dataset.previewSegs});
    scShowMethod(3);
  });
}
$('#sc-use-12').addEventListener('click',()=>scSetAngle(12));
$('#sc-width').addEventListener('input',e=>{
  scSetWidth(e.target.valueAsNumber);
  queueScRender();
});
$('#sc-use-limit').addEventListener('click',()=>{
  scState.straight=0;scState.compactAlpha=null;renderSmoothCorner();
});
$('#sc-angle-reset').addEventListener('click',()=>{
  scState.straight=null;scState.compactAlpha=null;renderSmoothCorner();
});
$('#sc-toggle-segments').addEventListener('change',e=>{
  const mode=e.currentTarget.checked?'pieces':'mono';
  $('#sc-color-seg [data-cmode="'+mode+'"]').click();
});
