// The formula language's parse and check (genericExpression.ts) in the desktop's words. The first three blocks mirror the desktop's
// tests/test_values.cpp and tests/test_formulas.cpp; every expected message was produced by the desktop's own Expression.cpp.
import { canonicalExpression, checkExpressionText } from '../genericExpression';

const check = (text: string, known: readonly string[] | null = null, dice = true) => checkExpressionText(text, known, dice);

describe('as the desktop tests it', () => {
  it('writes a formula back the one standard way, and that way is stable', () => {
    for (const text of [
      '8 + con_modifier',
      '2d6 + focus',
      'max(1, proficiency_bonus)',
      'd8',
      '-(3 + 4) * 2',
      'class.level * 2',
      'resource_max * 1.5',
      'floor(level / 2) + 1',
      '10',
      'a - (b - c)',
      'a / (b * c)',
    ]) {
      const once = canonicalExpression(text);
      expect(once).not.toBeNull();
      expect(canonicalExpression(once ?? '')).toBe(once);
    }
    expect(canonicalExpression('8+con_modifier')).toBe('8 + con_modifier');
    expect(canonicalExpression('a - (b - c)')).toBe('a - (b - c)');
    expect(canonicalExpression('1d8')).toBe('d8');
    expect(canonicalExpression('(proficiency_bonus)d6')).toBe('(proficiency_bonus)d6');
    expect(canonicalExpression('(2 + 1)d6')).toBe('(2 + 1)d6');
    expect(check('damage', ['damage'])).toEqual([]); // a name that starts with d is a name
    expect(check('d')).toEqual([]); // a bare d is a name; only d followed by digits is a die
  });

  it.each([
    ['', 'the expression ends where a value was expected (at position 1)'],
    ['8 +', 'the expression ends where a value was expected (at position 4)'],
    ['(3', 'a closing ) is missing (at position 3)'],
    ['3 4', "unexpected '4' (at position 3)"],
    ['2d', 'a number cannot run into letters (at position 2)'],
    ['foo(', 'the expression ends where a value was expected (at position 5)'],
    ['foo(1,', 'the expression ends where a value was expected (at position 7)'],
    ['3 +* 4', "unexpected '*' (at position 4)"],
    [')', "unexpected ')' (at position 1)"],
    ['1..2', "unexpected '.' (at position 3)"],
    ['5x', 'a number cannot run into letters (at position 2)'],
    ['2d0', 'a die needs between 1 and 1000 sides (at position 4)'],
    ['2000d6', 'a dice term needs between 1 and 1000 dice (at position 7)'],
    ['$x', "unexpected '$' (at position 1)"],
    ['level +', 'the expression ends where a value was expected (at position 8)'],
    ['(level)d99999999999', 'a number is too large (at position 20)'],
    ['2d99999999999', 'a number is too large (at position 14)'],
    ['d99999999999', 'a number is too large (at position 1)'],
  ])('refuses %j and says where: %s', (text, message) => {
    expect(check(text)).toEqual([message]);
    expect(canonicalExpression(text)).toBeNull();
  });

  it('refuses text too long or nested too deeply, and a run of digits too long to be a number', () => {
    expect(check('1'.repeat(501))).toEqual(['the expression is longer than 500 characters']);
    expect(check('('.repeat(200) + '1' + ')'.repeat(200))).toEqual(['the expression is nested too deeply (at position 65)']);
    const longRun = '9'.repeat(400);
    expect(check(longRun)).toEqual(['a number is too large (at position 401)']);
    expect(check('level + ' + longRun)).toEqual(['a number is too large (at position 409)']);
    expect(check('(1)d' + longRun)).toEqual(['a number is too large (at position 405)']);
  });

  it('checks what a formula uses', () => {
    const known = ['con_modifier', 'level'];
    expect(check('8 + con_modifier', known)).toEqual([]);
    expect(check('anything_goes + 1')).toEqual([]); // no list: any name
    expect(check('8 + wisdom', known)).toEqual(["unknown variable 'wisdom'"]);
    expect(check('2d6 + 1', known, true)).toEqual([]);
    expect(check('2d6 + 1', known, false)).toEqual(['dice are not allowed here (2d6)']);
    expect(check('floor()')).toEqual(["'floor' takes exactly 1 argument"]);
    expect(check('floor(1, 2)')).toEqual(["'floor' takes exactly 1 argument"]);
    expect(check('max(1)')).toEqual(["'max' takes at least 2 arguments"]);
    expect(check('max(1, 2, 3)')).toEqual([]);
    expect(check('bar(1)')).toEqual(["unknown function 'bar'"]);
    expect(check('level / 0')).toEqual(['division by zero']);
    expect(check('level / (2 - 2)')).toEqual(['division by zero']);
    expect(check('level / max(0, -1)')).toEqual(['division by zero']);
    expect(check('level / 2')).toEqual([]);
    expect(check('(1d4)d6')).toEqual(['the number of dice cannot itself be rolled ((d4)d6)']);
    expect(check('1 / 0', null, false)).toEqual(['division by zero']);
  });

  it('checks a field as the desktop schema test declares it', () => {
    const hp = ['con_modifier', 'proficiency_bonus'];
    expect(check('8 + con_modifier', hp)).toEqual([]);
    expect(check('max(1, proficiency_bonus) + 2d4', hp)).toEqual([]);
    expect(check('8 + wisdom', hp)).toEqual(["unknown variable 'wisdom'"]);
    expect(check('level * 2', ['level'], false)).toEqual([]);
    expect(check('1d6 + level', ['level'], false)).toEqual(['dice are not allowed here (d6)']);
  });
});

describe('every message', () => {
  it.each([
    ['(level)d6x', 'a dice term is written like (level)d6 (at position 10)'],
    ['2d6x', 'a dice term is written like 2d6 (at position 4)'],
    ['.', 'a lone . is not a number (at position 2)'],
    ['0d6', 'a dice term needs between 1 and 1000 dice (at position 4)'],
    ['max(1 2)', 'a , or a closing ) was expected (at position 7)'],
    ['d1001', 'a die needs between 1 and 1000 sides (at position 6)'],
    ['(1)d0', 'a die needs between 1 and 1000 sides (at position 6)'],
    ['1 + 2 )', "unexpected ')' (at position 7)"],
    // the desktop quotes one byte of a non-ASCII character, which its UI shows as U+FFFD
    ['level + é', "unexpected '�' (at position 9)"],
    ['-'.repeat(64) + '1', 'the expression is nested too deeply (at position 65)'],
  ])('refuses %j: %s', (text, message) => expect(check(text)).toEqual([message]));

  it('keeps the limits at their edges', () => {
    expect(check(' '.repeat(499) + '1')).toEqual([]);
    expect(check('é'.repeat(300))).toEqual(['the expression is longer than 500 characters']); // the desktop counts UTF-8 bytes
    expect(check('('.repeat(63) + '1' + ')'.repeat(63))).toEqual([]);
    expect(check('-'.repeat(63) + '1')).toEqual([]);
    expect(check('1000d1000 + d1')).toEqual([]);
    expect(check('2147483648d6')).toEqual(['a number is too large (at position 11)']);
  });

  it('lists every problem in the order the desktop finds them', () => {
    expect(check('ceil(x, y) + min() + nope(z)', ['x'])).toEqual([
      "'ceil' takes exactly 1 argument",
      "unknown variable 'y'",
      "'min' takes at least 2 arguments",
      "unknown function 'nope'",
      "unknown variable 'z'",
    ]);
    expect(check('(1d4)d6', null, false)).toEqual([
      'dice are not allowed here ((d4)d6)',
      'the number of dice cannot itself be rolled ((d4)d6)',
      'dice are not allowed here (d4)',
    ]);
    expect(check('(level)d8 + d4', null, false)).toEqual(['dice are not allowed here ((level)d8)', 'dice are not allowed here (d4)']);
    expect(check('x', [])).toEqual(["unknown variable 'x'"]); // an empty list allows no name
  });

  it('writes numbers and brackets as the desktop does', () => {
    expect(canonicalExpression('-(-(2))')).toBe('--2');
    expect(canonicalExpression('a * -b')).toBe('a * -b');
    expect(canonicalExpression('0.0078125')).toBe('0.007812'); // printf rounds an exact tie to even
    expect(canonicalExpression('0.0234375')).toBe('0.023438');
    expect(canonicalExpression('1' + '0'.repeat(25))).toBe('10000000000000000905969664'); // the double's exact value, as printf writes it
    expect(canonicalExpression('1234567.1234567')).toBe('1234567.123457');
  });
});
