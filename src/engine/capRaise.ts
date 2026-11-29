// src/engine/capRaise.ts
// Raising the ability cap during an improvement (the user's decision 1, widened on 2026-11-25): "an option to increase the cap then and
// there, but with a warning that the cap will be raised and, if the preset rules are capped, that the character moves out of its
// current ruleset". A character plays by its ruleset (or a built-in preset) and, on top, a rule profile it names
// (engine/customRuleProfiles.ts); the cap is read from those each time. Raising it here gives the character rules of its own with the
// higher cap: its own profile is raised when no one else uses it; otherwise (a ruleset, a built-in preset, or a profile others share)
// it moves onto a new profile, the same rules with the higher cap, and nobody else changes.
import { isPresetProfileId } from '../content/rulePresets';
import { rulesetLabel } from '../content/rulesets';
import { makeCustomRuleProfile } from './customRuleProfiles';
import { asRulesetId, type Ability, type CustomRuleProfile, type Entity } from './types';

export type CapRaise = {
  from: number;
  to: number;
  /** The rules to save: the character's own profile raised, or a new one made for it. */
  profile: CustomRuleProfile;
  /** True when the character leaves the rules it played by for rules of its own. */
  movesOut: boolean;
  /** What the person is asked to confirm. */
  warning: string;
  /** The history entry of the improvement. */
  label: string;
};

/** The cap an improvement needs: the highest score it would give. */
export function capNeeded(stats: Entity['stats'], increases: Partial<Record<Ability, number>>): number {
  return Math.max(...(Object.keys(increases) as Ability[]).map(ab => stats[ab] + (increases[ab] ?? 0)));
}

export function planCapRaise(
  entity: Pick<Entity, 'id' | 'identity' | 'rulesetId' | 'customRuleProfileId'>,
  currentCap: number,
  to: number,
  profiles: readonly CustomRuleProfile[],
  others: readonly Pick<Entity, 'id' | 'customRuleProfileId'>[],
): CapRaise {
  const who = entity.identity.name || 'This character';
  const current = profiles.find(p => p.id === entity.customRuleProfileId);
  const shared = !!current && others.some(c => c.id !== entity.id && c.customRuleProfileId === current.id);
  const ownProfile = !!current && !isPresetProfileId(current.id) && !shared;
  const fromName = current ? current.name : (entity.rulesetId && rulesetLabel(entity.rulesetId)) || 'Its ruleset';

  if (ownProfile) {
    const profile: CustomRuleProfile = { ...current, rules: { ...current.rules, maxAbilityScore: to } };
    return {
      from: currentCap,
      to,
      profile,
      movesOut: false,
      warning: `This raises the ability cap of "${current.name}" from ${currentCap} to ${to}. Only ${who} plays by these rules, so no one else changes.`,
      label: `Ability cap raised from ${currentCap} to ${to} ("${current.name}"); ability scores raised`,
    };
  }
  const name = `${fromName}, ability cap ${to}`;
  const profile = makeCustomRuleProfile({
    name,
    baseRulesetId: current?.baseRulesetId ?? entity.rulesetId ?? asRulesetId('dnd5e-2014'),
    rules: { ...(current?.rules ?? {}), maxAbilityScore: to },
  });
  return {
    from: currentCap,
    to,
    profile,
    movesOut: true,
    warning:
      `This raises ${who}'s ability cap from ${currentCap} to ${to}. ${fromName} caps abilities at ${currentCap}, so ${who} moves out of ` +
      `${shared ? 'the rules it shares with other characters' : 'those preset rules'} onto rules of its own, "${name}": the same rules ` +
      `with the higher cap. No other character changes.`,
    label: `Ability cap raised from ${currentCap} to ${to}, moving to "${name}"; ability scores raised`,
  };
}
