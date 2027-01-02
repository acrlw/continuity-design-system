// A notification is mounted repeatedly, often with exactly the same size.
// The first painted frame, not just a later resize, must have both outlines.
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit,firefox}=require('playwright');
const long='这份实验记录已移至归档。你可以在工作台中查看归档前的版本。';

function geometry() {
  const frame=document.querySelector('#toast'), text=frame.querySelector('.toast-text');
  const action=frame.querySelector('button');
  const box=frame.getBoundingClientRect(), rect=action?.getBoundingClientRect();
  const read=el=>{
    const {law,cap,d,t,degree}=el._scGeometry;
    const drawn=el.classList.contains('sc-active') && !!(el.style.clipPath.startsWith('path(')||
      (el.style.webkitMaskBoxImageSource||el.style.webkitMaskBoxImage||'').includes('url('));
    return {law,cap,d,t,degree,drawn};
  };
  return {
    fits:box.left>=11.9&&box.right<=innerWidth-11.9&&box.top>=0&&box.bottom<=innerHeight&&
      [frame,text,action].filter(Boolean).every(el=>el.scrollWidth<=el.clientWidth+1),
    outer:read(frame),inner:action&&read(action),height:rect?.height,
    stacked:rect&&rect.top>=text.getBoundingClientRect().bottom,
    gaps:rect&&[box.right-rect.right,box.bottom-rect.bottom,rect.left-box.left,rect.top-box.top]
  };
}

function verify(info,stacked,touch) {
  const {inner,outer,gaps}=info;
  assert.ok(info.fits&&outer.drawn&&inner.drawn&&!inner.cap&&!outer.cap,JSON.stringify(info));
  assert.equal(info.stacked,stacked,JSON.stringify(info));
  assert.ok(info.height>=(touch?44:32)-.1);
  for(const gap of [gaps[0],gaps[1],gaps[stacked?2:3]])assert.ok(Math.abs(gap-8)<.1,JSON.stringify(info));
  assert.equal(inner.law,outer.law);
  assert.equal(inner.degree,outer.degree);
  if(outer.law==='micro') {
    assert.equal(inner.t,0);
    assert.equal(inner.d,5);
  } else {
    assert.equal(inner.t,8,JSON.stringify(info));
    assert.ok(Math.abs(outer.d-inner.d-8)<.01);
  }
}

// Independent of the geometry metadata. At a symmetric corner, a 45° ray
// crosses an offset band along its normal. Integrate its pixel coverage at 2×.
async function diagonalInsets(frame,stacked) {
  const png=await frame.screenshot({scale:'device'});
  return frame.evaluate(async(el,{data,stacked})=>{
    const image=new Image();
    image.src='data:image/png;base64,'+data;
    await image.decode();
    const canvas=document.createElement('canvas');
    const w=canvas.width=image.width, h=canvas.height=image.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,w,h).data;
    const gap=(x,y,dx,dy)=>{
      let total=0;
      for(let i=0;i<20*devicePixelRatio;i++,x+=dx,y+=dy)total+=1-pixels[(y*w+x)*4]/255;
      return total*Math.SQRT2/devicePixelRatio;
    };
    return [gap(w-1,h-1,-1,-1),stacked?gap(0,h-1,1,-1):gap(w-1,0,-1,1)];
  },{data:png.toString('base64'),stacked});
}

async function check(browser,touch) {
  const page=await browser.newPage({viewport:{width:touch?320:1200,height:760},
    reducedMotion:'reduce',deviceScaleFactor:touch?2:1,hasTouch:touch});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>route.abort());
  page.setDefaultTimeout(6500);
  const show=(message,actionLabel='撤销')=>page.evaluate(({message,actionLabel})=>{
    showToast(message,{actionLabel,onAction(){},duration:60000});
  },{message,actionLabel});
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  try {
    await page.goto(pathToFileURL(join(__dirname,'../specimen.html')).href+'#sec-recovery');
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(()=>document.fonts.ready);
    await page.locator('#btn-rec-archive').focus();
    await page.keyboard.press('Enter');
    verify(await page.evaluate(geometry),false,touch);
    await page.locator('.toast-undo-btn').focus();
    await page.waitForSelector('.toast-undo-btn[data-focus-edge]');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-rec-archive');
    assert.ok(await page.locator('#toast').getByText('实验记录已恢复').isVisible());
    const plain=await page.evaluate(geometry);
    assert.ok(!plain.inner&&plain.fits&&plain.outer.drawn);
    for(const message of [long,long,'已归档\n可在工作台中查看']) {
      await show(message);
      verify(await page.evaluate(geometry),true,touch);
    }
    await show('artifact-'+('x'.repeat(88)),'重新下载完整数据集');
    verify(await page.evaluate(geometry),true,touch);
    await show('这份实验记录已移至归档，可在工作台查看');
    for(const width of [320,1200,320]) {
      await page.setViewportSize({width,height:760});
      await settle();
      verify(await page.evaluate(geometry),width===320,touch);
    }
    // Keep the first and last lines reachable at large text sizes. An action
    // can wrap independently, but must stay in view while the copy scrolls.
    const frame=page.locator('#toast'), copy=frame.locator('.toast-text');
    await page.setViewportSize({width:540,height:295});
    await frame.evaluate(el=>el.style.fontSize='28px');
    const expanded=long.repeat(4);
    await show(expanded,'重新下载并保留实验记录中的完整曲线数据');
    await settle();
    verify(await page.evaluate(geometry),true,touch);
    assert.equal(await copy.getAttribute('tabindex'),'0');
    assert.equal(await copy.textContent(),expanded);
    const action=frame.locator('button');
    const before=await action.boundingBox();
    assert.ok(before.height>=84,'the translated action must wrap');
    await copy.focus();
    await page.keyboard.press('End');
    await page.waitForFunction(()=>{
      const text=document.querySelector('#toast .toast-text');
      return text.scrollTop>0&&text.scrollTop+text.clientHeight>=text.scrollHeight-1;
    });
    assert.deepEqual(await action.boundingBox(),before);
    assert.notEqual(await frame.getAttribute('data-focus-edge'),null);
    await page.setViewportSize({width:390,height:844});
    await settle();
    verify(await page.evaluate(geometry),true,touch);
    assert.equal(await copy.getAttribute('tabindex'),null);
    await page.setViewportSize({width:320,height:568});
    await show(expanded,'');
    await settle();
    const notice=await page.evaluate(geometry);
    assert.ok(notice.fits&&!notice.inner);
    assert.equal(await copy.getAttribute('tabindex'),'0');
    await frame.evaluate(el=>el.style.removeProperty('font-size'));
    await show('已恢复','');
    assert.equal(await copy.getAttribute('tabindex'),null);
    assert.equal(await copy.evaluate(el=>el.scrollTop),0);
    await page.setViewportSize({width:320,height:760});
    if(touch)await page.addStyleTag({content:`
      body::before{content:"";position:fixed;inset:0;z-index:298;background:white;pointer-events:none}
      #toast{background:black!important}
      #toast button{background:white!important;color:transparent!important}
    `});
    for(const [message,stacked] of [[long,true],['已归档',false]]) {
      await show(message);
      const laws=await page.evaluate(()=>Object.keys(SMOOTH_LAWS));
      assert.ok(laws.length>=14);
      for(const law of laws) {
        await page.evaluate(law=>{
          Object.assign(pageCornerCfg,selectCornerLaw(law));
          refreshSmoothRegion(document.querySelector('#toast'));
        },law);
        const info=await page.evaluate(geometry);
        assert.equal(info.outer.law,law);
        verify(info,stacked,touch);
        if(touch&&['poly-g3','squircle-4','cubic-g2'].includes(law)){
          const gaps=await diagonalInsets(frame,stacked);
          assert.ok(gaps.every(value=>Math.abs(value-8)<.5),law+' diagonal gaps '+gaps);
        }
      }
    }
    assert.deepEqual(errors,[]);
  } finally {await page.close()}
}

(async()=>{
  const engine=process.env.FIREFOX?firefox:process.env.WEBKIT?webkit:chromium;
  const browser=await engine.launch(engine===chromium?{channel:process.env.CHANNEL||'chrome'}:{});
  try {
    for(const touch of [false,true])await check(browser,touch);
    console.log(engine.name(),'notification wrapping, nested curves, repeated mounting and undo passed.');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
