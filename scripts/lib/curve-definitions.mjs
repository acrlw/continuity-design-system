// Compile data and numeric expressions only. Never import an algorithm module or
// copy source snippets, comments, computed keys or arbitrary statements into a page.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

let ts;
const require = createRequire(import.meta.url);
const math = new Set([
  'abs', 'acos', 'acosh', 'asin', 'asinh', 'atan', 'atanh', 'atan2', 'cbrt', 'cos',
  'cosh', 'exp', 'expm1', 'hypot', 'log', 'log10', 'log1p', 'log2', 'max', 'min',
  'pow', 'sin', 'sinh', 'sqrt', 'tan', 'tanh'
]);
const operators = new Set(['+', '-', '*', '/', '%', '**', '<', '<=', '>', '>=', '===', '!==', '==', '!=', '&&', '||']);
const constants = new Set(['E', 'PI', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2']);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function members(node, fields) {
  check(node && ts.isObjectLiteralExpression(node), 'Expected an object literal');
  const result = Object.create(null);
  for (const prop of node.properties) {
    check((ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) &&
      (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)), 'Expected named fields');
    const name = prop.name.text;
    check(!(name in result) && (!fields || fields.includes(name)), 'Duplicate or unknown field');
    result[name] = ts.isMethodDeclaration(prop) ? prop : prop.initializer;
  }
  return result;
}

function string(node) {
  check(node && ts.isStringLiteral(node) && node.text.trim() &&
    !/[<>\x00-\x1f\u2028\u2029]/.test(node.text), 'Expected a non-empty plain string');
  return node.text;
}

function number(node) {
  const negative = node && ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken;
  const value = negative ? node.operand : node;
  check(value && ts.isNumericLiteral(value) && Number.isFinite(+value.text), 'Expected a finite number');
  return negative ? -Number(value.text) : Number(value.text);
}

function identifier(id) {
  check(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(id) && !Object.hasOwn(Object.prototype, id) &&
    !['Math', 'arguments', 'eval', 'constructor', 'prototype'].includes(id), 'Invalid identifier');
  return id;
}

function controls(node) {
  const result = {};
  for (const [name, field] of Object.entries(node ? members(node) : {})) {
    const p = members(field, ['label', 'min', 'max', 'step', 'default']);
    const min = number(p.min), max = number(p.max), step = number(p.step), value = number(p.default);
    const onGrid = v => {
      const ticks = (v - min) / step;
      return Number.isSafeInteger(Math.round(ticks)) && Math.abs(ticks - Math.round(ticks)) < 1e-8;
    };
    check(min < max && step > 0 && min + step > min && Math.round((max - min) / step) > 0 &&
      value >= min && value <= max && onGrid(value) && onGrid(max), 'Invalid slider range, step or default');
    result[identifier(name)] = { label: string(p.label), min, max, step, default: value };
  }
  check(Object.keys(result).length <= 4, 'At most four curve parameters are supported');
  return result;
}

function formula(fn, keys) {
  check(fn && (ts.isMethodDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) &&
    !fn.modifiers && !fn.asteriskToken && fn.body, 'Expected a synchronous F function');
  const args = fn.parameters;
  check(args.length === (keys.length ? 2 : 1) &&
    args.every(p => !p.initializer && !p.dotDotDotToken) && ts.isIdentifier(args[0].name),
    'Expected F(u) or F(u, parameters)');
  const u = identifier(args[0].name.text), params = args[1]?.name;
  const names = new Set([u]), used = new Set();
  let objectName;
  if (params) {
    if (ts.isIdentifier(params)) {
      objectName = identifier(params.text);
      check(u !== objectName, 'Duplicate argument');
    } else {
      check(ts.isObjectBindingPattern(params) && params.elements.length === keys.length, 'Invalid parameter binding');
      for (const el of params.elements) {
        check(!el.initializer && !el.propertyName && !el.dotDotDotToken && keys.includes(el.name.text) &&
          !names.has(el.name.text), 'Expected shorthand bindings for the declared parameters');
        names.add(el.name.text);
      }
    }
  }

  function expr(n) {
    if (ts.isParenthesizedExpression(n)) return expr(n.expression);
    if (ts.isNumericLiteral(n)) return String(number(n));
    if (ts.isIdentifier(n) && names.has(n.text)) {
      if (!objectName && keys.includes(n.text)) used.add(n.text);
      return n.text;
    }
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && !n.questionDotToken) {
      if (n.expression.text === 'Math' && constants.has(n.name.text)) return 'Math.' + n.name.text;
      if (n.expression.text === objectName && keys.includes(n.name.text)) {
        used.add(n.name.text);
        return objectName + '.' + n.name.text;
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const { expression, name } = n.expression;
      check(ts.isIdentifier(expression) && expression.text === 'Math' && math.has(name.text) &&
        !n.questionDotToken && !n.expression.questionDotToken, 'Expected a pure Math function');
      return 'Math.' + name.text + '(' + n.arguments.map(expr).join(',') + ')';
    }
    if (ts.isPrefixUnaryExpression(n)) {
      const op = ts.tokenToString(n.operator);
      check(op === '-' || op === '+' || op === '!', 'Invalid unary operator');
      return '(' + op + expr(n.operand) + ')';
    }
    if (ts.isBinaryExpression(n)) {
      const op = ts.tokenToString(n.operatorToken.kind);
      check(operators.has(op), 'Invalid binary operator');
      return '(' + expr(n.left) + ' ' + op + ' ' + expr(n.right) + ')';
    }
    if (ts.isConditionalExpression(n)) {
      return '(' + expr(n.condition) + ' ? ' + expr(n.whenTrue) + ' : ' + expr(n.whenFalse) + ')';
    }
    throw new Error('F only supports numeric expressions and declared parameters');
  }

  const lines = [];
  let value = fn.body;
  if (ts.isBlock(value)) {
    const statements = [...value.statements], last = statements.pop();
    check(last && ts.isReturnStatement(last) && last.expression, 'F must return a value');
    value = last.expression;
    for (const statement of statements) {
      check(ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const,
        'F supports only local constants before return');
      for (const decl of statement.declarationList.declarations) {
        check(ts.isIdentifier(decl.name) && decl.initializer && !names.has(decl.name.text) &&
          decl.name.text !== objectName, 'Invalid local constant');
        const name = identifier(decl.name.text);
        lines.push('const ' + name + '=' + expr(decl.initializer) + ';');
        names.add(name);
      }
    }
  }
  const result = expr(value);
  check(keys.every(k => used.has(k)), 'Unused curve parameter');
  const second = objectName || (params && '{' + keys.join(',') + '}');
  return '(' + (second ? u + ',' + second : u) + ')=>{' + lines.join('') + 'return ' + result + '}';
}

// A sampled guard for the analytical law. The fitting tests check the actual cubics.
function validate(code, kind, parameters) {
  const F = new Script('"use strict";(' + code + ')').runInNewContext();
  const whole = kind === 'whole', eps = 1e-10;
  const entries = Object.entries(parameters);
  const ticks = entries.map(([, p]) => Math.round((p.max - p.min) / p.step));
  const exhaustive = ticks.reduce((count, n) => count * (n + 1), 1) <= 512;
  function sample(p) {
    let previous = 0, interior = false;
    for (let i = 0; i <= 512; i++) {
      const u = i / (whole ? 1024 : 512), k = F(u, p);
      check(Number.isFinite(k) && k >= previous - eps && k <= 1 + eps, 'Expected finite, nondecreasing curvature');
      if (i === 0 || i === 512) check(Math.abs(k - i / 512) < eps, 'Expected curvature endpoints 0 and 1');
      if (whole) {
        const mirror = F(1 - u, p);
        check(Number.isFinite(mirror) && Math.abs(k - mirror) < eps, 'Expected a symmetric whole profile');
      }
      if (k > eps && k < 1 - eps) interior = true;
      previous = k;
    }
    check(interior, 'Expected intermediate curvature values');
  }
  function visit(i, p) {
    if (i === entries.length) return sample(p);
    const [name, spec] = entries[i];
    // Match slider quantization, including decimal steps that aren't binary fractions.
    const at = j => Math.min(spec.max, Math.max(spec.min, +(spec.min + j * spec.step).toPrecision(14)));
    const values = new Set([at(0), at(ticks[i]), at(Math.round((spec.default - spec.min) / spec.step))]);
    if (exhaustive) {
      for (let j = 1; j < ticks[i]; j++) values.add(at(j));
    } else {
      values.add(at(Math.floor(ticks[i] / 2)));
    }
    for (const v of values) visit(i + 1, { ...p, [name]: v });
  }
  visit(0, {});
}

function compile(file) {
  ts ??= require('typescript');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  check(!source.parseDiagnostics.length, 'Invalid JavaScript');
  const entry = source.statements.find(ts.isExportAssignment);
  if (!entry) {
    // A named-only module can be a helper. Fail loudly on unsupported default exports.
    for (const statement of source.statements) {
      const hasDefault = statement.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword) ||
        statement.exportClause?.elements?.some(el => el.name.text === 'default');
      check(!hasDefault, 'Expected a default object literal for a curve');
    }
    return;
  }
  check(!entry.isExportEquals && source.statements.length === 1, 'Expected a single default export');
  const fields = members(entry.expression, ['id', 'label', 'kind', 'parameters', 'F']);
  const id = string(fields.id), label = string(fields.label), kind = string(fields.kind);
  check(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) && id !== 'constructor', 'Invalid curve id');
  check(kind === 'ramp' || kind === 'whole', 'Expected ramp or whole');
  const parameters = controls(fields.parameters);
  const code = formula(fields.F, Object.keys(parameters));
  validate(code, kind, parameters);
  return { id, label, kind, parameters, code };
}

export function compileCurves(dir, onCurve) {
  const root = dir instanceof URL ? fileURLToPath(dir) : dir;
  if (!existsSync(root)) return '[]';
  check(lstatSync(root).isDirectory(), 'Expected an algorithms directory');
  const curves = new Map();
  function collect(parent) {
    for (const file of readdirSync(parent, { withFileTypes: true })) {
      if (file.name.startsWith('.') || file.name === 'node_modules') continue;
      const path = join(parent, file.name);
      check(!file.isSymbolicLink(), 'Algorithm links are not supported');
      if (file.isDirectory()) collect(path);
      else if (file.isFile() && /\.m?js$/.test(file.name)) {
        try {
          const curve = compile(path);
          if (!curve) continue;
          check(!curves.has(curve.id), 'Duplicate curve id');
          curves.set(curve.id, curve);
        } catch (error) {
          throw new Error(relative(root, path) + ' · ' + error.message, { cause: error });
        }
      }
    }
  }
  collect(root);
  const sources = [...curves.keys()].sort().map(id => {
    const { code, ...metadata } = curves.get(id);
    const literal = JSON.stringify(metadata).slice(0, -1) + ',F:' + code + '}';
    onCurve?.(metadata, code);
    return literal;
  });
  return '[' + sources.join(',\n') + ']';
}
