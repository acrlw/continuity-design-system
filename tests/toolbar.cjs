// The rectangular native button and the smaller, continuously rounded face have different jobs.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');
const file = pathToFileURL(resolve(__dirname,'../specimen.html')).href;

async function check(browser, touch) {
  const width=touch?320:1360;
  const page=await browser.newPage({viewport:{width,height:780},deviceScaleFactor:1.25,
    hasTouch:touch,reducedMotion:touch?'reduce':'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>route.abort());
  page.setDefaultTimeout(5000);
  const at=q=>page.locator(q);
  const center=async q=>{
    await at(q).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  };
  const tip=at('#toolbar-hint');
  const name=()=>page.evaluate(()=>document.getElementById('toolbar-hint')?.firstChild.textContent ?? null);
  const bar='#demo-format-bar', bold=at('[data-format=bold]'), italic=at('[data-format=italic]');
  try {
    await page.goto(file+'#demo-format');
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(()=>document.fonts.ready);
    // Probe both sides of every shared edge, even in the unpainted corners of the faces.
    for(const selector of [bar,'#demo-toolbar-width-seg','#demo-adaptive-bar','#sc-view-seg','.sc-zoom',
      '.wb-titlebar .ds-tools','#dock-quick-themes','.floating-dock']){
      if(!await at(selector).isVisible())continue;
      if(!selector.includes('dock'))await center(selector);
      const misses=await at(selector).evaluate(el=>{
        const tools=[...el.querySelectorAll(':scope>button,:scope>a')].filter(b=>b.getClientRects().length);
        const rects=tools.map(b=>b.getBoundingClientRect());
        const misses=[];
        for(const [i,r] of rects.entries()){
          const face=tools[i].querySelector('.ds-tool-face').getBoundingClientRect();
          if(r.height<32||r.width<32||r.left<0||r.right>innerWidth||face.height>=r.height||!face.width)misses.push([i,'size',r.width,r.height]);
          const prev=rects[i-1];
          if(!prev||Math.abs(prev.top-r.top)>.25)continue;
          if(Math.abs(prev.right-r.left)>.1)misses.push([i,'gap',r.left-prev.right]);
          if(tools[i].matches('[data-format=left],#sc-tb-comb')){
            // A divider can favour one face even when the hit targets meet.
            const line=getComputedStyle(tools[i],'::before');
            const dx=line.transform==='none'?0:new DOMMatrix(line.transform).e;
            const x=r.left+parseFloat(line.left)+parseFloat(line.width)/2+dx;
            const other=tools[i-1].querySelector('.ds-tool-face').getBoundingClientRect();
            if(!(Math.abs(x-r.left)<.1&&Math.abs(x-other.right-(face.left-x))<.1))
              misses.push([i,'divider',x-other.right,face.left-x]);
          }
          for(const dx of [-1.5,1.5])for(const dy of [2,r.height/2,r.height-2]){
            const hit=document.elementFromPoint(r.left+dx,r.top+dy)?.closest('button,a');
            if(hit!==tools[dx<0?i-1:i])misses.push([i,dx,dy,hit?.id]);
          }
        }
        return misses;
      });
      assert.deepEqual(misses,[],selector+' at '+width+'px '+JSON.stringify(misses));
    }
    await center(bar);
    assert.equal(await at('.ds-tools [title],.tool-group [data-tooltip][title]').count(),0);
    assert.equal(await at(bar+' button[tabindex="0"]').count()+await at(bar+' button:not([tabindex])').count(),1);
    if(touch){
      await bold.tap();
      assert.equal(await bold.getAttribute('aria-pressed'),'true');
      await at('[data-format=right]').tap();
      await page.waitForTimeout(450);
      assert.equal(await name(),null);
      assert.equal(await at('#demo-format-text').evaluate(el=>el.style.textAlign),'right');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await at('#btn-toggle-settings').tap();
      await at('#settings-wrap.open').waitFor();
    }else{
      const a=await bold.boundingBox(), b=await italic.boundingBox();
      assert.deepEqual([a.width,a.height],[36,36]);
      assert.equal((await bold.locator('.ds-tool-face').boundingBox()).width,28);
      const x=a.x+a.width/2, y=a.y+a.height/2;
      // Use the real browser hit test with a controlled clock for the 400/0/300 ms boundaries.
      const now=Date.now();
      await page.clock.install({time:now});
      await page.clock.pauseAt(now+1000);
      await page.mouse.move(x,y);
      await page.clock.fastForward(399);
      assert.equal(await name(),null);
      await page.clock.fastForward(1);
      assert.equal(await name(),'粗体');
      assert.match(await tip.locator('kbd').textContent(),/^(⌘|Ctrl\+)B$/);
      assert.equal(await tip.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
      await page.mouse.move(b.x-1.5,y);
      assert.equal(await name(),'粗体');
      await page.mouse.move(b.x+1.5,y);
      assert.equal(await name(),'斜体');
      await page.mouse.move(x,y-60);
      assert.equal(await name(),null);
      await page.clock.fastForward(299);
      await page.mouse.move(x,y);
      assert.equal(await name(),'粗体');
      await page.mouse.move(x,y-60);
      await page.clock.fastForward(301);
      await page.mouse.move(b.x+1.5,y);
      assert.equal(await name(),null);
      await page.clock.fastForward(400);
      assert.equal(await name(),'斜体');
      await page.mouse.down();
      assert.equal(await name(),null);
      await page.mouse.up();
      await page.clock.fastForward(500);
      assert.equal(await name(),null);
      assert.equal(await italic.getAttribute('aria-pressed'),'true');
      assert.equal(await at('#demo-format-text').evaluate(el=>el.style.fontStyle),'italic');
      await page.mouse.move(x,y-60);
      await page.clock.resume();
      // An arrow moves focus without selecting. Executing the action is a separate step.
      await italic.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await name(),'下划线');
      assert.equal(await at('[data-format=underline]').getAttribute('aria-pressed'),'false');
      assert.ok(await at('[data-format=underline] .ds-tool-face').evaluate(el=>el.hasAttribute('data-focus-edge')));
      await page.keyboard.press('Space');
      assert.equal(await at('#demo-format-text').evaluate(el=>el.style.textDecorationLine),'underline');
      await page.keyboard.press('End');
      assert.equal(await name(),'右对齐');
      await page.keyboard.press('Enter');
      assert.equal(await at(bar+' [aria-pressed=true]').count(),3);
      await page.keyboard.press('Home');
      await page.keyboard.press('Escape');
      assert.equal(await name(),null);
      assert.ok(await bold.evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Tab');
      assert.ok(await at('#demo-format-text').evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Control+b');
      assert.equal(await bold.getAttribute('aria-pressed'),'true');
      assert.equal(await at('#demo-format-text').evaluate(el=>el.style.fontWeight),'bold');
      await at('#demo-format-text').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      await page.keyboard.press('Shift+Tab');
      assert.equal(await name(),'粗体');
      const tipBox=await tip.boundingBox(),tool=await bold.boundingBox();
      assert.ok(tipBox.y>=tool.y+tool.height&&tipBox.x>0&&tipBox.x+tipBox.width<width,'flip below the top edge');
    }
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(),width,'toolbar hit areas, controls and hints passed');
  }finally{await page.close();}
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try{await check(browser,false);await check(browser,true);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
