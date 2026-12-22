// 运行 node tests/outline-width.cjs，WEBKIT=1 切换浏览器。用浏览器自身解码截图。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const file = pathToFileURL(path.join(__dirname, '../specimen.html')).href;

async function measure(page, card, dpr) {
  // WebKit 在截图边界处会截断外延蒙版。先截取视口，再按元素在设备像素网格中的位置取样。
  const box = await card.boundingBox();
  const png = await page.screenshot({ animations: 'disabled' });
  return page.evaluate(async ({ data, dpr, box }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    const x = Math.round((box.x-2)*dpr), y = Math.round((box.y-2)*dpr);
    const w = canvas.width = Math.round((box.x+box.width+2)*dpr)-x;
    const h = canvas.height = Math.round((box.y+box.height+2)*dpr)-y;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, -x, -y);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // 分数倍率下可能没有一个像素被完全覆盖。固定黑线白底，按像素覆盖量积分。
    const scan = (x, y, dx, dy) => Array.from({ length: Math.ceil(6*dpr) },
      (_, i) => pixels[4 * ((y + i*dy)*w + x + i*dx)]);
    const edges = [scan(w>>1, 0, 0, 1), scan(w>>1, h-1, 0, -1),
      scan(0, h>>1, 1, 0), scan(w-1, h>>1, -1, 0)];
    return edges.map(line => line.reduce((sum, red) => sum + (255-red)/255, 0));
  }, { data: png.toString('base64'), dpr, box });
}

// 短边取整后像素数相同的胶囊仍有不同的端帽半径。积分横截面，核对实际的短边和缓存复用。
async function checkFractionalCaps(page, dpr) {
  const errors = await page.evaluate(async () => {
    const opts = { law:'cubic-g3', alpha:27, segs:4, fitMode:'arc', optimize:true };
    const errors = [];
    for (const vertical of [false, true]) for (const size of [41, 41.0625]) {
      const w = vertical ? size : 144, h = vertical ? 144 : size;
      const tile = smoothCoverageTile(w, h, 12, opts, true, 2, 1);
      if (!tile) throw new Error('胶囊蒙版缺失');
      const image = new Image();
      image.src = tile.outer.match(/url\("([^"]+)"\)/)[1];
      await image.decode();
      const canvas = document.createElement('canvas');
      const W = canvas.width = image.width, H = canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const line = vertical ? ctx.getImageData(0, H>>1, W, 1) : ctx.getImageData(W>>1, 0, 1, H);
      let width = 0;
      for (let i = 3; i < line.data.length; i += 4) width += line.data[i]/255;
      errors.push(Math.abs(width - size*devicePixelRatio));
    }
    return errors;
  });
  assert.ok(errors.every(v => v < .01), '胶囊短边误差 ' + dpr+'× '+errors.join(' '));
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
    const edges = await measure(page, item, dpr);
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
    .palette-card.active > :not([data-smooth-outline]) {opacity:0}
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

// 独立组件的 1 px 内描边必须在大面板上保持连续，不能只验证小控件的蒙版。
async function checkPanel(page, dpr) {
  await page.goto('about:blank');
  await page.setContent(`
    <style>body {margin:0;background:white} #panel {width:600px;height:480px;--ct-stroke:black}</style>
    <div id="panel" data-continuous="25.6" data-continuous-stroke="1"></div>
  `);
  await page.addScriptTag({ path: path.join(__dirname, '../src/continuous-ui.global.js') });
  const { width, height } = await page.locator('#panel').boundingBox();
  for (const law of ['cubic-g3', 'cubic-g2', 'exp-default']) {
    await page.evaluate(law => { ContinuityUI.bindContinuousUI(document, { law }); }, law);
    // 左上角紧贴视口，右下角留出抗锯齿像素，避免截图裁掉部分描边。
    const png = await page.screenshot({ clip:{ x:0, y:0, width:width+20, height:height+20 } });
    const widths = await page.evaluate(async ({data, width, height}) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      const w = Math.round(width*devicePixelRatio), h = Math.round(height*devicePixelRatio);
      const result = [];
      for (const right of [false, true]) for (const bottom of [false, true]) {
        const ink = (x, y) => {
          if (right) x = w-1-x;
          if (bottom) y = h-1-y;
          return x<0 || y<0 ? 0 : 1-pixels[4*(y*image.width+x)]/255;
        };
        // 两条相邻对角线的像素中心沿法线相隔 1/√2 个设备像素。
        let diagonal = 0, edge = 0;
        for (let i = -2; i < Math.ceil(26*devicePixelRatio); i++) {
          diagonal += ink(i, i) + ink(i, i+1);
          edge += right === bottom ? ink(i, h>>1) : ink(w>>1, i);
        }
        result.push(edge, diagonal/Math.SQRT2);
      }
      return result;
    }, {data:png.toString('base64'), width, height});
    assert.ok(widths.every(v => Math.abs(v-dpr) < .08), [law, dpr+'×', ...widths.map(v => v.toFixed(3))].join(' '));
  }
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
    await page.addStyleTag({ content: `
      .palette-card {width:194px;height:65px;background:white!important;transition:none!important}
      .palette-card:is(.active,:hover) > [data-smooth-outline] {--sc-ink:black!important;transition:none!important}
    ` });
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
    if (!Number.isInteger(dpr)) {
      await checkFractionalCaps(page, dpr);
      await checkFractionalEdges(page, dpr);
    }
    await checkPanel(page, dpr);
    console.log(browser.browserType().name(), dpr+'× 描边通过');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  try {
    for (const dpr of [.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 3]) await check(browser, dpr);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
