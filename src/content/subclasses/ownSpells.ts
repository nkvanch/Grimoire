// How a subclass brings spells: some it always has ready (domain, oath and circle spells), some it only adds to the list its class picks from.
import type { ChoiceOption, Effect, Grant, LevelEntry } from '../../engine/types';

/** Spell ids by the class level that brings them. */
export type SpellsByLevel = Record<number, string[]>;

/** The levels of a subclass with the spells it always has ready, which do not count among those known or prepared. */
export function withReadySpells(spells: SpellsByLevel, entries: LevelEntry[], cantripIds: string[] = []): LevelEntry[] {
  const first = entries[0].level;
  const byLevel = new Map(entries.map(e => [e.level, e]));
  for (const [key, spellIds] of Object.entries(spells)) {
    const level = Number(key);
    const entry = byLevel.get(level) ?? { level, hpDie: entries[0].hpDie, choices: [], grants: [] };
    const ready: Grant = { kind: 'known_spells', value: { spellIds, ...(level === first && cantripIds.length ? { cantripIds } : {}) } };
    byLevel.set(level, { ...entry, grants: [...entry.grants, ready] });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}

const named = (ids: string[]) => ids.map(id => id.replace(/_spell$/, '').replace(/_/g, ' ')).join(', ');

/** A patron's expanded list: spells on the warlock's list for this character, offered where a warlock spell is picked. */
export const expandedList = (patronId: string, spellIds: string[]): Grant => ({
  kind: 'feature',
  value: {
    id: `${patronId}_expanded_spells`,
    name: 'Expanded Spell List',
    source: { kind: 'subclass', refId: patronId },
    level: 1,
    actions: [],
    choices: [],
    passive: true,
    description: `These spells are added to the warlock spell list for you: ${named(spellIds)}.`,
    effects: [{ type: 'stat_modifier', target: 'spell_list:warlock', operation: 'add', value: spellIds, condition: null }],
  },
});

/** An option that brings ready spells at several class levels, such as a land of the Circle of the Land. */
export function readySpellsOption(id: string, name: string, subclassId: string, level: number, spells: SpellsByLevel): ChoiceOption {
  const steps = Object.entries(spells);
  return {
    id,
    label: name,
    value: {
      id,
      name,
      source: { kind: 'subclass', refId: subclassId },
      level,
      actions: [],
      choices: [],
      passive: true,
      description: `You always have these spells prepared: ${steps.map(([from, ids]) => `${named(ids)} (level ${from})`).join('; ')}.`,
      effects: steps.map(([from, spellIds]): Effect => ({
        type: 'grant_spell',
        target: '',
        operation: 'add',
        value: null,
        condition: null,
        spellIds,
        minLevel: Number(from),
      })),
    },
  };
}
