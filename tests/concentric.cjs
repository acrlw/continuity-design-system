// Follow the visible panel, even across header, scrolling and footer wrappers.
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit, firefox} = require('playwright');
const settings = '#settings-popover';
const actions = ['#btn-set-back','#btn-close-settings','#btn-set-sync-lab','#btn-set-reset-corners'];
const settle = page => page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));

// Layout boxes alone miss off-centre paths and native <small> font scaling.
async function checkRow(page, title, action, buttons, tolerance=.6) {
  const result=await page.evaluate(({title,action,buttons})=>{
    const center=el=>{const b=el.getBoundingClientRect();return b.top+b.height/2};
    const row=document.querySelector(title), reference=center(row);
    const style=el=>[getComputedStyle(el).fontSize,getComputedStyle(el).lineHeight];
    const text=action&&document.querySelector(action);
    return {
      type:style(row),other:text&&style(text),offset:text&&center(text)-reference,
      overflow:row.scrollWidth-row.clientWidth,
      icons:buttons.map(selector=>{
        const el=document.querySelector(selector),svg=el.querySelector('svg:not([data-smooth-outline])');
        const {x,y,width,height}=svg.getBBox();
        const ink=new DOMPoint(x+width/2,y+height/2).matrixTransform(svg.getScreenCTM());
        return {selector,height,offset:ink.y-reference,target:center(el)-reference};
      })
    };
  },{title,action,buttons});
  const message=title+' '+JSON.stringify(result);
  if(action){
    assert.deepEqual(result.other,result.type,message);
    assert.ok(Math.abs(result.offset)<=1,message);
  }
  assert.ok(result.overflow<=1,message);
  for(const icon of result.icons)
    assert.ok(icon.height>0&&Math.abs(icon.offset)<=tolerance&&Math.abs(icon.target)<=.6,message);
}

// These marks are single, uniformly scaled strokes with round caps. Include
// the stroke in the edges and estimate ink distribution by equal arc lengths.
function strokeProfile(button) {
  const line=button.querySelector('.ds-tool-face svg:not([data-smooth-outline]) path');
  const matrix=line.getScreenCTM(),length=line.getTotalLength(),samples=201;
  const rect=button.closest('.ds-toolbar').getBoundingClientRect(),mid=rect.top+rect.height/2;
  const stroke=parseFloat(getComputedStyle(line).strokeWidth)*matrix.d;
  const {y,height}=line.getBBox(),top=y*matrix.d+matrix.f-mid-stroke/2;
  const ys=Array.from({length:samples},(_,i)=>
    line.getPointAtLength(length*(i+.5)/samples).matrixTransform(matrix).y-mid);
  return {top,bottom:top+height*matrix.d+stroke,weight:length*matrix.d*stroke,
    mean:ys.reduce((a,b)=>a+b,0)/samples,median:ys.sort((a,b)=>a-b)[Math.floor(samples/2)]};
}

async function checkFormatGroups(page) {
  const selectors=['bold','italic','underline','left','center','right'].map(id=>'[data-format="'+id+'"]');
  await checkRow(page,'#demo-format-bar',null,selectors,.25);
  const marks=await Promise.all(selectors.map(s=>page.locator(s).evaluate(strokeProfile)));
  // Centred boxes alone miss a short, top-heavy paragraph group next to B/I/U.
  for(const edge of ['top','bottom']){
    const ys=marks.map(m=>m[edge]);
    assert.ok(Math.max(...ys)-Math.min(...ys)<.2,'Format '+edge+' edges, CSS px: '+ys);
  }
  const centre=group=>group.reduce((s,m)=>s+m.mean*m.weight,0)/group.reduce((s,m)=>s+m.weight,0);
  const gap=centre(marks.slice(0,3))-centre(marks.slice(3));
  assert.ok(Math.abs(gap)<.4,'Format group stroke offset, CSS px: '+gap);
}

async function checkEdges(page, frame, selectors) {
  const values=await page.evaluate(({frame, selectors})=>{
    const parent=document.querySelector(frame), outer=parent._scGeometry;
    const a=parent.getBoundingClientRect();
    return selectors.map(selector=>{
      const el=toolFace(parent.querySelector(selector)), inner=el._scGeometry;
      const b=el.getBoundingClientRect();
      return {selector,x:Math.min(b.left-a.left,a.right-b.right),y:Math.min(b.top-a.top,a.bottom-b.bottom),
        gap:outer.gap,inset:inner.t-outer.t,extent:outer.d-inner.d,
        painted:!!(el.style.clipPath||el.style.webkitMaskBoxImage||el.style.webkitMaskBoxImageSource),
        shared:!inner.cap&&inner.law===outer.law&&inner.degree===outer.degree&&inner.alpha===outer.alpha,
        fits:b.height>=2*inner.d-.01&&el.scrollWidth<=el.clientWidth+1};
    });
  },{frame,selectors});
  for(const v of values){
    const msg=frame+' '+JSON.stringify(v);
    // A scroller can stop half a CSS pixel before its fractional content edge.
    assert.ok(v.gap>0&&Math.abs(v.x-v.gap)<.55&&Math.abs(v.y-v.gap)<.55,msg);
    assert.ok(v.painted&&v.shared&&v.fits&&Math.abs(v.extent-v.gap)<.001&&Math.abs(v.inset-v.gap)<.001,msg);
  }
}

async function checkNavigation(page,touch) {
  const act=id=>touch?page.locator(id).tap():page.locator(id).click();
  const reset='#btn-set-reset-all',confirm='#btn-set-confirm-reset',cancel='#btn-set-cancel-reset';
  const theme=()=>page.locator('html').getAttribute('data-theme');
  await page.evaluate(()=>setTheme('studio-dark'));
  const trigger=await page.locator(reset).boundingBox();
  await act(reset);
  await settle(page);
  assert.equal(await theme(),'studio-dark');
  assert.ok(await page.locator(cancel+':focus').count());
  await checkEdges(page,settings,[confirm,cancel]);
  const action=await page.locator(confirm).boundingBox();
  assert.ok(action.x+action.width<=trigger.x,'A second tap must not reset all settings');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator(reset+':focus').count());
  await act(reset);
  await act(cancel);
  assert.equal(await theme(),'studio-dark');
  await act(reset);
  await act(confirm);
  assert.equal(await theme(),'apple-porcelain');
  await act('[data-set-goto=corners]');
  await settle(page);
  const scale=page.locator('#set-cscale-val');
  assert.ok(await scale.isHidden());
  await page.evaluate(()=>setPageCorner({scale:1.12}));
  assert.ok(await scale.isVisible());
  assert.equal(await scale.textContent(),'1.12×');
  await act('#btn-set-reset-corners');
  assert.ok(await scale.isHidden());
  assert.equal(await page.evaluate(()=>pageCornerCfg.scale),1);
  await page.evaluate(()=>clearSettingsFeedback());
  await settle(page);
  const back=page.getByRole('button',{name:'返回上一层',exact:true});
  const hit=await back.boundingBox();
  const face=await back.locator('.ds-tool-face').boundingBox();
  const heading=await page.locator('#set-head-title').boundingBox();
  const panel=await page.locator(settings).boundingBox();
  assert.ok(Math.abs(heading.x+heading.width/2-panel.x-panel.width/2)<.55);
  assert.ok(hit.width>=59&&hit.height===(touch?44:32)&&face.width===hit.height);
  const point={position:{x:hit.width-2,y:hit.height/2}};
  if(touch)await back.tap(point);
  else await back.click(point);
  assert.ok(await page.locator('[data-set-goto=corners]:focus').count());
  assert.equal(await page.locator(settings).getAttribute('data-view'),'root');
  const glyphs=await page.locator('.reset-action').evaluateAll(items=>items.map(b=>({
    name:b.getAttribute('aria-label'),tip:b.hasAttribute('data-tooltip'),
    icon:b.querySelector('svg[aria-hidden=true] use')?.getAttribute('href'),text:b.textContent.trim()
  })));
  assert.ok(glyphs.length>=9);
  assert.equal(glyphs.filter(g=>g.name==='恢复主题强调色').length,2);
  assert.equal(new Set(glyphs.map(g=>g.name)).size,glyphs.length-1);
  assert.ok(glyphs.every(g=>g.name&&g.tip&&g.icon==='#reset-mark'&&!g.text));
}

async function checkLocalResets(page,touch) {
  await checkRow(page,'#demo-toolbar-width-seg',null,['#demo-aligned-action']);
  const apply=page.locator('#cp-apply-accent'),reset=page.locator('#cp-reset-accent');
  await apply.scrollIntoViewIfNeeded();
  const position=()=>apply.evaluate(el=>[el.offsetLeft,el.offsetTop,el.offsetHeight]);
  const before=await position();
  assert.ok(await reset.isDisabled() && await reset.isHidden());
  if(touch)await apply.tap();
  else await apply.click();
  await settle(page);
  assert.ok(await reset.isVisible());
  assert.deepEqual(await position(),before);
  await checkRow(page,'#cp-apply-accent',null,['#cp-reset-accent']);
  const hit=await reset.boundingBox();
  assert.equal(hit.width,touch?44:32);
  assert.equal(hit.height,before[2]);
  await reset.focus();
  await page.keyboard.press('Enter');
  assert.ok(await apply.evaluate(el=>el===document.activeElement));
  assert.ok(await reset.isHidden());
  assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--accent')),'');
}

// A solitary close glyph has room for a circle. The transparent square still
// catches a click in each corner, and only the face paints keyboard focus.
async function checkClose(page, frame, touch) {
  const button=page.locator(frame+' .panel-close');
  if(!touch)await button.hover();
  const info=await button.evaluate(el=>{
    const face=el.querySelector('.ds-tool-face'),g=face._scGeometry;
    const b=el.getBoundingClientRect(),f=face.getBoundingClientRect(),outer=el.closest('.modal-dialog,.inspector-drawer').getBoundingClientRect();
    return {
      target:[b.width,b.height],visible:[f.width,f.height],law:g.law,cap:g.cap,
      origin:[f.left-b.left,f.top-b.top],gap:[outer.right-f.right,f.top-outer.top],
      clickable:[b.left+1,b.right-1].every(x=>[b.top+1,b.bottom-1].every(y=>el.contains(document.elementFromPoint(x,y)))),
      base:getComputedStyle(el).backgroundColor,fill:getComputedStyle(face).backgroundColor,
    };
  });
  const size=touch?44:32,diameter=touch?32:28,margin=(size-diameter)/2;
  assert.deepEqual(info.target,[size,size]);
  assert.deepEqual(info.visible,[diameter,diameter]);
  assert.deepEqual(info.origin,[margin,margin]);
  assert.ok(info.gap[0]>=19.9&&Math.abs(info.gap[0]-info.gap[1])<.55,JSON.stringify(info));
  assert.ok(info.law==='circle'&&info.cap&&info.clickable,JSON.stringify(info));
  assert.equal(info.base,'rgba(0, 0, 0, 0)');
  if(!touch)assert.notEqual(info.fill,info.base);
  await page.keyboard.press('Tab');
  await button.focus();
  assert.ok(await button.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).boxShadow==='none'&&
    getComputedStyle(el).outlineStyle==='none'&&el.firstElementChild.hasAttribute('data-focus-edge')&&
    getComputedStyle(el.firstElementChild,'::after').clipPath!=='none'),frame);
  if(!touch&&frame==='#destroy-modal-wrap'&&page.context().browser().browserType().name()==='chromium'){
    await page.emulateMedia({forcedColors:'active'});
    assert.ok(await button.evaluate(el=>getComputedStyle(el).outlineStyle==='solid'&&getComputedStyle(el).outlineWidth==='2px'));
    await page.emulateMedia({forcedColors:'none'});
  }
  const point={position:{x:1,y:1}};
  if(touch)await button.tap(point);
  else await button.click(point);
  await button.waitFor({state:'hidden',timeout:2500});
}

// Regression independent of the path metadata. Isolate the original masks in
// black and green. Compare their visible supporting lines across all four arcs.
async function measureCorners(page) {
  const style=await page.addStyleTag({content:
    'body>:not(#settings-wrap){visibility:hidden!important}body,html{background:white!important}'+
    '#settings-wrap{filter:none!important}#settings-popover{background:black!important}'+
    '#settings-popover :is(.set-head,.set-foot-bar) :is(button:not(.set-back-btn),.ds-tool-face){background:lime!important;color:transparent!important}'+
    '#settings-popover [data-smooth-outline],#settings-popover button svg{visibility:hidden!important}'});
  try {
    const png=await page.locator(settings).screenshot({scale:'device'});
    return await page.evaluate(async base64=>{
      const image=new Image();
      image.src='data:image/png;base64,'+base64;
      await image.decode();
      const canvas=document.createElement('canvas'),w=canvas.width=image.width,h=canvas.height=image.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      const pixels=ctx.getImageData(0,0,w,h).data;
      return ['TL','TR','BL','BR'].map(corner=>{
        const outer=[],inner=[],side=40*devicePixelRatio;
        for(let y=0;y<side;y++)for(let x=0;x<side;x++){
          const i=4*((corner.endsWith('L')?x:w-x-1)+(corner.startsWith('T')?y:h-y-1)*w);
          if(pixels[i]<128)outer.push([x,y]);
          if(pixels[i+1]-pixels[i]>127)inner.push([x,y]);
        }
        const widths=Array.from({length:19},(_,i)=>{
          const theta=i*Math.PI/36,c=Math.cos(theta),s=Math.sin(theta);
          const support=points=>Math.min(...points.map(([x,y])=>x*c+y*s));
          return (support(inner)-support(outer))/devicePixelRatio;
        });
        return {corner,min:Math.min(...widths),max:Math.max(...widths)};
      });
    },png.toString('base64'));
  } finally {await style.evaluate(el=>el.remove());}
}

async function check(browser,touch) {
  const page=await browser.newPage({viewport:touch?{width:320,height:740}:{width:1240,height:1152},
    hasTouch:touch,deviceScaleFactor:touch?1.5:2,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>route.abort());
  const open=async view=>{
    await page.evaluate(view=>toggleSettings(true,view),view);
    await settle(page);
    await page.locator('#set-pages').evaluate(el=>{ el.scrollTop=el.scrollHeight; });
    await settle(page);
  };
  try{
    await page.goto(pathToFileURL(join(__dirname,'../specimen.html')).href);
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(()=>document.fonts.ready);
    await checkLocalResets(page,touch);
    await checkRow(page,'#sc-method',null,['#sc-models-toggle','#sc-svg-choice'],.25);
    await checkFormatGroups(page);
    await checkRow(page,'.sc-float-bar',null,['#sc-tb-comb','#sc-tb-inner','#sc-tb-settings']);
    // The longest tooth can centre the bounds while most of the comb sits low.
    const comb=await page.locator('#sc-tb-comb').evaluate(strokeProfile);
    assert.ok(Math.abs(comb.median)<.5,'Comb stroke median, CSS px: '+comb.median);
    await page.locator('#sc-tb-settings').click();
    await settle(page);
    await checkRow(page,'.sc-fp-head > span','#sc-fp-close',[]);
    await page.locator('#sc-fp-close').click();
    await open('root');
    await checkRow(page,'#set-head-title',null,['#btn-set-reset-all','#btn-close-settings']);
    await checkEdges(page,settings,['#btn-close-settings','.set-quick-tile:first-child','.set-quick-tile:last-child']);
    await checkNavigation(page,touch);
    for(const view of ['type','density','color']){
      await open(view);
      if(view==='type'){
        const btn=page.locator('#set-font-host button');
        assert.equal(await btn.locator('.ds-select-val').textContent(),'MiSans + Fira Sans');
        assert.match(await btn.getAttribute('aria-label'),/MiSans \+ Fira Sans（现代几何）/);
        assert.ok(await btn.locator('.ds-select-val').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await btn.click();
        assert.match(await page.locator('#ds-select-portal .selected').textContent(),/现代几何/);
        await page.keyboard.press('Escape');
        await settle(page);
      }
      await checkRow(page,'#set-head-title',null,actions.slice(0,2));
      await checkEdges(page,settings,[...actions.slice(0,2),'.set-page.active>.set-section-box:last-child']);
    }
    await open('corners');
    await checkRow(page,'#set-head-title',null,actions.slice(0,2));
    const label=page.locator('.set-field-label > small').first();
    assert.ok(await label.evaluate(el=>getComputedStyle(el).fontSize===getComputedStyle(el.parentElement).fontSize));
    if(touch){
      const larger=await page.addStyleTag({content:':root{--type-sm:16px!important;--type-note:16px!important}'});
      await settle(page);
      await checkRow(page,'#set-head-title',null,actions.slice(0,2));
      assert.ok(await label.evaluate(el=>{
        const range=document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length===1&&el.parentElement.scrollWidth<=el.parentElement.clientWidth+1;
      }));
      await larger.evaluate(el=>el.remove());
      await open('corners');
    }
    await checkEdges(page,settings,actions);
    assert.ok(await page.locator('#btn-set-back').evaluate(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'&&
      getComputedStyle(el).borderTopWidth==='0px'&&!el.querySelector('[data-smooth-outline]')));
    await checkEdges(page,'.set-section-box:has(.set-corner-preview)',['.set-corner-preview']);
    if(touch){
      const viewport=page.locator('#set-pages');
      const clips=[];
      for(const position of [0,.5,1]){
        await viewport.evaluate((el,p)=>{el.scrollTop=Math.round((el.scrollHeight-el.clientHeight)*p)},position);
        await settle(page);
        clips.push(await viewport.evaluate(el=>el.style.clipPath));
      }
      assert.ok(clips.every(c=>c.startsWith('path('))&&new Set(clips).size===3);
      assert.ok(await page.locator('#set-corner-prev-title').evaluate(el=>
        el.scrollWidth<=el.clientWidth+1 && getComputedStyle(el).textOverflow!=='ellipsis'));
    }
    if(!touch){
      await page.evaluate(()=>document.activeElement.blur());
      const measured=await measureCorners(page);
      for(const sample of measured)assert.ok(sample.min>=13.3&&sample.max<=14.7,JSON.stringify(measured));
      const title=await page.locator('#set-head-title').boundingBox();
      for(const id of actions){
        const button=page.locator(id);
        await button.hover();
        if(id==='#btn-set-back')assert.ok(await button.evaluate(el=>getComputedStyle(toolFace(el)).backgroundColor!=='rgba(0, 0, 0, 0)'));
        await checkEdges(page,settings,actions);
        await page.mouse.down();
        await checkEdges(page,settings,actions);
        await page.mouse.move(title.x+4,title.y+4);
        await page.mouse.up();
        // Reverse tabbing out of the first action dismisses this popover.
        await page.locator('#btn-close-settings').focus();
        await page.keyboard.press('Shift+Tab');
        await button.focus();
        assert.ok(await button.evaluate(el=>el.matches(':focus-visible')&&toolFace(el).hasAttribute('data-focus-edge')),id);
      }
      const failures=await page.evaluate(selectors=>{
        const frame=document.querySelector('#settings-popover'),original={...pageCornerCfg},fail=[];
        const draw=opts=>{Object.assign(pageCornerCfg,opts);refreshSmoothRegion(frame)};
        for(const law of Object.keys(SMOOTH_LAWS))for(const scale of [.75,1,1.25]){
          draw({...selectCornerLaw(law),scale});
          const g=frame._scGeometry;
          const safe=getSmoothInsetLimit(g.w,g.h,g)*(1-1e-8)>g.gap&&g.d>g.gap;
          for(const s of selectors){
            const inner=toolFace(frame.querySelector(s))._scGeometry;
            if(inner.law!==law||inner.t!==(safe?g.gap:0)||!(inner.d>0&&inner.d<=inner.h/2))
              fail.push([s,law,scale,safe,inner.d,inner.t]);
          }
        }
        for(const nest of ['scaled','same','offset']){
          draw({...original,nest});
          const g=frame._scGeometry;
          if(selectors.some(s=>toolFace(frame.querySelector(s))._scGeometry.t!==(nest==='offset'?g.gap:0)))fail.push(nest);
        }
        return fail;
      },actions);
      assert.deepEqual(failures,[]);
      assert.deepEqual(await page.evaluate(()=>concentricRectInset(29.6,15.6,28,getEffectiveCornerOpts())),{d:14,inset:15.6});
      console.log(browser.browserType().name(),'settings 14px measured',measured.map(x=>[+x.min.toFixed(2),+x.max.toFixed(2)]));
    }
    await page.evaluate(()=>{toggleSettings(false);openModal('normal')});
    if(touch)await page.setViewportSize({width:390,height:740});
    await settle(page);
    await checkEdges(page,'#modal-dialog',['#modal-foot button:last-of-type']);
    await checkClose(page,'#modal-dialog',touch);
    await page.evaluate(()=>{closeOverlays();document.querySelector('#btn-rec-destroy').click()});
    await settle(page);
    await checkEdges(page,'#destroy-modal-wrap .modal-dialog',['#btn-destroy-ok']);
    await checkClose(page,'#destroy-modal-wrap',touch);
    await page.evaluate(()=>{closeOverlays();openCmdPalette()});
    await settle(page);
    await checkEdges(page,'#cmd-dialog',['#cmd-close']);
    await page.evaluate(()=>{closeOverlays();document.querySelector('.swatch').click()});
    await settle(page);
    await checkRow(page,'#insp-title',null,['#btn-close-drawer']);
    await checkClose(page,'#inspector-drawer',touch);
    await page.evaluate(()=>{closeInspector();const button=document.querySelector('#btn-toggle-pop');
      button.scrollIntoView({behavior:'instant',block:'center'});button.click()});
    await settle(page);
    await checkEdges(page,'#demo-popover',['button']);
    await checkEdges(page,'.state-card:has(#state-retry)',['#state-retry']);
    await checkEdges(page,'#a11y-sandbox',['#btn-test-trap']);
    await checkEdges(page,'.card:has(> .ds-notice)',['.ds-notice:last-of-type']);
    await checkEdges(page,'.card:has(#ellipsis-demo-box)',['#ellipsis-demo-box']);
    await checkEdges(page,'.card:has(.ds-accordion)',['#demo-fold-2']);
    assert.deepEqual(errors,[]);
  }finally{await page.close()}
}
(async()=>{
  const browser=process.env.FIREFOX?await firefox.launch():process.env.WEBKIT?await webkit.launch():
    await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try{await check(browser,false);await check(browser,true);}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
