// Generate editable HTML and print exactly that source with installed Chrome.
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {buildSmoothRectPath,buildExactOffsetRectPath,getFittedCornerSamples} from '../src/smooth-corner.js';
import {inspectJoin} from './lib/join-study.mjs';
const equalArc = inspectJoin({optimize:false});
const adjusted = inspectJoin();
const {chromium}=createRequire(import.meta.url)('playwright');
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const S=JSON.parse(read('spec.json','utf8')),D=S.defaults;
const pages=[],idx=n=>String(n).padStart(2,'0');
const blue=D.color.semantic.accent,ink=D.color.ink.primary;
const css=`
@page{size:A4;margin:0}
*{box-sizing:border-box}html{background:#dfe5eb;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:10pt/15pt "Fira Sans",Arial,MiSans,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;color:${ink};--blue:${blue};--grey:#5a5d66;--line:#c5ccd5;--dot:#0072b2;--sq:#d55e00;--pale:#edf4fd;font-variant-numeric:tabular-nums}
.sheet{width:210mm;height:297mm;margin:10mm auto;background:#fff;position:relative;break-after:page;padding:22mm 20mm 26mm}
.sheet:last-child{break-after:auto}
@media print{html{background:white}.sheet{margin:0}}
.head,.foot{color:var(--grey);position:absolute;left:20mm;right:20mm;display:flex;align-items:center;justify-content:space-between;font-size:8.7pt;line-height:1.14}
.head{top:11mm;border-bottom:.55pt solid var(--line);padding-bottom:3mm}
.foot{bottom:11.7mm;border-top:.55pt solid var(--line);padding-top:3.4mm}
.foot b,.head b{color:#1d1d1f;font-weight:600}
.head i{display:inline-block;vertical-align:middle;width:2.8mm;height:2.8mm;border-radius:100% 0 0 0;background:var(--blue);margin-right:2.2mm}
.main{height:249mm;display:flex;flex-direction:column}
.main>*{flex-shrink:0}a{color:inherit;text-decoration:none} h1,h2,h3,p,figure,ul,ol,pre,table{margin:0}
h1{font-size:26pt;line-height:1.2;letter-spacing:-.032em;margin:3mm 0 3.2mm;font-weight:600}
h2{font-size:14pt;line-height:1.36;letter-spacing:-.015em;margin-bottom:2.6mm}
h3{font-size:10.8pt;margin-bottom:1.8mm} b,strong,h2,h3{font-weight:600}
.lead{font-size:11.3pt;line-height:17pt;color:#414850;max-width:160mm;text-wrap:pretty}
.label{font-size:9.2pt;color:var(--blue);letter-spacing:.065em;font-weight:600}
.blue{color:var(--blue)}.muted,figcaption{color:var(--grey)}
small,figcaption,.sm{font-size:8.8pt;line-height:13.5pt}
code,pre,.mono{font:8.7pt/1.56 "IBM Plex Mono",Menlo,"PingFang SC",monospace;overflow-wrap:anywhere;letter-spacing:-.015em}
pre{white-space:pre-wrap;background:#f3f5f8;padding:4.6mm 5mm;border-left:2pt solid var(--blue)}
.intro{padding-top:3.3mm;margin-bottom:7mm}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.margin{display:grid;grid-template-columns:118mm 44mm;gap:8mm}
aside{font-size:9pt;line-height:14pt;color:var(--grey);border-top:1.25pt solid var(--blue);padding-top:3mm}
aside h3{color:var(--blue);font-size:10pt}
p+p{margin-top:2.4mm}
.row{display:flex;justify-content:space-between;align-items:center;gap:4mm}
.lined{border-top:.75pt solid var(--line);padding-top:4mm}
.block{margin-top:7mm}.gap{margin-top:4mm}.tail{margin-top:auto;padding-top:5mm}
table{width:100%;border-collapse:collapse;font-size:9.6pt;line-height:14pt;border-top:1.2pt solid;border-bottom:1.2pt solid}
td,th{padding:2.6mm 2.4mm 2.6mm 0;text-align:left;vertical-align:top;text-wrap:pretty}
td:first-child,th:first-child{white-space:nowrap;padding-right:5mm}
th{border-bottom:.6pt solid;font-weight:600}
td{border-bottom:.45pt solid #d7dce2}tr:last-child td{border-bottom:none}
td:last-child,th:last-child{padding-right:0}
figcaption{margin-top:2.3mm}svg{display:block;width:100%;height:auto}svg text{font-family:"Fira Sans",Arial,MiSans,"PingFang SC","Noto Sans CJK SC",sans-serif}
img{width:100%;height:auto;display:block}
.prompt{background:var(--pale);padding:4.5mm 5mm;font-size:10pt;line-height:15.5pt}
.prompt b{color:#0055ad;margin-right:3mm}
.src{color:var(--grey);font:8.2pt/13pt "IBM Plex Mono",Menlo,"PingFang SC",monospace}
.em{font-weight:600;font-size:21pt;letter-spacing:-.03em;line-height:1.18}
.stat{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}
.stat>div{border-top:.8pt solid #1d1d1f;padding-top:3mm}.stat small{display:block;color:var(--grey);margin-bottom:2.4mm}
.nav{display:grid;grid-template-columns:10mm 42mm 1fr auto;gap:3mm;align-items:center;border-bottom:.5pt solid var(--line);padding:1.5mm 0}
.nav strong{font-size:11pt}.nav span{color:var(--grey);font-size:9.2pt}
.nav .num{color:var(--blue);font-size:11pt;font-weight:600}
.steps{display:grid;grid-template-columns:13mm auto;gap:4mm 3mm}
.steps>strong{color:var(--blue);font-size:17pt;line-height:1.2}
.paper{border:.55pt solid #b5bfcb;background:white}
.legend{display:flex;gap:6mm;align-items:center}
.dot,.square{display:inline-block;background:#0072b2;width:2.7mm;height:2.7mm;border-radius:50%;margin-right:2mm}
.square{background:#d55e00;border-radius:0}
`;
const page=(group,title,lead,body,src='')=>{

 pages.push({group,title,src,body:(title?`<div class="intro"><div class="label">${group}</div><h1>${title}</h1><p class="lead">${lead}</p></div>`:'')+body});
};
const table=(headers,rows)=>`<table><thead><tr>${headers.map(v=>'<th>'+v+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
const stats=arr=>`<div class="stat">${arr.map(([a,b])=>`<div><small>${a}</small><div class="em">${b}</div></div>`).join('')}</div>`;
const cols=(a,b,cls='cols')=>`<div class="${cls}"><div>${a}</div><div>${b}</div></div>`;
const notes=(a,b)=>cols(a,'<aside>'+b+'</aside>','margin');
const para=(a,b)=>`<h2>${a}</h2><p>${b}</p>`;
const tail=s=>`<div class="tail">${s}</div>`;
const cue=s=>tail(`<div class="prompt"><b>任务示例</b>${s}</div>`);
const steps=list=>`<div class="steps">${list.map(([a,b],i)=>`<strong>${idx(i+1)}</strong><div><h3>${a}</h3><p>${b}</p></div>`).join('')}</div>`;
const street='<img src="../examples/street.svg" alt="街道剖面，树荫处标圆点，无遮挡处标方点。">';
const nav=list=>list.map(([n,t,d])=>`<a class="nav" href="#p${n}"><span class="num">${idx(n)}</span><strong>${t}</strong><span>${d}</span><b class="blue">›</b></a>`).join('');
const svg=(w,h,alt,d)=>`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${alt}">${d}</svg>`;
const line=(x,y,X,Y,c='#acb5bf',l=1)=>`<path d="M${x} ${y}L${X} ${Y}" stroke="${c}" stroke-width="${l}"/>`;
const txt=(x,y,t,size=14,c=ink,anchor='start',weight=400)=>`<text x="${x}" y="${y}" font-size="${size}" fill="${c}" text-anchor="${anchor}" font-weight="${weight}">${t}</text>`;
const rect=(x,y,w,h,c,r=0)=>r
  ? `<path transform="translate(${x} ${y})" d="${buildSmoothRectPath(w,h,{d:Math.min(1.4*r,w/2,h/2)})}" fill="${c}"/>`
  : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const dot=(x,y,r,c=blue)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const path=(d,c,l=2)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${l}"/>`;
const legend='<div class="legend sm"><span><i class="dot"></i>有树荫</span><span><i class="square"></i>无遮挡</span></div>';
const chart=(compact=false)=>svg(640,compact?114:161,'14:00 地表温度比较，树荫 31.6，无遮挡 35.8 摄氏度，差值 4.2 摄氏度',
  Array.from({length:9},(_,i)=>line(54+67*i,compact?34:49,54+67*i,compact?67:99,'#c8d3de')+txt(54+67*i,compact?93:124,30+i,15,'#5a5d66','middle')).join('')+
  line(54,compact?50:73,590,compact?50:73,'#657788',1.15)+line(161.2,compact?50:73,442.6,compact?50:73,blue,3)+dot(161.2,compact?50:73,7,'#0072b2')+rect(435.6,compact?43:66,14,14,'#d55e00')+
  txt(161.2,compact?20:29,'树荫  31.6',17,'#164d77','middle',600)+txt(442.6,compact?20:29,'无遮挡  35.8',17,'#864222','middle',600)+
  (compact?'':txt(590,153,'地表温度 / °C',14,'#5a5d66','end')));

// 01
page('Cover','','',`
<div class="label" style="margin-top:10mm">CONTINUITY DESIGN SYSTEM　　　 v${S.version}</div>
<h1 style="font-size:36pt;line-height:1.22;margin:10mm 0 5mm">连续圆角的几何构造<br>与界面规范</h1>
<p class="lead">设计规格与实现手册<br>曲率拟合　/　法向内缩　/　控件状态　/　跨媒介排版</p>
<div style="margin:15mm -20mm 0"><img alt="20° 接入的指数缓和圆角、等距内框与首个接点的曲率局部放大图" src="continuous-corners.svg"></div>
<div class="gap sm muted">指数缓和，接入角 20°。等弧长分段的第一段曲率在接点前回落 ${equalArc.dropPercent.toFixed(2)}%。优化拟合保持相同段数，缓入段的曲率单调不减。测量方法见第 5 页。</div>
${tail(stats([['几何模块','<span style="font-size:14pt">Continuous Corners</span>'],['起弯距离','54 px'],['单角路径','4C + 1A + 4C']]))}`,'Continuity Design System');
// 02
page('00　/　阅读导航','目录与使用环境','几何模块输出 SVG 路径。仓库中的 specimen.html 可离线打开，第 04 节提供轮廓测量与分段对照，第 18 节导出样式参数。',`
<h2>几何与设计系统</h2>
${nav([[3,'矩形路径','局部坐标、起弯距离与 SVG 输出'],[4,'曲率与弧长','直线、缓和段和圆弧的接续条件'],[5,'接入角和拟合','首个接点的曲率回落与单调性'],[6,'内框与间距','用法向内缩构造等距轮廓'],[7,'超椭圆和胶囊','指数、误差、段数和端帽'],[8,'配色与版面','八套主题与三种版面架构'],[9,'字号与间距','中西文、公式和数字的排版'],[10,'图表与读数','保留范围、单位和比较条件']])}
<div class="gap"><h2>跨媒介应用</h2>${nav([[11,'出版物','A4 版心与边注'],[12,'UI 设计','组件尺寸、图标与触控区域'],[13,'UX 与交互','输入校验、动效与错误恢复'],[14,'Blog 长文','重排边注与图表'],[15,'视频与字幕','把一组数据切分为三个镜头'],[16,'图文与海报','调整画幅、标注与替代文本']])}</div>
<div class="gap"><h2>复用与交付</h2>${nav([[17,'Agent 接入','规格文件、参数和加载方式'],[18,'六类任务','输入材料、输出格式与验收条件'],[19,'还原样式','JSON、DTCG 与几何参数'],[20,'交付检查','文件索引与验收方法']])}</div>`,'specimen.html　/　01 – 19');
// 03
const contour=(d,fill,stroke,width=2)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const outline=(x,w,h,d,options={})=>`<g transform="translate(${x} 6)">${contour(buildSmoothRectPath(w,h,{d,...options}),'#edf4fd',blue)}</g>`;
page('01　/　Continuous Corners','矩形路径与 SVG 坐标','几何模块返回 SVG 路径字符串。下例将相同的起弯距离用于圆弧和指数缓和曲线，比较两者在直边附近的轮廓。',`
${svg(640,196,'同样的起弯距离，左边为圆弧，右边为指数缓和',
  [0,1].map(i=>{const x=4+334*i;return outline(x,296,145,54,i?{}:{law:'squircle-4',n:2})+dot(x+242,6,4)+
   txt(x+148,86,i?'4C + 1A + 4C':'1A',24,ink,'middle',600)+txt(x+148,181,i?'指数缓和　α = 27°':'圆弧对照　r = d',16,ink,'middle',600)}).join(''))}
<figcaption>两者从同一位置离开直边。起弯距离 d = 54。圆弧对照显式传入 n = 2，避免混入等对角半径换算。</figcaption>
<div class="block"><h2>从仓库根目录运行</h2>
<pre>import { buildSmoothRectPath } from './src/smooth-corner.js'

const d = buildSmoothRectPath(296, 145, {
  d: 54, alpha: 27, fitMode: 'arc', segs: 4
})
console.log(d)</pre>
<p class="gap">将代码保存为 demo.mjs，执行 <code>node demo.mjs</code>。在 SVG 中指定 <code>viewBox="0 0 296 145"</code>，把返回值赋给路径。要加外描边，记得给描边留出空间。</p></div>
<div class="block">${cols(para('独立路径','复制 src/smooth-corner.js 即可。函数按实际宽高求路径。若宽高改变，重新生成。非等比拉伸会改变曲率。'),para('界面集成','加载 templates/base.css 与 src/continuous-ui.global.js，调用 ContinuityUI.bindContinuousUI(document)。标签页、卡片和开关按尺寸重算轮廓。'))}</div>
${tail('<div class="lined"><b>对齐四条边</b>　使用同一个闭合轮廓。边框、内容裁切与焦点环共用宽高和起弯点。</div>')}`,'src/smooth-corner.js　/　docs/api.md');
// 04
const profile=(law,alpha=27,n)=>getFittedCornerSamples(law,alpha,220,4,law==='squircle-4'?'pure':'arc',true,n);
const ramp=profile('exp-default');
const fixed=v=>v.toFixed(2);
const graph=(series,height=198)=>svg(640,height,'上升段、圆弧平台与下降段的曲率变化，横轴为归一化弧长',
  line(41,26,41,height-35)+line(41,height-35,627,height-35)+txt(10,28,'κ',17)+
  txt(42,height-10,'0',13)+txt(625,height-10,'s / L = 1',14,ink,'end')+
  series.map(([curve,color,label],i)=>path(curve.pts.map(({k},j)=>(j?'L':'M')+fixed(41+586*j/(curve.pts.length-1))+' '+fixed(height-35-(height-77)*k/curve.maxKPerD)).join(' '),color,2.6)+dot(135+i*162,13,4,color)+txt(145+i*162,18,label,14)).join(''));
page('01　/　曲率与弧长','切向连续与曲率连续','直线与四分之一圆在接点处具有相同的切向，曲率却从 0 跳到 1/R。在二者之间插入缓和段，可使曲率连续过渡至圆弧的常值。',`
<figure>${graph([[profile('squircle-4',27,2),'#a95320','圆弧'],[ramp,blue,'指数缓和']])}
<figcaption>以各自角部弧长 L 和峰值曲率归一化。圆弧在两端接直边时出现跳变，指数缓和从零开始，进入圆弧平台后对称回落。</figcaption></figure>
<div class="block">${table(['接续','检查什么','对应到轮廓'],[['G⁰','位置相同','相邻路径端点重合'],['G¹','单位切向相同','没有折线尖点，仍可能有曲率突变'],['G²','有向曲率也相同','缓和段在直边端的曲率也为零']])}</div>
<div class="block"><h2>指数缓和的目标曲率</h2><p>设单侧缓和段长 ℓ、走过的弧长 s、圆弧半径 R。令 u = s / ℓ，默认指数函数的内部取值如下，两端取极限 F(0) = 0 和 F(1) = 1。</p>
<pre class="gap">a = √3 / 2
F(u) = 1 / (1 + exp(−a · (1 / (1 − u) − 1 / u)))
κ(s) = F(u) / R</pre></div>
${tail('<div class="lined">解析目标在连接处可达 G∞。默认 SVG 用三次 Bézier 逼近缓和段，以 G² 为接续目标。增加段数可以减小误差，不能据此把导出路径标成 G∞。</div>')}`,'rules/shape-and-corners.md　/　1.1');
// 05
const angles=[20,27,45],sweeps=angles.map(a=>profile('exp-default',a));
page('01　/　接入角与拟合','接入角与首段曲率回落','在 316 × 198 px 的矩形上固定起弯距离 54 px。接入角 α 越大，缓和段承担的转向越多。到 45° 时，两段缓和曲线在对角线上直接相接。',`
${graph(sweeps.map((s,i)=>[s,['#008373',blue,'#a45124'][i],angles[i]+'°']),184)}
<figcaption>每条曲线分别按角部总弧长和峰值归一化。平台长短显示圆弧所占的比例，实际曲率要除以相应的长度尺度。</figcaption>
<div class="block">${table(['接入角','中央圆弧','峰值对应半径','每角实际路径'],angles.map((a,i)=>[a+'°',(90-2*a)+'°',fixed(54/sweeps[i].maxKPerD)+' px',a===45?'8C':'4C + 1A + 4C']))}</div>
<div class="block"><h2>20° 接入时的第一处接点</h2>
<p>两种拟合的接点均满足 G²。等弧长分段时，曲率在接点前已开始下降。优化拟合调整了接点与控制柄，段数保持不变。</p>
<div class="gap">${table(['拟合','接点弧长','第一段峰值 / px⁻¹','段末曲率 / px⁻¹','回落'],[equalArc,adjusted].map(a=>[a.optimize?'优化':'等弧长',a.join.s.toFixed(3)+' px',a.peak.k.toFixed(8),a.join.k.toFixed(8),a.dropPercent.toFixed(2)+'%']))}</div>
<figcaption>每段等分 4,096 个参数区间。回落相对于段内采样峰值计算。优化后的四段均通过曲率导数符号检查。</figcaption></div>
${tail('<div class="lined"><b>复测</b>　<code>node scripts/measure-join.mjs 20 54</code><br>第 04 节选择「常用组合 → 20° 首接点」可切换拟合。27° 保留原始控制点。</div>')}`,'docs/join-analysis.md　/　scripts/measure-join.mjs');

const rounded=(w,h,d)=>buildSmoothRectPath(w,h,{d,law:'exp-default',alpha:27,segs:4,fitMode:'arc'});
const geo=svg(640,245,'法向内缩示意，外框 316 × 198，起弯距离 54，内缩 16',`
<g transform="translate(8,23)">
<path d="${rounded(316,198,54)}" fill="#edf4fd" stroke="${blue}" stroke-width="2.2"/>
<g transform="translate(16,16)"><path d="${buildExactOffsetRectPath(316,198,16,54)}" fill="white" stroke="#47677d" stroke-width="1.6"/></g>
${txt(158,97,'316 × 198 px',23,ink,'middle',600)}${txt(158,122,'d = 54 px',16,'#5a5d66','middle')}
${line(117,0,117,16,ink,1.4)}${dot(117,0,3.2,ink)}${dot(117,16,3.2,ink)}${txt(117,43,'16 px',14,ink,'middle')}
</g>
<svg x="354" y="5" width="286" height="234" viewBox="231 -8 95 78">
<path d="${rounded(316,198,54)}" fill="#edf4fd" stroke="${blue}" stroke-width=".95"/>
<g transform="translate(16,16)"><path d="${buildExactOffsetRectPath(316,198,16,54)}" fill="white" stroke="#47677d" stroke-width=".7"/></g>
${dot(262,0,1.55,ink)}${line(262,0,262,16,ink,.5)}${dot(262,16,1.55,ink)}
${line(262,0,316,0,'#868e9a',.3)}${line(316,0,316,54,'#868e9a',.3)}
${txt(264,35,'法向内缩',5.5,ink,'middle',600)}${txt(264,43,'h = 16 px',5,'#5a5d66','middle')}
</svg>`);
page('01　/　内框与间距','外框轮廓与法向间距','起弯距离 d 从直角顶点量到曲线起点。它和中间圆弧的半径是两个量。默认每侧缓和段转过 27°，中间留下 36° 的圆弧。',`
<figure>${geo}<figcaption>图 01　由随包几何模块直接绘制。左为完整矩形，右为右上角放大。蓝色外框与内框沿法线间隔 16 px。</figcaption></figure>
<div class="block">${table(['选择','传入模板的参数','输出特征'],[['指数缓和','<code>exp-default / arc / 4</code>','每侧 4C，中间 1A，整角 4C+1A+4C'],['超椭圆','<code>squircle-4 / pure / 16</code>','显式传 n。整角 16C，整框 64 段'],['圆形边界','<code>n = 2</code>','使用精确圆弧，离开 2 恢复拟合']])}</div>
<div class="block">${cols(para('内框按法线偏移','等距内缩先检查最小曲率半径，内缩量过大就缩小间距或改用同形方案。对 n = 8 的超椭圆做同心缩放，轴向 16 px 对应的对角间距约为 20.75 px。'),para('检查拟合与裁切','到样本第 04 节打开曲率梳，查看首段和段间曲率。曲率梳是辅助线，导出轮廓看外框路径。再打开内框与焦点态，复查放大后的接缝和四边线宽。'))}</div>
${tail('<pre>buildSmoothRectPath(316, 198, { d: 54, law: "squircle-4",\n  n: 4, fitMode: "pure", segs: 16, optimize: true })</pre>')}`,'src/smooth-corner.js　/　rules/shape-and-corners.md');

// 07
page('01　/　超椭圆与胶囊','超椭圆的径向偏差与分段','指数 n = 2 时，超椭圆的象限是四分之一圆。指数增加时，靠近坐标轴的区域变平，转向集中到对角线附近。',`
${svg(640,168,'指数 2、4、8 的同一正方形轮廓',[2,4,8].map((n,i)=>outline(37+215*i,128,128,64,{law:'squircle-4',n,fitMode:'pure',segs:8})+txt(101+215*i,159,'n = '+n,16,ink,'middle',600)).join(''))}
<figcaption>三个图形都按 128 × 128 px 生成。n = 2 使用精确圆弧，其余两例每角使用 8 段三次曲线。</figcaption>
<div class="block"><h2>两组指数与尺寸下的最大采样径向偏差</h2>
${table(['每角请求','整框三次段数','n = 4，d = 54 px','n = 8，d = 1024 px'],[['2C','8','0.150 px','7.085 px'],['3C','12','0.009 px','0.210 px'],['4C','16','0.002 px','0.083 px'],['8C','32','0.000048 px','0.00137 px'],['16C','64','0.00000099 px','0.0000354 px']])}
<figcaption>沿同一射线比较拟合轮廓和解析超椭圆。每段按 Bézier 参数等分 4,096 份，表中列出采样最大值，详见几何规范 1.1 节。</figcaption></div>
<div class="block">${cols(para('2C 的适用区间','在 n = 2.05 至 2.20 的滑杆刻度上，请求 2C 会自动升到 3C，避免多出一个曲率峰。接近 2 的任意小数还可能触发其他回退，按实际 SVG 计数。'),para('给胶囊留出空间','胶囊可单独指定接入角。短边决定高度，长边也限制端帽可用空间。用 resolveSmoothCapsule 核对实际角度。内缩胶囊与矩形的尺寸约定不同。'))}</div>
${tail('<pre>buildSmoothCapsulePath(240, 56, { alpha: 32, segs: 4 })</pre>')}`,'rules/shape-and-corners.md　/　tests/corner-fit.mjs');

const swatches=Object.entries(S.themes).map(([id,t])=>{
 const {ink,bg,semantic:s}=t.color;
 return `<div style="background:${bg.page};color:${ink.primary};padding:3.5mm 4mm;height:22mm">
  <div class="row"><strong>${t.name}</strong><span class="sm" style="color:${ink.secondary}">${s.accent.toUpperCase()}</span></div>
  <div class="row" style="margin-top:1.4mm"><code>${id}</code><div style="display:flex;width:25mm;height:4mm">${[bg.surface,ink.primary,s.accent].map(c=>'<div style="flex:1;background:'+c+'"></div>').join('')}</div></div></div>`;
}).join('');
page('02　/　视觉基础','语义色与主题映射','以瓷白清透为例，主文字用 #1D1D1F，次要文字用 #5A5D66。主按钮用 #0066CC，浅蓝底上的强调文字取 #0163C5。切换主题时成组替换这些角色。',`
<div style="display:grid;grid-template-columns:1fr 1fr;gap:2.1mm">${swatches}</div>
<figcaption>每行给出主题 id 和强调色。色条从左至右是内容底色、主文字和强调色。</figcaption>
<div class="block"><h2>版面架构可以单独选择</h2>
${table(['架构','层次从哪里来','适合怎样的阅读'],[
 ['纯平明度　craft','页面、卡片、行底色逐级变化','日常工具与参数面板'],
 ['瑞士图纸　editorial','通栏横线、标题和栏间留白','报告、长文与并排对照'],
 ['经典描边　hairline','组外一圈轮廓，内部细线分行','低反差底色上的工具区']])}</div>
${tail('<div class="lined">把 90 / 8 / 2 当作检查视觉重心的起点。大面积留给中性底和正文，少量灰阶分组，最少量强调色标出当前选择。图表另按数据含义配色。</div>')}`,'spec.json　/　themes　　　rules/visual-principles.md');
const lengths=Object.values(S.spacing).map((v,i)=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:1mm;height:7mm"><code>${v}</code><div style="width:${parseInt(v)*1.55}px;height:3.1mm;background:${i===3?blue:'#a1b7cf'}"></div></div>`).join('');
page('02　/　视觉基础','字号、行距与版心','屏幕与纸张共用阅读顺序。屏幕用像素和相对行高，印刷用点与毫米。先确定正文和行长，再拉开标题与图注的差距。',`
<div class="cols">
<div><h3 class="blue">屏幕字级　/　按 CSS px 示意</h3>
<p style="font-size:32px;line-height:1.2;font-weight:600;margin-top:4mm">午后的街道</p>
<p style="font-size:21px;line-height:1.28;font-weight:600">两处地表读数</p>
<p style="font-size:15px;line-height:1.66">同一时刻，树下的圆点与路边的方点分别记录两处读数。放在同一条刻度线上，差值就容易看清。</p>
<p class="muted" style="font-size:13px;line-height:1.5">图 01　14:00 的地表温度，虚构示例。</p>
</div><div style="padding-left:14mm"><h3 class="blue">间距序列　/　px</h3>${lengths}</div></div>
<div class="block">${table(['层级','屏幕字号 / 行高','落到版面'],[['页面标题','32 px / 1.2','用一句话命名整页，小屏可缩小'],['章节标题','21 px / 1.28','上方留出比下方更大的距离'],['正文','15 px / 1.66','长文每行约 28 至 38 个汉字'],['说明','13 px / 1.5','写条件与出处，仍需足够对比度']])}</div>
<div class="block">${cols(para('中文与西文','默认 Fira Sans 配 MiSans。中文字体取决于本机，可回退至思源黑体或苹方。书刊标题可换 Source Serif 4 配宋体。替换后复查行尾和页数。'),para('数字与公式','读数使用等宽数字，按小数位对齐。代码用 IBM Plex Mono。公式保留 LaTeX 源，展示时居中，编号靠右，窄屏先在运算符处断行。'))}</div>
${tail('<div class="lined row"><strong>读数　31.6　35.8　4.2</strong><code>font-variant-numeric: tabular-nums</code></div>')}`,'tokens/primitives.json　/　rules/typography.md');
page('02　/　视觉基础','数据标记与差值方向','后面的应用样板用一份虚构的城市树荫调查作示范。报告、界面、博客和字幕都沿用同一组数值、单位、符号与计算方向。',`
<div class="lined row"><h3>图 02　14:00，两个点位的地表温度</h3>${legend}</div>
<figure>${chart()}<figcaption>点图只展示 30 至 38 °C 的局部范围。蓝圆与橙方对应两个点位。连线表示差距，横轴表示温度。</figcaption></figure>
<div class="block">${stats([['无遮挡处','35.8 °C'],['树荫处','31.6 °C'],['无遮挡减树荫','<span class="blue">+4.2 °C</span>']])}</div>
<div class="block">${notes(para('标明观察的边界','可以写“14:00，树荫处的地表温度低 4.2 °C”。两个点位的单次读数无法说明全天规律，也无法推出体感温度降低了多少。实际项目需补齐地点、采样方法和来源。'),'<h3>缺值怎么画</h3>保留时间和单位，标出“未测”。任一项为空时隐藏差值。零值有明确含义时保留数字 0。')}</div>
<div class="block"><h2>不同媒介怎么读同一张图</h2>${table(['场景','编码与复核'],[['印刷','黑白试印仍能区分圆点与方点。比较折线时，实线与虚线配对。'],['界面','悬停、触摸和键盘都可读取点位详情。图例不遮住数据。'],['图文与视频','保留时间与单位，直接标值。缩小或静音后再读一次。']])}</div>
${tail('<p class="sm muted">演示配色取自可视化序列的前两项。状态色另用于成功、警告与错误，以免与类别混淆。</p>')}`,'tokens/dataviz.json　/　rules/dataviz-math.md');

const bars=(x,y,width,n,dy=8)=>Array.from({length:n},(_,i)=>rect(x,y+i*dy,width*(i===n-1?.7:1),3.3,'#acbac9')).join('');
const paper=svg(304,330,'报告版心按 118、8、44 毫米分栏，插图可跨栏',
 rect(0,0,304,330,'#f2f5f9')+rect(47,16,210,297,'white')+
 rect(67,38,118,249,'#edf4fd')+rect(193,38,44,249,'#f5f7f9')+
 txt(67,53,'城市树荫调查',13,ink,'start',600)+line(67,63,237,63,ink)+bars(67,73,118,3)+
 rect(67,107,170,59,'#d2e4fb')+txt(152,141,'170 mm',14,blue,'middle',600)+
 bars(67,178,118,6)+line(193,178,237,178,blue,1.7)+bars(193,186,44,3)+
 txt(126,250,'118',15,ink,'middle',600)+txt(215,250,'44',15,ink,'middle',600)+
 line(185,263,193,263,blue,2)+txt(189,279,'8',12,blue,'middle')+
 txt(152,32,'22',12,ink,'middle')+txt(152,304,'26',12,ink,'middle')+
 txt(57,141,'20',12,ink,'middle')+txt(247,141,'20',12,ink,'middle'));
const pm=S.print.pageMarginsMm;
page('03　/　出版物','A4 版心与边注','同一篇观察笔记，网络版在小屏上逐段展开，A4 版把测量条件放到右栏。主图占满版心，让两处点位和文字对齐。',`
${cols(paper,steps([['确定成品尺寸','纸张 210 × 297 mm。四周扣除页边距，得到 170 × 249 mm 的区域。左图数字单位为毫米。'],
['按 15 pt 基线试排','正文 10 pt。正文栏 118 mm，右栏 44 mm，间隔 8 mm。边注在相关段落旁起排，主图可横跨两栏。'],
['预演下一页','标题带上首段，图注与图同页。长表每页重排表头。细线从 0.35 pt 起，按实际纸张和设备打样。']]))}
<div class="block"><h2>换模板时重新量一次版心</h2>${table(['版式','左 / 右（mm）','上 / 下（mm）','可用宽度'],Object.keys(pm).map((k,i)=>{let {left:l,right:r,top:t,bottom:b}=pm[k];return [['通用报告','XeLaTeX','Typst','样本页打印'][i],l+' / '+r,t+' / '+b,210-l-r+' mm']}))}</div>
${cue('请按 examples/article.html 排一页 A4。用我的原稿替换示例，把测量条件放在边注，保留图注和来源。导出 PDF，检查中文搜索、页面尺寸与分页。')}`,'examples/article.html　/　rules/pdf-print.md');
const control=(y,label,v,x,color,box)=>txt(31,y,label,14,ink,'start',600)+rect(226,y-19,68,29,'white',7)+txt(280,y,v,15,ink,'end',600)+line(32,y+23,291,y+23,'#ced5df',4)+line(32,y+23,x,y+23,blue,4)+dot(x,y+23,9,blue)+dot(x,y+23,7,'white')+
  (box?rect(372,y+78,11,11,color):dot(377.5,y+83,6,color))+txt(395,y+89,label,14)+txt(604,y+89,v+' °C',16,ink,'end',600);
const controls=svg(640,250,'温度比较器布局示意，左侧调值，右侧读出树荫路段地表低 4.2 度',
 rect(0,0,640,250,'#f4f6f9',16)+rect(344,12,284,226,'#e6effb',12)+
 txt(30,35,'地表温度（°C）',18,ink,'start',600)+txt(370,49,'树荫路段的地表温度低',16,ink)+
 txt(370,105,'4.2 °C',49,blue,'start',600)+line(370,125,601,125,'#adbfda')+
 control(73,'有树荫','31.6',83.8,'#0072b2',false)+control(137,'无遮挡','35.8',219.8,'#d55e00',true)+
 rect(30,194,119,35,blue,10)+txt(89.5,217,'互换读数',14,'white','middle',600)+rect(159,194,119,35,'#e3e8ee',10)+txt(218.5,217,'恢复示例',14,ink,'middle',600));
page('03　/　UI 设计','输入控件与结果面板','左侧调节两处地表温度，右侧显示差值。面板、按钮、滑轨和标签页都使用连续圆角。悬停、选中和键盘焦点沿用控件轮廓。',`
<figure>${controls}<figcaption>图 03　宽屏时左右对照。窄屏改成上下排列，先读输入再读结果。交互样板可直接运行。</figcaption></figure>
<div class="block">${stats([['桌面常规控件高度','32 px'],['常规目标下限','24 × 24 px'],['首选触控区域','44 × 44 px']])}</div>
<div class="block">${table(['对象','实现要点','检查方法'],[
['数值与量程','输入框给精确值，滑杆给范围','方向键每次 0.1，手输后位置同步'],
['主次操作','互换用强调色，恢复用中性底','两个操作都能用 Tab 键到达'],
['小图标','24 格图标缩到 20 px，线宽 1.75 px','源线宽 2.1 格。检查按钮的可点区域'],
['轮廓与焦点','外形、遮罩与焦点环共享路径','放大到 200%，核对焦点线和四边']])}</div>
${cue('把 examples/interface.html 改成风速比较器，范围由新数据决定。保留单位、精确输入和互换操作，验证 320 px 宽、长标签和深色主题。')}`,'examples/interface.html　/　rules/components.md');
const durations=Object.entries(D.motion.duration);
const timings=svg(640,146,'四档交互动效相对时长',durations.map(([k,v],i)=>{
 const y=i*34+6;
 return txt(0,y+13,['轻触反馈','快速切换','常规过渡','面板进场'][i],14)+rect(110,y,410,16,'#edf2f8',3)+rect(110,y,parseInt(v)*410/320,16,blue,3)+txt(635,y+13,v.replace('ms',' ms'),15,ink,'end',600)
}).join(''));
page('03　/　UX 与交互','输入校验与错误恢复','调节时同步更新读数。遇到无效值，保留已输入的内容，告诉用户哪里可以改。用同一组操作检验键盘、鼠标和触摸。',`
${table(['按这个顺序操作','应当看到的反馈','继续操作'],[
['打开示例','树荫处地表温度低 4.2 °C','标签和单位在输入前可见'],
['互换一次','结论改为树荫处高 4.2 °C','无需重新输入两个值'],
['两处都填 32','显示相同，温差 0.0 °C','保留一位小数'],
['清空一项或输入 40','提示 30 至 38 的范围，隐藏比较图','直接修正，或拖动滑杆'],
['恢复示例','恢复 31.6 与 35.8 °C','结果与初始状态相同']])}
<div class="block"><h2>交互反馈的时序</h2>${timings}<figcaption>标准缓动为 cubic-bezier(.22, 1, .36, 1)。用户开启减弱动态后，直接显示最终状态。</figcaption></div>
<div class="block">${cols(para('需要联网保存时','提交期间保留已填值，防止连续提交。失败时给出可执行的恢复动作，例如“保存失败，输入已保留。重试”。成功后再确认。'),para('需要弹层时','打开时把焦点移入面板，Tab 顺序跟随阅读顺序。按 Esc 取消或关闭后，将焦点还给触发按钮。用 2 px 内描边标识键盘焦点。'))}</div>
${cue('为比较结果增加导出操作。模拟一次失败，演示重试、取消和完成。用纯键盘走完流程，再验证减弱动态时的反馈。')}`,'rules/microcopy-and-recovery.md　/　rules/motion-and-layers.md');


const articleMock=(small=false)=>`<div style="padding:3.5mm 4mm;background:white;align-self:start">
 <div class="sm blue">城市树荫调查</div>
 <b style="font-size:${small?11:15}pt;line-height:1.6">午后，哪条路更凉快？</b>
 <p class="sm" style="margin:1mm 0 3mm">14:00，树荫处地表温度低 <b class="blue" style="white-space:nowrap">4.2 °C</b>。</p>
 ${street}<div style="display:grid;gap:2.4mm;grid-template-columns:${small?'1fr':'1fr 30%'};margin-top:3mm">
 <div><b class="sm">先看两个落点</b>${svg(160,small?29:34,'正文行',bars(0,5,156,small?3:4))}</div>
 <div class="sm muted" style="border-top:1px solid #738598;padding-top:1.2mm">同一时刻，两个点位。</div></div></div>`;
page('03　/　Blog 与长文','长文中的边注与窄屏重排','让标题、结论、图和证据按同一顺序出现。宽屏把比较条件排在段落右侧，小屏把它放回对应段落之后。',`
<figure><div style="display:grid;grid-template-columns:1fr 56mm;gap:4mm;background:#e8eef5;padding:3.5mm">
${articleMock()}${articleMock(true)}</div>
<figcaption>图 04　同一篇文章的两种排法。样板在屏幕宽度不超过 680 px 时改成单栏。灰线代表正文。</figcaption></figure>
<div class="block">${cols(para('写一句能单独引用的导语','“在 14:00 的这组示例中，树荫路段的地表温度低 4.2 °C。”时间和测量对象留在句子里，转发出去也不会丢掉范围。'),para('让图注补充信息','正文说结论，图注说怎么看图，替代文本交代点位和读数。把图表来源放在图附近，长网址允许换行，长表只在局部滚动。'))}</div>
<div class="gap"><h2>可直接复用的窄屏规则</h2>
<pre>@media screen and (max-width: 680px) {
  section, figure { grid-template-columns: 1fr; }
  a { overflow-wrap: anywhere; }
}</pre></div>
${cue('把我的稿件做成一篇可打印的 Blog。保留原始引文、公式和出处，给图写替代文本。用 320 px、桌面和 A4 三种版面验证。')}`,'examples/article.html　/　rules/typography.md');
const story=read('examples/storyboard.html','utf8');
const shotCopy=Array.from(story.matchAll(/class="subtitle">([^<]+)</g),m=>m[1]);
const frame=(t,sub,index,preview,note)=>`<div class="lined" style="display:grid;grid-template-columns:68mm 1fr;gap:7mm;margin-bottom:4.2mm">
<div style="background:#edf4fd;height:38.25mm;display:grid;place-items:center;position:relative">
 <div style="position:absolute;inset:8%;border:.5pt dashed #96aec6"></div>${preview}</div>
 <div><div class="label">${t}</div><h3 style="margin:1.5mm 0">${sub}</h3><p>${note}</p><p class="sm muted">字幕　${shotCopy[index]}</p></div>
</div>`;
page('03　/　视频与字幕','镜头时序与字幕安全区','示例分为环境、读数和比较三个镜头，总长 15 秒。画幅 16∶9，分辨率 1920 × 1080，帧率 25 fps。字幕时长按旁白和阅读速度调整。',`
${frame('00:00 – 00:04　/　4 秒','先找到两处路面',0,street,'从街道全景开始，先标出圆点，再标出方块。环境声降低，旁白进入。')}
${frame('00:04 – 00:09　/　5 秒','让两个读数一起停留',1,'<div style="display:flex;gap:4mm" class="sm"><div><i class="dot"></i>有树荫<br><b style="font-size:13pt">31.6 °C</b></div><div><i class="square"></i>无遮挡<br><b style="font-size:13pt">35.8 °C</b></div></div>','保持左右顺序和点形。两个数同时出现，按画面顺序读出数字和单位。')}
${frame('00:09 – 00:15　/　6 秒','给出温差和适用范围',2,'<div class="sm" style="text-align:center">树荫路段的地表温度低<br><b class="em blue">4.2 °C</b></div>','切到差值，保留时刻与演示标记。末帧停留一秒，给最后一句留出阅读时间。')}
<div class="gap">${cols(para('字幕按播放器校准','虚线为本例四边内缩 8% 的参考框。实机预览时避开控制条和浮层。竖屏先重排数字与字幕，再调整画面取景。'),para('交付前静音看一遍','打开分镜样板可下载 SRT。逐条检查时间码、换行与口播。要交成片时，另行渲染并回看首帧、转场与尾帧。'))}</div>
${cue('把我的材料排成三镜，先给带时间码的分镜和 SRT。沿用点形与数字对齐方式。逐镜标注旁白与画面，并指出哪些内容还需补拍。')}`,'examples/storyboard.html　/　rules/cross-media.md');
page('03　/　图文与海报','竖版图文与缩略图','先看见两处路面，再对比读数，最后落在 4.2 °C。把时间和演示标记留在画面内，图片单独传播时仍有上下文。',`
<div style="display:grid;grid-template-columns:94mm 1fr;gap:8mm">
<figure><img class="paper" src="../examples/post.svg" alt="城市树荫调查竖版图文，地表读数与温差"><figcaption>图 05　完整 SVG 样板，图中文字可编辑。</figcaption></figure>
${steps([['先定外边距','本例用 1080 × 1350 px 画板，左右各留 72 px。标题、图和底部说明沿同一列对齐。'],['再看缩略图','预览宽度 360 px 时整体缩到三分之一。若希望说明字达到 14 px，源稿可从 42 px 试排。'],['换比例时重排','改方图先缩短标题、移动插图和读数，再裁空白。多图连载让单位、页序和来源保持在相同位置。']])}</div>
<div class="block lined"><h2>发布时另附替代文本</h2>
<p>城市树荫调查的虚构示例。14:00，树荫处地表温度 31.6 °C，无遮挡处 35.8 °C。两处相差 4.2 °C。读数只描述这一时刻的地表。</p>
<p class="muted sm">修改 SVG 时，一并更新 title、desc 和可见文字。输出 PNG 后核对实际像素尺寸、字体回退和边缘裁切。</p></div>
${cue('用我的读数制作一张 4:5 竖图和一张方图，各交可编辑 SVG、PNG 与替代文本。按 360 px 宽检查说明字、单位和来源。')}`,'examples/post.svg　/　examples/street.svg');


page('04　/　开始使用','Agent 接入与配置文件','SKILL.md 定义文件读取顺序，spec.json 记录默认值。以下路径以 continuity-design-system 为项目根目录。',`
${steps([
['支持 Skill 的工具','将 continuity-design-system 文件夹放入工具的技能目录。重新加载后调用 <code>$continuity-design-system</code>。如果工具只接收项目文件，可直接指定入口文档。'],
['只支持文件和指令的工具','请它先读 <code>continuity-design-system/SKILL.md</code>，再读 <code>spec.json</code> 的 defaults 和 media。按用途选读 rules 下的几份规范，避免一次载入所有几何源码。'],
['导出当前设置','在 specimen.html 中设置外观，从第 14 节下载当前设置，或到第 18 节导出 JSON 或 DTCG。把快照附到本次任务。手册和仓库保留发布时的默认值。']])}
<div class="block"><h2>示例任务与验收条件</h2>
<div class="prompt">请读 continuity-design-system/SKILL.md，用随附的 tokens.json 排版我的观察笔记。交付一篇手机上能读的 HTML 和一页 A4 PDF。两版保留图注、测量时刻和单位。请核对窄屏换行、打印分页和数据是否一致。</div></div>
<div class="block"><h2>按媒介读取参数</h2><pre>node scripts/brief.mjs --help
node scripts/brief.mjs blog --settings tokens.json
node scripts/brief.mjs print --theme swiss-editorial</pre>
<p class="sm muted gap">在仓库根目录运行，文件名指向本次快照。输出包含样式值、示例路径和检查项。没有 Node.js 时可直接阅读 JSON。</p></div>
<div class="block"><h3>在 Codex 中使用</h3><p>默认技能路径为 <code>~/.codex/skills/continuity-design-system/</code>。确认打开这个目录就能看到 <code>SKILL.md</code>，在任务中使用 <code>$continuity-design-system</code> 调用。</p></div>
${tail('<div class="lined"><b>取值顺序</b>　用户明确要求优先，其次是本次快照、所选主题与默认值。示例画幅和时长可改。</div>')}`,'SKILL.md　/　scripts/brief.mjs');

const prompts=Object.fromEntries(Array.from(read('specimen.html','utf8').split('const pdfBriefs={')[1].split('};')[0].matchAll(/(\w+):'([^']+)'/g),m=>[m[1],m[2]]));
page('04　/　委托与交付','各媒介的输入与交付要求','每个示例均指定材料、输出格式与检查项。实际使用时，按项目确定受众、尺寸和语言。第 14 节提供可复制的任务文本。',`
<div class="prompt"><b>参数来源</b>请先读 continuity-design-system/SKILL.md，按本次所附的 tokens.json 取样式。没有快照时，用 spec.json 的默认值。请替换示例数据，缺失的信息标明待补。</div>
<div style="margin-top:7mm">${Object.entries(S.media).map(([k,v])=>{
 if(!prompts[k])throw Error('缺少第 14 节指令 '+k);
 return `<div style="display:grid;grid-template-columns:39mm 1fr;gap:6mm;padding:4.3mm 0;border-top:.6pt solid #c5ccd5">
 <div><b>${v.label}</b><br><code class="blue">${k}</code></div><p>${prompts[k]}</p></div>`
}).join('')}</div>
${tail('<div class="lined"><h3>多版本校核</h3><p>报告、图文和字幕引用同一数据时，分别核对数值、单位、测量条件和来源。记录各版本的实际尺寸与尚未验证的项目。</p></div>')}`,'specimen.html#sec-pdf　/　rules/media.json');
page('04　/　委托与交付','设置快照与参数映射','主题标识只确定配色。还原字体、密度、圆角、动效和按钮形状还需要保存完整的设置快照。',`
${table(['需要什么','读取位置','包含什么'],[
['默认设计','<code>spec.json</code>','defaults、themes、字号和媒介入口'],
['本次设置','<code>tokens.json</code>','第 14 或第 18 节下载。令牌值在 $value'],
['DTCG 交换','<code>theme.tokens.json</code>','第 18 节导出。自定义设置见 $extensions'],
['基础库','<code>tokens/</code>','基础值与分项规范。与当前页面设置分开维护']])}
<div class="block"><h2>示例　从快照还原超椭圆参数</h2>
<p>在全局外观中选超椭圆，把 n 调到 5.25，选择 8C。导出快照后，从仓库根目录运行以下命令。检查输出里的 <code>settings.meta</code>、<code>settings.color</code> 和 <code>geometry.rect</code>。</p>
<pre class="gap">node scripts/brief.mjs ui --settings tokens.json
node scripts/brief.mjs ui --settings theme.tokens.json</pre></div>
<div class="block">${table(['快照字段（shape 下）','在几何模块中使用'],[
['cornerLaw / exponent','传给 law 和 n。超椭圆的指数需单独保留。'],
['fitSegments / fitMode / optimize','传给 segs、fitMode 和 optimize。核对整角实际段数。'],
['entryAngleDeg / capsuleAngleDeg','按矩形或胶囊分别传 alpha。超椭圆不使用接入角。'],
['cardExtent / controlExtent','仅是两种参考组件的起弯距离。按实际宽高另算 d。']])}</div>
${tail('<div class="lined"><b>字体回退</b>　字体按本机环境回退。换机后用真实标题检查行尾、缺字和分页。发布前请核对所用字体的许可与嵌入设置。</div>')}`,'scripts/brief.mjs　/　spec.json');
page('04　/　委托与交付','输出验收与文件索引','将源文件与发布文件分开存放。记录样式快照、字体验证结果、测量条件与输出尺寸。',`
${steps([
['先核对内容','把标题、正文、图、替代文本和字幕并排核对。数值、方向、单位、时刻和来源应当一致。替换演示数据后，重算差值并检查反向、相等和缺值。'],
['再看最终尺寸','纸张按原尺寸和灰度看一遍。网页检查窄屏、长字与键盘焦点。正文对比度目标至少 4.5∶1，大字至少 3∶1。视频看字幕安全区，图文缩到发布宽度。'],
['在干净目录复现','解压完整仓库，用相对路径打开样板，确认插图与字体可用。记录字体替换、主题 id、输出尺寸和未测试的设备。私有素材单独管理。']])}
<div class="block"><h2>项目文件索引</h2>${table(['包内位置','用途'],[
['<code>SKILL.md</code>','Agent 读取顺序、用途和交付要求'],
['<code>spec.json</code>　<code>rules/</code>','机器可读的取值与设计说明'],
['<code>examples/</code>　<code>templates/</code>','可直接替换内容的样板与底层模块'],
['<code>specimen.html</code>','离线交互样本。第 04 节看曲线，第 18 节导出设置'],
['<code>src/smooth-corner.js</code>','几何构造、SVG 输出与单个控件的裁切'],
['<code>docs/</code>','手册、接点分析与 API 参考']])}</div>
${tail(`<div class="lined row"><div><b class="blue">Continuity　/　${S.version}</b>　　设计规格与实现手册</div><a href="#p2" class="blue">返回目录　↑</a></div>`)}`,'continuity-design-system　/　'+S.version);
const sheets=pages.map(({body,src},i)=>`<section id="p${i+1}" class="sheet">
<header class="head"><b><i></i>Continuity Design System</b><a href="#p2">设计规格与实现手册　　　目录</a></header>
<main class="main">${body}</main>
<footer class="foot"><span class="src">${src}</span><b>${idx(i+1)}　/　${pages.length}</b></footer>
</section>`).join('\n');
const base='docs/handbook';
mkdirSync('docs',{recursive:true});
write(base+'.html',`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>Continuity 设计规格与实现手册</title><style>${css}</style></head><body>${sheets}</body></html>`);
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'});
try {
 const pg=await browser.newPage();
 await pg.emulateMedia({media:'print'});
 await pg.goto(pathToFileURL(resolve(base+'.html')).href);
 const metrics=await pg.evaluate(async()=>{
  await document.fonts.ready;
  if([...document.images].some(el=>!el.naturalWidth))throw Error('缺少插图');
  if([...document.fonts].some(f=>f.status==='error'))throw Error('缺少字体');
  if([...document.links].some(a=>!document.querySelector(a.hash)))throw Error('目录缺页');
  return [...document.querySelectorAll('.main')].map((el,i)=>{
   const {bottom}=el.getBoundingClientRect(),last=el.lastElementChild,prev=last.previousElementSibling;
   const end=last.getBoundingClientRect(),gap=end.top-prev.getBoundingClientRect().bottom;
   return {page:i+1,space:Math.round(gap),bottom:Math.round(bottom-end.bottom),
    wide:[...el.querySelectorAll('p,code,td,th,pre,h1,h2,h3')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.textContent.slice(0,20))};
  });
 });
 console.table(metrics);
 if(metrics.some(m=>m.bottom < -1||m.wide.length))throw Error('版面溢出');
 await pg.pdf({path:base+'.pdf',format:'A4',preferCSSPageSize:true,printBackground:true,tagged:true,outline:true});
}finally{await browser.close()}
