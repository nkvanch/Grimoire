// src/content/infusions/index.ts
// null) is additively appended onto an ItemInstance's own features when
// applied — see app/sheet/[id].tsx's handleApplyInfusion, which appends
// rather than replaces (unlike equip hydration). Reuses the exact Effect
// shapes traitCompiler.ts's buildTraitFeature already produces — no new
// engine plumbing needed for the ones that have a real mechanical hook.
//
// A weapon infusion's +1 is an effect on THIS_WEAPON, which only the weapon
// carrying it reads (engine/weaponAttackBonuses.ts). Infusions with no engine
// hook at all ship as feature: null (description only) rather than
// pretending to work.
import type { Feature } from '../../engine/types';

export type Infusion = {
  id:          string;
  name:        string;
  description: string;
  minLevel:    number;
  /** Informational only — what kind of item this is meant to go on. */
  itemType:    string;
  /** Additively appended to the item's features when applied; null = flavor-only. */
  feature:     Feature | null;
  /** Made by a person or brought by a pack (content/homebrewOptions.ts). */
  homebrew?:   true;
};

export const ALL_INFUSIONS: Infusion[] = [];

export function getInfusion(id: string): Infusion | null {
  return ALL_INFUSIONS.find(i => i.id === id) ?? null;
}

export function maxInfusedItems(level: number): number {
  if (level >= 18) return 6;
  if (level >= 14) return 5;
  if (level >= 10) return 4;
  if (level >= 6)  return 3;
  if (level >= 2)  return 2;
  return 0;
}
