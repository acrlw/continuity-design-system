/**
 * 轻量离线 LaTeX → 原生 MathML 渲染器（配合 Fira Math / STIX Two Math / Euler Math OpenType 数学表）
 * 用法：
 *   <span class="tex-inline" data-tex="r_{\mathrm{in}} = \max(0, r_{\mathrm{out}} - t)"></span>
 *   <div class="tex-display" data-tex="\kappa_{\mathrm{in}} = \frac{\kappa_{\mathrm{out}}}{1 - t\,\kappa_{\mathrm{out}}}" data-eq="(2)"></div>
 * 仅处理常用公式子集。原始表达式保存在 MathML 的 TeX 注释里。
 */
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';

const GREEK_AND_SYM = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν',
  xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'ϕ', varphi: 'φ',
  chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇',
  cdot: '·', times: '×', pm: '±', mp: '∓', div: '÷',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡',
  to: '→', rightarrow: '→', leftarrow: '←', mapsto: '↦', Rightarrow: '⇒',
  in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩',
  sum: '∑', prod: '∏', int: '∫',
  ldots: '…', cdots: '⋯',
  '{': '{', '}': '}'
};

const OPERATORS = new Set('=+−-<>,;:()[]|/{}·×÷±∓≤≥≠≈≡→←↦⇒∈∉⊂∪∩∑∏∫…⋯');
const NAMED_OPS = new Set(['max', 'min', 'sin', 'cos', 'tan', 'exp', 'log', 'ln', 'lim', 'sup', 'inf', 'arg', 'det', 'KL']);

// Unicode mathematical bold Greek, including the variant forms after ∂.
const BOLD_GREEK = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡϴΣΤΥΦΧΨΩ∇αβγδεζηθικλμνξοπρςστυφχψω∂ϵϑϰϕϱϖ';
function toMathBold(str) {
  let out = '';
  for (const ch of str) {
    const code = ch.codePointAt(0);
    if (code >= 65 && code <= 90) out += String.fromCodePoint(0x1D400 + (code - 65));      // Bold A-Z
    else if (code >= 97 && code <= 122) out += String.fromCodePoint(0x1D41A + (code - 97)); // Bold a-z
    else if (code >= 48 && code <= 57) out += String.fromCodePoint(0x1D7CE + (code - 48));  // Bold 0-9
    else {
      const i = BOLD_GREEK.indexOf(ch);
      out += i < 0 ? ch : String.fromCodePoint(0x1D6A8 + i);
    }
  }
  return out;
}

function el(tag, text = null, attrs = {}) {
  const node = document.createElementNS(MATH_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== null) node.textContent = text;
  return node;
}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  let space = '';
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { space += c; i++; continue; }
    if (c === '\\') {
      let j = i + 1;
      if (j < src.length && !/[a-zA-Z]/.test(src[j])) {
        tokens.push({ type: 'cmd', val: src[j] });
        i = j + 1;
      } else {
        while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
        tokens.push({ type: 'cmd', val: src.slice(i + 1, j) });
        i = j;
      }
    } else if (c === '{' || c === '}' || c === '^' || c === '_') {
      tokens.push({ type: c, val: c });
      i++;
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1]))) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      if (src[j] === '.' && /[0-9]/.test(src[j+1])) {
        j++;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      tokens.push({ type: 'num', val: src.slice(i, j) });
      i = j;
    } else {
      tokens.push({ type: 'char', val: c });
      i++;
    }
    // Ordinary math ignores whitespace, including between an atom and a script.
    // Keep it on the following token so \text can also recover trailing spaces.
    if (space) {
      tokens[tokens.length - 1].space = space;
      space = '';
    }
  }
  return tokens;
}

function parseGroup(tokens, pos, stopOn = null) {
  const nodes = [];
  while (pos.i < tokens.length) {
    const tk = tokens[pos.i];
    if (stopOn === '}' && tk.type === '}') { pos.i++; break; }
    if (stopOn === ']' && tk.type === 'char' && tk.val === ']') { pos.i++; break; }
    if (stopOn === 'right' && tk.type === 'cmd' && tk.val === 'right') break;
    nodes.push(parseAtomWithScripts(tokens, pos));
  }
  if (nodes.length === 1) return nodes[0];
  const row = el('mrow');
  nodes.forEach(n => row.appendChild(n));
  return row;
}

function parseSingleArg(tokens, pos) {
  if (pos.i >= tokens.length) return el('mrow');
  const tk = tokens[pos.i];
  if (tk.type === '{') {
    pos.i++;
    return parseGroup(tokens, pos, '}');
  }
  return parseBaseAtom(tokens, pos);
}

function readRawBraceText(tokens, pos, keepSpace = false) {
  if (pos.i < tokens.length && tokens[pos.i].type === '{') {
    pos.i++;
    let s = '';
    let depth = 1;
    while (depth && pos.i < tokens.length) {
      const tk = tokens[pos.i++];
      if (keepSpace) s += tk.space || '';
      if (tk.type === '{') { depth++; continue; }
      if (tk.type === '}') { depth--; continue; }
      s += tk.type === 'cmd' ? (GREEK_AND_SYM[tk.val] || tk.val) : tk.val;
    }
    return s;
  }
  if (pos.i < tokens.length) return tokens[pos.i++].val;
  return '';
}

const NON_STRETCH_DELIMS = new Set(['(', ')', '[', ']', '|']);

function parseBaseAtom(tokens, pos) {
  const tk = tokens[pos.i++];
  if (!tk) return el('mrow');
  if (tk.type === '{') return parseGroup(tokens, pos, '}');
  if (tk.type === 'num') return el('mn', tk.val);
  if (tk.type === 'char') {
    if (tk.val === '-') return el('mo', '−');
    if (NON_STRETCH_DELIMS.has(tk.val)) return el('mo', tk.val, { stretchy: 'false' });
    if (OPERATORS.has(tk.val)) return el('mo', tk.val);
    return el('mi', tk.val);
  }
  if (tk.type === 'cmd') {
    const cmd = tk.val;
    if (cmd === ',' ) return el('mspace', null, { width: '0.18em' });
    if (cmd === ';') return el('mspace', null, { width: '0.28em' });
    if (cmd === 'quad') return el('mspace', null, { width: '1em' });
    if (cmd === 'qquad') return el('mspace', null, { width: '2em' });
    if (cmd === 'left') {
      const openTk = tokens[pos.i++];
      const openSym = openTk ? (openTk.type === 'cmd' ? (GREEK_AND_SYM[openTk.val] || openTk.val) : openTk.val) : '';
      const inner = parseGroup(tokens, pos, 'right');
      let closeSym = '';
      if (pos.i < tokens.length && tokens[pos.i].type === 'cmd' && tokens[pos.i].val === 'right') {
        pos.i++;
        const closeTk = tokens[pos.i++];
        closeSym = closeTk ? (closeTk.type === 'cmd' ? (GREEK_AND_SYM[closeTk.val] || closeTk.val) : closeTk.val) : '';
      }
      const row = el('mrow');
      if (openSym && openSym !== '.') row.appendChild(el('mo', openSym, { stretchy: 'true', symmetric: 'false' }));
      row.appendChild(inner);
      if (closeSym && closeSym !== '.') row.appendChild(el('mo', closeSym, { stretchy: 'true', symmetric: 'false' }));
      return row;
    }
    if (cmd === 'right') {
      const nxt = tokens[pos.i++];
      const sym = nxt ? (nxt.type === 'cmd' ? (GREEK_AND_SYM[nxt.val] || nxt.val) : nxt.val) : '';
      return sym === '.' ? el('mrow') : el('mo', sym, { stretchy: 'false' });
    }
    if (cmd === 'mid') return el('mo', '|', { stretchy: 'false', lspace: '0.22em', rspace: '0.22em' });
    if (cmd === 'frac') {
      const num = parseSingleArg(tokens, pos);
      const den = parseSingleArg(tokens, pos);
      const mf = el('mfrac');
      mf.appendChild(num);
      mf.appendChild(den);
      return mf;
    }
    if (cmd === 'sqrt') {
      let index;
      if (tokens[pos.i]?.val === '[' && tokens[pos.i].type === 'char') {
        pos.i++;
        index = parseGroup(tokens, pos, ']');
      }
      const ms = el(index ? 'mroot' : 'msqrt');
      ms.appendChild(parseSingleArg(tokens, pos));
      if (index) ms.appendChild(index);
      return ms;
    }
    if (cmd === 'mathbf' || cmd === 'boldsymbol') {
      const raw = readRawBraceText(tokens, pos);
      return el('mi', toMathBold(raw), { mathvariant: 'normal' });
    }
    if (cmd === 'mathrm' || cmd === 'operatorname') {
      const raw = readRawBraceText(tokens, pos);
      return el('mi', raw, { mathvariant: 'normal' });
    }
    if (cmd === 'text') {
      return el('mtext', readRawBraceText(tokens, pos, true), { style: 'white-space: pre-wrap' });
    }
    if (NAMED_OPS.has(cmd)) {
      return el('mi', cmd, { mathvariant: 'normal' });
    }
    if (GREEK_AND_SYM[cmd]) {
      const sym = GREEK_AND_SYM[cmd];
      return OPERATORS.has(sym) ? el('mo', sym) : el('mi', sym);
    }
    return el('mi', cmd, { mathvariant: 'normal' });
  }
  return el('mrow');
}

const MOVABLE_BIG_OPS = new Set(['∑', '∏', 'lim']);

function parseAtomWithScripts(tokens, pos) {
  const base = parseBaseAtom(tokens, pos);
  let sub = null, sup = null;
  while (pos.i < tokens.length && (tokens[pos.i].type === '_' || tokens[pos.i].type === '^')) {
    const kind = tokens[pos.i++].type;
    const arg = parseSingleArg(tokens, pos);
    if (kind === '_') sub = arg;
    else sup = arg;
  }
  const isBigOp = base && (base.tagName === 'mo' || base.tagName === 'mi') && MOVABLE_BIG_OPS.has(base.textContent);
  if (isBigOp && (sub || sup)) {
    base.setAttribute('movablelimits', 'true');
    if (sub && sup) {
      const node = el('munderover');
      node.appendChild(base); node.appendChild(sub); node.appendChild(sup);
      return node;
    }
    if (sub) {
      const node = el('munder');
      node.appendChild(base); node.appendChild(sub);
      return node;
    }
    if (sup) {
      const node = el('mover');
      node.appendChild(base); node.appendChild(sup);
      return node;
    }
  }
  if (sub && sup) {
    const node = el('msubsup');
    node.appendChild(base); node.appendChild(sub); node.appendChild(sup);
    return node;
  }
  if (sub) {
    const node = el('msub');
    node.appendChild(base); node.appendChild(sub);
    return node;
  }
  if (sup) {
    const node = el('msup');
    node.appendChild(base); node.appendChild(sup);
    return node;
  }
  return base;
}

export function renderLatexToMathML(tex, display = false) {
  const math = el('math', null, { display: display ? 'block' : 'inline' });
  const tokens = tokenize(tex);
  const semantics = el('semantics');
  semantics.appendChild(parseGroup(tokens, { i: 0 }));
  semantics.appendChild(el('annotation', tex, { encoding: 'application/x-tex' }));
  math.appendChild(semantics);
  return math;
}

export function renderAllLatex(root = document) {
  root.querySelectorAll('[data-tex]').forEach(host => {
    const isDisplay = host.classList.contains('tex-display');
    host.innerHTML = '';
    host.appendChild(renderLatexToMathML(host.dataset.tex, isDisplay));
  });
}
