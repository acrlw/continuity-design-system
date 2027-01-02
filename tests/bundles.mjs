// Measure the same consumer imports with tree shaking enabled. Keep transfer
// size separate from runtime and rendering measurements.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {buildSync} from 'esbuild';
import {buildSmoothRectPath} from 'continuity-design-system';

const dir=fileURLToPath(new URL('../',import.meta.url));
const icon=execFileSync(process.execPath,['examples/static-icon.mjs'],{cwd:dir,encoding:'utf8'});
const settings=JSON.parse(icon.match(/<metadata>(.+)<\/metadata>/)[1]);
assert.ok(icon.includes(buildSmoothRectPath(1024,1024,settings)));
assert.doesNotMatch(icon,/<script|(?:NaN|Infinity)/);

function measure(entry,names) {
  const contents=`export { ${names.join(', ')} } from 'continuity-design-system${entry}';`;
  const [file]=buildSync({
    stdin:{contents,resolveDir:dir},write:false,bundle:true,platform:'browser',
    format:'esm',target:'es2022',minify:true
  }).outputFiles;
  return {entry:entry||'/',bytes:file.contents.length,gzip:gzipSync(file.contents).length};
}
const rows=[];
for(const [path,names] of [['',['buildSmoothRectPath','buildSmoothCapsulePath']],['/ui',['bindContinuousUI']]]) {
  const full=measure(path,names),lite=measure('/lite'+path,names);
  rows.push(full,lite);
  assert.ok(lite.gzip<full.gzip/2,'Check for accidental full fit tables in '+lite.entry);
}
console.table(rows);
console.log('Static SVG',Buffer.byteLength(icon),'bytes,',gzipSync(icon).length,'gzip bytes, no client JavaScript.');
