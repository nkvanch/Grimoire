// What an infusion's effects say besides an ordinary target.
import { toItemIndexEntry } from '../content/itemRepo.types';
import { armorWeight, isShield, isWeapon } from '../content/items/itemBrowse';
import type { Feature, Item } from './types';

export const CHOOSE_DAMAGE_TYPE = '__CHOOSE_DAMAGE_TYPE__';

export const THIS_WEAPON = 'this_weapon';

/** An infusion's feature, as the item carrying it keeps it. */
export const isInfusionFeature = (feature: Pick<Feature, 'id'>): boolean => feature.id.startsWith('infusion_');

/** True when applying the feature needs the player to pick a damage type first. */
export const asksForDamageType = (feature: Feature | undefined | null): boolean =>
  !!feature?.effects.some(e => e.target === CHOOSE_DAMAGE_TYPE);

const wordsOf = (text: string): string[] => (text.toLowerCase().match(/[a-z]+/g) ?? []).map(w => w.replace(/s$/, ''));
const NOT_A_KIND = new Set(['wondrou', 'item', 'suit', 'the', 'with', 'property', 'and', 'that']);

/** Whether an item is of the kind an infusion says it goes on. That is free text ("wondrous item (boots)", "a suit of armor"), so this only sorts a list. */
export function infusionFits(itemType: string, item: Item | undefined): boolean {
  const said = wordsOf(itemType);
  if (!said.length || said.includes('any')) return true;
  if (!item) return false;
  const entry = toItemIndexEntry(item);
  if (armorWeight(entry)) return said.includes('armor');
  if (isShield(entry)) return said.includes('shield');
  if (isWeapon(entry)) {
    const has = (property: string) => item.properties.some(p => p.toLowerCase().includes(property));
    return said.includes('weapon') && ['ammunition', 'thrown'].every(p => !said.includes(p) || has(p));
  }
  const named = wordsOf(item.name);
  return said.some(w => w.length > 2 && !NOT_A_KIND.has(w) && named.includes(w));
}
