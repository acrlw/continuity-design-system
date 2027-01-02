// Geometry adapters for the single-file corner studio. SVG is fitted to the
// same law and angle on demand. It is never used to measure a high-order fit.
// A shared link selects one installed model for the studio and both renderers.
function scLinkedProfile() {
  const query=new URLSearchParams(location.search);
  const row=HIGH_ORDER_FITS.find(p=>p.law+'@'+p.alpha===query.get('profile'));
  const degree=Number(query.get('degree')), pieces=Number(query.get('pieces')??2);
  if(!row || !highOrderControls(findHighOrderFit(row.law,row.alpha),degree,pieces))return null;
  return {law:row.law,alpha:row.alpha,capsuleAlpha:row.alpha,degree,pieces};
}
const scPreviewProfile=scLinkedProfile();
// Deep links to a specific fit are explicit requests to inspect its construction.
const scAnalysisLayers={knots:true,comb:true,overlay:true};
if (scPreviewProfile) Object.assign(scState,scPreviewProfile,scAnalysisLayers);
if (new URLSearchParams(location.search).get('capsule')==='80x64') {
  Object.assign(scState,scAnalysisLayers,{view:'capsule',capSize:'compact',colorMode:'pieces',colored:true});
}
function scNumber(value, digits=5) { return String(+value.toFixed(digits)); }
function scAngle(value) {return scNumber(value)+'°';}

// The range remains the single input to the studio. Off-tick entries must
// survive native range sanitization, including when a profile is restored.
function scRangeValue(range,value,step) {
  const ticks=(value-Number(range.min))/step;
  const attr=Math.abs(ticks-Math.round(ticks))<1e-9?String(step):'any';
  if(range.step!==attr)range.step=attr;
  range.valueAsNumber=value;
}
function scRangeTick(range) {
  if(range.id==='sc-a'&&scState.view==='capsule')return scState.capSize==='compact'?.1:.5;
  return Number(range.dataset.tick);
}
function scBindValue(range) {
  const output=document.getElementById(range.id+'-val');
  const label=range.labels[0].textContent.trim();
  const unit=range.id==='sc-a'?'°':range.id==='sc-comb-gain'?'×':range.id==='sc-n'||range.id.startsWith('sc-param-')?'':'px';
  const factor=unit==='×'?100:1;
  const field=document.createElement('span');
  field.className='ds-input-wrap sc-surface sc-value-field';
  field.dataset.scD='11';
  const button=document.createElement('button'), input=document.createElement('input');
  button.type='button';
  button.className='sc-readout';
  button.title='点击输入'+label;
  button.setAttribute('aria-labelledby',range.id+'-label '+output.id);
  range.labels[0].id=range.id+'-label';
  input.className='ds-input sc-entry num';
  input.id=range.id+'-input';
  input.inputMode='decimal';
  input.enterKeyHint='done';
  input.autocomplete='off';
  input.setAttribute('aria-label',label+(unit?'（'+unit+'）':''));
  field.hidden=true;
  input.setAttribute('aria-describedby','sc-edit-help');
  output.before(field,button);
  field.append(input);
  button.append(output);
  let original;
  button.addEventListener('click',()=>{
    if(range.disabled)return;
    original=scNumber(range.valueAsNumber/factor);
    input.value=original;
    input.title=scNumber(+range.min/factor)+' – '+scNumber(+range.max/factor)+' '+unit+' · 回车确认，Esc 取消';
    field.hidden=false;
    updateSingleSmoothSurface(field);
    input.focus({preventScroll:true});
    input.select();
  });
  function close(commit,returnFocus){
    if(field.hidden)return;
    // Hide before moving focus so blur cannot commit a cancelled edit.
    // Accept a value copied from a readout, including its own unit or full-width digits.
    let raw=input.value.normalize('NFKC').trim().replace(',','.');
    if(unit&&raw.toLowerCase().endsWith(unit))raw=raw.slice(0,-unit.length).trimEnd();
    field.hidden=true;
    if(returnFocus)button.focus({preventScroll:true});
    if(!commit||raw===original||!raw||range.disabled)return;
    const value=Number(raw);
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)||!Number.isFinite(value)){
      showToast('请输入有效的'+label);
      return;
    }
    const scaled=Math.max(+range.min,Math.min(+range.max,value*factor));
    const v=range.id==='sc-n'?squircleExponent(scaled):scaled;
    // Registered curves use discrete ticks. The straight run has a continuous range.
    if(range.id.startsWith('sc-param-')||range.id==='sc-run')range.valueAsNumber=v;
    else scRangeValue(range,+v.toFixed(factor===100?0:5),scRangeTick(range));
    if(Math.abs(range.valueAsNumber-value*factor)>1e-8)
      showToast(label+'已调整为 '+scNumber(range.valueAsNumber/factor)+unit);
    range.dispatchEvent(new Event('input',{bubbles:true}));
    range.dispatchEvent(new Event('change',{bubbles:true}));
  }
  input.addEventListener('blur',()=>close(true,false));
  input.addEventListener('keydown',e=>{
    if(e.isComposing||!['Enter','Escape'].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    close(e.key==='Enter',true);
  });
}

// Keep history local to the corner studio. A drag is committed on release,
// never per animation frame. No derived paths, DOM or page settings are saved.
// 图标图层只用于方形 SVG，外框沿用参数面板算出的路径。胶囊和前端代码保持纯色。
const scArtNames={icon:'白底图标',grid:'网格模板',plain:'纯色轮廓'};
let scSvgStyle='icon';
function scSvgArtwork(current,style){
  const {path,w,h}=current;
  if(style==='grid'){
    // 图标网格与示例色块分组，沿当前曲线裁剪。只存储一次外框路径。
    const lines=Array.from({length:7},(_,i)=>(i+1)*128)
      .map(x=>`M${x} 0V1024M0 ${x}H1024`).join('');
    return `<defs>
    <clipPath id="icon-mask"><path d="${path}"/></clipPath>
  </defs>
  <g clip-path="url(#icon-mask)">
    <rect width="${w}" height="${h}" fill="#ffffff"/>
    <g id="artwork">
      <circle cx="512" cy="358.4" r="256" fill="#c0ccd8"/>
      <circle cx="512" cy="512" r="256" fill="#60d898"/>
      <circle cx="512" cy="665.6" r="256" fill="#51a7ef"/>
    </g>
    <g id="keylines" fill="none" stroke="#50719f" stroke-width="3">
      <path d="${lines}M0 0L1024 1024M0 1024L1024 0" stroke-opacity=".34"/>
      <circle cx="512" cy="512" r="102.4" stroke-opacity=".48"/>
      <circle cx="512" cy="512" r="256" stroke-opacity=".48"/>
      <circle cx="512" cy="512" r="409.6" stroke-opacity=".48"/>
    </g>
  </g>`;
  }
  const color=style==='icon'?'#ffffff':cssVar('--accent')||'#0066cc';
  const outline=`<path d="${path}" fill="${color}"/>`;
  return style==='icon'?outline+'\n  '+SC_ICON_MARK.replaceAll('\n','\n  '):outline;
}

// 只保存图层，恢复时保留在「只看轮廓」下调整的尺寸和拟合参数。
const scPlainLayers={comb:false,overlay:false,knots:false,ruler:false,guide:false,ctrlAlways:false,
  colorMode:'mono',colored:false,bg:'plain'};
const scLayerValues=state=>Object.fromEntries(Object.keys(scPlainLayers).map(k=>[k,state[k]]));
let scSavedLayers=null;
function scOutlineOnly(){
  return !scState.comb&&!scState.overlay&&!scState.knots&&scState.colorMode==='mono'&&
    !(scState.view==='capsule'&&scState.guide);
}
function scSetMode(outline){
  if(scOutlineOnly()===outline)return;
  if(!outline){
    Object.assign(scState,scSavedLayers??scAnalysisLayers);
    scSavedLayers=null;
  }else{
    scSavedLayers=scLayerValues(scState);
    Object.assign(scState,scPlainLayers);
  }
  renderSmoothCorner();
}
$('#sc-tb-outline').addEventListener('click',()=>scSetMode(!scOutlineOnly()));
for(const button of $$('#sc-mode button'))
  button.addEventListener('click',()=>scSetMode(button.dataset.mode==='outline'));

const scHistory=[];
function scRemember() {
  const state=JSON.stringify(scState);
  const entry={state,layers:scSavedLayers,open:scFitOpen,high:scLastHigh,svg:scSvgPrefs,previous:previousCornerFit.get(scState)};
  if(scHistory.at(-1)?.state===state)scHistory[scHistory.length-1]=entry;
  else{
    scHistory.push(entry);
    if(scHistory.length>32)scHistory.shift();
  }
  const button=$('#sc-undo');
  if(button.disabled!==(scHistory.length<2))button.disabled=scHistory.length<2;
}
function scRestore(entry) {
  const state=entry?JSON.parse(entry.state):scDefaults;
  const viewChanged=scState.view!==state.view||scState.capSize!==state.capSize;
  // Optional width and user-defined curve parameters must disappear on reset.
  for(const key of Object.keys(scState))delete scState[key];
  Object.assign(scState,state);
  if(entry?.previous)previousCornerFit.set(scState,entry.previous);
  else previousCornerFit.delete(scState);
  scFitOpen=entry?.open??false;
  scLastHigh=entry?.high??{degree:scDefaults.degree,pieces:scDefaults.pieces};
  scSvgPrefs=entry?.svg??null;
  scSavedLayers=entry?.layers??null;
  scPinnedId=null;scHeldProbe=null;
  SELECT_INSTANCES.get('sc-law').setValue(scState.law);
  for(const [id,value] of [['d',state.d],['comb-gain',state.combGain*100]]){
    const range=$('#sc-'+id);
    scRangeValue(range,value,scRangeTick(range));
    syncRangeVisual(range);
  }
  $('#sc-d-val').textContent=scState.d+' px';
  $('#sc-comb-gain-val').textContent=scState.combGain.toFixed(2)+'×';
  if(!entry||viewChanged)resetScCamera();
  renderSmoothCorner();
}
function scUndo() {
  if(scHistory.length<2)return;
  scHistory.pop();
  scRestore(scHistory.at(-1));
  showToast('已撤销上一步');
}
$('#sc-reset').addEventListener('click',()=>{
  scCurrentOutline();
  scRemember();
  scRestore(null);
  showToast('已恢复默认图标参数');
});
$('#sc-undo').addEventListener('click',scUndo);
$('.corner-studio').addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||(!e.metaKey&&!e.ctrlKey)||e.shiftKey||e.altKey||
     e.key.toLowerCase()!=='z'||e.target.closest('input:not([type=range],[type=checkbox]),textarea,[contenteditable]'))return;
  if(scHistory.length>1){
    e.preventDefault();
    scUndo();
  }
});

function scDegreeName(degree) {return '零一二三四五六七'[degree]+'次';}
function scDegreeLabel(degree,pieces=2) {
  return degree===3?'SVG':['','一段','两段','三段'][pieces]+scDegreeName(degree);
}
const scFitChoices=[4,5,6,7].flatMap(degree=>[1,2,3].map(pieces=>({
  value:pieces+'x'+degree,label:scDegreeLabel(degree,pieces),degree,pieces
})));
function scSelectableFits(law,alpha) {
  const fit=findHighOrderFit(law,alpha);
  return scFitChoices.filter(({degree,pieces})=>highOrderControls(fit,degree,pieces));
}
function scModelSelector(host,id,value,customLabel,onChange) {
  const options=[];
  const custom=customLabel?[{value:'custom',label:customLabel}]:[];
  function refresh({law,alpha,degree,pieces=2}) {
    const fits=scSelectableFits(law,alpha);
    const list=fits.length?fits:scSelectableFits('poly-g3',27);
    options.splice(0,options.length,...list,...custom);
    return degree===3?'custom':pieces+'x'+degree;
  }
  const api=createCustomSelect(host,{
    id,options,value:refresh(value),size:'sm',full:true,
    onChange:key=>{
      if(key==='custom')return onChange(3,2);
      const [pieces,degree]=key.split('x').map(Number);
      onChange(degree,pieces);
    }
  });
  return cfg=>api.setValue(refresh(cfg));
}

// Each column changes the degree. Each row changes the number of actual
// Bézier pieces per transition. Compute the table only while it is visible.
const scFitGridCache=createGeometryCache(192);
function scPercent(error) {
  const value=error*100;
  if (!value) return '0';
  if (value>=.001) return String(+value.toPrecision(3));
  return value.toExponential(2).replace(/e-(\d+)/,(_,digits)=>
    '×10⁻'+digits.replace(/\d/g,n=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[n]));
}
function scFitError(law,alpha,degree,pieces) {
  const value=pieces+'x'+degree,key=law+'@'+alpha+'/'+value,hit=scFitGridCache.get(key);
  if(hit!==undefined)return hit;
  const fit=findHighOrderFit(law,alpha);
  if(!highOrderControls(fit,degree,pieces))return null;
  const stats=pieces===2&&degree>=6?fit.metrics?.[degree]:fit.variants?.[value]?.metrics;
  return scFitGridCache.set(key,stats?.maxK??measureCornerFit({law,alpha,degree,pieces,steps:384}).peak);
}
// The preview determines which controls are usable. Collapse/expand is
// independent of the method, so switching methods never leaves a stale grid.
let scFitOpen=false;
let scLastHigh={degree:DEFAULT_CORNER_PROFILE.degree,pieces:DEFAULT_CORNER_PROFILE.pieces};
let scSvgPrefs=null;
function scUpdateGrid({degree,screen,options},valid) {
  const high=$('#sc-models-toggle'),svg=$('#sc-svg-choice');
  if(high.disabled===valid){
    high.disabled=!valid;
    high.title=valid?'比较高阶贝塞尔拟合的段数与次数':'当前曲线或尺寸仅支持 SVG';
  }
  for(const button of [high,svg]){
    const selected=button===(screen?high:svg);
    const panel=document.getElementById(button.getAttribute('aria-controls'));
    const open=selected&&scFitOpen;
    scSelectButton(button,selected);
    if(panel.hidden===open){
      panel.hidden=!open;
      button.setAttribute('aria-expanded',String(open));
      if(open)requestAnimationFrame(()=>{if(!panel.hidden)refreshSmoothRegion(panel);});
    }
  }
  if(!screen)return;
  if(scLastHigh.degree!==degree||scLastHigh.pieces!==screen.shape.pieces)scLastHigh={degree,pieces:screen.shape.pieces};
  if(!scFitOpen)return;
  const {law,alpha}=options,panel=$('#sc-fit-grid');
  const errors=scFitChoices.map(({degree,pieces})=>scFitError(law,alpha,degree,pieces));
  $('#sc-grid-angle').textContent=scAngle(alpha)+' · '+(findHighOrderFit(law,alpha)?.source==='hermite'?'按接点构造':'预先拟合');
  const details=alpha>45?'超过 45° 时，仅提供两段六次和两段七次。':
    errors.includes(null)?'横线表示该组合不可用。':'';
  $('#sc-grid-guide').textContent=details;
  $('#sc-grid-guide').classList.toggle('sc-restricted',errors.includes(null));
  for (const [i,{value,degree:n,pieces,label}] of scFitChoices.entries()) {
    const b=panel.querySelector('[data-model="'+value+'"]'),err=errors[i];
    const number=err==null?'—':scPercent(err);
    if(b.firstElementChild.textContent!==number)b.firstElementChild.textContent=number;
    b.title=label+(err==null?' · 暂不可用':' · '+number+'%');
    b.setAttribute('aria-label',b.title);
    b.disabled=err==null;
    scSelectButton(b,n===degree&&pieces===screen?.shape.pieces);
  }
}
function scMountGrid() {
  const toggle=$('#sc-models-toggle'),matrix=$('#sc-fit-matrix');
  for(const heading of ['每侧','四次','五次','六次','七次']) {
    const node=document.createElement('span');
    node.textContent=heading;matrix.append(node);
  }
  for(const pieces of [1,2,3]) {
    const title=document.createElement('span');
    title.textContent=['','一段','两段','三段'][pieces];matrix.append(title);
    for(const option of scFitChoices.filter(o=>o.pieces===pieces)) {
      const b=document.createElement('button');
      b.type='button';b.className='ds-btn ds-btn-sm sc-metric num';
      b.dataset.model=option.value;
      b.append(document.createElement('span'));matrix.append(b);
      b.addEventListener('click',()=>scShowMethod(option.degree,pieces));
    }
  }
  const svg=$('#sc-svg-choice');
  for(const button of [toggle,svg]){
    const panel=document.getElementById(button.getAttribute('aria-controls'));
    const collapse=()=>{
      scFitOpen=false;
      scUpdateMethods(scCurrentOutline());
      scRemember();
      button.focus({preventScroll:true});
    };
    button.addEventListener('click',()=>{
      const current=scCurrentOutline();
      if(button===(current.screen?toggle:svg)){
        scFitOpen=!scFitOpen;
        scUpdateMethods(current);
        if(scFitOpen&&current.options.n!=null)syncSquircleErrors(current);
        scRemember();
        return;
      }
      scFitOpen=true;
      if(button===toggle){
        const {law,fitMode,optimize}=scState;
        scSvgPrefs={law,fitMode,optimize};
        scShowMethod(scLastHigh.degree,scLastHigh.pieces);
      }else{
        if(scSvgPrefs?.law===scState.law)Object.assign(scState,scSvgPrefs);
        scShowMethod(3);
      }
    });
    panel.querySelector('.sc-fit-close').addEventListener('click',collapse);
    const onKey=e=>{
      if(e.key!=='Escape'||panel.hidden||e.defaultPrevented)return;
      e.preventDefault();
      e.stopPropagation();
      collapse();
    };
    panel.addEventListener('keydown',onKey);
    button.addEventListener('keydown',onKey);
  }
  if(new URLSearchParams(location.search).get('compare')==='fits') {
    scFitOpen=true;
    Object.assign(scState,{colored:true,colorMode:'pieces'});
  }
}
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
  const ceiling=law==='poly-g3'&&scState.degree>3?g3CapLimit(scState.degree,scState.pieces):88;
  return {min:.5,max:Math.min(ceiling,getCapsuleAngleLimit(w,h,{law}))};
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
  const controls=highOrderControls(fit,degree,shape.pieces);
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
    law,alpha,degree,pieces:shape.pieces,capsule,d:inner?innerD:span-inset,inset:inner?0:inset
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
  const signature=[cap,w,degree,options.pieces,law,alpha,segs,d].join('/');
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
  const error=screen?scFitError(law,alpha,degree,screen.shape.pieces):
    measureCornerFit({law,alpha,degree,segs,steps:384}).peak;
  const format=x=>x===0?'0':x<1e-10?'< 10⁻¹⁰':x.toPrecision(3);
  $('#sc-fit-explain').textContent=(screen?.source==='hermite'
    ?'按弧长等分缓和段，在各接点匹配原式的位置、切线、曲率与曲率变化率。'
    :screen?'固定直边与圆弧的接点，用积分原式拟合每一侧。相接处的位置、切线、曲率与曲率变化率一致。'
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
  scUpdateGrid(current,valid);
  const note=$('#sc-method-note');
  note.textContent=screen?scDegreeLabel(degree,screen.shape.pieces)+' · G³':
    (valid?'SVG · ':'仅 SVG · ')+current.topology;
  $('#sc-toggle-segments').checked=scState.colorMode==='pieces';
  $('#sc-a-row').hidden=!variable||!!fixed;
  $('#sc-run-row').hidden=!inverse||!!fixed;
  $('.sc-angle-actions').hidden=!inverse||!!fixed;
  $('#sc-use-limit').hidden=!inverse||!!fixed;
  $('#sc-use-12').hidden=!inverse||!continuous;
  $('#sc-use-12').disabled=max<12;
  $('#sc-width-row').hidden=!inverse;
  if(inverse){
    const input=$('#sc-width');
    if(input.valueAsNumber!==w){scRangeValue(input,w,scRangeTick(input));syncRangeVisual(input);}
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
  $('#corner-svg').dataset.pieces=String(screen?.shape.pieces??options.segs);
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
function scShowMethod(degree,pieces=scState.pieces??2) {
  scState.pieces=pieces;
  const angles=scAvailableAngles(scState.law);
  scState.degree=angles.length?degree:3;
  scPinnedId=null;scHeldProbe=null;
  if(scState.degree>3){
    scState.fitMode='arc';scState.optimize=true;
    const cap=scState.view==='capsule', compact=cap&&scState.capSize==='compact';
    const wanted=scRequest(scState.law,cap,compact);
    const selectedFit=findHighOrderFit(scState.law,wanted);
    if(selectedFit && !highOrderControls(selectedFit,degree,pieces)){
      scState.degree=7;scState.pieces=2;
      showToast('该组合不可用，已切换为两段七次');
    }
    if(scState.law!=='poly-g3' && angles.length && !angles.includes(wanted)){
      const max=cap?scLimits(scState.law,compact).max:45;
      const available=angles.filter(a=>a<=max);
      if(available.length)return scSetAngle(available.reduce((x,y)=>Math.abs(y-wanted)<Math.abs(x-wanted)?y:x));
    }
  }
  renderSmoothCorner();
}
scMountGrid();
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
