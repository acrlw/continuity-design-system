// Historical importer only. No optimizer runs here. Never execute the old module.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';
import { validateFitTables } from '../lib/fit-tables.mjs';
import { formatTable } from './format.mjs';

const revision = '26b0759bfdcd636b46bbc2d231d9f04122990b0e';
const root = new URL('../../', import.meta.url);
const { values } = parseArgs({ options: { source: { type: 'string' }, out: { type: 'string' } } });
const text = values.source
  ? readFileSync(values.source, 'utf8')
  : execFileSync('git', ['show', revision + ':src/smooth-corner.js'], { cwd: root, encoding: 'utf8' });
const source = ts.createSourceFile('smooth-corner.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const bindings = new Map();
for (const item of source.statements) {
  if (ts.isVariableStatement(item)) {
    for (const { name, initializer } of item.declarationList.declarations)
      bindings.set(name.text, initializer);
  }
}
function literal(node) {
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken)
    return -literal(node.operand);
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) {
    const obj = Object.create(null);
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property) && property.expression.getText() === 'EXP_FIT') {
        Object.assign(obj, literal(bindings.get('EXP_FIT')));
      } else if (ts.isPropertyAssignment(property)) obj[property.name.text] = literal(property.initializer);
      else throw new Error('Unexpected field in the historical data');
    }
    return obj;
  }
  throw new Error('Expected a numerical literal');
}

const get = (name) => {
  if (!bindings.has(name)) throw new Error('Missing historical constant ' + name);
  return literal(bindings.get(name));
};
const tables = {
  'exp-default-27': get('blogExp27'),
  'pure-double': get('PURE_DOUBLE'),
  'whole-peak': get('WHOLE_PEAK'),
  'squircle-3c': get('SQUIRCLE_3C'),
  'squircle-4c-low': get('SQUIRCLE_4C_LOW'),
  'squircle-4c': get('SQUIRCLE_4C'),
  'squircle-high': get('SQUIRCLE_HIGH'),
};
const ramps = get('RAMP_FITS');
// In this revision optimizedRamp() kept the group boundaries outside the table.
for (const [id, blocks] of Object.entries(ramps)) {
  const split = id === 'exp-default',
    steep = id === 'exp-steep';
  const edge = split ? 0.22976287937677323 : 0.25;
  const cuts = { 8: [steep ? 0.4375 : 0.5], 16: steep ? [0.34375, 0.5, 0.625] : [edge, 0.5, 1 - edge] };
  tables['ramp/' + id] = { cuts, splitAt: split ? 27 : null, blocks };
}
validateFitTables((name) => tables[name], Object.keys(ramps));
const files = Object.keys(tables);
if (values.out !== undefined) {
  const destination = resolve(values.out);
  mkdirSync(dirname(destination), { recursive: true });
  mkdirSync(destination, { recursive: false });
}
for (const name of files) {
  const content = formatTable(tables[name]) + '\n';
  if (values.out) {
    const path = resolve(values.out, name + '.json');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { flag: 'wx' });
  } else if (content !== readFileSync(new URL('src/geometry/data/' + name + '.json', root), 'utf8')) {
    throw new Error('Differs from historical output: ' + name + '.json');
  }
}
console.log(
  files.length + ' original tables ' + (values.out ? 'extracted to ' + values.out : 'matched byte for byte.')
);
