// What an infusion's effects say besides an ordinary target.
import type { Feature } from './types';

export const CHOOSE_DAMAGE_TYPE = '__CHOOSE_DAMAGE_TYPE__';

export const THIS_WEAPON = 'this_weapon';

/** An infusion's feature, as the item carrying it keeps it. */
export const isInfusionFeature = (feature: Pick<Feature, 'id'>): boolean => feature.id.startsWith('infusion_');

/** True when applying the feature needs the player to pick a damage type first. */
export const asksForDamageType = (feature: Feature | undefined | null): boolean =>
  !!feature?.effects.some(e => e.target === CHOOSE_DAMAGE_TYPE);
