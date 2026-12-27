// Offline only. No optimizer runs while an app is mounting or resizing.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readHighOrderTarget, validateHighOrderFits } from '../lib/high-order.mjs';

const {values:args}=parseArgs({options:{
  law:{type:'string',default:'poly-g3'}, angle:{type:'string'},
  weights:{type:'string'}, starts:{type:'string'}, write:{type:'boolean'}, 'variants-only':{type:'boolean'},
  help:{type:'boolean'}, python:{type:'string',default:process.env.PYTHON||'python3'}
}});
if (args.help) {
  console.log('npm run fit:high -- --law poly-g3[,poly-g4] [--angle 27,12] [--weights 0.08,9] [--starts 0.45,0.5] [--variants-only] [--python python3] [--write]');
  process.exit(0);
}
const specifiedWeights=args.weights?.split(',').map(Number), specifiedSplits=args.starts?.split(',').map(Number);
if (specifiedWeights && (specifiedWeights.length!==2 || !specifiedWeights.every(w=>Number.isFinite(w)&&w>0))) throw new Error('Expected two positive residual weights');
if (specifiedSplits && !specifiedSplits.every(t=>t>=.24 && t<=.76)) throw new Error('Each initial split must lie in [0.24, 0.76]');
const table=fileURLToPath(new URL('../../src/geometry/data/high-order.json',import.meta.url));
const worker=fileURLToPath(new URL('../high-order/generate.py',import.meta.url));
const data=JSON.parse(readFileSync(table,'utf8'));
const laws=[...new Set(args.law.split(',').map(s=>s.trim()))];
const requested=args.angle===undefined?null:[...new Set(args.angle.split(',').map(Number))];
// A changed law invalidates all of its installed angles. Regenerate those in one transaction.
const tasks=laws.flatMap(law=>{
  const existing=data.profiles.filter(p=>p.law===law).map(p=>p.alpha);
  const angles=requested??(existing.length?existing:[27]);
  return angles.map(angle=>readHighOrderTarget(law,angle));
});
for (const {law,alpha,hash,samples} of tasks) {
  // Recompute the same experiment unless its weights or initial splits were overridden.
  const previous=data.profiles.find(p=>p.law===law && p.alpha===alpha);
  const weights=specifiedWeights??previous?.weights??[.08,9],splits=specifiedSplits??previous?.splits;
  const variantsOnly=args['variants-only'];
  if (variantsOnly && (previous?.hash!==hash || specifiedSplits || specifiedWeights))
    throw new Error('--variants-only needs an unchanged installed target and weights');
  const processFit=spawnSync(args.python,[worker],{
    env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',
      VECLIB_MAXIMUM_THREADS:'1',MKL_NUM_THREADS:'1'},
    input:JSON.stringify({samples,alpha,weights,splits,variantsOnly}),encoding:'utf8',stdio:['pipe','pipe','inherit']
  });
  if (processFit.error) throw processFit.error;
  if (processFit.status!==0) throw new Error('Fit failed for '+law+'. No data were written.');
  const fit={...(variantsOnly?previous:{law,alpha,hash,weights,splits}),...JSON.parse(processFit.stdout)};
  for (const [key,value] of Object.entries(fit.variants)) {
    console.log(law,alpha+'°',key,'max |RΔκ|',value.metrics.maxK.toPrecision(6));
  }
  const missing=Object.keys(previous?.variants??{}).filter(k=>!fit.variants[k]);
  if (missing.length) throw new Error('Lost previously validated fits '+missing.join(', ')+'. No data were written.');
  const i=data.profiles.findIndex(p=>p.law===law && p.alpha===alpha);
  if (i>=0) data.profiles[i]=fit;else data.profiles.push(fit);
  for (const degree of [6,7]) {
    const {maxK,rms,maxJump}=fit.metrics[degree];
    console.log(law,alpha+'°',degree,'max |RΔκ|',maxK.toPrecision(6),'RMS',rms.toPrecision(6),
      'max join residual',Math.max(...maxJump).toExponential(2));
  }
}
validateHighOrderFits(data);
if (args.write) {
  const scratch=table+'.'+process.pid+'.tmp';
  writeFileSync(scratch,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  renameSync(scratch,table);
  console.log('Updated src/geometry/data/high-order.json. Run npm run build:ui to refresh the offline files.');
} else console.log('Dry run. Pass --write to save all validated fits.');
