// 运行 node tests/outline-width.cjs，WEBKIT=1 切换浏览器。用浏览器自身解码截图。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const file = pathToFileURL(path.join(__dirname, '../specimen.html')).href;

async function measure(page, card, dpr, highContrast = false) {
  const { x, y, width, height } = await card.boundingBox();
  // 给浏览器保留周围的合成区域，避免截图边界截断相邻控件的外延蒙版。
  const pad = highContrast ? 24 : 5;
  const clip = { x: Math.floor(x)-pad, y: Math.floor(y)-pad,
    width: width+2*pad+1, height: height+2*pad+1 };
  const png = await page.screenshot({ clip, animations: 'disabled' });
  return page.evaluate(async ({ data, dpr, highContrast, pad }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    const w = canvas.width = image.width, h = canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // 取直边中段。蓝色选中线和灰色悬停线的红通道都比卡片背景暗。
    const start = highContrast ? Math.round((pad-2)*dpr) : 0;
    const scan = (x, y, dx, dy) => Array.from({ length: Math.ceil((highContrast ? 6 : 9)*dpr) },
      (_, i) => pixels[4 * ((y + i*dy)*w + x + i*dx)]);
    const edges = [scan(w>>1, start, 0, 1), scan(w>>1, h-1-start, 0, -1),
      scan(start, h>>1, 1, 0), scan(w-1-start, h>>1, -1, 0)];
    const ink = highContrast ? 0 : Math.min(...edges.flat());
    // 用覆盖量计入半透明像素，避免将 1.5 px 的描边取整。
    return edges.map(line => {
      const bg = highContrast ? 255 : line.at(-1);
      return line.reduce((sum, red) => sum + Math.max(0, (bg-red)/(bg-ink)), 0);
    });
  }, { data: png.toString('base64'), dpr, highContrast, pad });
}

async function checkFractionalEdges(page, dpr) {
  await page.setViewportSize({ width: 1440, height: 980 });
  // 只增强对比度，保留实际位置、裁切、蒙版和玻璃模糊。黑白覆盖量可直接换算为线宽。
  await page.addStyleTag({ content: `
    .sc-canvas-shell, .sc-float-bar, .glass-stage, .glass-tile, .export-code-shell,
    .palette-strip > :not([data-smooth-outline]) {background:white!important; box-shadow:none!important}
    :is(.sc-canvas-shell,.sc-float-bar,.glass-tile,.export-code-shell,.palette-strip)
       > [data-smooth-outline] {--sc-ink:black!important}
  ` });
  for (const selector of ['.palette-strip', '#sc-canvas-shell', '.sc-float-bar',
    '.glass-tile.is-thin', '.glass-tile.is-control', '.export-code-shell']) {
    const item = page.locator(selector).first();
    await item.evaluate(el => el.scrollIntoView({ block:'center', behavior:'instant' }));
    const edges = await measure(page, item, dpr, true);
    const detail = [selector, dpr+'×', ...edges.map(v => v.toFixed(3))].join(' ');
    assert.ok(edges.every(value => Math.abs(value-dpr) < 0.2), detail);
  }
}

async function checkCornerCoverage(page, card, dpr) {
  if (dpr!==1 && dpr!==2) return;
  const caps = await page.evaluate(() => {
    const opts={law:'exp-default',alpha:.5,segs:16,fitMode:'arc',optimize:true};
    return [16,24].map(h=>{
      const tile=smoothCoverageTile(44,h,h/2,opts,true,0,1,true);
      return !!(tile?.outer && tile.line && tile.bold);
    });
  });
  assert.deepEqual(caps,[true,true],dpr+'× 小角度胶囊内缩丢失');
  if(dpr!==2)return;

  // 只放大颜色对比。将 194×65 配色卡对齐到整像素，测转角本身，避免把平移误差计入。
  await page.addStyleTag({content:`
    .palette-card.active {background:white!important;transition:none!important}
    .palette-card.active > :not([data-smooth-outline]) {opacity:0}
    .palette-card.active > [data-smooth-outline] {--sc-ink:black!important;transition:none!important}
  `});
  await card.evaluate(el=>{
    const r=el.getBoundingClientRect();
    el.style.left=(Math.ceil(r.x)-r.x)+'px';
    el.style.top=(parseFloat(el.style.top)+Math.ceil(r.y)-r.y)+'px';
  });
  const r=await card.boundingBox();
  const png=await page.screenshot({clip:{x:r.x-4,y:r.y-4,width:r.width+8,height:r.height+8},animations:'disabled'});
  const error=await card.evaluate(async(el,data)=>{
    const img=new Image();
    img.src='data:image/png;base64,'+data;
    await img.decode();
    const canvas=document.createElement('canvas');
    const w=canvas.width=img.width,h=canvas.height=img.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const rgba=ctx.getImageData(0,0,w,h).data;
    // 参考值由完整外框和内缩轮廓的像素面积之差计算，绕过缩图拼接和浏览器的蒙版合成。
    const g=el._scGeometry, pts=[];
    eachSmoothPoint(controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t),.00002,
      (x,y)=>pts.push([2*x+8,2*y+8]));
    const outer=smoothPixelArea(pts,w,h),inner=smoothPixelArea(smoothInnerPolygon(pts,3),w,h);
    let diff=0,total=0;
    for(let y=8;y<h-8;y++)for(let x=8;x<w-8;x++){
      if(Math.max(Math.min(x,w-1-x),Math.min(y,h-1-y))>2*g.d+8)continue;
      const i=y*w+x,ref=outer[i]-inner[i];
      diff+=Math.abs(1-rgba[4*i]/255-ref);
      total+=ref;
    }
    return diff/total;
  },png.toString('base64'));
  assert.ok(error<.01,'2× 配色卡四角描边的覆盖率误差 '+error);
}

async function check(browser, dpr) {
  const page = await browser.newPage({
    viewport: { width: 1142, height: 840 }, deviceScaleFactor: dpr, reducedMotion: 'reduce'
  });
  try {
    await page.route(/^https?:/, route => route.abort());
    await page.goto(file + '#sec-color');
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(() => document.fonts.ready);
    // 2× 时与截图中的 388 × 130 设备像素一致。分数倍率下让内外底色相同，
    // 避免把卡片底色的抗锯齿也算进描边。
    const background = Number.isInteger(dpr) ? '' : 'background:white!important';
    await page.addStyleTag({ content: '.palette-card { width:194px; height:65px; ' + background + ' }' });
    const cards = page.locator('#palette-gallery .palette-card');
    const active = page.locator('#palette-gallery .palette-card.active');
    const hover = cards.nth(4);
    await hover.hover();
    for (const shift of [0.25, 0.5]) {
      await cards.evaluateAll((items, shift) => {
        for (const el of items) {
          el.style.top = '0px';
          const y = el.getBoundingClientRect().top;
          el.style.top = (Math.ceil(y)-y+shift) + 'px';
        }
      }, shift);
      for (const [card, state, width] of [[active, '选中', 1.5], [hover, '悬停', 1]]) {
        const edges = await measure(page, card, dpr);
        const detail = [state, dpr+'×', shift+'px', ...edges.map(v => v.toFixed(3))].join(' ');
        assert.ok(edges.every(value => Math.abs(value-width*dpr) < 0.25), detail);
        assert.ok(Math.max(...edges)-Math.min(...edges) < 0.2, detail);
      }
    }
    await checkCornerCoverage(page, active, dpr);
    if (!Number.isInteger(dpr)) await checkFractionalEdges(page, dpr);
    console.log(browser.browserType().name(), dpr+'× 描边通过');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  try {
    for (const dpr of [2, 1, 1.25, 1.5, 3]) await check(browser, dpr);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
