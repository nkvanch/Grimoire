// src/content/races/raceBrowse.ts
// COMPENDIUM-1: extracted from app/creation/race.tsx so the Compendium's
// Race browser can share the exact same derivation logic instead of a
// second, independently-written copy. Darkvision/movement aren't direct
// Race fields — both are derived by scanning the race's own base Feature
// effects (grant_sense/grant_movement), the same "derive, don't fabricate"
// approach already used for monsters (monsterBrowse.ts) and backgrounds
// (backgroundBrowse.ts).
import type { ChoiceDefinition, Effect, Feature, Race, Subrace } from '../../engine/types';
import { currentContentExposure, exposedSubraces } from '../contentExposure';
import { SortOption, nameSortOptions, sourceSortOption } from '../contentQuery';
import { getContentProvenance } from '../provenance';

export const RACE_SIZE_ORDER = ['Tiny', 'Small', 'Medium', 'Large'] as const;
export const RACE_MOVEMENT_TYPES = ['fly', 'swim', 'climb', 'burrow'] as const;

/** Every effect of a record's features; a homebrew feature may have none written. */
const effectsOf = (record: { features: { effects?: Effect[] }[] }): Effect[] => record.features.flatMap(f => f.effects ?? []);

export function hasDarkvision(race: Pick<Race, 'features'>): boolean {
  return effectsOf(race).some(e => e.type === 'grant_sense' && e.senseType === 'darkvision');
}

export function raceMovementTypes(race: Pick<Race, 'features'>): string[] {
  return Array.from(new Set(effectsOf(race).flatMap(e => (e.type === 'grant_movement' && e.movementType ? [e.movementType] : []))));
}

export const RACE_GIFTS = ['resistances', 'proficiencies', 'spells'] as const;
export type RaceGift = (typeof RACE_GIFTS)[number];

/** A race with every subrace the lists show for it: its own, and the homebrew ones made for it. */
export function raceWithSubraces(race: Race, homebrewSubraces: Subrace[]): [Race, ...Subrace[]] {
  const own = homebrewSubraces.filter(s => s.parentId === race.id);
  return [race, ...exposedSubraces(race.subraces, currentContentExposure()), ...own];
}

/** What these (a race with its subraces) can give a character, by effect or by a pick. The desktop app counts the same
 *  (core/ruleset/dnd5e/rules/BrowseFacts.h, speciesGives). */
export function raceGives(parts: Pick<Race, 'features' | 'pendingChoices' | 'ancestryChoice'>[]): RaceGift[] {
  const found = new Set<RaceGift>();
  const effects = (list: Effect[]) => {
    for (const { type } of list) {
      if (type === 'grant_resistance' || type === 'grant_immunity') found.add('resistances');
      if (type === 'grant_proficiency') found.add('proficiencies');
      if (type === 'grant_spell') found.add('spells');
    }
  };
  const pick = (choice: ChoiceDefinition | undefined) => {
    if (choice?.kind === 'skill' || choice?.kind === 'tool') found.add('proficiencies');
    if (choice?.kind === 'spell') found.add('spells');
    // a cantrip picked from a list: each option is a feature of its own
    if (Array.isArray(choice?.pool)) for (const option of choice.pool) effects((option.value as Feature | null)?.effects ?? []);
  };
  // a trait that casts a spell by itself gives one too
  const casts = (f: Partial<Feature> | undefined) => { if (f?.abilityEffects?.some(a => a.type === 'cast_spell')) found.add('spells'); };
  for (const part of parts) {
    effects(effectsOf(part));
    part.features.forEach(casts);
    part.pendingChoices?.forEach(pick);
    for (const option of part.ancestryChoice?.options ?? []) {
      const given = [option.feature, ...(option.features ?? [])];
      effects(given.flatMap(f => f?.effects ?? []));
      given.forEach(casts);
      pick(option.pendingChoice);
    }
  }
  return RACE_GIFTS.filter(g => found.has(g));
}

/** Real, structured field — Race.subraces?.length > 0. */
export function hasSubraces(race: { subraces?: unknown[] }): boolean {
  return !!race.subraces && race.subraces.length > 0;
}

export function raceSourceLabel(race: Race, isHomebrew: boolean): string | undefined {
  return getContentProvenance(race, { isHomebrew }).sourceLabel;
}

const RACE_SIZE_RANK: Record<string, number> = { Tiny: 0, Small: 1, Medium: 2, Large: 3 };

export function raceSortOptions(isHomebrewOf: (race: Race) => boolean): SortOption<Race>[] {
  return [
    ...nameSortOptions<Race>(),
    sourceSortOption<Race>(r => raceSourceLabel(r, isHomebrewOf(r))),
    {
      id: 'size', label: 'Size',
      compare: (a, b) => (RACE_SIZE_RANK[a.size ?? ''] ?? 99) - (RACE_SIZE_RANK[b.size ?? ''] ?? 99) || a.name.localeCompare(b.name),
    },
  ];
}
