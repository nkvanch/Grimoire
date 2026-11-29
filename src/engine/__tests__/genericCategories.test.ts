// Whether a category can be used, and the import's check of records against their categories: the desktop's rules and words
// (SchemaBundle.cpp, Schema.cpp, SchemaRegistry.cpp, FieldKinds.cpp, GenericPackage.cpp).
import { categoryIdProblem, categoryProblem, rejectedCategories } from '../genericCategories';
import { checkGenericImport } from '../genericImport';
import { checkGenericRecord } from '../genericForm';
import type { GenericDefinition } from '../genericDefinitions';

const category = (id: string, fields: unknown[], extra: Record<string, unknown> = {}): GenericDefinition => ({
  type: 'schema',
  id,
  name: id,
  record: { id, fields, ...extra },
});
const record = (type: string, id: string, values: Record<string, unknown> = {}): GenericDefinition => ({
  type,
  id,
  name: id,
  record: { id, ...values },
});

describe('a category id (SchemaBundle::idProblem)', () => {
  it('takes lowercase letters, digits, _ - and ., and refuses what the desktop refuses', () => {
    expect(categoryIdProblem('coc.occupation')).toBe('');
    expect(categoryIdProblem('')).toBe('a category needs an id');
    expect(categoryIdProblem('x'.repeat(65))).toBe('the id is longer than 64 characters');
    expect(categoryIdProblem('Occupation')).toBe('the id must start with a lowercase letter or digit');
    expect(categoryIdProblem('a:b')).toBe("the id may use only lowercase letters, digits, '_', '-' and '.'");
    expect(categoryIdProblem('std.thing')).toBe("the id is in the reserved namespace 'std.'");
    expect(categoryIdProblem('dnd5e.race')).toBe("the id is in the reserved namespace 'dnd5e.'");
    expect(categoryIdProblem('spell')).toBe("'spell' is a built-in content type");
    expect(categoryIdProblem('schema')).toBe("'schema' is a built-in content type");
  });
});

describe('a category definition (its first problem, "<reason> (<where>)")', () => {
  const problem = (fields: unknown[], extra: Record<string, unknown> = {}) => categoryProblem({ id: 'x', fields, ...extra });
  it('passes a sound one', () => {
    expect(
      problem([
        { id: 'name', kind: 'text' },
        { id: 'era', kind: 'enum', constraints: { options: ['a'] } },
      ]),
    ).toBe('');
  });
  it('refuses a broken shape', () => {
    expect(categoryProblem({ id: 'x' })).toBe('a schema needs a fields list (fields)');
    expect(problem([{ kind: 'text' }])).toBe('a field needs a text id (fields[0].id)');
    expect(problem([{ id: 'a', kind: 'text', constraints: [] }])).toBe('constraints must be an object (fields[0].constraints)');
    expect(problem([], { label: 3 })).toBe('label must be text (label)');
  });
  it('refuses a field the desktop refuses', () => {
    expect(
      problem([
        { id: 'a', kind: 'text' },
        { id: 'a', kind: 'text' },
      ]),
    ).toBe("field 'a' is declared twice (x.a)");
    expect(problem([{ id: 'a', kind: 'colour' }])).toBe("field kind 'colour' is not registered (x.a)");
    expect(problem([{ id: 'a', kind: 'text', constraints: { optional: 'yes' } }])).toBe('optional must be true or false (x.a)');
    expect(problem([{ id: 'a', kind: 'enum' }])).toBe('an enum needs a non-empty options list (x.a)');
    expect(problem([{ id: 'a', kind: 'list' }])).toBe('a list needs exactly one of itemKind and itemSchema (x.a)');
    expect(problem([{ id: 'a', kind: 'list', constraints: { itemKind: 'enum' } }])).toBe('an enum needs a non-empty options list (x.a)');
    expect(problem([{ id: 'a', kind: 'fixed_or_choice' }])).toBe('fixed_or_choice needs a valueKind (x.a)');
    expect(problem([{ id: 'a', kind: 'formula', constraints: { variables: [1] } }])).toBe('variables must be a list of names (x.a)');
    expect(problem([{ id: 'a', kind: 'text' }], { requireAnyOf: [['b']] })).toBe(
      "requireAnyOf names 'b', which is not a field of this schema (x)",
    );
  });
});

describe('which categories cannot be used (SchemaBundle::build)', () => {
  it("refuses one pointing at a category that is missing or refused, and keeps the desktop's shapes and its own", () => {
    const rejected = rejectedCategories([
      category('a', [{ id: 'b', kind: 'object', constraints: { schema: 'b' } }]),
      category('b', [{ id: 'bad', kind: 'enum' }]),
      category('c', [{ id: 'gone', kind: 'list', constraints: { itemSchema: 'nowhere' } }]),
      category('d', [
        { id: 'choices', kind: 'list', constraints: { itemSchema: 'std.choice' } },
        { id: 'h', kind: 'object', constraints: { schema: 'dnd5e.class.v2.health' } },
      ]),
    ]);
    expect(Object.fromEntries(rejected)).toEqual({
      b: 'an enum needs a non-empty options list (b.bad)',
      a: 'it points at a schema that does not exist',
      c: 'it points at a schema that does not exist',
    });
  });
});

describe("the import's check of records (appGenericChecks)", () => {
  const pick = category('coc.skill_pick', [{ id: 'skill', kind: 'text' }]);
  const occupation = category('coc.occupation', [
    { id: 'name', kind: 'text' },
    { id: 'skills', kind: 'list', constraints: { itemSchema: 'coc.skill_pick', minItems: 1 } },
    { id: 'income', kind: 'fixed_or_choice', constraints: { valueKind: 'number', valueConstraints: { min: 0 }, optional: true } },
    { id: 'choices', kind: 'list', constraints: { itemSchema: 'std.choice', uniqueBy: 'id', optional: true } },
  ]);

  it('passes good records, refuses a bad one at its path, and carries one nothing describes', () => {
    const good = record('coc.occupation', 'dilettante', { name: 'Dilettante', skills: [{ skill: 'Charm' }] });
    const bad = record('coc.occupation', 'bad', { skills: [] });
    const odd = record('playbook', 'trickster', { moves: ['bluff'] });
    expect(checkGenericImport([pick, occupation, good, bad, odd], [])).toEqual({
      problems: [
        'generic "coc.occupation" "bad": name: required field missing: name',
        'generic "coc.occupation" "bad": skills: needs at least 1 entries',
      ],
      uncheckedTypes: ['playbook'],
    });
  });
  it('checks a ruleset record as a declaration with its DM side, and refuses one that takes a built-in id (decision 6)', () => {
    const game = (id: string, extra: Record<string, unknown> = {}) =>
      record('ruleset', id, { id, label: 'My Game', gameId: 'mygame', ...extra });
    expect(checkGenericImport([game('mygame')], [])).toEqual({ problems: [], uncheckedTypes: [] });
    expect(checkGenericImport([game('mygame', { dmSide: { payloadFormat: 2 } }), game('dnd5e-2014')], []).problems).toEqual([
      'ruleset "mygame": payload format 2 is not one this app reads (/dmSide/payloadFormat).',
      'ruleset "dnd5e-2014": this build already has a ruleset with that id, which a declaration cannot replace.',
    ]);
  });
  it("checks against the device's categories, and the package's own definition of one wins", () => {
    const rec = record('coc.skill_pick', 'p', { skill: 'Charm' });
    expect(checkGenericImport([rec], [pick]).problems).toEqual([]);
    const stricter = category('coc.skill_pick', [
      { id: 'skill', kind: 'text' },
      { id: 'points', kind: 'number' },
    ]);
    expect(checkGenericImport([stricter, rec], [pick]).problems).toEqual([
      'generic "coc.skill_pick" "p": points: required field missing: points',
    ]);
  });
  it('refuses a category that cannot be used, and its records with it', () => {
    const broken = category('bad.cat', [{ id: 'a', kind: 'enum' }]);
    expect(checkGenericImport([broken, record('bad.cat', 'r')], []).problems).toEqual([
      'category "bad.cat" cannot be used: an enum needs a non-empty options list (bad.cat.a).',
      'generic "bad.cat" "r": its category cannot be used: an enum needs a non-empty options list (bad.cat.a).',
    ]);
  });
  it("checks a player choice: a fixed value, or one of the record's own choices that fits (FieldKinds.cpp)", () => {
    const known = [pick, occupation];
    const check = (values: Record<string, unknown>) =>
      checkGenericRecord({ id: 'r', name: 'R', skills: [{ skill: 'A' }], ...values }, occupation, known).map(
        i => `${i.path}: ${i.message}`,
      );
    expect(check({ income: { fixed: 50 } })).toEqual([]);
    expect(check({ income: { fixed: -1 } })).toEqual(['income.fixed: must be at least 0']);
    expect(check({ income: 5 })).toEqual(['income: expected {"fixed": ...} or {"choiceId": ...}, found a number']);
    expect(check({ income: {} })).toEqual(['income: give a fixed value or a choice; neither is here']);
    expect(check({ income: { choiceId: 'c9' } })).toEqual(["income.choiceId: no choice with id 'c9'"]);
    expect(check({ income: { choiceId: 'c1' }, choices: [{ id: 'c1', output: { kind: 'number', constraints: { min: 0 } } }] })).toEqual([]);
    expect(check({ income: { choiceId: 'c1' }, choices: [{ id: 'c1', output: { kind: 'text' } }] })).toEqual([
      'income.choiceId: the choice produces text but this field takes number',
    ]);
    expect(check({ income: { choiceId: 'c1' }, choices: [{ id: 'c1', output: { kind: 'number' } }] })).toEqual([
      'income.choiceId: the choice has no min, but this field requires one',
    ]);
    expect(check({ choices: [{ id: 'c1' }] })).toEqual(['choices[0].output: required field missing: output']);
  });
});

describe("a formula field, checked by the desktop's formula language (genericExpression.ts)", () => {
  const hp = category('hp', [
    { id: 'start', kind: 'formula', constraints: { variables: ['level', 'con_modifier'], allowDice: false, min: 1 } },
    { id: 'roll', kind: 'expression', constraints: { optional: true } },
  ]);
  const check = (values: Record<string, unknown>) =>
    checkGenericRecord({ id: 'r', ...values }, hp, [hp]).map(i => `${i.path}: ${i.message}`);
  it('takes a number or a formula over its variables, and refuses what the desktop refuses', () => {
    expect(check({ start: 8 })).toEqual([]);
    expect(check({ start: '8 + con_modifier' })).toEqual([]);
    expect(check({ start: 0 })).toEqual(['start: must be at least 1']);
    expect(check({ start: '8 + wis_modifier' })).toEqual(["start: unknown variable 'wis_modifier'"]);
    expect(check({ start: '1d8 + level' })[0]).toMatch(/^start: dice are not allowed here/);
    expect(check({ start: true })).toEqual(['start: expected a number or a formula, found true/false']);
    expect(check({ start: 8, roll: 3 })).toEqual(['roll: expected a formula written as text, found a number']);
    expect(check({ start: 8, roll: '2d6 +' })).toHaveLength(1);
  });
});
