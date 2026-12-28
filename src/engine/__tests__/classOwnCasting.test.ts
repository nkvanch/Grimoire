// A class brings its own casting numbers: the slots its progression gives, whether its levels round up, how many items it infuses and
// attunes. The class here is invented, so no table in the code knows it: what an installed pack's class gets is what this one gets.
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { levelUpClass } from '../leveling';
import { repairSpellSlots } from '../classCasting';
import { highestPreparableLevel, preparedSpellCount } from '../levelingSpells';
import { infusionCapacity } from '../infusionCapacity';
import { attunementCap } from '../inventory';
import { getProgressionForClass } from '../../content/classes/progressions';
import { HALF_CASTER_SLOTS, withSlotRows } from '../../content/classes/spellSlotTables';
import { officialClasses } from '../../content/runtimeRules';
import type { CharClass, ClassProgression, Entity } from '../types';

const FROM_FIRST = HALF_CASTER_SLOTS.map(r => (r.level === 1 ? { level: 1, slots: HALF_CASTER_SLOTS[1].slots } : r));
const entries: ClassProgression['entries'] = Array.from({ length: 20 }, (_, i) => ({
  level: i + 1,
  hpDie: 8,
  choices: [],
  grants: i === 0 ? [{ kind: 'init_spellcasting', value: { ability: 'int' } }] : [],
}));
const byLevel = (steps: [number, number][]) =>
  Array.from({ length: 20 }, (_, i) => steps.reduce((n, [from, v]) => (i + 1 >= from ? v : n), 0));
const gearwright = {
  id: 'gearwright',
  name: 'Gearwright',
  hitDie: 8,
  features: [],
  spellcastingAbility: 'int',
  spellcastingStyle: 'half',
  spellPreparationPolicy: 'full_list_prepared',
  infusedItemsByLevel: byLevel([
    [2, 2],
    [6, 3],
    [10, 4],
    [14, 5],
    [18, 6],
  ]),
  attunedItemsByLevel: byLevel([
    [1, 3],
    [10, 4],
    [14, 5],
    [18, 6],
  ]),
  rawProgression: withSlotRows({ classId: 'gearwright', entries }, FROM_FIRST),
} as unknown as CharClass;
const defs = () => [...officialClasses(), gearwright]; // read in each test: the packs are installed before the first

const level = (e: Entity, classId: string, times: number): Entity => {
  const def = defs().find(c => c.id === classId)!;
  for (let i = 0; i < times; i++) e = levelUpClass(e, classId, getProgressionForClass(def), DEFAULT_RULES, def, defs());
  return e;
};
const fresh = (): Entity => {
  const e = makeEmptyEntity('own');
  return { ...e, stats: { ...e.stats, int: 19 }, identity: { ...e.identity, level: 0, classes: [] } };
};
const totals = (e: Entity) =>
  Object.values(e.spellcasting!.slots)
    .map(s => s.total)
    .filter(n => n > 0);

it('gets the slots of its own table at every level', () => {
  expect([1, 2, 3, 5].map(n => totals(level(fresh(), 'gearwright', n)))).toEqual([[2], [2], [3], [4, 2]]);
});

it('prepares as a half caster and infuses by its own numbers', () => {
  const e = level(fresh(), 'gearwright', 2);
  expect(preparedSpellCount(e, 'gearwright', defs())?.limit).toBe(5);
  expect(highestPreparableLevel(e, 'gearwright', defs())).toBe(1);
  expect(infusionCapacity(e, defs())).toBe(2);
  expect(infusionCapacity(level(e, 'gearwright', 4), defs())).toBe(3);
});

it('attunes to more items as it grows', () => {
  expect([9, 10, 18].map(n => attunementCap(level(fresh(), 'gearwright', n), defs()))).toEqual([3, 4, 6]);
});

it('counts half its levels rounded up beside another caster, and prepares by its own table there', () => {
  const e = level(level(fresh(), 'gearwright', 3), 'wizard', 1);
  expect(totals(e)).toEqual([4, 2]); // caster level 2 + 1
  expect(highestPreparableLevel(level(e, 'wizard', 4), 'gearwright', defs())).toBe(1);
});

it('has no slots before the level its table starts at, also with pact magic', () => {
  const late = {
    ...gearwright,
    id: 'latecomer',
    spellcastingStyle: 'pact',
    rawProgression: withSlotRows({ classId: 'latecomer', entries }, HALF_CASTER_SLOTS),
  } as unknown as CharClass;
  const all = [...defs(), late];
  const pact = (e: Entity) =>
    Object.values(e.spellcasting!.pactSlots!)
      .map(s => s.total)
      .filter(n => n > 0);
  const take = (e: Entity) => levelUpClass(e, 'latecomer', getProgressionForClass(late), DEFAULT_RULES, late, all);
  expect(pact(take(fresh()))).toEqual([]);
  expect(pact(take(take(fresh())))).toEqual([2]);
});

it('keeps its slots when the record of the subclass that casts is not installed', () => {
  const e = level(fresh(), 'gearwright', 1);
  const spells = { ...e.spellcasting!, slots: { ...e.spellcasting!.slots, '1': { total: 4, used: 1 } } };
  const lost = {
    ...e,
    spellcasting: spells,
    identity: {
      ...e.identity,
      level: 7,
      classId: 'fighter',
      subclassId: 'gone',
      classes: [{ classId: 'fighter', subclassId: 'gone', level: 7 }],
    },
  } as unknown as Entity;
  expect(totals(level(lost, 'barbarian', 1))).toEqual([4]);
});

it('a character saved without slots has them once it is opened', () => {
  const good = level(fresh(), 'gearwright', 3);
  const empty = {
    ...good,
    spellcasting: {
      ...good.spellcasting!,
      slots: Object.fromEntries(Object.keys(good.spellcasting!.slots).map(t => [t, { total: 0, used: 0 }])),
    },
  } as unknown as Entity;
  expect(totals(repairSpellSlots(empty, defs()))).toEqual([3]);
});

it('opening leaves a character alone that has slots, casts nothing, or whose class is not installed', () => {
  const good = level(fresh(), 'gearwright', 3);
  expect(repairSpellSlots(good, defs())).toBe(good);
  const fighter = level(fresh(), 'fighter', 3);
  expect(repairSpellSlots(fighter, defs())).toBe(fighter);
  const gone = { ...good, spellcasting: { ...good.spellcasting!, slots: {} } } as unknown as Entity;
  expect(repairSpellSlots(gone, officialClasses())).toBe(gone);
});
