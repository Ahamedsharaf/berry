// Safe, restricted formula language for database properties.
// Recursive-descent parser + tree-walking evaluator. No eval(), no Function(), no property access on host objects.
export type Value = number | string | boolean | null | Date | Value[];
type Node =
  | { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'bool'; v: boolean }
  | { t: 'prop'; name: string } | { t: 'call'; name: string; args: Node[] }
  | { t: 'un'; op: string; a: Node } | { t: 'bin'; op: string; a: Node; b: Node };

export class FormulaError extends Error {}

const MAX_LEN = 2000, MAX_DEPTH = 64;

function lex(src: string) {
  if (src.length > MAX_LEN) throw new FormulaError('Formula is too long');
  const toks: { k: string; v: string }[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++; toks.push({ k: 'num', v: src.slice(i, j) }); i = j; continue; }
    if (c === '"' || c === "'") { let j = i + 1, s = ''; while (j < src.length && src[j] !== c) { if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++]; } if (j >= src.length) throw new FormulaError('Unterminated text'); toks.push({ k: 'str', v: s }); i = j + 1; continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++; toks.push({ k: 'id', v: src.slice(i, j) }); i = j; continue; }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { toks.push({ k: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>(),!^'.includes(c)) { toks.push({ k: 'op', v: c }); i++; continue; }
    throw new FormulaError('Unexpected character "' + c + '"');
  }
  return toks;
}

export function parse(src: string): Node {
  const toks = lex(src); let p = 0; let depth = 0;
  const peek = () => toks[p]; const eat = (v?: string) => { const t = toks[p]; if (!t || (v && t.v !== v)) throw new FormulaError('Expected ' + (v ?? 'value')); p++; return t; };
  const guard = () => { if (++depth > MAX_DEPTH) throw new FormulaError('Formula is nested too deeply'); };
  const bin = (next: () => Node, ops: string[]) => (): Node => { let a = next(); while (peek() && peek().k === 'op' && ops.includes(peek().v)) { const op = eat().v; a = { t: 'bin', op, a, b: next() }; } return a; };
  const primary = (): Node => {
    guard();
    try {
      const t = peek(); if (!t) throw new FormulaError('Unexpected end of formula');
      if (t.k === 'num') { p++; const v = Number(t.v); if (!Number.isFinite(v)) throw new FormulaError('Invalid number'); return { t: 'num', v }; }
      if (t.k === 'str') { p++; return { t: 'str', v: t.v }; }
      if (t.v === '(') { p++; const e = or(); eat(')'); return e; }
      if (t.v === '-' || t.v === '!') { p++; return { t: 'un', op: t.v, a: primary() }; }
      if (t.k === 'id') {
        p++;
        if (t.v === 'true' || t.v === 'false') return { t: 'bool', v: t.v === 'true' };
        if (peek()?.v === '(') { p++; const args: Node[] = []; if (peek()?.v !== ')') { args.push(or()); while (peek()?.v === ',') { p++; args.push(or()); } } eat(')'); return { t: 'call', name: t.v.toLowerCase(), args }; }
        throw new FormulaError('Unknown name "' + t.v + '". Use prop("Name") to read a property.');
      }
      throw new FormulaError('Unexpected "' + t.v + '"');
    } finally { depth--; }
  };
  const pow = (): Node => { const a = primary(); if (peek()?.v === '^') { p++; return { t: 'bin', op: '^', a, b: pow() }; } return a; };
  const mul = bin(pow, ['*', '/', '%']); const add = bin(mul, ['+', '-']); const cmp = bin(add, ['<', '>', '<=', '>=']);
  const eq = bin(cmp, ['==', '!=']); const and = bin(eq, ['&&']); const or = bin(and, ['||']);
  const n = or(); if (p < toks.length) throw new FormulaError('Unexpected "' + toks[p].v + '"');
  return n;
}

const num = (v: Value): number => { if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; if (v instanceof Date) return v.getTime(); if (v === null || v === '') return 0; const n = Number(v); if (Number.isNaN(n)) throw new FormulaError('"' + String(v) + '" is not a number'); return n; };
const str = (v: Value): string => v === null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? v.map(str).join(', ') : String(v);
const truthy = (v: Value) => !!v && !(Array.isArray(v) && v.length === 0);
const toDate = (v: Value): Date => { if (v instanceof Date) return v; const d = new Date(typeof v === 'number' ? v : str(v)); if (Number.isNaN(d.getTime())) throw new FormulaError('Invalid date'); return d; };

const FUNCS: Record<string, (a: Value[]) => Value> = {
  abs: (a) => Math.abs(num(a[0])), round: (a) => { const f = 10 ** num(a[1] ?? 0); return Math.round(num(a[0]) * f) / f; },
  floor: (a) => Math.floor(num(a[0])), ceil: (a) => Math.ceil(num(a[0])), sqrt: (a) => Math.sqrt(num(a[0])),
  min: (a) => Math.min(...a.flat().map(num)), max: (a) => Math.max(...a.flat().map(num)),
  sum: (a) => a.flat().reduce<number>((s, v) => s + num(v), 0), avg: (a) => { const f = a.flat(); return f.length ? f.reduce<number>((s, v) => s + num(v), 0) / f.length : 0; },
  if: (a) => truthy(a[0]) ? a[1] ?? null : a[2] ?? null, and: (a) => a.every(truthy), or: (a) => a.some(truthy), not: (a) => !truthy(a[0]),
  empty: (a) => a[0] === null || a[0] === '' || (Array.isArray(a[0]) && a[0].length === 0),
  concat: (a) => a.map(str).join(''), length: (a) => Array.isArray(a[0]) ? a[0].length : str(a[0]).length,
  upper: (a) => str(a[0]).toUpperCase(), lower: (a) => str(a[0]).toLowerCase(), trim: (a) => str(a[0]).trim(),
  contains: (a) => str(a[0]).toLowerCase().includes(str(a[1]).toLowerCase()),
  replace: (a) => str(a[0]).split(str(a[1])).join(str(a[2])), slice: (a) => str(a[0]).slice(num(a[1]), a[2] === undefined ? undefined : num(a[2])),
  format: (a) => str(a[0]), tonumber: (a) => num(a[0]),
  now: () => new Date(), today: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
  date: (a) => toDate(a[0]), year: (a) => toDate(a[0]).getFullYear(), month: (a) => toDate(a[0]).getMonth() + 1, day: (a) => toDate(a[0]).getDate(),
  dateadd: (a) => { const d = new Date(toDate(a[0])); const n = num(a[1]); const u = str(a[2] ?? 'days'); if (u.startsWith('day')) d.setDate(d.getDate() + n); else if (u.startsWith('week')) d.setDate(d.getDate() + 7 * n); else if (u.startsWith('month')) d.setMonth(d.getMonth() + n); else if (u.startsWith('year')) d.setFullYear(d.getFullYear() + n); else if (u.startsWith('hour')) d.setHours(d.getHours() + n); else throw new FormulaError('Unknown unit'); return d; },
  datebetween: (a) => { const ms = toDate(a[0]).getTime() - toDate(a[1]).getTime(); const u = str(a[2] ?? 'days'); const div = u.startsWith('hour') ? 36e5 : u.startsWith('week') ? 6048e5 : u.startsWith('month') ? 2629746e3 : u.startsWith('year') ? 31556952e3 : 864e5; return Math.trunc(ms / div); },
  formatdate: (a) => toDate(a[0]).toISOString().slice(0, 10),
};

export const FORMULA_FUNCTIONS = Object.keys(FUNCS).concat(['prop']);

export function evaluate(node: Node, props: (name: string) => Value, depth = 0): Value {
  if (depth > MAX_DEPTH) throw new FormulaError('Formula is nested too deeply');
  switch (node.t) {
    case 'num': case 'str': case 'bool': return node.v;
    case 'prop': return props(node.name);
    case 'un': { const v = evaluate(node.a, props, depth + 1); return node.op === '-' ? -num(v) : !truthy(v); }
    case 'call': {
      if (node.name === 'prop') { const n = node.args[0]; if (!n || n.t !== 'str') throw new FormulaError('prop() needs a property name in quotes'); return props(n.v); }
      if (node.name === 'if') { const c = evaluate(node.args[0], props, depth + 1); return truthy(c) ? (node.args[1] ? evaluate(node.args[1], props, depth + 1) : null) : (node.args[2] ? evaluate(node.args[2], props, depth + 1) : null); }
      if (!Object.prototype.hasOwnProperty.call(FUNCS, node.name)) throw new FormulaError('Unknown function "' + node.name + '"');
      return FUNCS[node.name](node.args.map((a) => evaluate(a, props, depth + 1)));
    }
    case 'bin': {
      const a = evaluate(node.a, props, depth + 1);
      if (node.op === '&&') return truthy(a) ? truthy(evaluate(node.b, props, depth + 1)) : false;
      if (node.op === '||') return truthy(a) ? true : truthy(evaluate(node.b, props, depth + 1));
      const b = evaluate(node.b, props, depth + 1);
      switch (node.op) {
        case '+': return (typeof a === 'string' || typeof b === 'string') ? str(a) + str(b) : num(a) + num(b);
        case '-': return num(a) - num(b); case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw new FormulaError('Division by zero'); return num(a) / d; }
        case '%': return num(a) % num(b); case '^': return num(a) ** num(b);
        case '<': return num(a) < num(b); case '>': return num(a) > num(b); case '<=': return num(a) <= num(b); case '>=': return num(a) >= num(b);
        case '==': return str(a) === str(b); case '!=': return str(a) !== str(b);
      }
    }
  }
  throw new FormulaError('Invalid formula');
}

/** Evaluate a formula string against a property lookup. Returns { value } or { error } — never throws. */
export function runFormula(src: string, props: Record<string, Value>): { value?: Value; error?: string } {
  try {
    const ast = parse(src);
    const lookup = (name: string): Value => (Object.prototype.hasOwnProperty.call(props, name) ? props[name] : null);
    return { value: evaluate(ast, lookup) };
  } catch (e) { return { error: e instanceof FormulaError ? e.message : 'Invalid formula' }; }
}
