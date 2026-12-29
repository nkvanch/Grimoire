import type { ChoiceDefinition } from '../../engine/types';

/** Magical Secrets: two spells from any class's list, of a level the bard can cast, or cantrips. */
export const magicalSecrets = (id: string): ChoiceDefinition => ({
  id,
  prompt: "Magical Secrets: choose 2 spells or cantrips from any class's list.",
  kind: 'spell',
  count: 2,
  pool: 'all',
  grants: [],
  required: true,
  resolved: false,
  spellFilter: { lists: 'any', includeCantrips: true, label: 'Magical Secrets' },
});
