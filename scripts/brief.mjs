// Local, read-only. No network, dependencies or project modifications.
import {readFileSync} from 'node:fs';
import {SMOOTH_LAWS} from '../src/geometry/laws.js';
import {checkCornerFit} from '../src/geometry/inputs.js';
const resource=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const spec=resource('spec.json');
const usage='node scripts/brief.mjs <'+Object.keys(spec.media).join('|')+'> [--theme id | --settings file.json]';
const own=(o,k)=>o!=null&&Object.hasOwn(o,k);
function decode(obj,path=''){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))return obj;
  if(own(obj,'$value')){
    const v=obj.$value;
    if(obj.$type==='color'&&v?.colorSpace==='srgb'){
      if (!Array.isArray(v.components) || v.components.length!==3 ||
          [...v.components, v.alpha===undefined ? 1 : v.alpha].some(x=>!Number.isFinite(x)||x<0||x>1))
        throw Error(path+' 的 sRGB 分量和透明度需要 0 到 1 之间的数值。');
      const [r,g,b]=v.components.map(x=>Math.round(x*255));
      if(v.alpha<1)return 'rgba('+[r,g,b,v.alpha].join(', ')+')';
      return '#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('');
    }
    if(['duration','dimension'].includes(obj.$type)&&v?.unit){
      const units=obj.$type==='duration'?['ms','s']:['px','rem'];
      if(!Number.isFinite(v.value)||!units.includes(v.unit))throw Error(path+' 需要有效的数值和单位 '+units.join(' 或 ')+'。');
      return v.value+v.unit;
    }
    return v;
  }
  // Older snapshots used a different extension namespace.
  const extensions=obj.$extensions??{};
  const custom=extensions['design.continuity']??Object.values(extensions).find(e=>
    e?.meta?.theme || ['pixelCoverage','optimize','smoothCapsule'].some(key=>own(e,key)))??{};
  return {...custom,...Object.fromEntries(Object.entries(obj).filter(([k])=>!k.startsWith('$')).map(([k,v])=>[k,decode(v,path?path+'.'+k:k)]))};
}
// Both exports use the same groups after decoding. Compare against the captured
// defaults to catch truncated snapshots while allowing extra settings.
function validate(value,model=spec.defaults,path=''){
  const fail=()=>{throw Error('设置快照缺少有效的 '+(path||'根对象')+'。请从第 15 节重新导出完整设置 JSON 或 DTCG。')};
  if(Array.isArray(model)){
    if(!Array.isArray(value)||!value.length||value.some(v=>typeof v!==typeof model[0]))fail();
  }else if(model && typeof model==='object'){
    if(!value||typeof value!=='object'||Array.isArray(value))fail();
    for(const [key,child] of Object.entries(model))validate(value[key],child,path?path+'.'+key:key);
  }else if(typeof value!==typeof model||typeof value==='string'&&!value.trim()||typeof value==='number'&&!Number.isFinite(value))fail();
}
function validateCurve({cornerLaw:law,params,fitSegments,fitMode,entryAngleDeg,capsuleAngleDeg,displayDegree,displayPiecesPerRamp}){
  if (!own(SMOOTH_LAWS,law))
    throw Error('shape.cornerLaw 找不到曲线 '+law+'，请检查名称或使用包含该自定义曲线的版本。');
  checkCornerFit(fitSegments,fitMode,'shape.');
  const kind=SMOOTH_LAWS[law].kind;
  if (!['whole','squircle','micro'].includes(kind) && !(entryAngleDeg>=4 && entryAngleDeg<=45))
    throw Error('shape.entryAngleDeg 需要 4° 到 45° 之间的矩形接入角。');
  if (['ramp','cubic_g2','cubic_g3'].includes(kind)){
    const max=kind==='cubic_g3'?60:88;
    if (!(capsuleAngleDeg>=.5 && capsuleAngleDeg<=max))
      throw Error('shape.capsuleAngleDeg 需要 0.5° 到 '+max+'° 之间的端帽接入角。');
  }
  if (displayDegree===3 && displayPiecesPerRamp!==fitSegments)
    throw Error('三次方案的 shape.displayPiecesPerRamp 需要与 shape.fitSegments 一致。');
  if(!own(spec.customCurves,law)){
    if(params!==undefined)throw Error('当前规范没有与快照匹配的自定义曲线，请使用同一版本的设计系统。');
    return;
  }
  const {parameters}=spec.customCurves[law];
  if(!params||typeof params!=='object'||Array.isArray(params)||Object.keys(params).length!==Object.keys(parameters).length)
    throw Error('快照的 shape.params 与当前曲线定义不匹配。请重新导出完整设置。');
  for(const [name,{min,max,step}] of Object.entries(parameters)){
    const value=params[name];
    const nearest=min+Math.round((value-min)/step)*step;
    // The geometry engine rounds slider values to 14 significant digits.
    const tolerance=Math.max(step*1e-8,Math.abs(value)*5e-14);
    if(!Number.isFinite(value)||value<min||value>max||Math.abs(value-nearest)>tolerance)
      throw Error('快照的 shape.params.'+name+' 与曲线的范围或步长不匹配。请重新导出完整设置。');
  }
}
function run([key,flag,file,...rest]){
  if(key==='--help'){console.log(usage+'\n'+Object.entries(spec.themes).map(([id,t])=>id+'  '+t.name).join('\n'));return}
  if(!own(spec.media,key)||rest.length||flag&&(!file||!['--theme','--settings'].includes(flag)))throw Error(usage);
  const current=flag==='--settings'?decode(JSON.parse(readFileSync(file,'utf8'))):null;
  if(flag==='--settings'){
    if (own(current,'smoothCorner') && !own(current,'shape'))
      throw Error('这是基础令牌库。--settings 读取样本第 15 节导出的当前设置 JSON 或 DTCG。');
    if(current?.meta && typeof current.meta==='object'){
      const {meta}=current;
      if (!own(meta,'kind') && !own(meta,'snapshotVersion')){
        meta.kind='continuity-settings';
        meta.snapshotVersion=1;
      }
      if (meta.kind!=='continuity-settings'||meta.snapshotVersion!==1)
        throw Error('不支持的 meta.kind 或 meta.snapshotVersion。请使用匹配的 Continuity 版本导出设置。');
    }
    // Snapshots exported before high-order rendering described cubic SVG only.
    // Preserve their original display when replaying them with the new defaults.
    if(current?.shape && typeof current.shape==='object' &&
       !own(current.shape,'displayDegree') && !own(current.shape,'displayTopology')){
      current.shape.displayDegree=3;
      current.shape.displayTopology=current.shape.topology;
    }
    if(current?.shape && typeof current.shape==='object' && !own(current.shape,'displayPiecesPerRamp'))
      current.shape.displayPiecesPerRamp=current.shape.displayDegree===3?current.shape.fitSegments:2;
    validate(current);
    if(![3,4,5,6,7].includes(current.shape.displayDegree))throw Error('shape.displayDegree 需要三至七次的整数。');
    if(current.shape.displayDegree>3&&![1,2,3].includes(current.shape.displayPiecesPerRamp))
      throw Error('高阶曲线的 shape.displayPiecesPerRamp 需要一至三段的整数。');
    validateCurve(current.shape);
    const {cornerLaw,exponent:n}=current.shape;
    if(cornerLaw==='squircle-4'&&(!Number.isFinite(n)||n<2||n>8))
      throw Error('超椭圆快照的 shape.exponent 需要 2 至 8 之间的数字。请重新导出完整设置。');
  }
  const theme=flag==='--theme'?file:current?.meta.theme??spec.defaults.meta.theme;
  if(!own(spec.themes,theme)&&!current)throw Error('未知主题。可选 '+Object.keys(spec.themes).join(', '));
  const {defaults:d,scale,spacing,accessibility}=spec, route=spec.media[key];
  const chosen=current??{...d,color:spec.themes[theme].color,meta:{...d.meta,theme,themeName:spec.themes[theme].name}};
  const {cornerLaw:law,entryAngleDeg:alpha,capsuleAngleDeg,fitMode,fitSegments:segs,optimize,exponent,params}=chosen.shape;
  const rect={law,alpha,fitMode,segs,degree:chosen.shape.displayDegree,optimize,n:exponent,params};
  if(rect.degree>3)rect.pieces=chosen.shape.displayPiecesPerRamp;
  const capsule=chosen.shape.smoothCapsule?{...rect,alpha:capsuleAngleDeg}:{law:'circle'};
  console.log(JSON.stringify({id:spec.id,version:spec.version,medium:key,...route,
    rules:route.rules.map(r=>'rules/'+r+'.md'),settings:chosen,scale,spacing,accessibility,
    ...(key==='ui'||key==='ux'?{toolbar:spec.toolbar,review:resource('rules/interface-checks.json')}:{}),
    ...(key==='print'?{print:spec.print}:{}),geometry:{rect,capsule,note:'d 需根据实际尺寸确定。cardExtent、controlExtent 分别对应 240 × 140、78 × 32 px 的参考组件。'}
  },null,2));
}
try{run(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
