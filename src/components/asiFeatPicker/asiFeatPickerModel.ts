import {
  hasAbilityRequirement,
  hasSpellcastingRequirement,
  hasArmorProfRequirement,
  hasWeaponProfRequirement,
  hasLevelRequirement,
  hasRaceRequirement,
} from '../../content/feats/featBrowse';
import { Entity, Ability, SkillName, Feat, matchesRuleset } from '../../engine/types';
import { allSkills } from '../../content/vocabulary';

export const ABILITIES: { key: Ability; label: string }[] = [
  { key: 'str', label: 'Strength' },
  { key: 'dex', label: 'Dexterity' },
  { key: 'con', label: 'Constitution' },
  { key: 'int', label: 'Intelligence' },
  { key: 'wis', label: 'Wisdom' },
  { key: 'cha', label: 'Charisma' },
];

/** Every skill the vocabulary knows, the books' and the packs' (decision 5). */
export const skillList = (): { key: SkillName; label: string }[] => allSkills().map(s => ({ key: s.id as SkillName, label: s.name }));

export type Mode = '+2' | '+1+1' | 'feat';

/** LIVE-RULESET-2 (item 1): the picker's own ruleset-compatibility filter,
 *  extracted as a pure function so it's directly unit-testable without
 *  rendering the RN component (matching this codebase's established
 *  preference — see rulesetChange.test.ts, FeatPreviewModal.test.ts, etc.
 *  — for testing pure logic directly rather than through a render). The
 *  picker (useFeatCatalog) calls this exact function, not a re-derived copy. */
export function filterFeatsByRuleset(feats: Feat[], entityRulesetId: Entity['rulesetId']): Feat[] {
  return feats.filter(f => matchesRuleset(f.rulesetId, entityRulesetId));
}

export const REQUIREMENT_CHECKS: Record<string, (p: string | null) => boolean> = {
  ability: hasAbilityRequirement,
  spellcasting: hasSpellcastingRequirement,
  armor: hasArmorProfRequirement,
  weapon: hasWeaponProfRequirement,
  level: hasLevelRequirement,
  race: hasRaceRequirement,
};

export const REQUIREMENT_LABELS: Record<string, string> = {
  ability: 'Ability req.',
  spellcasting: 'Spellcasting req.',
  armor: 'Armor prof. req.',
  weapon: 'Weapon prof. req.',
  level: 'Level req.',
  race: 'Race req.',
};
