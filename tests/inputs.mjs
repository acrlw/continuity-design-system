import assert from 'node:assert/strict';
import * as source from '../src/smooth-corner.js';
import * as offline from '../standalone/smooth-corner.js';
import { MAX_CORNER_SEGS, MAX_CORNER_SAMPLES, checkCornerFit } from '../src/geometry/inputs.js';
import { renderLegendSwatchSvg } from '../templates/chart-theme.js';

for (const api of [source, offline]) {
  const rect = api.buildSmoothRectPath, cap = api.buildSmoothCapsulePath;
  const original = rect(120,32,{d:10.88});
  const before = api.getCornerCacheInfo();
  for (const options of [{alpha:NaN},{alpha:Infinity},{n:NaN,law:'squircle-4'},
    {fitMode:'unknown'},{law:'__proto__'},{law:'poly-g33'},{segs:-5},{segs:0},
    {segs:2.5},{segs:MAX_CORNER_SEGS+1},{segs:'4'}]) {
    for (const build of [rect, cap]) for (const strict of [false,true])
      assert.throws(()=>build(120,32,{...options,strict}),RangeError);
  }
  for (const bad of [NaN,Infinity,-Infinity]) {
    assert.throws(()=>rect(120,32,{d:bad}), RangeError);
    assert.throws(()=>rect(bad,32), RangeError);
    assert.throws(()=>cap(120,bad), RangeError);
    assert.throws(()=>api.getUnit4C1A4C(undefined,bad), RangeError);
    assert.throws(()=>api.getUnitCapsuleData(undefined,bad), RangeError);
    assert.throws(()=>api.getLawKFactor('circle',bad), RangeError);
    assert.throws(()=>api.getSmoothInsetLimit(120,32,{d:bad}), RangeError);
    assert.throws(()=>api.buildExactOffsetRectPath(120,32,bad,12), RangeError);
    assert.throws(()=>api.buildExactOffsetCapsulePath(120,32,bad,32), RangeError);
    assert.throws(()=>checkCornerFit(bad,'arc'), RangeError);
  }
  for (const bad of [0,-1,3.25,NaN,Infinity,MAX_CORNER_SAMPLES+1])
    assert.throws(()=>api.getFittedCornerSamples('poly-g3',27,bad),RangeError);
  assert.deepEqual(api.getCornerCacheInfo(),before,'bad inputs reached a geometry cache');
  assert.equal(rect(120,32,{d:10.88}),original);
  assert.equal(cap(0,1),'');
  assert.equal(rect(32,32,{d:96,alpha:99}),rect(32,32,{d:16,alpha:45}));
  assert.doesNotMatch(cap(34,32,{alpha:71}),/NaN|Infinity/);
  for (const law of Object.keys(api.SMOOTH_LAWS)) {
    assert.doesNotMatch(rect(160,36,{law}),/NaN|Infinity/);
    assert.doesNotMatch(cap(160,36,{law}),/NaN|Infinity/);
  }
}
for(const prop of ['width','height','strokeWidth','markerSize']) for(const bad of [NaN, Infinity, -1, '26'])
  assert.throws(()=>renderLegendSwatchSvg(0,{[prop]:bad}),RangeError);
assert.throws(()=>renderLegendSwatchSvg({dash:[2,NaN]}),RangeError);
console.log('Checked input limits, caches, legend dimensions and all registered curves.');
