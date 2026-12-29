// ============================================================================
// FILE: src/content/runtimeRules.ts
// They come from the installed content packs (each pack's `rules.<key>.records`, via the official provider); only when no pack is
// the official source does the hardcoded catalog answer, which is the built-in fallback and is empty in the app builds
// (metro.config.js swaps those modules for empty ones).
// ============================================================================
import type { BeastForm, CharClass, Feat, Race } from '../engine/types';
import type { MonsterTemplate } from './monsters/types';
import type { CompanionTemplate } from '../engine/companion';
import { getOfficialContentProvider } from './officialSource';
import { withPinnedList } from './pinnedOverlay';
import { ALL_BEAST_FORMS } from './beastforms';
import { ALL_INFUSIONS, Infusion } from './infusions';
import { homebrewInfusions } from './homebrewOptions';
import { COMPANION_TEMPLATES_BY_GRANT_FEATURE } from './companions';
import { ALL_MONSTER_TEMPLATES } from './monsters/srd';
import { ALL_CHAR_CLASSES } from './classes';
import { ALL_RACES } from './races';
import { ORIGIN_FEATS_2024 } from './feats/origin2024';

export function beastForms(): readonly BeastForm[] {
  const p = getOfficialContentProvider();
  return p ? (p.ruleRecords('beastForms') as BeastForm[]) : ALL_BEAST_FORMS;
}
export const findBeastForm = (id: string): BeastForm | undefined => beastForms().find(f => f.id === id);

/** The official infusions and the homebrew ones (content/homebrewOptions.ts). */
export function infusions(): readonly Infusion[] {
  const p = getOfficialContentProvider();
  const own = homebrewInfusions();
  const books = p ? (p.ruleRecords('infusions') as Infusion[]) : ALL_INFUSIONS;
  return own.length === 0 ? books : [...books.filter(b => !own.some(o => o.id === b.id)), ...own];
}
export const getInfusion = (id: string): Infusion | null => infusions().find(i => i.id === id) ?? null;

/** Companion templates by the id of the feature that grants them. */
export function companionTemplates(): Record<string, CompanionTemplate> {
  const p = getOfficialContentProvider();
  if (!p) return COMPANION_TEMPLATES_BY_GRANT_FEATURE;
  return Object.fromEntries((p.ruleRecords('companions') as { id: string; template: CompanionTemplate }[]).map(r => [r.id, r.template]));
}

/** The official monster templates (the installed packs', else the built-in fallback). */
export function officialMonsters(): readonly MonsterTemplate[] {
  const p = getOfficialContentProvider();
  return p ? p.monsters() : ALL_MONSTER_TEMPLATES;
}

/** The Origin feats of the 2024 rules. */
export function originFeats(): readonly Feat[] {
  const p = getOfficialContentProvider();
  return p ? p.feats().filter(f => f.category === 'origin') : ORIGIN_FEATS_2024;
}

let ownClasses: readonly CharClass[] = [];
/** Takes the homebrew classes; the store keeps them in step (store/homebrewStore.ts). */
export const registerHomebrewClasses = (classes: readonly CharClass[]): void => {
  ownClasses = classes;
};
/** Every class on the device: the homebrew ones, then the installed packs' (else the built-in fallback). The engine reads these when a caller passes
 *  none. Look one up with find: a changed copy of a book's class comes first. */
export function classRecords(): readonly CharClass[] {
  return withPinnedList('class', installedClasses());
}
/** The same as installed, without the versions a pinned character keeps. */
export function installedClasses(): readonly CharClass[] {
  const p = getOfficialContentProvider();
  return [...ownClasses, ...(p ? p.classes() : ALL_CHAR_CLASSES)];
}
/** A number of a class's own table at its level. The installed record answers where a kept version, from before the table was in the record, has none. */
export function classTableNumber(
  field: 'infusedItemsByLevel' | 'attunedItemsByLevel', c: { classId: string; level: number }, classDefinitions: readonly CharClass[] = classRecords(),
): number | undefined {
  const table = [classDefinitions, installedClasses()].map(list => list.find(d => d.id === c.classId)?.[field]).find(t => t);
  return table?.[c.level - 1];
}
/** The species of the installed packs, else the built-in fallback. */
export function officialRaces(): readonly Race[] {
  const p = getOfficialContentProvider();
  return withPinnedList('race', p ? p.races() : ALL_RACES);
}
