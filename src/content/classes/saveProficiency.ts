import type { Ability, Effect } from '../../engine/types';

/** Proficiency in saving throws that a later level gives. One the character has already is not added again (derivedStats.ts). */
export const saveProficiency = (...abilities: Ability[]): Effect[] =>
  abilities.map(ab => ({
    type: 'stat_modifier',
    target: `savingThrows.${ab}`,
    operation: 'add',
    value: 0,
    addProficiencyBonus: true,
    condition: null,
  }));

/** Every saving throw adds an ability's modifier, at least 1 (a paladin's Aura of Protection, both editions). */
export const everySaveAdds = (ability: Ability): Effect[] =>
  (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map(ab => ({
    type: 'stat_modifier',
    target: `savingThrows.${ab}`,
    operation: 'add',
    value: 0,
    addAbilityModifier: ability,
    minModifier: 1,
    condition: null,
  }));
