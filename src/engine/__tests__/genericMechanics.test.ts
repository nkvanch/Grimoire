// The desktop's mechanic check (core/schema/Mechanics.cpp checkMechanics; its cases follow tests/test_mechanics.cpp): a field a category
// marks as a place for a mechanic holds only mechanics the app knows, with their parameters as their own shape says.
import { checkMechanics } from '../genericMechanics';
import { checkGenericImport } from '../genericImport';
import type { GenericDefinition } from '../genericDefinitions';

const category = (id: string, fields: unknown[]): GenericDefinition => ({
  type: 'schema',
  id,
  name: id,
  record: { id, version: 1, fields },
});
const REQUIREMENT = { mechanicKind: 'requirement_predicate', mechanicOperatorKey: 'predicate', mechanicChildrenKey: 'children' };
const movement = category('house.movement', [
  { id: 'type', kind: 'text' },
  { id: 'condition', kind: 'opaque', constraints: { optional: true, mechanicKind: 'movement_condition' } },
]);
const creature = category('house.creature', [
  { id: 'name', kind: 'text' },
  { id: 'movements', kind: 'list', constraints: { itemSchema: 'house.movement', optional: true } },
  { id: 'rules', kind: 'opaque', constraints: { optional: true, mechanicKind: 'creature_rule' } },
]);
const boon = category('house.boon', [
  { id: 'name', kind: 'text' },
  { id: 'requires', kind: 'object', constraints: { schema: 'std.requirement', optional: true, ...REQUIREMENT } },
]);
const known = [movement, creature, boon];
const paths = (record: Record<string, unknown>, cat = creature) => checkMechanics(record, cat, known).map(i => i.path);
const manual = (extra: Record<string, unknown> = {}) => ({
  type: 'grimoire.manual_instruction',
  description: 'During a lunar eclipse, flying creatures must land.',
  resolutionAuthority: 'gm',
  ...extra,
});

it('a rule nobody wrote an operator for is written down as a manual instruction, in any place a mechanic may be', () => {
  expect(checkMechanics({ name: 'Moth', rules: manual() }, creature, known)).toEqual([]);
  expect(paths({ name: 'Moth', movements: [{ type: 'fly', condition: manual({ resolutionAuthority: 'table' }) }] })).toEqual([]);
});

it('an operator the app does not know is refused, never quietly taken as manual; so is a malformed one', () => {
  expect(checkMechanics({ name: 'X', movements: [{ type: 'fly', condition: { type: 'only_at_night' } }] }, creature, known)).toEqual([
    { path: 'movements[0].condition', message: "unrecognized movement_condition operator 'only_at_night'" },
  ]);
  expect(paths({ name: 'X', rules: { type: 'level_at_least' } })).toEqual(['rules']); // a requirement predicate, in the wrong place
  expect(checkMechanics({ name: 'X', rules: 'fly' }, creature, known)).toEqual([
    { path: 'rules', message: 'a mechanic must be an object with a type' },
  ]);
  expect(checkMechanics({ name: 'X', rules: { speed: 3 } }, creature, known)).toEqual([
    { path: 'rules.type', message: 'a mechanic needs a text type' },
  ]);
  expect(paths({ name: 'X', rules: { type: '' } })).toEqual(['rules.type']);
});

it("a mechanic's parameters are checked against its own shape", () => {
  expect(paths({ name: 'X', rules: manual({ resolutionAuthority: 'wizard' }) })).toEqual(['rules.resolutionAuthority']);
  expect(paths({ name: 'X', rules: { type: 'grimoire.manual_instruction' } })).toEqual(['rules.description', 'rules.resolutionAuthority']);
});

it('a member the category does not list is never read as a rule', () => {
  expect(
    checkMechanics(
      { name: 'Old', legacyRules: { type: 'heal' }, movements: [{ type: 'fly', extra: { type: 'teleport' } }] },
      creature,
      known,
    ),
  ).toEqual([]);
});

it('a requirement tree: each predicate the app knows, a node that only combines is fine, and the manual instruction is allowed', () => {
  const tree = {
    combine: 'all',
    children: [
      { predicate: 'level_at_least', parameters: { level: 3 } },
      { combine: 'any', children: [{ predicate: 'has_feature', parameters: { id: 'rage' } }, { predicate: 'can_fly' }] },
      { predicate: 'grimoire.manual_instruction', description: 'Sworn to the old oath.', resolutionAuthority: 'gm' },
    ],
  };
  expect(checkMechanics({ name: 'Boon', requires: tree }, boon, known)).toEqual([
    { path: 'requires.children[1].children[1]', message: "unrecognized requirement_predicate operator 'can_fly'" },
  ]);
  expect(checkMechanics({ name: 'Boon', requires: { combine: 'all' } }, boon, known)).toEqual([
    { path: 'requires.predicate', message: 'a mechanic needs a text predicate' },
  ]);
});

it('the import refuses a record with a rule the app does not know, in the desktop words', () => {
  const rec: GenericDefinition = {
    type: 'house.boon',
    id: 'b1',
    name: 'Boon',
    record: { id: 'b1', name: 'Boon', requires: { predicate: 'can_fly' } },
  };
  expect(checkGenericImport([boon, rec], []).problems).toEqual([
    `generic "house.boon" "b1": requires: unrecognized requirement_predicate operator 'can_fly'`,
  ]);
  expect(
    checkGenericImport([boon, { ...rec, record: { ...rec.record, requires: { predicate: 'has_proficiency' } } }], []).problems,
  ).toEqual([]);
});
