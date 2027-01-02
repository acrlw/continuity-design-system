// Phone viewport, real touch targets and the native top layer. Desktop resizing alone misses these.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
const box=(page,q)=>page.locator(q).boundingBox();

async function gestures(page){
  // Playwright's cross-browser touchscreen can tap. Use the Chrome touch stream for two fingers.
  const session=await page.context().newCDPSession(page);
  const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const r=await box(page,'#corner-svg'), x=r.x+r.width*.7, y=r.y+r.height*.25;
  const anchor=()=>page.locator('#corner-svg').evaluate((svg,{x,y})=>{
    const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM().inverse());
    return [p.x,p.y];
  },{x,y});
  const pinch=(type,radius)=>send(type,{id:1,x:x-radius,y},{id:2,x:x+radius,y});
  const zoom=()=>page.locator('#sc-zoom-reset').textContent();
  const vb=()=>page.locator('#corner-svg').getAttribute('viewBox');
  const home=await vb(),start=await anchor();
  await pinch('touchStart',40);
  for(const distance of [48,60,80])await pinch('touchMove',distance);
  await send('touchEnd');
  await frames(page);
  assert.equal(await zoom(),'200%');
  assert.ok((await anchor()).every((v,i)=>Math.abs(v-start[i])<1),'The point between the fingers should stay put');
  const before=await vb();
  await send('touchStart',{id:1,x,y});
  await send('touchMove',{id:1,x:x+36,y:y-14});
  await send('touchEnd');
  await frames(page);
  assert.notEqual(await vb(),before);
  assert.equal(await zoom(),'200%');
  await page.locator('#sc-zoom-reset').tap();
  assert.equal(await vb(),home);
  assert.equal(await zoom(),'100%');
  assert.equal(await page.locator('#corner-svg.is-panning').count(),0);
  await session.detach();
}

async function swipePage(page) {
  const session=await page.context().newCDPSession(page);
  const r=await box(page,'#corner-svg'), x=r.x+r.width/2, y=r.y+r.height/2;
  const send=(type,dy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:dy==null?[]:[{id:1,x,y:y+dy}]});
  const before=await page.evaluate(()=>{
    addEventListener('scrollend',()=>{window.swipeEnded=true;},{once:true});
    return scrollY;
  });
  await send('touchStart',40);
  for(const dy of [24,0,-24,-48,-48,-48])await send('touchMove',dy);
  await send('touchEnd');
  await page.waitForFunction(old=>window.swipeEnded&&scrollY>old+20,before);
  await session.detach();
}

async function check(page){
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route(/^https?:/,r=>r.abort());
  page.setDefaultTimeout(5500);
  const at=q=>page.locator(q);
  const tap=async q=>{await at(q).tap();await frames(page);};
  const align=async q=>{
    await at(q).evaluate(el=>scrollBy({top:el.getBoundingClientRect().top-8,behavior:'instant'}));
    await frames(page);
  };
  await page.goto(pathToFileURL(resolve(__dirname,'../specimen.html')).href+'#sec-icon');
  await page.waitForSelector('html[data-page-ready]');
  await page.evaluate(()=>document.fonts.ready);
  await tap('[data-istyle=duotone]');
  assert.equal(await at('[data-istyle=duotone]').getAttribute('aria-pressed'),'true');
  const overlays=await page.evaluate(()=>[...document.querySelectorAll('button,a[href],summary,label,input,[role=option]')]
    .filter(el=>el.getClientRects().length&&getComputedStyle(el).webkitTapHighlightColor!=='rgba(0, 0, 0, 0)')
    .map(el=>el.id||el.className||el.localName));
  assert.deepEqual(overlays,[],'Native tap overlays must not cover control faces');
  const sizes=[[402,724],[320,568],[390,844],[430,932],[568,320],[667,375],[844,390]];
  const resize=async(width,height)=>{await page.setViewportSize({width,height});await frames(page);};
  const expand='#sc-tb-expand';
  const overlayMark=at('#sc-tb-inner .ds-tool-face svg:not([data-smooth-outline]) path');
  const insetPath=await overlayMark.getAttribute('d');
  assert.ok(insetPath);
  const chrome=page.context().browser().browserType().name()==='chromium';
  for(const [width,height] of sizes){
    await resize(width,height);
    await align('#sc-canvas-shell');
    if(width===402&&chrome){
      await swipePage(page);
      await align('#sc-canvas-shell');
    }
    const problems=await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('#sc-view-seg button,.sc-zoom button,.floating-dock .dock-btn')];
      return buttons.filter(b=>{
        const r=b.getBoundingClientRect();
        if(!r.width)return false;
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return r.x<0||r.right>innerWidth||r.y<0||r.bottom>innerHeight||r.width<32||r.height<36||!b.contains(hit);
      }).map(b=>b.id||b.textContent.trim());
    });
    assert.deepEqual(problems,[],width+'px obscured buttons');
    const compact=await at('#sc-canvas-shell').evaluate(shell=>shell.clientWidth<480);
    const iconsOnly=await at('#sc-view-seg button').evaluateAll(nodes=>nodes.map(b=>{
      const svg=b.querySelector('svg');
      return !!b.getAttribute('aria-label')&&svg?.getBoundingClientRect().width>=18&&
        !b.querySelector('.ds-tool-face > span')?.offsetWidth;
    }));
    assert.deepEqual(iconsOnly,Array(7).fill(compact),width+'px canvas icon labels');
    if(compact) {
      const aligned=await at('.sc-float-bar').evaluate(bar=>{
        const frame=bar.getBoundingClientRect(), outer=bar._scGeometry;
        const faces=[...bar.querySelectorAll('.ds-tool-face')];
        return [faces[0],faces.at(-1)].every(el=>{
          const r=el.getBoundingClientRect(), inner=el._scGeometry;
          const side=Math.min(r.left-frame.left,frame.right-r.right);
          return inner.degree===outer.degree&&inner.alpha===outer.alpha&&inner.t===outer.gap&&
            [side,r.top-frame.top,frame.bottom-r.bottom].every(v=>Math.abs(v-inner.t)<.1);
        });
      });
      assert.ok(aligned,width+'px toolbar endpoints need the same profile and inset on both axes');
    }
    if(width<=480){
      const icons=await at('.floating-dock .dock-btn').evaluateAll(nodes=>nodes.map(n=>{
        const {width,height}=n.getBoundingClientRect();
        const svg=n.querySelector('svg');
        return [width,height,!!n.getAttribute('aria-label'),svg?.getBoundingClientRect().width>=18,!n.querySelector('.dock-label')?.offsetWidth];
      }));
      assert.deepEqual(icons,Array(5).fill([44,44,true,true,true]));
    }else{
      assert.equal(await at('.floating-dock .dock-label:visible').count(),4);
    }
    const size=await box(page,'#corner-svg .sc-edge');
    await tap(expand);
    assert.ok(await at('#sc-viewer').evaluate(el=>el.matches(':modal')));
    assert.equal(await at('#toolbar-hint').count(),0,'Touch focus must not open a tooltip');
    const big=await box(page,'#corner-svg .sc-edge');
    assert.ok(big.width>size.width,width+'px expansion should enlarge the outline');
    const viewToggle=at('#sc-tb-outline');
    assert.ok(await viewToggle.isVisible());
    if(width===390){
      assert.equal(await viewToggle.getAttribute('aria-pressed'),'true');
      await tap('#sc-tb-outline');
      assert.equal(await viewToggle.getAttribute('aria-pressed'),'false');
      await tap('#sc-tb-outline');
      assert.equal(await viewToggle.getAttribute('aria-pressed'),'true');
    }
    if(width===430){
      await at('[data-sview=rect]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await at('#sc-viewer #toolbar-hint').textContent(),'胶囊体');
      await tap('[data-sview=rect]');
      assert.equal(await at('#toolbar-hint').count(),0);
    }
    if(width===402&&chrome)await gestures(page);
    if(width===390||width===320){
      await resize(height,width);
      assert.ok(await at('[data-sview=capsule] .ds-tool-face > span').isVisible());
      await tap('#sc-tb-settings');
      assert.ok(await at('#sc-float-pop').isVisible());
      const side=await box(page,'#sc-float-pop'),canvas=await box(page,'#corner-svg');
      assert.ok(canvas.height>140 && canvas.x+canvas.width<=side.x,'Landscape settings should sit beside the shape');
      await page.keyboard.press('Escape');
      await frames(page);
      assert.ok(await at('#sc-float-pop').isHidden());
      assert.ok(await at('#sc-viewer').isVisible());
      await resize(width,height);
      assert.ok(await at('[data-sview=capsule] .sc-compact-icon').isVisible());
      await page.keyboard.press('Escape');
      await frames(page);
    }else await tap(expand);
    assert.ok(await at('#sc-viewer').isHidden());
    assert.equal(await at(expand).getAttribute('aria-pressed'),'false');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'sc-tb-expand');
    await align('#sc-canvas-shell');
    for(const view of ['ramp','corner','capsule','rect']){
      await tap('[data-sview="'+view+'"]');
      assert.equal((await overlayMark.getAttribute('d'))===insetPath,view!=='ramp',
        'Restore the original inset icon after the arc view');
      assert.equal(await at('[data-sview="'+view+'"]').getAttribute('aria-pressed'),'true');
      const name=at('#corner-stage-title span:first-child');
      assert.ok(await name.isVisible());
      assert.equal(await name.textContent(),{ramp:'缓入',corner:'单角',capsule:'胶囊',rect:'圆角正方形'}[view]);
      const outside=await at('#corner-svg').evaluate(svg=>{
        const r=svg.getBoundingClientRect();
        return [...svg.querySelectorAll('text,.comb-envelope,.sc-edge')].filter(el=>{
          const p=el.getBoundingClientRect();
          return p.width&&(p.left<r.left-1||p.right>r.right+1||p.top<r.top-1||p.bottom>r.bottom+1);
        }).map(el=>el.textContent||el.classList[0]);
      });
      assert.deepEqual(outside,[],width+'px '+view+' clipped');
    }
  }
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:402,height:724},deviceScaleFactor:2,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    await check(page);
    console.log(browser.browserType().name(),'手机画布、旋转、触摸反馈和底栏通过');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
