// What the sheet asks of a class is answered for a homebrew one too: the screens ask the engine without handing it a class list.
import { useHomebrewStore } from '../homebrewStore';
import { makeEmptyEntity } from '../../engine/defaults';
import { infusionCapacity } from '../../engine/infusionCapacity';
import { infusionLevel } from '../../engine/infusionLevel';
import { attunementCap } from '../../engine/inventory';
import { highestPreparableLevel, preparedSpellCount } from '../../engine/levelingSpells';
import { isPreparedCasterClass } from '../../engine/spellCastingContext';
import type { CharClass, Entity } from '../../engine/types';

const each = (n: number) => Array.from({ length: 20 }, () => n);
const gearwright = {
  id: 'gearwright',
  name: 'Gearwright',
  hitDie: 8,
  features: [],
  spellcastingAbility: 'int',
  spellcastingStyle: 'full',
  spellPreparationPolicy: 'full_list_prepared',
  infusedItemsByLevel: each(2),
  attunedItemsByLevel: each(4),
} as unknown as CharClass;
const character = (classId: string, level: number): Entity => {
  const e = makeEmptyEntity('own');
  return {
    ...e,
    stats: { ...e.stats, int: 16 },
    identity: { ...e.identity, level: 9, classes: [{ classId, subclassId: null, level }] },
  } as unknown as Entity;
};

afterEach(() => useHomebrewStore.setState({ classes: [] }));

it('a homebrew class infuses, attunes and prepares by its own record', () => {
  const e = character('gearwright', 3);
  expect(infusionCapacity(e)).toBe(0); // not on the device
  useHomebrewStore.setState({ classes: [gearwright] });
  expect(infusionCapacity(e)).toBe(2);
  expect(infusionLevel(e)).toBe(3);
  expect(attunementCap(e)).toBe(4);
  expect(isPreparedCasterClass('gearwright')).toBe(true);
  expect(preparedSpellCount(e, 'gearwright')).toEqual({ prepared: 0, limit: 6 });
  expect(highestPreparableLevel(e, 'gearwright')).toBe(2);
});

it("a changed copy of a book's class answers in its place", () => {
  useHomebrewStore.setState({ classes: [{ ...gearwright, id: 'fighter' }] });
  expect(infusionCapacity(character('fighter', 3))).toBe(2);
});
