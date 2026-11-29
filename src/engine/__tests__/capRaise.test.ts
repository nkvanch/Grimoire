// Raising the ability cap during an improvement (decision 1, widened on 2026-11-25): the character's own rules are raised when only it
// plays by them; from a ruleset, a built-in preset or shared rules it moves onto rules of its own, the same with the higher cap.
import { capNeeded, planCapRaise } from '../capRaise';
import { presetProfiles } from '../../content/rulePresets';
import { RULESETS } from '../../content/rulesets';
import type { CustomRuleProfile, Entity, RulesetId } from '../types';

const tess = (profileId?: string) =>
  ({ id: 'tess', identity: { name: 'Tess' }, rulesetId: 'dnd5e-2014' as RulesetId, customRuleProfileId: profileId }) as unknown as Pick<
    Entity,
    'id' | 'identity' | 'rulesetId' | 'customRuleProfileId'
  >;
const mine: CustomRuleProfile = {
  id: 'custom-rules-mine',
  name: 'Tess rules',
  gameId: 'dnd',
  baseRulesetId: 'dnd5e-2014',
  rules: { maxAbilityScore: 20, useXP: false },
} as unknown as CustomRuleProfile;

describe('capNeeded', () => {
  it('is the highest score the improvement gives', () => {
    expect(capNeeded({ str: 20, dex: 19, con: 10, int: 10, wis: 10, cha: 10 }, { str: 2 })).toBe(22);
    expect(capNeeded({ str: 20, dex: 19, con: 10, int: 10, wis: 10, cha: 10 }, { str: 1, dex: 1 })).toBe(21);
  });
});

describe('planCapRaise', () => {
  it('from a capped ruleset: moves onto rules of its own, the same with the higher cap', () => {
    const plan = planCapRaise(tess(), 20, 22, [], []);
    const name = `${RULESETS['dnd5e-2014'].name}, ability cap 22`;
    expect(plan).toMatchObject({ from: 20, to: 22, movesOut: true });
    expect(plan.profile).toMatchObject({ name, baseRulesetId: 'dnd5e-2014', rules: { maxAbilityScore: 22 } });
    expect(plan.warning).toBe(
      `This raises Tess's ability cap from 20 to 22. ${RULESETS['dnd5e-2014'].name} caps abilities at 20, so Tess moves out of those preset rules onto rules of its own, "${name}": the same rules with the higher cap. No other character changes.`,
    );
    expect(plan.label).toBe(`Ability cap raised from 20 to 22, moving to "${name}"; ability scores raised`);
  });

  it("from a built-in preset: moves out too, keeping the preset's other rules", () => {
    const preset = presetProfiles()[0];
    const plan = planCapRaise(tess(preset.id), 20, 21, presetProfiles(), []);
    expect(plan.movesOut).toBe(true);
    expect(plan.profile.id).not.toBe(preset.id);
    expect(plan.profile.name).toBe(`${preset.name}, ability cap 21`);
    expect(plan.profile.rules).toMatchObject({ ...preset.rules, maxAbilityScore: 21 });
  });

  it('its own rules, used by no one else: raised in place', () => {
    const plan = planCapRaise(tess(mine.id), 20, 22, [mine], [{ id: 'tess', customRuleProfileId: mine.id }]);
    expect(plan.movesOut).toBe(false);
    expect(plan.profile).toEqual({ ...mine, rules: { maxAbilityScore: 22, useXP: false } });
    expect(plan.warning).toBe(
      'This raises the ability cap of "Tess rules" from 20 to 22. Only Tess plays by these rules, so no one else changes.',
    );
    expect(plan.label).toBe('Ability cap raised from 20 to 22 ("Tess rules"); ability scores raised');
  });

  it('rules another character shares: moves onto a copy, and the other character keeps its cap', () => {
    const plan = planCapRaise(tess(mine.id), 20, 22, [mine], [{ id: 'greta', customRuleProfileId: mine.id }]);
    expect(plan.movesOut).toBe(true);
    expect(plan.profile.id).not.toBe(mine.id);
    expect(plan.profile.rules).toEqual({ maxAbilityScore: 22, useXP: false });
    expect(plan.warning).toContain('moves out of the rules it shares with other characters');
  });
});
