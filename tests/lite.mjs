import assert from 'node:assert/strict';
import * as full from 'continuity-design-system';
import * as lite from 'continuity-design-system/lite';
import { bindContinuousUI } from 'continuity-design-system/lite/ui';
import { readFileSync } from 'node:fs';

const input=readFileSync(new URL('../standalone/lite.js',import.meta.url),'utf8');
assert.doesNotMatch(input,/^import /m,'the lightweight ESM must run offline');
assert.equal(bindContinuousUI,lite.bindContinuousUI);
assert.deepEqual(lite.DEFAULT_CORNER_PROFILE,full.DEFAULT_CORNER_PROFILE);
assert.equal(lite.DEFAULT_CORNER_PROFILE.law,'poly-g3');
let checks=0;
function same(method,...args) {
  const expected=full[method](...args);
  const actual=lite[method](...args);
  assert.equal(actual,expected,method+' '+JSON.stringify(args));
  if (typeof actual==='string') assert.ok(actual&&!/NaN|Infinity/.test(actual));
  checks++;
}
for(const [w,h,d] of [[120,32,10.88],[240,140,43],[1024,1024,373],[44.5,145.25,15],[48,44,20]]) {
  for(const alpha of [4,12,23.5,27,45])for(const segs of [4,8,16])for(const fitMode of ['arc','pure']) {
    const options={alpha,segs,fitMode};
    same('buildSmoothRectPath',w,h,{...options,d});
    same('buildSmoothCapsulePath',w,h,options);
    same('getSmoothInsetLimit',w,h,{...options,d});
    same('getSmoothInsetLimit',w,h,{...options,capsule:true});
    same('buildExactOffsetRectPath',w,h,2,d,'poly-g3',alpha,segs,fitMode);
    same('buildExactOffsetCapsulePath',w-4,h-4,2,h,options);
  }
}
for(const law of [...Object.keys(full.SMOOTH_LAWS).filter(k=>k!=='poly-g3'),'missing',null]){
  for (const call of [
    ()=>lite.buildSmoothRectPath(120,32,{law}),()=>lite.buildSmoothCapsulePath(120,32,{law}),
    ()=>lite.getSmoothInsetLimit(120,32,{law}),
    ()=>lite.buildExactOffsetRectPath(120,32,2,10.88,law),
    ()=>lite.buildExactOffsetCapsulePath(116,28,2,32,{law}),
    ()=>lite.bindContinuousUI(null,{law})
  ]) assert.throws(call,/poly-g3/);
}
assert.throws(()=>lite.buildSmoothRectPath(100,32,{params:{a:1}}),RangeError);
assert.throws(()=>lite.buildSmoothRectPath(100,32,{n:4}),RangeError);
assert.throws(()=>lite.buildSmoothRectPath(100,32,{segs:Infinity}),RangeError);
assert.throws(()=>lite.buildSmoothRectPath(100,32,{strict:true,d:64}),RangeError);
console.log(checks,'full vs. lite comparisons passed for paths, inset limits and normal offsets.');
