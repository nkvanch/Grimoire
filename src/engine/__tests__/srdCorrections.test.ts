// The SRD corrections the desktop app made first (docs/phone/PHONE_APP_TODO.md in the desktop repo, 2026-11), each at the desktop's revision
// of its operation, and the earlier rule kept for a character pinned before it (dnd5eOperations.ts).
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { applyDamage } from '../combatDamage';
import { applyAsiToEntity } from '../levelingAsiFeats';
import { spendHitDieManual } from '../rest';
import { applyDmOverride } from '../dmOverride';
import { multiclassCasterLevel } from '../../content/classes/spellSlotTables';
import { pinnedAt } from '../ruleset/operationRevision';
import { withCurrentOperations } from '../ruleset/dnd5ePinning';
import { flankingNote } from '../houseRules';
import type { Entity } from '../types';

const RULES = DEFAULT_RULES;
const withFeatureEffects = (e: Entity, effects: object[]): Entity => ({
  ...e,
  features: [
    ...e.features,
    {
      id: 'f',
      name: 'F',
      description: '',
      source: { kind: 'feat', refId: 'f' },
      level: null,
      actions: [],
      choices: [],
      passive: true,
      isActive: true,
      effects,
    } as unknown as Entity['features'][number],
  ],
});
const fighter = (): Entity => {
  const e = makeEmptyEntity('t');
  return recomputeDerived(
    {
      ...e,
      identity: { ...e.identity, level: 4 },
      resources: { ...e.resources, hp: { current: 40, maximum: 40, temp: 0 }, hitDice: { die: 10, total: 4, remaining: 4 } },
    },
    RULES,
  );
};

describe('a flat damage reduction comes before resistance (apply_damage revision 2)', () => {
  const shelled = () =>
    withFeatureEffects(fighter(), [
      { type: 'stat_modifier', target: 'damage_reduction:slashing', operation: 'add', value: 5, condition: null },
      { type: 'grant_resistance', target: 'slashing', operation: 'resistance', value: null, condition: null },
    ]);
  it('25 slashing, reduced by 5, then halved: 10', () => {
    expect(applyDamage(shelled(), 25, RULES, 'slashing').resources.hp.current).toBe(40 - 10);
  });
  it('a character pinned at revision 1 halves first and reduces after: 12 - 5 = 7', () => {
    expect(applyDamage(pinnedAt(shelled(), 'dnd5e.apply_damage', 1), 25, RULES, 'slashing').resources.hp.current).toBe(40 - 7);
  });
});

describe('an improvement is +2 to one or +1 to two (ability_score_improvement revision 2)', () => {
  const asi = (e: Entity) => ({
    ...e,
    choices: [{ id: 'c1', resolved: false, selections: [], definition: { kind: 'asi', count: 1, pool: [] } } as never],
  });
  it('more than +2 in all, or a negative amount, is refused and the choice stays open', () => {
    const e = asi(fighter());
    expect(applyAsiToEntity(e, 'c1', { str: 2, con: 1 }, RULES)).toBe(e);
    expect(applyAsiToEntity(e, 'c1', { str: 3, con: -1 }, RULES)).toBe(e);
  });
  it('one that would raise nothing (every ability named at the cap) is refused instead of being used up', () => {
    const e = asi({ ...fighter(), stats: { ...fighter().stats, str: 20 } });
    expect(applyAsiToEntity(e, 'c1', { str: 2 }, RULES)).toBe(e);
    const pinned = pinnedAt(e, 'dnd5e.ability_score_improvement', 1);
    expect(applyAsiToEntity(pinned, 'c1', { str: 2 }, RULES).choices[0]).toMatchObject({ resolved: true, selections: ['no_change'] });
  });
  it('+1 to two still applies', () => {
    const after = applyAsiToEntity(asi(fighter()), 'c1', { str: 1, con: 1 }, RULES);
    expect([after.stats.str, after.stats.con]).toEqual([11, 11]);
  });
});

describe("a hit die heals with the character's own Constitution, a DM's override included (short_rest revision 2)", () => {
  const hurt = () => {
    const e = fighter();
    const tough = recomputeDerived(
      applyDmOverride(
        { ...e, resources: { ...e.resources, hp: { ...e.resources.hp, current: 10 } } },
        { stat: 'con', operation: 'set', value: 20, label: 'DM', expiresOn: 'manual' } as never,
        RULES,
      ),
      RULES,
    );
    return tough;
  };
  it('a roll of 4 with Constitution set to 20 by the DM heals 4 + 5', () => {
    const e = hurt();
    expect(spendHitDieManual(e, 4, RULES).resources.hp.current - e.resources.hp.current).toBe(9);
  });
  it('pinned at revision 1 the override is left out (Constitution 10: +0)', () => {
    const e = pinnedAt(hurt(), 'dnd5e.short_rest', 1);
    expect(spendHitDieManual(e, 4, RULES).resources.hp.current - e.resources.hp.current).toBe(4);
  });
});

describe("a 2024 half caster's levels count half rounded up for multiclass slots (level_up revision 4)", () => {
  const levels = (classId: string, level: number, rulesetId: string) => [
    { classId, level, spellcastingStyle: 'half' as const, rulesetId },
    { classId: 'wizard', level: 1, spellcastingStyle: 'full' as const, rulesetId },
  ];
  it('a 2024 Paladin 3 / Wizard 1 is caster level 3; a 2014 one, and a character pinned before revision 4, 2', () => {
    expect(multiclassCasterLevel(levels('paladin_2024', 3, 'dnd5e-2024'))).toBe(3);
    expect(multiclassCasterLevel(levels('paladin', 3, 'dnd5e-2014'))).toBe(2);
    expect(multiclassCasterLevel(levels('paladin_2024', 3, 'dnd5e-2024'), false)).toBe(2);
  });
});

describe("the table's flanking rule is a reminder under the attacks (PHONE_APP_TODO 3)", () => {
  const withFlanking = (value: string) => ({ ...RULES, customRules: { ...RULES.customRules, flankingMode: value } }) as typeof RULES;
  it('says nothing for the book, and what the table chose otherwise', () => {
    expect(flankingNote(RULES)).toBeNull();
    expect(flankingNote(withFlanking('advantage'))).toBe('Flanking: advantage on melee attacks (table rule)');
    expect(flankingNote(withFlanking('plus_two'))).toBe('Flanking: +2 to hit (table rule)');
  });
});

describe('every character plays by the corrected rules (the decision of 2026-11-25)', () => {
  it('a character pinned to an earlier revision is moved to the current one; its content pins and other operations stay', () => {
    const lock = {
      ruleset: { id: 'dnd5e-2014', revision: '1' },
      content: { 'pack:grimoire.srd.5.1': '1.0.0' },
      operations: { 'dnd5e.apply_damage': 1, 'dnd5e.level_up': 3, 'dnd5e.ability_modifier': 1 },
      lockedAt: 5,
    };
    const moved = withCurrentOperations({ ...fighter(), pins: lock }) as Entity & { pins: typeof lock };
    expect(moved.pins.operations).toEqual({ 'dnd5e.ability_modifier': 1, 'dnd5e.apply_damage': 2, 'dnd5e.level_up': 4 });
    expect(moved.pins.content).toEqual(lock.content);
    expect(moved.pins.lockedAt).toBe(5);
    const shelled = withFeatureEffects(moved, [
      { type: 'stat_modifier', target: 'damage_reduction:slashing', operation: 'add', value: 5, condition: null },
      { type: 'grant_resistance', target: 'slashing', operation: 'resistance', value: null, condition: null },
    ]);
    expect(applyDamage(shelled, 25, RULES, 'slashing').resources.hp.current).toBe(40 - 10); // the corrected order
  });
  it('a character with no lock, or already current, is left as it is', () => {
    const plain = fighter();
    expect(withCurrentOperations(plain)).toBe(plain);
    const current = pinnedAt(fighter(), 'dnd5e.apply_damage', 2);
    expect(withCurrentOperations(current)).toBe(current);
  });
});

describe("the ability cap is the table's current one, never the one that held when the character was made", () => {
  const asi = (e: Entity) => ({
    ...e,
    choices: [{ id: 'c1', resolved: false, selections: [], definition: { kind: 'asi', count: 1, pool: [] } } as never],
  });
  const at20 = () => asi({ ...fighter(), stats: { ...fighter().stats, str: 20 } });
  it('at the cap the improvement is refused; once the cap is raised or removed it goes past the old cap', () => {
    expect(applyAsiToEntity(at20(), 'c1', { str: 2 }, RULES).stats.str).toBe(20);
    expect(applyAsiToEntity(at20(), 'c1', { str: 2 }, { ...RULES, maxAbilityScore: 24 }).stats.str).toBe(22);
    expect(applyAsiToEntity(at20(), 'c1', { str: 2 }, { ...RULES, maxAbilityScore: null }).stats.str).toBe(22);
  });
});

describe('Overrule: the ability cap (the decision of 2026-11-25)', () => {
  const asi = (e: Entity) => ({
    ...e,
    choices: [{ id: 'c1', resolved: false, selections: [], definition: { kind: 'asi', count: 1, pool: [] } } as never],
  });
  it('an improvement the cap would refuse goes past it when overruled, and still at most +2 in all', () => {
    const at20 = asi({ ...fighter(), stats: { ...fighter().stats, str: 20 } });
    const over = applyAsiToEntity(at20, 'c1', { str: 2 }, RULES, true);
    expect(over.stats.str).toBe(22);
    expect(over.choices[0]).toMatchObject({ resolved: true, selections: ['str+2'] });
    expect(applyAsiToEntity(at20, 'c1', { str: 2, con: 1 }, RULES, true)).toBe(at20);
  });
});

describe('Overrule: a hit die with none left (the decision of 2026-11-25)', () => {
  it('heals as a spent die would, the count staying at 0; without the overrule nothing happens', () => {
    const e = fighter();
    const spentOut = {
      ...e,
      resources: { ...e.resources, hp: { ...e.resources.hp, current: 10 }, hitDice: { ...e.resources.hitDice, remaining: 0 } },
    };
    expect(spendHitDieManual(spentOut, 4, RULES)).toBe(spentOut);
    const healed = spendHitDieManual(spentOut, 4, RULES, undefined, true);
    expect(healed.resources.hp.current).toBe(10 + 4 + 0); // CON 10: +0
    expect(healed.resources.hitDice.remaining).toBe(0);
  });
});
