import { ALL_BACKGROUNDS } from '../backgrounds';
import { ALL_CHAR_CLASSES } from '../classes';
import { takeClassInCreation } from '../creationClass';
import { addAdditionalEquipment } from '../items/equipmentDisplay';
import { globalContentDB } from '../classes/library';
import { makeEmptyEntity, DEFAULT_RULES as rules } from '../../engine/defaults';
import { grantBackground } from '../../engine/levelingBackground';
import { resolveChoice, resolveEquipmentChoice } from '../../engine/levelingResolveChoice';

const cls = (id: string) => ALL_CHAR_CLASSES.find(c => c.id === id)!;
const take = (entity: ReturnType<typeof makeEmptyEntity>, id: string) =>
  takeClassInCreation(entity, cls(id), 1, rules, { ...globalContentDB, spells: [], items: [] });

it("a class chosen instead of another one takes the first one's gear back, and nothing else", () => {
  const acolyte = ALL_BACKGROUNDS.find(b => b.id === 'acolyte')!;
  let e = grantBackground(makeEmptyEntity('gear'), acolyte);
  const kit = e.choices.find(c => c.definition.kind === 'equipment')!;
  const option = (kit.definition.pool as { id: string; itemFilter?: unknown }[]).find(o => !o.itemFilter)!;
  e = resolveEquipmentChoice(e, kit.id, { style: 'exact_options', optionId: option.id }, () => undefined, rules);
  e = addAdditionalEquipment(e, 'rope_hempen_50').entity;
  const before = e.inventory;

  e = take(e, 'rogue');
  const weapon = e.choices.find(c => c.definition.id === 'rogue_equip_a')!;
  e = resolveChoice(e, weapon.id, ['rapier'], rules);
  expect(e.inventory.carried.map(i => i.itemId)).toEqual(expect.arrayContaining(['leather_armor', 'rapier']));

  e = take(e, 'wizard');
  expect(e.inventory.carried.filter(i => i.itemId !== 'spellbook')).toEqual(before.carried);
  expect(e.inventory.currency).toEqual(before.currency);
});
