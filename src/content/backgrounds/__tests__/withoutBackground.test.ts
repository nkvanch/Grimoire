import { FULL_BACKGROUND_LIBRARY } from '..';
import { withoutBackground } from '../withoutBackground';
import { ALL_ITEMS } from '../../items';
import { toItemIndexEntry } from '../../itemRepo.types';
import { makeEmptyEntity, DEFAULT_RULES as rules } from '../../../engine/defaults';
import { grantBackground } from '../../../engine/levelingBackground';
import { applyLanguageChoiceToEntity } from '../../../engine/levelingProficiencyChoices';
import { resolveEquipmentChoice } from '../../../engine/levelingResolveChoice';
import { recomputeDerived } from '../../../engine/pipeline';
import { BACKGROUND_CHOICE_PREFIX, type Entity } from '../../../engine/types';

const bg = (id: string) => FULL_BACKGROUND_LIBRARY.find(b => b.id === id)!;
const items = new Map(ALL_ITEMS.map(i => [i.id, toItemIndexEntry(i)]));
const pick = (e: Entity, id: string) =>
  recomputeDerived(grantBackground({ ...e, identity: { ...e.identity, backgroundId: id } }, bg(id)), rules);
const ofBackground = (e: Entity) => e.choices.filter(c => c.definition.id.startsWith(BACKGROUND_CHOICE_PREFIX));

/** An acolyte with both languages picked and the kit taken. */
function acolyte(): Entity {
  let e = pick(makeEmptyEntity('change'), 'acolyte');
  e = applyLanguageChoiceToEntity(e, e.choices.find(c => c.definition.kind === 'language')!.id, ['dwarvish', 'elvish'], rules);
  const kit = e.choices.find(c => c.definition.kind === 'equipment')!;
  const option = (kit.definition.pool as { id: string; itemFilter?: unknown }[]).find(o => !o.itemFilter)!;
  return resolveEquipmentChoice(e, kit.id, { style: 'exact_options', optionId: option.id }, id => items.get(id), rules);
}

describe('choosing another background while the character is made', () => {
  it('takes back the picks and the kit of the first one', () => {
    const before = acolyte();
    expect(before.inventory.carried.length).toBeGreaterThan(0);
    const after = recomputeDerived(withoutBackground(before, bg('acolyte')), rules);
    expect(after.inventory.carried).toEqual([]);
    expect(after.inventory.currency).toEqual(makeEmptyEntity('change').inventory.currency);
    expect(after.proficiencies.languages).toEqual([]);
    expect(after.skills.skills.insight.trained).toBe(false);
    expect(after.features).toEqual([]);
    expect(ofBackground(after)).toEqual([]);
  });

  it('asks everything again when the same one is chosen again', () => {
    const again = ofBackground(pick(withoutBackground(acolyte(), bg('acolyte')), 'acolyte'));
    expect(again.map(c => c.resolved)).toEqual(again.map(() => false));
    expect(new Set(again.map(c => c.id)).size).toBe(again.length);
  });
});
