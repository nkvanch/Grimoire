// src/engine/genericExpression.ts
// The formula language's parse and check, ported from the desktop (core/schema/Expression.cpp, FieldKinds.cpp checkExpressionText)
// so the phone refuses the same formula text in the same words. Numbers, + - * /, brackets, unary minus, names (letters, digits,
// underscores, dots), dice (2d6, d8, (level)d6) and min, max, floor, ceil. Nothing here works a formula out.

const kMaxLength = 500;
const kMaxDepth = 64;
const kIntMax = 2147483647;

type Node =
  | { kind: 'number'; value: number; args: [] }
  | { kind: 'dice'; count: number; sides: number; args: [] }
  | { kind: 'diceOf'; sides: number; args: [Node] }
  | { kind: 'variable'; name: string; args: [] }
  | { kind: 'unary'; args: [Node] }
  | { kind: 'binary'; op: string; args: [Node, Node] }
  | { kind: 'call'; name: string; args: Node[] };

// the C locale's isspace / isdigit / isalpha: ASCII only, so a non-ASCII character stops the parser exactly where it stops the desktop's
const isSpace = (c: string) => c === ' ' || (c >= '\t' && c <= '\r');
const isDigit = (c: string) => c >= '0' && c <= '9';
const identStart = (c: string) => /^[A-Za-z_]$/.test(c);
const identPart = (c: string) => /^[A-Za-z0-9_]$/.test(c);
const isDie = (c: string) => c === 'd' || c === 'D';

// std::stoi / std::stod threw; parse() reports it as the desktop's catch does
class TooLarge extends Error {}

const toInt = (digits: string): number => {
  const n = Number(digits);
  if (n > kIntMax) throw new TooLarge();
  return n;
};
const toDouble = (text: string): number => {
  const n = Number(text);
  // std::stod throws on overflow and on underflow to zero
  if (!Number.isFinite(n) || (n === 0 && /[1-9]/.test(text))) throw new TooLarge();
  return n;
};

class Parser {
  i = 0;
  depth = 0;
  error = '';
  errorAt = 0;
  constructor(readonly s: string) {}

  fail(message: string): null {
    if (!this.error) {
      this.error = message;
      this.errorAt = this.i;
    }
    return null;
  }
  at(k: number): string {
    return this.s.charAt(k);
  }
  digits(from: number): number {
    while (isDigit(this.at(from))) ++from;
    return from;
  }
  skip(): void {
    while (this.i < this.s.length && isSpace(this.s[this.i])) ++this.i;
  }
  done(): boolean {
    this.skip();
    return this.i >= this.s.length;
  }
  peek(): string {
    this.skip();
    return this.i < this.s.length ? this.s[this.i] : '\0';
  }

  expr(): Node | null {
    if (++this.depth > kMaxDepth) return this.fail('the expression is nested too deeply');
    const left = this.chain('+-', () => this.term());
    --this.depth;
    return left;
  }
  term(): Node | null {
    return this.chain('*/', () => this.unary());
  }
  chain(ops: string, operand: () => Node | null): Node | null {
    let left = operand();
    while (left) {
      const op = this.peek();
      if (!ops.includes(op)) break;
      ++this.i;
      const right = operand();
      if (!right) return null;
      left = { kind: 'binary', op, args: [left, right] };
    }
    return left;
  }

  unary(): Node | null {
    if (this.peek() !== '-') return this.primary();
    ++this.i;
    if (++this.depth > kMaxDepth) return this.fail('the expression is nested too deeply');
    const operand = this.unary();
    --this.depth;
    return operand && { kind: 'unary', args: [operand] };
  }

  primary(): Node | null {
    const c = this.peek();
    if (c === '\0') return this.fail('the expression ends where a value was expected');
    if (c === '(') {
      ++this.i;
      const inner = this.expr();
      if (!inner) return null;
      if (this.peek() !== ')') return this.fail('a closing ) is missing');
      ++this.i;
      // (level)d6: a parenthesised count straight in front of a die
      if (isDie(this.at(this.i)) && isDigit(this.at(this.i + 1))) {
        const sidesAt = ++this.i;
        this.i = this.digits(sidesAt);
        if (identPart(this.at(this.i))) return this.fail('a dice term is written like (level)d6');
        const sides = toInt(this.s.slice(sidesAt, this.i));
        if (sides < 1 || sides > 1000) return this.fail('a die needs between 1 and 1000 sides');
        return { kind: 'diceOf', sides, args: [inner] };
      }
      return inner;
    }
    if (isDigit(c) || c === '.') return this.numberOrDice();
    if (identStart(c)) return this.identOrCall();
    return this.fail(`unexpected '${unitAt(this.s, this.i)}'`);
  }

  numberOrDice(): Node | null {
    const start = this.i;
    this.i = this.digits(start);
    // 2d6: digits, a d, digits
    if (isDie(this.at(this.i)) && isDigit(this.at(this.i + 1)) && this.i > start) {
      const count = toInt(this.s.slice(start, this.i));
      const sidesAt = ++this.i;
      this.i = this.digits(sidesAt);
      if (identPart(this.at(this.i))) return this.fail('a dice term is written like 2d6');
      return this.dice(count, toInt(this.s.slice(sidesAt, this.i)));
    }
    if (this.at(this.i) === '.') this.i = this.digits(this.i + 1);
    if (identPart(this.at(this.i))) return this.fail('a number cannot run into letters');
    const text = this.s.slice(start, this.i);
    if (text === '.') return this.fail('a lone . is not a number');
    return { kind: 'number', value: toDouble(text), args: [] };
  }

  dice(count: number, sides: number): Node | null {
    if (count < 1 || count > 1000) return this.fail('a dice term needs between 1 and 1000 dice');
    if (sides < 1 || sides > 1000) return this.fail('a die needs between 1 and 1000 sides');
    return { kind: 'dice', count, sides, args: [] };
  }

  identOrCall(): Node | null {
    const start = this.i;
    // d8 on its own is a die, not a name
    if (isDie(this.at(start)) && isDigit(this.at(start + 1))) {
      const end = this.digits(start + 1);
      if (!identPart(this.at(end))) {
        const sides = toInt(this.s.slice(start + 1, end));
        this.i = end;
        return this.dice(1, sides);
      }
    }
    while (identPart(this.at(this.i)) || (this.at(this.i) === '.' && identStart(this.at(this.i + 1)))) ++this.i;
    const name = this.s.slice(start, this.i);
    if (this.peek() !== '(') return { kind: 'variable', name, args: [] };
    ++this.i;
    const args: Node[] = [];
    if (this.peek() === ')') {
      ++this.i;
      return { kind: 'call', name, args };
    }
    for (;;) {
      const arg = this.expr();
      if (!arg) return null;
      args.push(arg);
      const c = this.peek();
      if (c !== ',' && c !== ')') return this.fail('a , or a closing ) was expected');
      ++this.i;
      if (c === ')') return { kind: 'call', name, args };
    }
  }
}

// The desktop quotes one byte, so a non-ASCII character comes out as half a UTF-8 sequence, which Qt shows as U+FFFD.
const unitAt = (s: string, k: number): string => (s[k] < '\u0080' ? s[k] : '�');

/** The tree, or the parse error's message as the desktop words it. */
function parse(text: string): Node | string {
  // the desktop counts the UTF-8 bytes of the text
  if (new TextEncoder().encode(text).length > kMaxLength) return `the expression is longer than ${kMaxLength} characters`;
  const p = new Parser(text);
  let root: Node | null;
  try {
    root = p.expr();
  } catch (e) {
    if (!(e instanceof TooLarge)) throw e;
    root = p.fail('a number is too large');
  }
  if (root && !p.done()) root = p.fail(`unexpected '${unitAt(text, p.i)}'`);
  return root ?? `${p.error || 'the expression is not valid'} (at position ${p.errorAt + 1})`;
}

// C++ std::to_string(double) is printf("%f"); toFixed(6) matches it below 1e21 (every double from there up is whole) except on an
// exact tie, where printf rounds half to even and toFixed rounds up. A tie needs at most 7 fractional bits. n is a literal, never < 0.
function numberText(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  if (Math.abs(n) >= 1e21) return BigInt(n).toString();
  const up = n.toFixed(6);
  const exact = n.toFixed(7);
  const t = Number.isInteger(n * 128) && exact.endsWith('5') && Number(up.slice(-1)) % 2 === 1 ? exact.slice(0, -1) : up;
  return t.replace(/0+$/, '').replace(/\.$/, '');
}

function precedence(n: Node): number {
  if (n.kind === 'binary') return n.op === '+' || n.op === '-' ? 1 : 2;
  return n.kind === 'unary' ? 3 : 4;
}

const bracket = (n: Node, wrap: boolean): string => (wrap ? `(${write(n)})` : write(n));

function write(n: Node): string {
  switch (n.kind) {
    case 'number':
      return numberText(n.value);
    case 'dice':
      return `${n.count === 1 ? '' : n.count}d${n.sides}`;
    case 'diceOf':
      return `(${write(n.args[0])})d${n.sides}`;
    case 'variable':
      return n.name;
    case 'unary':
      return '-' + bracket(n.args[0], precedence(n.args[0]) < 3);
    case 'binary': {
      const [l, r] = n.args;
      const p = precedence(n);
      // the right side of - and / keeps its brackets at equal precedence, so a - (b - c) is not read back as a - b - c
      const rightTight = n.op === '-' || n.op === '/';
      return `${bracket(l, precedence(l) < p)} ${n.op} ${bracket(r, precedence(r) < p || (rightTight && precedence(r) === p))}`;
    }
    case 'call':
      return `${n.name}(${n.args.map(write).join(', ')})`;
  }
}

const containsDice = (n: Node): boolean => n.kind === 'dice' || n.kind === 'diceOf' || n.args.some(containsDice);

/** The value of a subtree that holds no variables and no dice, or null. */
function constantOf(n: Node): number | null {
  if (n.kind === 'number') return n.value;
  if (n.kind === 'unary') {
    const a = constantOf(n.args[0]);
    return a === null ? null : -a;
  }
  if (n.kind === 'binary') {
    const a = constantOf(n.args[0]);
    const b = constantOf(n.args[1]);
    if (a === null || b === null) return null;
    if (n.op === '+') return a + b;
    if (n.op === '-') return a - b;
    if (n.op === '*') return a * b;
    return b === 0 ? null : a / b;
  }
  if (n.kind !== 'call') return null;
  const v: number[] = [];
  for (const arg of n.args) {
    const c = constantOf(arg);
    if (c === null) return null;
    v.push(c);
  }
  if ((n.name === 'floor' || n.name === 'ceil') && v.length === 1) return n.name === 'floor' ? Math.floor(v[0]) : Math.ceil(v[0]);
  if ((n.name === 'min' || n.name === 'max') && v.length >= 2) {
    // std::min / std::max, not Math.min / Math.max: they differ on NaN
    let r = v[0];
    for (const x of v) r = n.name === 'min' ? (x < r ? x : r) : r < x ? x : r;
    return r;
  }
  return null;
}

function checkNode(n: Node, known: ReadonlySet<string> | null, allowDice: boolean, out: string[]): void {
  if (n.kind === 'variable' && known && !known.has(n.name)) out.push(`unknown variable '${n.name}'`);
  if ((n.kind === 'dice' || n.kind === 'diceOf') && !allowDice) out.push(`dice are not allowed here (${write(n)})`);
  if (n.kind === 'diceOf' && containsDice(n.args[0])) out.push(`the number of dice cannot itself be rolled (${write(n)})`);
  if (n.kind === 'binary' && n.op === '/' && constantOf(n.args[1]) === 0) out.push('division by zero');
  if (n.kind === 'call') {
    if (n.name === 'floor' || n.name === 'ceil') {
      if (n.args.length !== 1) out.push(`'${n.name}' takes exactly 1 argument`);
    } else if (n.name === 'min' || n.name === 'max') {
      if (n.args.length < 2) out.push(`'${n.name}' takes at least 2 arguments`);
    } else {
      out.push(`unknown function '${n.name}'`);
    }
  }
  for (const arg of n.args) checkNode(arg, known, allowDice, out);
}

/** The problems with a formula, in the desktop's words and order: the parse error alone, or what check() finds.
 *  knownVariables null = any name is allowed. */
export function checkExpressionText(text: string, knownVariables: readonly string[] | null, allowDice: boolean): string[] {
  const root = parse(text);
  if (typeof root === 'string') return [root];
  const problems: string[] = [];
  checkNode(root, knownVariables && new Set(knownVariables), allowDice, problems);
  return problems;
}

/** The formula written the one standard way (the desktop's canonical()), or null when it does not parse. */
export function canonicalExpression(text: string): string | null {
  const root = parse(text);
  return typeof root === 'string' ? null : write(root);
}
