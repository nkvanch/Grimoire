// Decision 5: a weapon type a pack adds is recognised in an item's name, so its martial and ranged sides count (proficiency, and the
// "any martial weapon" equipment choices), as the books' weapon types do.
import { classifyWeaponByName, isMartialWeapon, isRangedWeapon, isWeapon } from '../itemBrowse';
import { registerPackVocabulary } from '../../vocabulary';
import type { ItemIndexEntry } from '../../itemRepo.types';

const entry = (name: string): ItemIndexEntry => ({ id: name, name, properties: [], hasDamageEffect: true }) as unknown as ItemIndexEntry;
const record = (id: string, name: string, martial: boolean, ranged: boolean) => ({
  type: 'dnd5e.weapon_type',
  id,
  name,
  record: { id, name, martial, ranged },
});

afterEach(() => registerPackVocabulary([]));

it("a pack's weapon type classifies an item named for it; the books' still win for their own names", () => {
  expect(classifyWeaponByName(entry('Cutlass of Tides'))).toBeNull();
  registerPackVocabulary([record('cutlass', 'Cutlass', true, false), record('harpoon_gun', 'Harpoon Gun', true, true)]);
  expect(classifyWeaponByName(entry('Cutlass of Tides'))).toEqual({ martial: true, ranged: false });
  expect(isMartialWeapon(entry('Cutlass of Tides'))).toBe(true);
  expect(isRangedWeapon(entry('Harpoon Gun +1'))).toBe(true);
  expect(isWeapon(entry('Harpoon Gun +1'))).toBe(true);
  expect(classifyWeaponByName(entry('Longsword +1'))).toEqual({ martial: true, ranged: false });
});
