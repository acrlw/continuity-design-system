// node tests/corner-fit.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as template from '../src/smooth-corner.js';

// 离线样本自带一份几何代码，只加载其中与 DOM 无关的部分。
const html = readFileSync(new URL('../specimen.html', import.meta.url), 'utf8');
const start = html.indexOf('const EXP_QUOT');
const end = html.indexOf('let pageCornerMode', start);
const insetStart = html.indexOf('function innerExtent(', end);
const insetEnd = html.indexOf('function insetFrame(', insetStart);
const surfaceStart = html.indexOf('function controlSurfacePath(');
const surfaceEnd = html.indexOf('function smoothCoverageTile(', surfaceStart);
const previewStart = html.indexOf('const previewCornerPaths=');
const previewEnd = html.indexOf('function drawSmoothSurface(', previewStart);
assert.ok(start >= 0 && end > start, '未找到样本中的圆角几何代码');
assert.ok(insetStart > end && insetEnd > insetStart, '未找到样本中的内框几何代码');
assert.ok(surfaceStart>0 && surfaceEnd>surfaceStart && previewStart>0 && previewEnd>previewStart,
  '未找到样本中的控件预览代码');
const specimen = Function(`"use strict";\n${html.slice(start, end)}
  ${html.slice(insetStart, insetEnd)}
  ${html.slice(surfaceStart, surfaceEnd)}
  ${html.slice(previewStart, previewEnd)}
  return { getUnit4C1A4C, getUnitCapsuleData, getFittedCornerSamples,
    liveSurfacePath, previewCornerPaths, get previewPathChars(){return previewPathChars},
    buildExactOffsetRectPath, buildExactOffsetCapsulePath, getSmoothInsetLimit, scInsetGeometry,
    buildSmoothRectPath, buildSmoothCapsulePath, UNIT_CACHE };`)();

// 原版 27° 各段的 p1、p2、p3 坐标按单位半径取九位小数后计算摘要。
const original27 = {
  4: 'fd0ce6c3250d2fd34b4b8080c265721d8b987b61696f3a5804aa81993f856957',
  8: 'd75f33048ad338716ec34b352a3dd425befe9ca1838e182b6c80ba67f8b47305',
  16: 'd6ad9e97e3296b037cf746d30329738a1dba25b80d2863268c7314bc21eb6559'
};

// 直接由控制点求切线和曲率，避免读到拟合器标注的目标值。
function measure([a, b, c, d], t) {
  const u = 1 - t;
  const v = axis => 3 * (u*u*(b[axis]-a[axis]) + 2*u*t*(c[axis]-b[axis]) + t*t*(d[axis]-c[axis]));
  const acc = axis => 6 * (u*(a[axis]-2*b[axis]+c[axis]) + t*(b[axis]-2*c[axis]+d[axis]));
  const x = v('x'), y = v('y');
  return { th: Math.atan2(y, x), k: (x*acc('y') - y*acc('x')) / Math.hypot(x, y)**3 };
}

function checkJoin(a, b, label) {
  for (const field of ['x', 'y', 'th', 'k']) {
    const tolerance = field === 'k' ? 1e-6 : 1e-8;
    assert.ok(Math.abs(a[field] - b[field]) <= tolerance,
      `${label} 接点 ${field} 不连续，${a[field]} → ${b[field]}`);
  }
}

function checkRamp(curves, target, label) {
  let prev = { x: 0, y: 0, th: 0, k: 0 };
  for (const [i, c] of curves.entries()) {
    const id = `${label} C${i+1}`;
    const first = measure(c, 0);
    checkJoin(prev, { ...c[0], ...first }, id);
    let peak = first.k;
    for (let j = 1; j <= 256; j++) {
      const { k } = measure(c, j / 256);
      if (!(k >= peak - 1e-8)) assert.fail(`${id} t=${j/256} 曲率回落，${peak} → ${k}`);
      peak = Math.max(peak, k);
    }
    prev = { ...c[3], ...measure(c, 1) };
  }
  checkJoin(prev, target, label + ' 缓和段终点');
}

const angles = [...Array.from({ length: 85 }, (_, i) => i+4),
  0.5, 2, 4.5, 14.632, 26.9999, 27.0001, 28.5, 44.99, 45.5, 60.25, 87.99];
let count = 0;
for (const n of [4, 8, 16]) for (const angle of angles) {
  const args = ['exp-default', angle, n, 'arc'];
  const cap = template.getUnitCapsuleData(...args);
  const target = { x: cap.X1, y: cap.Y1, th: angle*Math.PI/180, k: 1 };
  for (const rect of angle >= 4 && angle <= 45 ? [true, false] : [false]) {
    const label = `${rect ? '矩形' : '胶囊'} ${angle}° ${n}C`;
    const method = rect ? 'getUnit4C1A4C' : 'getUnitCapsuleData';
    const a = template[method](...args), b = specimen[method](...args);
    assert.equal(a, template[method](...args), label + ' 模板未复用缓存');
    assert.equal(b, specimen[method](...args), label + ' 样本未复用缓存');
    assert.deepEqual(a, b, label + ' 模板与样本不一致');
    assert.equal(a.cubics.length, n, label);
    const curves = a.cubics.map(c => [c.p0, c.p1, c.p2, c.p3].map(p =>
      rect ? { x: (1-p.dx)/a.R, y: p.dy/a.R } : p));
    checkRamp(curves, target, label);
    if (angle === 27) {
      const xy = curves.flatMap(c => c.slice(1).flatMap(p => [p.x, p.y]));
      const rounded = JSON.stringify(xy.map(x => Math.round(x*1e9)));
      assert.equal(createHash('sha256').update(rounded).digest('hex'), original27[n], label);
    }
    count++;
  }
}

// 交替读取开关两种状态，排除控制点和弧长采样互相覆盖。
for (const engine of [template, specimen]) for (const alpha of [20, 27, 45]) {
  for (const n of [4, 8, 16]) {
    for (const key of ['getUnit4C1A4C', 'getUnitCapsuleData', 'getFittedCornerSamples']) {
      const samples = key === 'getFittedCornerSamples';
      const args = ['exp-default', alpha, ...(samples ? [80] : []), n, 'arc'];
      const read = (...flag) => engine[key](...args, ...flag);
      const before = read(false), after = read(true);
      const label = `${key} ${alpha}° ${n}C`;
      assert.equal(read(false), before, label + ' 关闭优化的缓存被覆盖');
      assert.equal(read(), after, label + ' 默认设置未命中优化缓存');
      const field = samples ? 'pts' : 'cubics';
      const compare = alpha === 27 ? assert.deepEqual : assert.notDeepEqual;
      compare(before[field], after[field], label);
    }
  }
}

// 修改前 14 个曲率选项的 SVG 路径，坐标精确到 10⁻⁶ px。
const legacy = createHash('sha256');
const laws = ['exp-default', 'exp-soft', 'exp-steep', 'bump', 'poly-g5', 'poly-g4', 'poly-g3',
  'poly-g2', 'cubic-g3', 'cubic-g3-k5', 'cubic-g2', 'squircle-4', 'circle', 'micro'];
for (const law of laws) for (const fitMode of ['arc', 'pure']) {
  for (const alpha of [20, 27, 45]) for (const segs of [4, 8, 16]) {
    const opts = { law, fitMode, alpha, segs };
    for (const key of ['buildSmoothRectPath', 'buildSmoothCapsulePath']) {
      const label = `${key} ${law} ${fitMode} ${alpha}° ${segs}C`;
      const path = (engine, optimize) => engine[key](316, 128, { ...opts, optimize });
      const before = path(template, false), after = path(template, true);
      legacy.update(before.replace(/[-+]?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi, s => String(Math.round(Number(s)*1e6))));
      assert.equal(path(specimen, false), before, label);
      assert.equal(path(specimen, true), after, label);
      // 比较原始路径字符串，防止小数截断或折线替代高段数曲线。
      for (const [optimize,expected] of [[false,before],[true,after]]) {
        const task = {key:label+' '+optimize, w:316, h:128, cap:key==='buildSmoothCapsulePath',
          t:0, d:law==='micro'?5:32, opts:{...opts,optimize}};
        assert.equal(specimen.liveSurfacePath(task), expected, label+' 拖动预览');
        assert.equal(specimen.liveSurfacePath(task), expected, label+' 缓存命中');
      }
      const kind = template.SMOOTH_LAWS[law].kind;
      const unchanged27 = law === 'exp-default' && fitMode === 'arc' && alpha === 27;
      const changes = (kind === 'ramp' && !unchanged27) || kind === 'whole' ||
        (fitMode === 'pure' && ['cubic_g2', 'cubic_g3'].includes(kind));
      assert.equal(before !== after, changes, label);
    }
  }
}
assert.ok(specimen.previewCornerPaths.size <= 1024 && specimen.previewPathChars <= 4*1024*1024);
assert.equal(specimen.previewPathChars, [...specimen.previewCornerPaths.values()].reduce((n,p)=>n+p.length,0));
assert.equal(legacy.digest('hex'), '545ff6bc3d8c33193558bfb9e1ce600487f4280664417fcd02f9b8288bd8ff0c',
  '关闭优化后，输出与原版路径不一致');
// 四角复用坐标后，仍须与模板逐字符一致，包括近零、分数尺寸、跨数量级和短边限幅。
for (const [w,h,d] of [[109.5,27.25,12.125],[27.25,109.5,16],[.04,.05,.01],[100001,53.75,26.875]]) {
  for (const alpha of [4,20,27,44,45]) for (const fitMode of ['arc','pure']) {
    const opts={d,alpha,fitMode,segs:16};
    assert.equal(specimen.buildSmoothRectPath(w,h,opts), template.buildSmoothRectPath(w,h,opts),
      `16C 四角坐标 ${w}×${h} ${alpha}° ${fitMode}`);
  }
}
console.log(`通过 ${count} 组指数缓和圆角测试，以及优化开关、缓存和 14 种曲率选项的 SVG 回归测试。`);

// node tests/corner-fit.mjs --dense
// 对每个角度检查整段曲线。令 v = B′/3、C = det(v,v′)、V = v·v，
// 则曲率导数与 2 C′ V − 3 C V′ 同号。用五次 Bernstein 系数的凸包
// 判断非负性，正负混合时二分，避免采样漏掉接点附近的极短回落。
function nonnegative(values, depth = 0) {
  if (values.every(v => v >= 0)) return true;
  if (!(values[0] >= 0 && values[5] >= 0) || depth === 20) return false;
  const work = values.slice(), left = [work[0]], right = [work[5]];
  for (let n = 5; n > 0; n--) {
    for (let i = 0; i < n; i++) work[i] = (work[i] + work[i+1])/2;
    left.push(work[0]);
    right.push(work[n-1]);
  }
  return nonnegative(left, depth+1) && nonnegative(right.reverse(), depth+1);
}

function rises({ p0, p1, p2, p3 }, flatEnd = false) {
  const edge = (a, b) => [b.x-a.x, b.y-a.y];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1];
  const det = (a, b) => a[0]*b[1] - a[1]*b[0];
  const a = edge(p0,p1), b = edge(p1,p2), c = edge(p2,p3);
  if (!(a[0] > 0 && b[0] > 0 && c[0] > 0)) return false;
  const C = [2*det(a,b), det(a,c), 2*det(b,c)];
  const V = [dot(a,a), dot(a,b), (dot(a,c)+2*dot(b,b))/3, dot(b,c), dot(c,c)];
  const q = Array(6).fill(0);
  for (let i=0; i<2; i++) for (let j=0; j<5; j++) {
    q[i+j] += 4*(C[i+1]-C[i])*V[j]*[1,4,6,4,1][j];
  }
  for (let i=0; i<3; i++) for (let j=0; j<4; j++) {
    q[i+j] -= 12*C[i]*(V[j+1]-V[j])*[1,2,1][i]*[1,3,3,1][j];
  }
  // 对称中点的理论斜率为零。只容许该端点出现双精度运算的舍入尾差。
  if (flatEnd === true && Math.abs(q[5]) < 18 * V[4]**3 * 1e-11) q[5]=0;
  return nonnegative(q.map((v,i) => v/[1,5,10,10,5,1][i]));
}

// 矩形控制点以起弯距离为单位，转换到与胶囊相同的局部坐标。
function rectSpans(unit) {
  const point = p => ({ x: 1-p.dx, y: p.dy });
  return unit.cubics.map(c => ({
    p0: point(c.p0), p1: point(c.p1), p2: point(c.p2), p3: point(c.p3)
  }));
}

function checkPieces(spans, label) {
  let end = { x: 0, y: 0, th: 0, k: 0 };
  for (const c of spans) {
    const points = [c.p0, c.p1, c.p2, c.p3];
    checkJoin(end, { ...c.p0, ...measure(points,0) }, label);
    end = { ...c.p3, ...measure(points,1) };
  }
  return end;
}

// 从控制点独立计算 dκ/ds，检查曲率梳在内部接点处是否折断。
function curvatureSlope(c, t) {
  const points=[c.p0,c.p1,c.p2,c.p3];
  const axis=k=>{
    const [a,b,d,e]=points.map(p=>p[k]), u=1-t;
    return [3*((b-a)*u*u+2*(d-b)*u*t+(e-d)*t*t),
      6*((a-2*b+d)*u+(b-2*d+e)*t),6*(e-3*d+3*b-a)];
  };
  const [x,xx,xxx]=axis('x'),[y,yy,yyy]=axis('y'),v=x*x+y*y;
  return ((x*yyy-y*xxx)*v-3*(x*yy-y*xx)*(x*xx+y*yy))/v**3;
}

for(const segs of [2,3]){
  const law='squircle-4', opts={law,segs,d:54,fitMode:'pure'};
  const label='超椭圆 '+segs+'C';
  const unit=template.getUnit4C1A4C(law,27,segs,'pure');
  const cs=template.getUnitCapsuleData(law,27,segs,'pure').cubics;
  assert.equal(cs.length,segs);
  checkJoin(checkPieces(cs,label),{x:1,y:1,th:Math.PI/2,k:0},label);
  for(let i=1;i<segs;i++){
    assert.ok(Math.abs(curvatureSlope(cs[i-1],1)-curvatureSlope(cs[i],0))<1e-8,label);
  }
  const args=[law,27,192,segs,'pure'];
  const samples=template.getFittedCornerSamples(...args);
  assert.deepEqual(specimen.getFittedCornerSamples(...args),samples);
  assert.ok(Math.abs(samples.pts[96].dx-(1-2**(-.25)))<1e-12,label);
  assert.ok(Math.abs(samples.pts[96].k-unit.maxKPerD)<1e-10,label);
  let error=0,prev=0;
  for(const [i,c] of cs.entries()){
    const points=[c.p0,c.p1,c.p2,c.p3];
    for(let j=0;j<=4096;j++){
      const t=j/4096, u=1-t;
      const p=k=>u**3*c.p0[k]+3*u*u*t*c.p1[k]+3*u*t*t*c.p2[k]+t**3*c.p3[k];
      const x=p('x'), y=1-p('y'), k=measure(points,t).k;
      const radial=Math.abs((x**4+y**4)**(-.25)-1)*Math.hypot(x,y);
      error=Math.max(error,radial);
      assert.ok(i+t<=segs/2 ? k>=prev-1e-10 : k<=prev+1e-10,label+' 曲率应为单峰');
      prev=k;
    }
  }
  assert.ok(error < (segs === 2 ? 0.0028 : 0.00016),label+' 径向误差过大');
  for(const build of ['buildSmoothRectPath','buildSmoothCapsulePath']){
    const d=template[build](316,198,opts);
    assert.equal(d,specimen[build](316,198,opts));
    assert.equal(d,template[build](316,198,{...opts,alpha:45,optimize:false}));
    assert.equal(d.match(/C /g)?.length,4*segs,label);
    assert.doesNotMatch(d,/A |NaN|Infinity/);
    // 右上象限的实际 SVG 必须与整段控制点相同，尤其检查中段没有被平分。
    const r=build==='buildSmoothRectPath'?54:99;
    const actual=d.split(' C ').slice(1,segs+1).flatMap(s=>s.split(' ').slice(0,3).flatMap(p=>p.split(',').map(Number)));
    const expected=cs.flatMap(c=>[c.p1,c.p2,c.p3].flatMap(p=>[316-r+p.x*r,p.y*r]));
    assert.ok(expected.every((v,i)=>Math.abs(v-actual[i])<1e-8),label);
  }
  for(const [name,params] of [
    ['buildExactOffsetRectPath',[316,198,16,54,law,27,segs,'pure']],
    ['buildExactOffsetCapsulePath',[248,112,16,144,opts]]
  ]){
    const inner=template[name](...params);
    assert.ok(inner.includes('C ') && !/NaN|Infinity/.test(inner));
    assert.equal(inner,specimen[name](...params));
  }
  console.log(label+' 通过，d = 54 px 时最大采样径向偏差 '+(54*error).toFixed(5)+' px。');
}

// 等轴 n=2 应给出半径 d 的真圆弧，不受接入角或上次所选段数影响。
{
  const law='squircle-4';
  for(const n of [2,2.001,2.0049])for(const segs of [2,3,4,8,16]) {
    const args=[law,38,segs,'pure',true,n];
    const opts={law,alpha:38,segs,n,d:54,fitMode:'pure'};
    const u=template.getUnit4C1A4C(...args);
    assert.equal(u.R,1);
    assert.equal(u.maxKPerD,1);
    assert.equal(u.cubics.length,0);
    assert.equal(template.getLawKFactor(law,38,n),1);
    const samples=template.getFittedCornerSamples(law,38,192,segs,'pure',true,n);
    assert.ok(samples.pts.every(p=>p.k===1&&Math.abs(Math.hypot(1-p.dx,1-p.dy)-1)<1e-12));
    assert.equal(samples.length,Math.PI/2);
    for(const [method,params,r,count] of [
      ['buildSmoothRectPath',[316,198,opts],54,4],
      ['buildExactOffsetRectPath',[316,198,16,54,...args],38,4],
      ['buildSmoothCapsulePath',[80,64,opts],32,2],
      ['buildSmoothCapsulePath',[64,80,opts],32,2],
      ['buildExactOffsetCapsulePath',[48,32,16,64,opts],16,2]
    ]){
      const path=template[method](...params);
      assert.equal(path,specimen[method](...params));
      assert.doesNotMatch(path,/C |NaN|Infinity/);
      assert.equal(path.split('A '+r+','+r+' ').length-1,count);
    }
  }
}

// 按同一径向距离定义比较各档。直接读取控制点，逐段测量对称前半角。
function halfRadialError(n,half,steps) {
  let peak=0;
  for (const {p0:a,p1:b,p2:c,p3:d} of half) for(let j=1;j<=steps;j++){
    const t=j/steps,u=1-t;
    const x=u**3*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t**3*d.x;
    const y=1-(u**3*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t**3*d.y);
    peak=Math.max(peak,Math.hypot(x,y)*Math.abs((x**n+y**n)**(-1/n)-1));
  }
  return peak;
}

// 按实际指数扫描所有刻度。加密模式还覆盖复用代码在两个刻度之间的输入。
{
  const law='squircle-4', step=process.argv.includes('--dense')?1:50;
  const peakHigh={8:0,16:0,32:0};
  let checked=0,peak4=0,ratio=0;
  for(let k=step===1?2005:2050;k<=8000;k+=step){
    const n=k/1000;
    let reference,previous;
    for(const segs of [2,3,4,8,16,32]){
      const mode=segs===32?'arc':'pure', count=segs===32?16:segs;
      const label='超椭圆 n='+n+' '+segs+'C', args=[law,27,count,mode,true,n];
      const unit=template.getUnit4C1A4C(...args), half=rectSpans(unit);
      const mid=checkPieces(half,label), X=2**(-1/n);
      checkJoin(mid,{x:X,y:1-X,th:Math.PI/4,k:unit.maxKPerD},label);
      assert.ok(half.every((c,i)=>rises(c,i===half.length-1)),label+' 曲率回落');
      for(let i=1;i<half.length;i++){
        const delta=curvatureSlope(half[i-1],1)-curvatureSlope(half[i],0);
        assert.ok(Math.abs(delta)<1e-7,label+' 内接点曲率变化率跳变 '+delta);
      }
      assert.ok(Math.abs(curvatureSlope(half.at(-1),1))<1e-7,label+' 45° 处曲率变化率');
      checked++;
      if(segs===3 || segs===4) {
        const error=halfRadialError(n,half,k%50?256:4096);
        if(segs===3) reference=error;
        else {
          assert.equal(half.length,2,label);
          previous=error;
          assert.ok(1024*error<.083,label+' 大尺寸径向偏差过大');
          peak4=Math.max(peak4,1024*error);
          // 更低的指数下 3C 请求本身已经改用 4C，不能拿它当基准。
          if(n>=2.05) {
            assert.ok(error<.70*reference,label+' 与 3C 偏差比为 '+error/reference);
            ratio=Math.max(ratio,error/reference);
          }
        }
      }
      if(segs>=8){
        assert.equal(half.length,segs/2,label);
        const error=halfRadialError(n,half,k%50?64:512);
        assert.ok(error<previous,label+' 增加段数后径向偏差未降低');
        previous=error;
        if(k%50===0)peakHigh[segs]=Math.max(peakHigh[segs],1024*error);
      }
      if(k%50 && k>=2050)continue;
      assert.deepEqual(unit,specimen.getUnit4C1A4C(...args),label);
      const opts={law,n,segs:count,fitMode:mode,d:54};
      const cap=template.getUnitCapsuleData(...args);
      assert.deepEqual(cap,specimen.getUnitCapsuleData(...args),label);
      checkJoin(checkPieces(cap.cubics,label),{x:1,y:1,th:Math.PI/2,k:0},label);
      for(const [method,size] of [['buildSmoothRectPath',segs],['buildSmoothCapsulePath',count]]){
        const d=template[method](316,198,opts);
        assert.equal(d,specimen[method](316,198,opts),label);
        assert.equal(d.match(/C /g)?.length,4*(n<2.05?Math.max(4,size):size===2&&n<2.206?3:size),label);
        assert.doesNotMatch(d,/NaN|Infinity|A /);
        assert.notEqual(d,template[method](316,198,{...opts,n:n===4?5:4}),label);
      }
      if(segs===4) {
        // 胶囊按象限计 4C。矩形分半 4C 仍然应给出整角 8C。
        assert.equal(cap.cubics.length,4);
        assert.deepEqual(cap,template.getUnitCapsuleData(law,27,4,'arc',true,n));
        assert.equal(template.getUnit4C1A4C(law,27,4,'arc',true,n).cubics.length,4);
        for(let i=0;i<2;i++) for(const key of ['p0','p1','p2','p3']) {
          const a=cap.cubics[i][key],b=half[i][key];
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-12,label+' 胶囊与矩形的控制点不一致');
        }
      }
      if(segs>4){
        assert.equal(unit,template.getUnit4C1A4C(...args),label+' 单位轮廓缓存');
        if(segs<=16){
          const split=template.getUnit4C1A4C(law,27,segs/2,'arc',true,n);
          assert.deepEqual(split.cubics,unit.cubics,label+' 分半与整角拟合不一致');
          assert.equal(cap.cubics.length,segs,label);
          for(const [i,c] of half.entries())for(const key of ['p0','p1','p2','p3']){
            const p=cap.cubics[i][key];
            assert.ok(Math.hypot(p.x-c[key].x,p.y-c[key].y)<1e-12,label+' 胶囊接点或控制柄不一致');
          }
        }
        continue;
      }
      const samples=template.getFittedCornerSamples(law,27,192,count,mode,true,n);
      assert.ok(Math.abs(samples.pts[96].k-mid.k)<1e-10,label);
      const offset=[316,198,5,54,law,27,count,mode,true,n];
      const inner=template.buildExactOffsetRectPath(...offset);
      assert.equal(inner,specimen.buildExactOffsetRectPath(...offset));
      assert.doesNotMatch(inner,/Infinity|NaN/);
    }
  }
  console.log('通过 '+checked+' 组超椭圆指数与段数组合的曲率及接续检查。');
  console.log('d = 1024 px 时 4C 最大采样偏差 '+peak4.toFixed(5)+' px，与 3C 的最高偏差比 '+(ratio*100).toFixed(2)+'%。');
  for(const [segs,limit] of [[8,.00141],[16,.000039],[32,.000005]]){
    assert.ok(peakHigh[segs]<limit,segs+'C 最大偏差过大 '+peakHigh[segs]);
    console.log('d = 1024 px 时 '+segs+'C 滑杆刻度最大采样偏差 '+peakHigh[segs].toPrecision(5)+' px。');
  }
}

// 从序列化的 SVG 重建右上角。沿外框法线二分求与内框的交点，
// 区分两种偏差，外框相对解析目标的径向偏差和内框相对外框的间距偏差。
function checkGap(d,t,n,segs,steps=96){
  const opts={law:'squircle-4',d,n,segs,fitMode:'pure'};
  const w=4*d,h=3*d;
  const outer=template.buildSmoothRectPath(w,h,opts);
  const inner=template.buildExactOffsetRectPath(w,h,t,d,opts.law,27,segs,'pure',true,n);
  function firstCorner(path,offset){
    const [start,...rest]=path.split(' L ')[0].slice(2).split(' C ');
    const xy=s=>s.split(',').map(x=>Number(x)+offset);
    let last=xy(start);
    return rest.map(segment=>{
      const [b,c,end]=segment.split(' ').map(xy),a=last;
      last=end;
      return t=>{
        const u=1-t, p=i=>a[i]*u**3+3*b[i]*u*u*t+3*c[i]*u*t*t+end[i]*t**3;
        const v=i=>(b[i]-a[i])*u*u+2*(c[i]-b[i])*t*u+(end[i]-c[i])*t*t;
        return [p(0),p(1),v(0),v(1)];
      };
    });
  }
  const inCs=firstCorner(inner,t);
  let max=0,err=0;
  for(const c of firstCorner(outer,0))for(let j=0;j<=steps;j++){
    const [x,y,dx,dy]=c(j/steps);
    const alongTangent=([a,b])=>(a-x)*dx+(b-y)*dy;
    const piece=inCs.find(f=>alongTangent(f(1))>=0)||inCs.at(-1);
    let lo=0,hi=1;
    for(let z=0;z<40;z++){
      const mid=(lo+hi)/2;
      if(alongTangent(piece(mid))<0)lo=mid;else hi=mid;
    }
    const [a,b]=piece((lo+hi)/2);
    max=Math.max(max,Math.abs(Math.hypot(a-x,b-y)-t));
    const X=(x-w+d)/d,Y=1-y/d;
    err=Math.max(err, d*Math.abs((X**n+Y**n)**(-1/n)-1)*Math.hypot(X,Y));
  }
  return {gapError:max,radialError:err};
}
for (const n of [2.05,2.1,2.25,4,6,8]) for (const segs of [2,3,4,8,16]) {
  const options={d:1024,law:'squircle-4',segs,n,fitMode:'pure'};
  const limit=template.getSmoothInsetLimit(4096,3072,options);
  assert.ok(limit>120);
  assert.equal(limit,specimen.getSmoothInsetLimit(4096,3072,options));
  assert.ok(Math.abs(limit-template.getSmoothInsetLimit(4096,2048,{...options,capsule:true}))<1e-8);
  const {gapError,radialError}=checkGap(1024,120,n,segs);
  assert.ok(gapError<.002,'大尺寸法向间距误差 '+gapError);
  if(n===8)assert.ok(radialError<({2:7.09,3:.211,4:.083,8:.00137,16:.000036})[segs]);
  if(n===2.05 && segs>=8)assert.ok(radialError<(segs===8?.000092:.0000045));
}
assert.ok(checkGap(83,18,6,2).gapError<.002);
// 首段极短时，固定小数位会放大接点的曲率差。直接从导出路径读取首两段。
for(const segs of [8,16])for(const method of ['buildSmoothRectPath','buildSmoothCapsulePath']){
  const opts={law:'squircle-4',n:2.05,segs,fitMode:'pure',d:54};
  const path=template[method](216,108,opts);
  assert.equal(path,specimen[method](216,108,opts));
  const [a,b]=path.split(' C ').slice(1,3).map(piece=>piece.split(' ').slice(0,3).map(pair=>{
    const [x,y]=pair.split(',').map(Number);
    return {x,y};
  }));
  const left=measure([{x:162,y:0},...a],1),right=measure([a[2],...b],0);
  assert.ok(Math.abs(left.k-right.k)<1e-9,method+' 首接点曲率跳变');
}
const insetLimit=template.getSmoothInsetLimit(316,198,{law:'squircle-4',segs:3,n:8,d:54,fitMode:'pure'});
assert.ok(Math.abs(insetLimit-9.85866)<.00001);
console.log('通过大尺寸超椭圆的径向偏差及法向间距检查。');

const rampLaws = laws.filter(law => template.SMOOTH_LAWS[law].kind === 'ramp');
let checks = 0;
for (const law of laws) {
  if (['circle','micro'].includes(law)) continue;
  const kind = template.SMOOTH_LAWS[law].kind;
  const whole = ['whole','squircle'].includes(kind);
  for (const mode of ['arc','pure']) for (const n of [4,8,16]) for (const cap of [true,false]) {
    const limit = cap ? (kind === 'cubic_g3' ? 60 : 88) : 45;
    const angles = whole ? [27] : cap ? [.5, 4, 10.905, 14.632, 27, 45, 55, limit] : [4,20,27,40,44.5,45];
    for (const angle of angles) {
      const label = [law, cap ? '胶囊' : '矩形', mode, n, angle].join(' ');
      const unit = (cap ? template.getUnitCapsuleData : template.getUnit4C1A4C)(law,angle,n,mode);
      const cs = cap ? unit.cubics : rectSpans(unit);
      const last = checkPieces(cs, label);
      const target = whole || mode === 'pure' ? (cap ? 90 : 45) : angle;
      assert.ok(Math.abs(last.th - target*Math.PI/180) < 1e-8, label);
      if (mode === 'pure') assert.equal(cs.length, cap ? n : n/2, label);
      if (whole) {
        const half = cap ? cs.length/2 : cs.length;
        assert.ok(cs.slice(0,half).every(rises), label);
        if (cap) assert.ok(Math.abs(last.k) < 1e-6, label);
      } else if (kind === 'ramp') {
        // 全贝塞尔中的真圆弧近似允许小幅波动，单独限制它偏离 1/R 的程度。
        const count = mode === 'arc' || (!cap && angle === 45) || cs.length === 2
          ? cs.length : cs.length === 4 ? 3 : cs.length/2;
        assert.ok(cs.slice(0,count).every(rises), label);
        const ref = cap ? 1 : 1/template.getUnit4C1A4C(law,angle,n,'arc').R;
        for (const c of cs.slice(count)) for (let j=0; j<=32; j++) {
          const {k} = measure([c.p0,c.p1,c.p2,c.p3], j/32);
          assert.ok(Math.abs(k/ref-1) < .018, label);
        }
      } else if (mode === 'arc') {
        // 固定圆心是解析对照，保留它的峰值。两种内移构造不应出现额外峰。
        const c = cs[0], points = [c.p0,c.p1,c.p2,c.p3];
        const peak = Math.max(...Array.from({length:129},(_,i) => measure(points,i/128).k));
        assert.equal(peak > last.k + 1e-7, law === 'cubic-g2', label);
      }
      checks++;
    }
  }
}
console.log(`通过 ${checks} 组缓和段、单峰、单段构造和圆弧近似检查。`);

// 45° 的这两种构造最小曲率半径为 d/2。分段导致的末位误差不能让滑杆越过临界点。
const box = { w:316, h:198, cap:false };
for (const law of ['cubic-g3','cubic-g3-k5']) for (const segs of [4,8,16]) {
  for (const d of [54,55]) {
    const args = [law,45,segs,'pure'];
    const options = { law, alpha:45, segs, fitMode:'pure', d };
    const minR = d/specimen.getUnit4C1A4C(...args).maxKPerD;
    const {max,t,safe,innerD} = specimen.scInsetGeometry({...box,options},'offset',minR,30);
    assert.equal(max, d===54 ? 26 : 27, `${law} ${segs}C 等距内缩上限`);
    assert.ok(safe && t===max && innerD===d-t);
    const path = specimen.buildExactOffsetRectPath(box.w,box.h,t,d,...args);
    assert.ok(path.startsWith(`M ${box.w-2*t-innerD},0 C `), '等距内框退回了同形缩角');
    assert.equal(path, template.buildExactOffsetRectPath(box.w,box.h,t,d,...args));
  }
}
const full = {...box, options:{d:90,law:'exp-default',alpha:27}};
const same = specimen.scInsetGeometry(full,'same',60,30);
assert.equal(same.t,30);
assert.equal(same.innerD,69, '单角与矩形应按内框短边限制起弯距离');
assert.equal(specimen.scInsetGeometry(full,'same',60,6).innerD,90);
assert.equal(specimen.scInsetGeometry({...full,cap:true},'same',27+1e-12,30).max,26);
console.log('通过等距内缩临界值、单角与矩形内框尺寸检查。');

if (process.argv.includes('--dense')) {
  let tested = 0;
  for (const law of rampLaws) for (let step = 50; step <= 8800; step++) {
    const angle = step / 100;
    // 3C 是纯三次胶囊 4C 象限的缓和段。其余档在两种拟合方式中复用。
    for (const n of [3,4,8,16]) {
      const {cubics} = template.getUnitCapsuleData(law, angle, n, 'arc');
      assert.ok(cubics.every(rises), `${law} ${angle}° ${n}C 有曲率回落`);
      tested++;
    }
    if (angle >= 4 && angle <= 45) {
      const spans = rectSpans(template.getUnit4C1A4C(law, angle, 4, 'pure'));
      assert.ok(spans.every(rises), `${law} ${angle}° 纯 4C 有曲率回落`);
      tested++;
    }
  }
  console.log(`通过 ${tested} 组接入角与段数组合的曲率导数检查。`);
}

for (let i=0; i<600; i++) specimen.getUnitCapsuleData('poly-g5', i/10+1, 4, 'arc');
assert.equal(specimen.UNIT_CACHE.size, 512, '连续调角度时缓存应保持有界');
