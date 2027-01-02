// Check rendered geometry and interaction, including the views at both sides of a reflow.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');

// Check painted shapes in the default specimen, including transient layers.
// A CSS fallback on an enhanced surface is fine. True circles have no corners.
function unboundCorners() {
  const missed=new Set();
  for(const el of document.querySelectorAll('body *')){
    if(!(el instanceof HTMLElement)||el.closest('[hidden],[inert],[data-smooth-outline]')||
       !el.offsetWidth||!el.offsetHeight||!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
    for(const pseudo of [null,'::before','::after']){
      if(!pseudo&&el.classList.contains('sc-active'))continue;
      const cs=getComputedStyle(el,pseudo);
      if(pseudo&&['none','normal'].includes(cs.content))continue;
      if(cs.visibility!=='visible'||cs.opacity==='0')continue;
      const clear='rgba(0, 0, 0, 0)';
      if(cs.backgroundColor===clear&&cs.backgroundImage==='none'&&cs.boxShadow==='none'&&
         (cs.borderTopWidth==='0px'||cs.borderTopColor===clear))continue;
      const w=pseudo?parseFloat(cs.width):el.offsetWidth, h=pseudo?parseFloat(cs.height):el.offsetHeight;
      const radii=['TopLeft','TopRight','BottomLeft','BottomRight'].map(corner=>{
        const value=cs['border'+corner+'Radius'];
        return value.endsWith('%')?parseFloat(value)*w/100:parseFloat(value);
      });
      if(!radii.some(r=>r>0)||(w===h&&radii.every(r=>r>=h/2)))continue;
      const name=el.id?'#'+el.id:el.localName+'.'+[...el.classList].join('.');
      missed.add(name+(pseudo||'')+' '+w+'×'+h);
    }
  }
  return [...missed];
}

async function check(page) {
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:/,route=>route.abort());
  page.setDefaultTimeout(5500);
  const at=q=>page.locator(q);
  const click=q=>at(q).click();
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>
    requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))))));
  const resize=async width=>{
    await page.setViewportSize({width,height:914});
    await settle();
  };
  await page.goto(pathToFileURL(resolve(__dirname,'../specimen.html')).href);
  await page.waitForSelector('html[data-page-ready]');
  await page.evaluate(()=>document.fonts.ready);
  const verifyCorners=async()=>assert.deepEqual(await page.evaluate(unboundCorners),[]);
  await settle();
  await verifyCorners();

  // Samples have absolute pixel positions. Re-enter after an offscreen resize and check both ends.
  const inspectSamples=async()=>{
    await at('#surface-proof').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await at('#proof-aligned .proof-box').first().waitFor();
    await settle();
    for(const id of ['proof-dom','proof-aligned']){
      assert.ok(await at('#'+id).evaluate(plane=>{
        const stage=plane.parentElement.getBoundingClientRect();
        const boxes=[...plane.querySelectorAll('.proof-box')];
        return boxes.length>=2&&boxes.every(el=>{
          const box=el.getBoundingClientRect();
          return box.left>=stage.left&&box.right<=stage.right;
        });
      }),id);
    }
  };
  await inspectSamples();

  // The magnified example and the export action must share the same icon and corner law.
  const ink=selector=>at(selector).evaluate(button=>{
    const icon=button.querySelector('.download-icon'),box=icon.getBoundingClientRect();
    const start=icon.getBBox().x-parseFloat(getComputedStyle(icon).strokeWidth)/2;
    const left=box.left-button.getBoundingClientRect().left+start*box.width/icon.viewBox.baseVal.width;
    return {left,d:button._scGeometry.d,law:button._scGeometry.law};
  });
  const original=await ink('#btn-download-sc-svg');
  assert.ok(Math.abs(original.left-11)<.25);
  await click('#ink-mode [data-ink="box"]');
  const byBox=await ink('.ink-button');
  assert.ok(Math.abs(byBox.left/2-13)<.25);
  await at('#ink-mode [data-ink="box"]').press('ArrowRight');
  const byStroke=await ink('.ink-button');
  assert.ok(Math.abs(byStroke.left/2-original.left)<.25);
  assert.equal(byStroke.law,original.law);
  assert.equal(byStroke.d,original.d);
  assert.equal(await at('#ink-mode [aria-pressed=true]').getAttribute('data-ink'),'stroke');

  // Label starts, units and values stay aligned in the expanded workspace.
  const axes=()=>at('.wb-tree-group,.wb-tree-item').evaluateAll(items=>{
    const coords=items.map(el=>[el.querySelector('span').getBoundingClientRect().x,
      el.querySelector('.num').getBoundingClientRect().right]);
    return coords.every(([start,end])=>end>start&&Math.abs(start-coords[0][0])<.5&&Math.abs(end-coords[0][1])<.5);
  });
  assert.ok(await axes());
  await click('#wb-btn-left');
  assert.equal(await at('[data-rail-node][aria-pressed=true]').getAttribute('data-rail-node'),'policy_infer()');
  await click('[data-rail-node="mujoco_step()"]');
  assert.equal(await at('#wb-vp-title').textContent(),'mujoco_step()');
  assert.equal(await at('[data-rail-node][aria-pressed=true]').getAttribute('data-rail-node'),'mujoco_step()');
  await click('#wb-btn-left');
  assert.ok(await at('.wb-left').isHidden());
  await click('#wb-btn-left');
  assert.ok(await axes());
  assert.equal(await at('.wb-tree-item[aria-pressed=true]').getAttribute('data-wnode'),'mujoco_step()');

  async function compareRows(){
    const result=await at('.ds-runs').evaluate(table=>{
      const badges=[...table.querySelectorAll('.run-label:not([hidden])')];
      const positions=badges.map(b=>b.getBoundingClientRect().right);
      const spacing=badges.map((b,i)=>b.closest('tr').querySelector('.run-state').getBoundingClientRect().left-positions[i]);
      const clipped=[...table.querySelectorAll('.run-name span')].filter(s=>s.scrollWidth>s.clientWidth+1).map(s=>s.textContent);
      return {positions,spacing,clipped};
    });
    assert.equal(result.positions.length,2);
    assert.ok(Math.abs(result.positions[0]-result.positions[1])<.5&&Math.min(...result.spacing)>=6);
    assert.deepEqual(result.clipped,[]);
  }
  await compareRows();

  const grid=mode=>click('[data-glay="'+mode+'"]');
  async function verifyGrid(expected){
    await settle();
    const data=await at('#grid12-layout').evaluate(grid=>{
      const rect=grid.getBoundingClientRect();
      const cells=[...grid.querySelectorAll('.grid12-zone')];
      return {
        width:grid.clientWidth, note:document.querySelector('#grid12-note').textContent,
        spans:cells.map(cell=>parseInt(cell.querySelector('.num').textContent)),
        fits:cells.every(cell=>{
          const box=cell.getBoundingClientRect();
          return box.left>=rect.left-.5&&box.right<=rect.right+.5&&cell.scrollWidth<=cell.clientWidth+1;
        })
      };
    });
    assert.ok(data.note.includes(data.width+' px')&&data.fits,JSON.stringify(data));
    if(expected)assert.deepEqual(data.spans,expected);
    return data.width;
  }
  await grid('studio');
  await verifyGrid([2,7,3]);
  await at('#grid12-mini').check();
  assert.equal(await verifyGrid([12,12,12]),320);
  await grid('gallery');
  await verifyGrid([12,12,12,12]);
  await at('#grid12-mini').uncheck();
  await verifyGrid([3,3,3,3]);
  await resize(768);
  await verifyGrid([6,6,6,6]);
  await grid('studio');
  await verifyGrid([3,9,12]);

  for(const width of [1920,1440,1200,1081,1080,1024,900,768,430,390,320]){
    await resize(width);
    await verifyGrid();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,'Page overflow at '+width);
    if(![1440,390,320].includes(width))continue;
    const tooSmall=await page.evaluate(()=>{
      // A specimen-specific web baseline. Print sizes, vector axes and mathematical indices are independent.
      const tree=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      const small=[];
      for(let node;node=tree.nextNode();){
        const el=node.parentElement;
        if(!node.textContent.trim()||el.closest('style,script,noscript,template,svg,math,[hidden],.sr-only,[inert],.pdf-paper,.pdf-page'))continue;
        if(!el.getClientRects().length||el.checkVisibility?.({visibilityProperty:true})===false)continue;
        if(parseFloat(getComputedStyle(el).fontSize)<12)small.push(node.textContent.slice(0,32));
      }
      return small.slice(0,10);
    });
    assert.deepEqual(tooSmall,[],'Small web text at '+width);
    if(width===320)await verifyCorners();
    await click('#btn-toggle-settings');
    const measure=()=>at('#settings-popover').evaluate(panel=>{
      const center=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2;};
      const x=center(panel.querySelector('#btn-close-settings'));
      const pages=panel.querySelector('#set-pages');
      const gutter=pages.offsetWidth-pages.clientWidth;
      return [...panel.querySelectorAll('.set-nav-chev')].map(icon=>x-center(icon)-gutter);
    });
    await settle();
    await verifyCorners();
    const before=await measure();
    assert.ok(before.length&&before.every(offset=>Math.abs(offset)<=.5),width+' · '+before);
    await at('[data-set-goto=type]').hover();
    assert.deepEqual(await measure(),before);
    await click('[data-set-goto=type]');
    assert.ok(await at('#btn-set-back:focus').count());
    await page.keyboard.press('Escape');
    assert.ok(await at('[data-set-goto=type]:focus').count());
    await page.keyboard.press('Escape');
    assert.ok(await at('#btn-toggle-settings:focus').count());
  }
  await compareRows();
  await click('#tbl-swap');
  assert.equal(await at('.run-label:visible').first().textContent(),'B');
  await at('#tbl-search').fill('no such run');
  assert.ok(await at('#tbl-hidden').evaluate(note=>
    note.getBoundingClientRect().right+4<document.querySelector('#tbl-unselect').getBoundingClientRect().left));
  await at('#tbl-search').fill('');
  await click('#tbl-swap');
  await compareRows();

  // One radio tab stop, a labelled switch and a real return path from the export dialog.
  const radio='#a11y-roving-seg [tabindex="0"]';
  const toggle=page.getByRole('switch',{name:'显示控件尺寸'});
  const log=at('#a11y-key-log');
  await at(radio).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await at(radio+':focus').textContent(),'平衡');
  assert.match(await log.textContent(),/平衡 · \d+ × \d+ px/);
  let forward='Tab';
  await page.keyboard.press(forward);
  // macOS WebKit can reserve Tab for text and menu fields. Use the platform's full navigation key.
  if(process.env.WEBKIT && process.platform==='darwin' && !await toggle.evaluate(el=>el===document.activeElement)){
    await at(radio).focus();
    forward='Alt+Tab';
    await page.keyboard.press(forward);
  }
  assert.ok(await toggle.evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.doesNotMatch(await log.textContent(),/px/);
  await page.keyboard.press(forward);
  await page.keyboard.press('Enter');
  await at('#modal-wrap[aria-modal=true]:not([inert])').waitFor();
  await settle();
  await verifyCorners();
  await page.keyboard.press('Escape');
  await at('#btn-test-trap:focus').waitFor();
  await click('#a11y-reset');
  assert.equal(await at(radio).textContent(),'低延迟');
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await inspectSamples();
  await click('#wb-btn-left');
  await click('[data-wnode="policy_infer()"]');
  assert.ok(await at('.wb-left').isHidden());
  assert.ok(await at('#wb-btn-left:focus').count());
  await resize(1440);
  assert.ok(await axes());

  const checkLegend=async (width,columns)=>{
    await resize(width);
    const counts=await at('#viz-key-legend button').evaluateAll(buttons=>buttons.map(b=>{
      const bounds=b.getBoundingClientRect();
      return buttons.filter(e=>Math.abs(e.getBoundingClientRect().top-bounds.top)<1).length;
    }));
    assert.deepEqual(counts,Array(6).fill(columns),String(width));
  };
  await checkLegend(320,3);
  await checkLegend(390,3);
  await checkLegend(1440,6);
  for(const theme of Object.keys(require('../spec.json').themes)){
    await page.evaluate(theme=>setTheme(theme),theme);
    await settle();
    const audit=await page.evaluate(()=>{
      const all=sel=>Array.from(document.querySelectorAll(sel));
      const lum=rgb=>rgb.match(/\d+/g).slice(0,3).map(Number).reduce((sum,n,i)=>{
        const c=n/255;
        return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
      },0);
      const lines=all('#viz-key > g > path:first-child');
      const min=Math.min(...lines.concat(all('.rl-trend')).map(el=>{
        const bg=lum(getComputedStyle(el.closest('.rl-subpanel,.card')).backgroundColor);
        const fg=lum(getComputedStyle(el).stroke);
        return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
      }));
      const strokes=paths=>paths.map(el=>[getComputedStyle(el).stroke,getComputedStyle(el).strokeDasharray]);
      return {min,lines:strokes(lines),legend:strokes(all('#viz-key-legend line')),
        count:all('.rl-trend').length,checks:all('#chart-ratios-body tr').length};
    });
    assert.ok(audit.min>=3,theme+' ratio '+audit.min);
    assert.deepEqual(audit.lines,audit.legend,theme);
    assert.equal(audit.lines.length,6);
    assert.equal(audit.checks,6);
    assert.equal(audit.count,5);
  }
  for(const theme of ['apple-porcelain','studio-dark']){
    await page.evaluate(theme=>setTheme(theme),theme);
    for(const ground of ['same','lines','tint']){
      await click('#elev-ground [data-ground="'+ground+'"]');
      assert.equal(await at('#elev-grid').getAttribute('data-ground'),ground);
      await settle();
      const shadows=await at('.elev-card').evaluateAll(cards=>cards.map(el=>{
        if(!(el._scGeometry?.d>0))return 'no curve';
        return getComputedStyle(el.parentElement).filter.includes('drop-shadow');
      }));
      assert.deepEqual(shadows,[false,false,true,true]);
    }
    await click('#sc-law-host button');
    const menu=at('#ds-select-portal.open');
    assert.ok(await menu.evaluate(el=>{
      const root=el.parentElement, r=el.getBoundingClientRect();
      return root.matches('.popup-origin')&&getComputedStyle(root).filter.includes('drop-shadow')&&
        r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    }));
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:914},deviceScaleFactor:1.25,reducedMotion:'reduce'});
    await check(page);
    console.log(browser.browserType().name(),'文字、列对齐、视觉留白、连续轮廓、浮层和设置返回通过');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
