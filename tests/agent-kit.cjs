// 在已安装 Playwright 与 Chrome 的环境运行 node tests/agent-kit.cjs。
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const root = path.resolve(__dirname, '..');
const spec = JSON.parse(fs.readFileSync(path.join(root, 'spec.json'), 'utf8'));
const reviewRules = require('../rules/interface-checks.json');

async function capture() {
  const browser = await (process.env.WEBKIT ? webkit.launch() : chromium.launch({ channel: process.env.CHANNEL || 'chrome' }));
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(path.join(root, 'specimen.html')).href+'#sec-pdf');
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(() => document.fonts.ready);
    // Follow the example from the agent's checklist, even if the section moves.
    const optics = reviewRules.checks.find(item => item.id === 'toolbar.optics');
    const row = page.locator('#' + optics.example);
    assert.equal(await row.getAttribute('role'), 'toolbar');
    for (const tool of ['bold', 'italic', 'underline', 'left', 'center', 'right'])
      assert.equal(await row.locator('[data-format="' + tool + '"] svg:not([data-smooth-outline])').count(), 1, tool);
    const prompts=new Set();
    for (const [key,route] of Object.entries(spec.media)) {
      await page.locator('#pdf-agent-seg button[data-medium="'+key+'"]').click();
      const href=await page.locator('#pdf-example').getAttribute('href');
      assert(route.start.includes(href.replace(/^\.\//,'')),key+' 样板与规范入口不同');
      const prompt=await page.locator('#pdf-agent-prompt').textContent();
      assert.match(prompt,/continuity-design-system\/SKILL\.md/);
      prompts.add(prompt);
    }
    assert.equal(prompts.size,6);
    const review=page.locator('#pdf-review'), prompt=page.locator('#pdf-agent-prompt');
    const medium=key=>page.locator('#pdf-agent-seg [data-medium="'+key+'"]').click();
    assert.ok(await review.isHidden());
    await medium('ui');
    await review.check();
    assert.match(await prompt.textContent(),/interface-review\.md.*曲率/);
    assert.equal(await page.locator('#pdf-example').getAttribute('href'),'./rules/interface-review.md');
    await medium('ux');
    assert.match(await prompt.textContent(),/interface-review\.md.*失败重试/);
    await medium('print');
    assert.ok(await review.isHidden());
    assert.ok(prompts.has(await prompt.textContent()));
    await medium('ui');
    await review.uncheck();
    assert.ok(prompts.has(await prompt.textContent()));
    assert.equal(await page.locator('#pdf-example').getAttribute('href'),'./examples/interface.html');
    const snapshots = await page.evaluate(() => {
      setTheme('studio-dark');
      setFont('ibm-plex');
      setMathFont('stix-math');
      setPageCorner({ law: 'squircle-4', n: 5.25, fitMode: 'pure', segs: 8,
        alpha: 23, capsuleAlpha: 32, optimize: false, pixelCoverage: false, smoothCapsule: true });
      return {
        dtcg: buildExportPayload('dtcg').code,
        dtcg2025: buildExportPayload('dtcg2025').code
      };
    });
    for(const [key,name] of [['dtcg','tokens.json'],['dtcg2025','theme.tokens.json']]){
      const [download] = await Promise.all([
        page.waitForEvent('download'),page.locator('[data-snapshot="'+key+'"]').click()
      ]);
      assert.equal(download.suggestedFilename(),name);
      assert.deepEqual(JSON.parse(fs.readFileSync(await download.path(),'utf8')),JSON.parse(snapshots[key]));
    }
    const curves = await page.evaluate(() => Object.entries(SMOOTH_LAWS)
      .filter(([, curve]) => curve.custom)
      .map(([law, { label, kind, parameters }]) => {
        const params = curveParams(law, Object.fromEntries(Object.entries(parameters).map(([k, p]) =>
          [k, p.max === p.default ? p.min : p.max])));
        setPageCorner({ law, params, smoothCapsule: true });
        return { law, params, definition: { label, kind, parameters },
          dtcg: buildExportPayload('dtcg').code, dtcg2025: buildExportPayload('dtcg2025').code };
      }));
    return { snapshots, curves };
  } finally {
    await browser.close();
  }
}

// 只消除 CSS 写法差异，例如 0.20 与 0.2。透明度、尺寸单位和布尔类型必须保留。
function normalize(value) {
  return JSON.parse(JSON.stringify(value), (key, v) => {
    if (typeof v !== 'string') return v;
    if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
    if (/^rgba\(.+\)$/.test(v)) return v.slice(5, -1).split(',').map(Number);
    return v;
  });
}

async function check(dir) {
  const run = (...args) => spawnSync(process.execPath, [path.join(root, 'scripts/brief.mjs'), ...args],
    { cwd: dir, encoding: 'utf8' });
  function brief(...args) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const media = ['print', 'ui', 'ux', 'blog', 'video', 'graphic'];
  for (const key of media) {
    const out = brief(key);
    assert.equal(out.medium, key);
    const interactive = key === 'ui' || key === 'ux';
    assert.deepEqual(out.toolbar, interactive ? spec.toolbar : undefined);
    assert.deepEqual(out.review, interactive ? reviewRules : undefined);
    assert.equal(out.rules.includes('rules/interface-review.md'), interactive);
    assert.deepEqual(out.checks, spec.media[key].checks);
    assert.deepEqual(out.rules, spec.media[key].rules.map(id => 'rules/' + id + '.md'));
    assert.deepEqual(out.settings, spec.defaults);
    for(const target of [out.geometry.rect,out.geometry.capsule]){
      assert.equal(target.law,'poly-g3');
      assert.equal(target.alpha,27);
      assert.equal(target.degree,7);
      assert.equal(target.pieces,2);
      assert.equal(target.segs,4);
    }
    assert.ok(out.rules.length && out.start.length && out.checks.length, key);
    for (const file of [...out.rules, ...out.start]) {
      assert.ok(fs.statSync(path.join(root, file)).isFile(), file);
    }
    if (key === 'print') assert.deepEqual(out.print, spec.print);
  }
  const dark = brief('ui', '--theme', 'studio-dark').settings;
  assert.deepEqual(dark.color, spec.themes['studio-dark'].color);
  assert.deepEqual(dark.typography, spec.defaults.typography);
  assert.equal(dark.meta.architecture, spec.defaults.meta.architecture);

  fs.writeFileSync(path.join(dir, 'broken.json'), '{');
  const legacy=structuredClone(spec.defaults);
  delete legacy.meta.kind;
  delete legacy.meta.snapshotVersion;
  delete legacy.shape.displayTopology;
  delete legacy.shape.displayDegree;
  delete legacy.shape.displayPiecesPerRamp;
  legacy.shape.cornerLaw='exp-default';
  fs.writeFileSync(path.join(dir,'legacy.json'),JSON.stringify(legacy));
  const restored=brief('ui','--settings','legacy.json');
  assert.equal(restored.geometry.rect.degree,3);
  assert.equal(restored.geometry.capsule.law,'exp-default');
  fs.writeFileSync(path.join(dir, 'empty.json'), '{}');
  const partial = structuredClone(spec.defaults);
  delete partial.shape.fitSegments;
  fs.writeFileSync(path.join(dir,'partial.json'), JSON.stringify(partial));
  const noExponent = structuredClone(spec.defaults);
  noExponent.shape.cornerLaw = 'squircle-4';
  fs.writeFileSync(path.join(dir,'no-exponent.json'), JSON.stringify(noExponent));
  const invalid = [[], ['missing'], ['ui', '--theme', 'missing'], ['ui', '--settings'],
    ['ui', '--theme', 'studio-dark', '--settings', 'empty.json'],
    ...['broken.json', 'empty.json', 'partial.json', 'no-exponent.json', path.join(root, 'tokens/design-settings.json'),
      path.join(root, 'tokens/design-tokens.dtcg.json')].map(file => ['ui', '--settings', file])];
  for (const args of invalid) {
    const result = run(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.ok(result.stderr.trim() && !result.stdout.trim(), args.join(' '));
  }

  const { snapshots, curves } = await capture();
  assert.deepEqual(spec.customCurves, curves.length ?
    Object.fromEntries(curves.map(c => [c.law, c.definition])) : undefined);
  for (const { law, params, dtcg, dtcg2025 } of curves) {
    for (const code of [dtcg, dtcg2025]) {
      fs.writeFileSync(path.join(dir, 'curve.json'), code);
      const { settings, geometry } = brief('ui', '--settings', 'curve.json');
      assert.equal(settings.shape.cornerLaw, law);
      assert.deepEqual(settings.shape.params, params);
      for (const shape of [geometry.rect, geometry.capsule]) {
        assert.equal(shape.law, law);
        assert.deepEqual(shape.params, params);
      }
    }
    const invalid = JSON.parse(dtcg);
    delete invalid.shape.params;
    fs.writeFileSync(path.join(dir, 'curve.json'), JSON.stringify(invalid));
    assert.equal(run('ui', '--settings', 'curve.json').status, 1);
  }
  // 先从页面的普通设置独立取值，再检查两种输入。不能只比较脚本两次输出是否一致。
  const dtcg = JSON.parse(snapshots.dtcg2025);
  assert.equal(dtcg.$extensions['design.continuity'].meta.snapshotVersion, 1);
  for (const [kind, code] of Object.entries(snapshots)) {
    const file='replay-'+kind+'.json';
    const save=s=>fs.writeFileSync(path.join(dir,file),JSON.stringify(s));
    const put=(s,k,v)=>{
      if(s.shape[k])s.shape[k].$value=v;
      else s.shape.$extensions['design.continuity'][k]=v;
    };
    const valid=JSON.parse(code);
    put(valid,'cornerLaw','poly-g3');
    delete valid.shape.exponent;
    save(valid);
    assert.equal(brief('ui','--settings',file).geometry.rect.law,'poly-g3');
    for (const [key, value] of [['cornerLaw','not-a-real-law'],['cornerLaw','constructor'],
      ['entryAngleDeg',999],['capsuleAngleDeg',92],['fitMode','flat'],['fitSegments',-5],
      ['fitSegments',2.5],['fitSegments',1025],['snapshotVersion',2]]) {
      const input=structuredClone(valid);
      if(key==='snapshotVersion')(input.meta??input.$extensions['design.continuity'].meta)[key]=value;
      else put(input,key,value);
      save(input);
      const result=run('ui','--settings',file);
      assert.equal(result.status,1,key);
      assert.equal(result.stdout,'');
      assert.ok(result.stderr.includes(key),result.stderr);
    }
    for(const law of ['micro','bump','squircle-4']){
      const inactive=JSON.parse(code);
      put(inactive,'cornerLaw',law);
      put(inactive,'entryAngleDeg',0);
      put(inactive,'capsuleAngleDeg',0);
      save(inactive);
      assert.equal(brief('ui','--settings',file).geometry.rect.law,law);
    }
  }
  assert.equal(dtcg.$extensions['design.continuity'].meta.theme, 'studio-dark');
  assert.equal(dtcg.shape.$extensions['design.continuity'].pixelCoverage, false);
  assert.equal(dtcg.color.border.strong.$value.alpha, 0.2);
  const expected = JSON.parse(snapshots.dtcg, (k, v) => k === '$description' ? undefined : v?.$value ?? v);
  assert.equal(expected.meta.theme, 'studio-dark');
  assert.deepEqual(normalize(expected.color), normalize(dark.color));
  assert.equal(expected.typography.fontFamily.ui[0], 'IBM Plex Sans');
  assert.equal(expected.typography.fontFamily.math[0], 'STIX Two Math');
  assert.equal(expected.shape.pixelCoverage, false);
  assert.equal(expected.shape.smoothCapsule, true);
  const rect = { law: 'squircle-4', n: 5.25, fitMode: 'pure', segs: 8, degree: 3, alpha: 23, optimize: false };
  for (const [format, code] of Object.entries(snapshots)) {
    const file = format + '.json';
    fs.writeFileSync(path.join(dir, file), code);
    for (const key of ['ui', 'ux']) {
      const out = brief(key, '--settings', file);
      assert.deepEqual(normalize(out.settings), normalize(expected));
      assert.deepEqual(out.geometry.rect, rect);
      assert.deepEqual(out.geometry.capsule, { ...rect, alpha: 32 });
      assert.deepEqual(out.review, reviewRules);
      assert.ok(out.rules.includes('rules/iconography.md'));
    }
  }
  console.log('通过：6 种用途、' + invalid.length + ' 组无效输入、第 15 节普通设置与 DTCG 2025 快照。');
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'continuity-test-'));
check(dir).catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
