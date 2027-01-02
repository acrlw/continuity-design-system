import { createHash } from 'node:crypto';
import { catalog, bind } from '../fit/catalog.mjs';
import { DEFAULT_CORNER_PROFILE } from '../../src/geometry/defaults.js';

export const highOrderSamples = 4096;
// Read unbuilt user definitions as well. The generated registry may be one build behind.
const freshCatalog=catalog().laws;

// Sample the actual runtime law. Reject whole corners and ramps that conflict
// with G³ at either boundary instead of silently forcing the derivative to 0.
export function readHighOrderTarget(law, alpha) {
  const source=freshCatalog.get(law);
  const def=source && bind(source);
  if (def?.kind!=='ramp') throw new Error(law+' must be a registered ramp');
  if (!Number.isFinite(alpha) || alpha < 4 || alpha >= 45)
    throw new Error('Choose a rectangular entry angle from 4° up to (excluding) 45°');
  if (Number(alpha.toFixed(8))!==alpha) throw new Error('Specify the angle to at most eight decimal places');
  const samples=Array.from({length:highOrderSamples+1},(_,i)=>def.F(i/highOrderSamples));
  if (samples.some((value,i)=>!Number.isFinite(value) || (i && value<samples[i-1]-1e-12)) ||
      Math.abs(samples[0])>1e-12 || Math.abs(samples.at(-1)-1)>1e-12)
    throw new Error(law+' needs a monotone ramp from 0 to 1');
  const slope=(f,h)=>Math.abs((-25*f(0)+48*f(h)-36*f(2*h)+16*f(3*h)-3*f(4*h))/(12*h));
  const h=1/highOrderSamples;
  if (Math.max(slope(def.F,h),slope(u=>def.F(1-u),h))>1e-6)
    throw new Error(law+' has non-zero endpoint slope and cannot match G³ at both ends');
  const hash=createHash('sha256').update(JSON.stringify(samples.map(x=>+x.toFixed(12)))).digest('hex');
  return {law,alpha,samples,hash};
}

export function validateHighOrderFits(data) {
  const keys=new Set();
  for (const fit of data.profiles) {
    const key=fit.law+'@'+fit.alpha;
    if (keys.has(key)) throw new Error('Duplicate high-order profile '+key);
    keys.add(key);
    const target=readHighOrderTarget(fit.law,fit.alpha);
    if (fit.hash!==target.hash)
      throw new Error('Changed target '+key+'. Run npm run fit:high -- --law '+fit.law+' --write');
    if (fit.circleCenter.length!==2 || !fit.circleCenter.every(Number.isFinite))
      throw new Error('Invalid arc centre for '+key);
    const entries=[6,7].map(n=>['2x'+n,{controls:fit.controls[n],metrics:fit.metrics[n]}]);
    for (const [name,item] of Object.entries(fit.variants??{})) {
      if (!/^[123]x[4567]$/.test(name) || /^2x[67]$/.test(name))
        throw new Error('Invalid variant '+name+' for '+key);
      entries.push([name,item]);
    }
    for (const [name,{controls:curves,metrics:stats}] of entries) {
      const [count,degree]=name.split('x').map(Number);
      if (curves.length!==count || !curves.every(c=>c.length===degree+1 &&
          c.every(p=>p.length===2 && p.every(Number.isFinite))) ||
          !(stats.minSpeed>.001 && stats.minRate>-1e-8 && Math.max(...stats.maxJump)<2e-8) ||
          ![stats.rms,stats.maxK,stats.pos,stats.slope].every(Number.isFinite))
        throw new Error('Invalid '+name+' data for '+key);
    }
  }
  const current=DEFAULT_CORNER_PROFILE.law+'@'+DEFAULT_CORNER_PROFILE.alpha;
  if (!keys.has(current)) throw new Error('Missing default high-order profile '+current);
  if (!keys.has('exp-default@27')) throw new Error('Missing reference high-order profile exp-default@27');
}
