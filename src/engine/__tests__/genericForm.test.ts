// Editing a record of the person's own categories: the desktop's checks in its words, blank values, writes at a path that keep
// every other member. The category is the desktop's own test sample (tests/test_app_schemas.cpp: kCredit, kPick, kOccupation).
import type { GenericDefinition } from '../genericDefinitions';
import { blankRecord, blankValue, canEdit, checkGenericRecord, getAt, newRecordId, removeAt, setAt } from '../genericForm';
import { categoryFields } from '../genericDefinitions';

const schema = (id: string, fields: unknown[], label?: string): GenericDefinition => ({
  type: 'schema',
  id,
  name: id,
  record: { id, rulesetId: 'coc7e', ...(label ? { label } : {}), fields },
});
const CREDIT = schema('coc.credit', [
  { id: 'min', kind: 'number', constraints: { integer: true, min: 0, max: 99 } },
  { id: 'max', kind: 'number', constraints: { integer: true, min: 0, max: 99 } },
]);
const PICK = schema('coc.skill_pick', [
  { id: 'skill', kind: 'text' },
  { id: 'points', kind: 'number', constraints: { integer: true, min: 0, max: 100, optional: true } },
]);
const OCCUPATION = schema(
  'coc.occupation',
  [
    { id: 'name', kind: 'text', label: 'Name' },
    { id: 'era', kind: 'enum', constraints: { options: ['1920s', 'modern'] } },
    { id: 'credit', kind: 'object', constraints: { schema: 'coc.credit' } },
    { id: 'skills', kind: 'list', constraints: { itemSchema: 'coc.skill_pick', uniqueBy: 'skill', minItems: 1 } },
    { id: 'income', kind: 'fixed_or_choice', constraints: { valueKind: 'number', optional: true } },
    { id: 'restricted', kind: 'boolean', constraints: { optional: true } },
    { id: 'tags', kind: 'list', constraints: { itemKind: 'text', optional: true } },
  ],
  'Occupation',
);
const KNOWN = [CREDIT, PICK, OCCUPATION];

const good = {
  id: 'dilettante',
  name: 'Dilettante',
  era: '1920s',
  credit: { min: 50, max: 99 },
  skills: [{ skill: 'Charm' }],
  unlisted: { keep: ['me', 1.5] },
};

describe("checkGenericRecord (the desktop's checks and words)", () => {
  it('passes a good record, whatever members the category does not list', () => {
    expect(checkGenericRecord(good, OCCUPATION, KNOWN)).toEqual([]);
  });
  it('reports each problem at its path', () => {
    const bad = {
      id: 'x',
      era: 'victorian',
      credit: { min: 5.5, max: 120 },
      restricted: 'yes',
      skills: [{ skill: 'Charm' }, { skill: 'Charm', points: -1 }],
      tags: ['a', 3],
    };
    expect(checkGenericRecord(bad, OCCUPATION, KNOWN)).toEqual([
      { path: 'name', message: 'required field missing: name' },
      { path: 'era', message: "'victorian' is not one of the options" },
      { path: 'credit.min', message: 'expected a whole number' },
      { path: 'credit.max', message: 'must be at most 99' },
      { path: 'skills[1].skill', message: '\'skill\' "Charm" is used by more than one entry' },
      { path: 'skills[1].points', message: 'must be at least 0' },
      { path: 'restricted', message: 'expected true or false, found text' },
      { path: 'tags[1]', message: 'expected text, found a number' },
    ]);
    expect(checkGenericRecord({ ...good, skills: [] }, OCCUPATION, KNOWN)).toEqual([
      { path: 'skills', message: 'needs at least 1 entries' },
    ]);
  });
  it('has nothing to report for a record whose category is not on this device', () => {
    expect(checkGenericRecord({ id: 'x' }, undefined, KNOWN)).toEqual([]);
  });
});

describe('what the form edits', () => {
  it('edits plain kinds and shapes on this device, and keeps the rest for the desktop', () => {
    const byId = Object.fromEntries(categoryFields(OCCUPATION).map(f => [f.id, canEdit(f, KNOWN)]));
    expect(byId).toEqual({ name: true, era: true, credit: true, skills: true, income: false, restricted: true, tags: true });
    expect(
      canEdit(
        categoryFields(OCCUPATION).find(f => f.id === 'credit')!,
        [OCCUPATION],
      ),
    ).toBe(false);
  });
  it('a new record holds its id and every required field, blank', () => {
    expect(blankRecord(OCCUPATION, 'new_one', KNOWN)).toEqual({
      id: 'new_one',
      name: '',
      era: '1920s',
      credit: { min: 0, max: 0 },
      skills: [],
    });
  });
  it('a player choice starts as a fixed blank value of its kind', () => {
    const bonus = {
      id: 'bonus',
      label: 'bonus',
      kind: 'fixed_or_choice',
      optional: false,
      constraints: { valueKind: 'number', valueConstraints: { min: 2 } },
    };
    expect(blankValue(bonus, KNOWN)).toEqual({ fixed: 2 });
  });
  it('a new id comes from the name and is not one already used', () => {
    expect(newRecordId('Mad Scientist!', new Set())).toBe('mad_scientist');
    expect(newRecordId('Mad Scientist', new Set(['mad_scientist', 'mad_scientist_2']))).toBe('mad_scientist_3');
    expect(newRecordId('!!!', new Set())).toBe('record');
  });
});

describe('writing at a path', () => {
  it('changes only what is written, and never the record it was given', () => {
    const next = setAt(good, ['skills', 0, 'points'], 40);
    expect(getAt(next, ['skills', 0, 'points'])).toBe(40);
    expect(next.unlisted).toBe(good.unlisted);
    expect(good.skills[0]).toEqual({ skill: 'Charm' });
  });
  it('removes a member written as undefined, and a list entry by its index', () => {
    expect('era' in setAt(good, ['era'], undefined)).toBe(false);
    const two = setAt(good, ['skills'], [{ skill: 'A' }, { skill: 'B' }]);
    expect(removeAt(two, ['skills', 0]).skills).toEqual([{ skill: 'B' }]);
  });
});
