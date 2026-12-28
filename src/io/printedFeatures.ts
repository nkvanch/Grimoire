// ============================================================================
// FILE: src/io/printedFeatures.ts
// The features a character's printed sheet and text copy list. What a class plays from its own action card is left out; what the player
// chose is not, whatever it does: on paper it is the only place that says which maneuvers, infusions or mastered weapons were picked.
// ============================================================================
import { MASTERY_RULES, masteryEntryFor } from '../content/weaponMastery';
import { knownInfusions } from '../engine/knownInfusions';
import { splitSelection } from '../engine/prerequisites';
import type { Entity, Feature } from '../engine/types';
import { masteredWeaponIds } from '../engine/weaponMastery';

export type PrintedFeature = { name: string; text: string };

/** The ids of the features the character's picks brought. An option taken for one spell keeps that spell in its id. */
function pickedFeatureIds(entity: Entity): Set<string> {
  const picked = new Set<string>();
  for (const {
    resolved,
    definition: { pool },
    selections,
  } of entity.choices ?? []) {
    if (!resolved || !Array.isArray(pool)) continue;
    for (const selection of selections) {
      const { optionId, target } = splitSelection(String(selection));
      const id = (pool.find(o => o.id === optionId)?.value as Feature | undefined)?.id;
      if (id) picked.add(target === undefined ? id : `${id}::${target}`);
    }
  }
  return picked;
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

export function printedFeatures(entity: Entity, itemName: (id: string) => string): PrintedFeature[] {
  const picked = pickedFeatureIds(entity);
  const out = (entity.features ?? [])
    .filter(f => f.passive || !f.activation || picked.has(f.id))
    .map(f => ({ name: f.name, text: f.description ?? '' }));
  for (const i of knownInfusions(entity))
    out.push({ name: `Infusion: ${i.name}${i.on ? ` (on ${itemName(i.on.itemId)})` : ''}`, text: i.description });
  const mastered = masteredWeaponIds(entity).flatMap(id => masteryEntryFor(id) ?? []);
  if (mastered.length > 0) {
    out.push({
      name: 'Mastered weapons',
      text: mastered.map(w => `${w.name} (${capital(w.mastery)}: ${MASTERY_RULES[w.mastery].replace(/\.$/, '')}).`).join(' '),
    });
  }
  return out;
}
