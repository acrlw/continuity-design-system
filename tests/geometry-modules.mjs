import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkRampTable, validateFitTables } from '../scripts/lib/fit-tables.mjs';
import * as api from '../src/smooth-corner.js';
import * as standalone from '../standalone/smooth-corner.js';
import { createGeometryCache } from '../src/geometry/cache.js';
import { measureRamp, sampleRamp } from '../src/geometry/integrate.js';

// A missing column can still produce a syntactically valid offline build.
const root = new URL('../src/geometry/data/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name + '.json', root), 'utf8'));
const rampIds = Object.keys(api.SMOOTH_LAWS).filter(id => {
  const law = api.SMOOTH_LAWS[id];
  return !law.custom && law.kind === 'ramp';
}).sort();
assert.deepEqual(readdirSync(new URL('ramp/', root)).filter(f=>f.endsWith('.json')).sort(), rampIds.map(id => id+'.json'));
validateFitTables(read, rampIds);
const badRow = read('ramp/exp-default');
badRow.blocks[8][1][0][1].pop();
assert.throws(() => checkRampTable(badRow, 'exp-default'), /8C group 1.*12 finite numbers/);
const repeatedAngle = read('ramp/poly-g3');
repeatedAngle.blocks[4][0][2][0] = repeatedAngle.blocks[4][0][1][0];
assert.throws(() => checkRampTable(repeatedAngle, 'poly-g3'), /angles must increase/);
const badCut = read('ramp/exp-default');
badCut.cuts[16][1] = badCut.cuts[16][0];
assert.throws(() => checkRampTable(badCut, 'exp-default'), /cuts must increase/);

// A real access protects an entry during a sweep. Stats are read-only snapshots.
const cache = createGeometryCache(2);
cache.set('a', 0);
cache.set('b', 2);
assert.equal(cache.get('a'), 0);
cache.set('c', 3);
assert.equal(cache.get('b'), undefined);
assert.deepEqual(cache.info(), { hits:1, misses:1, evictions:1, size:2, limit:2 });

// Start from a cold module, then change segmentation, box size and shape.
for (const mod of [api, standalone]) {
  // Snap the viewport origin once. A nested inset is deliberately off-grid.
  for(const dpr of [.75,1,1.25,1.5,2,3]){
    const grid={dpr,originX:10.35,originY:-2.125};
    const p=mod.alignCornerOrigin(2.2,-1.75,grid);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
    near((p.x+grid.originX)*dpr,Math.round((grid.originX+2.2)*dpr));
    near((p.y+grid.originY)*dpr,Math.round((grid.originY-1.75)*dpr));
    assert.deepEqual(mod.alignCornerOrigin(p.x,p.y,grid),p);
    assert.ok(Math.max(Math.abs(p.x-2.2),Math.abs(p.y+1.75))*dpr<=.5+1e-10);
  }
  assert.deepEqual(mod.alignCornerOrigin(.25,-1.25,{dpr:2}),{x:.5,y:-1});
  assert.throws(()=>mod.alignCornerOrigin(0,0,{dpr:0}),RangeError);
  assert.throws(()=>mod.alignCornerOrigin(1,NaN),RangeError);
  const render = (segs, w) => mod.buildSmoothRectPath(w,64,{d:24,segs});
  const first = render(4,120);
  render(8,120);
  render(16,120);
  assert.notEqual(render(4,360), first);
  assert.deepEqual(mod.getCornerCacheInfo(), {
    sources:{size:1,limit:24,hits:2,misses:1,evictions:0},
    units:{size:3,limit:512,hits:1,misses:3,evictions:0}
  });
  const snapshot = mod.getCornerCacheInfo();
  mod.buildSmoothCapsulePath(360,64,{segs:4});
  assert.equal(mod.getCornerCacheInfo().sources.hits, 3);
  assert.equal(snapshot.sources.hits, 2);
  assert.throws(() => { snapshot.units.size = 100; }, TypeError);
  mod.getUnit4C1A4C('exp-default', 27.001, 4);
  assert.equal(mod.getCornerCacheInfo().sources.misses, 2);
}

assert.deepEqual(Object.keys(api), Object.keys(standalone));
// Sixty-four trial angles would evict even the most recently used ramp.
const stats = api.getCornerCacheInfo();
const law = api.SMOOTH_LAWS['exp-default'];
const trials = Array.from({length:64}, (_, i) => measureRamp(law, 4 + i/2));
assert.deepEqual(api.getCornerCacheInfo(), stats);
for (const index of [0, 17, 46, 63]) {
  const { X1, Y1, aRad } = sampleRamp(law, 4 + index/2);
  assert.deepEqual(trials[index], { X1, Y1, aRad });
}
let checks=0;
for (const law of Object.keys(api.SMOOTH_LAWS)) {
  for (const alpha of [14.625, 27, 41]) for (const segs of [4,8,16]) {
    for (const fitMode of ['pure','arc']) for (const optimize of [true,false]) {
      const options={law,alpha,segs,fitMode,optimize,d:28,n:3.65};
      for (const [name,args] of [
        ['buildSmoothCapsulePath',[116,36,options]],
        ['buildSmoothRectPath',[164,80,options]],
        ['getFittedCornerSamples',[law,alpha,51,segs,fitMode,optimize,options.n]]
      ]) {
        assert.deepEqual(api[name](...args), standalone[name](...args), name+' '+JSON.stringify(options));
        checks++;
      }
    }
  }
}
console.log('Validated geometry tables and cache reuse. Modular/standalone comparisons passed:', checks);
