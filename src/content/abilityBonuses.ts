// The ability scores a species, subrace or background raises, read from its effects: in a few words for a list, in a sentence for a
// homebrew record, and as a list to filter by. The desktop app says the same (core/ruleset/dnd5e/rules/AbilityBonuses.h).
import type { Ability, Feature, Race } from '../engine/types';

// (a homebrew record may come without `effects`)
type Raises = { features: (Pick<Feature, 'name'> & Partial<Pick<Feature, 'effects'>>)[]; flexibleAsi?: Race['flexibleAsi'] };

export const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const ABILITIES = Object.keys(ABILITY_NAMES) as Ability[];
/** The abilities as filter chips. */
export const ABILITY_OPTIONS = ABILITIES.map(a => ({ id: a, label: a.toUpperCase() }));

/** What one feature adds to ability scores, in the order it says. */
const bonusesOf = (feature: Raises['features'][number]): [Ability, number][] =>
  (feature.effects ?? []).flatMap(e =>
    e.type === 'stat_modifier' && e.operation === 'add' && typeof e.value === 'number' && e.target in ABILITY_NAMES
      ? [[e.target as Ability, e.value] as [Ability, number]]
      : [],
  );

const sameForAll = (bonuses: [Ability, number][]) => bonuses.length === ABILITIES.length && bonuses.every(b => b[1] === bonuses[0][1]);
const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);

function choiceText({ features, flexibleAsi }: Raises): string {
  const mode = flexibleAsi?.mode;
  if (!mode) return '';
  if (mode.kind === 'two_distinct_plus_one') return `+1 to two${features.some(f => bonusesOf(f).length) ? ' others' : ''} of your choice`;
  if (mode.kind === 'two_and_one') return '+2 and +1 of your choice';
  const from = mode.restrictTo?.map(a => a.toUpperCase()).join(', ');
  return `+2 and +1, or +1 to three, ${from ? `from ${from}` : 'of your choice'}`;
}

/** "+2 DEX, +1 CHA", "+1 to all", "+2 and +1 of your choice"; empty when it raises none. */
export function abilityBonusText(record: Raises): string {
  const fixed = record.features.flatMap(bonusesOf);
  const said = sameForAll(fixed) ? [`${signed(fixed[0][1])} to all`] : fixed.map(([a, n]) => `${signed(n)} ${a.toUpperCase()}`);
  return [...said, choiceText(record)].filter(Boolean).join(', ');
}

/** The names of what it gives, without the features that only raise abilities: abilityBonusText says those. */
export const otherFeatureNames = (record: Raises): string[] =>
  record.features.filter(f => !f.effects?.length || bonusesOf(f).length < f.effects.length).map(f => f.name);

/** What it gives in short: the abilities it raises, then the names of the rest. */
export const featureLines = (record: Raises): string[] => [abilityBonusText(record), ...otherFeatureNames(record)].filter(Boolean);

/** Every ability these (a species with its subraces, or one background) can raise, by themselves or by the player's choice. */
export function abilitiesRaised(parts: Raises[]): Ability[] {
  const raised = new Set<Ability>();
  for (const part of parts) {
    for (const [ability, amount] of part.features.flatMap(bonusesOf)) if (amount > 0) raised.add(ability);
    const mode = part.flexibleAsi?.mode;
    if (!mode) continue;
    const excluded = mode.kind === 'two_distinct_plus_one' ? (mode.exclude ?? []) : [];
    const offered = (mode.kind === 'two_one_or_three_one' && mode.restrictTo) || ABILITIES;
    offered.filter(a => !excluded.includes(a)).forEach(a => raised.add(a));
  }
  return ABILITIES.filter(a => raised.has(a));
}

/** "Your Dexterity score increases by 2, and your Charisma score increases by 1." */
export function abilityBonusSentence(bonuses: Partial<Record<Ability, number>>): string {
  const given = ABILITIES.flatMap(a => (bonuses[a] ? [[a, bonuses[a]] as [Ability, number]] : []));
  if (sameForAll(given)) return `Your ability scores each increase by ${given[0][1]}.`;
  const parts = given.map(([a, n]) => `your ${ABILITY_NAMES[a]} score increases by ${n}`);
  const last = parts.length > 1 ? `, and ${parts.pop()}` : '';
  const text = `${parts.join(', ')}${last}.`;
  return text[0].toUpperCase() + text.slice(1);
}
