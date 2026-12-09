// Audit 2026-12-08, finding 17: rule details where the app's numbers and the book differed.
// (c), stunned and concentration under the 2014 rules, is in conditions2024Mechanics.test.ts.
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived, effectiveAbilityScores, modifier } from '../pipeline';
import { applyAsiToEntity } from '../levelingAsiFeats';
import { hitDiceRecoveryBudget } from '../rest';
import { skillCheckBonus } from '../skillCheck';
import { startWildShape } from '../combatWildShape';
import { FULL_ITEM_LIBRARY } from '../../content/items';
import type { Entity } from '../types';

const withStats = (stats: Partial<Entity['stats']>): Entity => {
  const e = makeEmptyEntity('c');
  return recomputeDerived({ ...e, stats: { ...e.stats, ...stats } }, DEFAULT_RULES);
};
const wearing = (e: Entity, itemId: string): Entity => {
  const item = FULL_ITEM_LIBRARY.find(i => i.id === itemId)!;
  const inst = { id: `inst-${itemId}`, itemId, quantity: 1, attuned: true, features: item.features } as never;
  return recomputeDerived({ ...e, inventory: { ...e.inventory, equipped: [...e.inventory.equipped, inst] } }, DEFAULT_RULES);
};

it("(a) an improvement is capped against the character's own score, not one an item sets: INT 15 with a headband takes +2 to 17", () => {
  const e = wearing(withStats({ int: 15 }), 'headband_of_intellect');
  expect(effectiveAbilityScores(e).int).toBe(19);
  expect(applyAsiToEntity(e, 'c1', { int: 2 }, DEFAULT_RULES).stats.int).toBe(17);
});

it('(b) a score-setting item never lowers a higher score, and raises a lower one', () => {
  expect(effectiveAbilityScores(wearing(withStats({ con: 20 }), 'amulet_of_health')).con).toBe(20);
  expect(effectiveAbilityScores(wearing(withStats({ con: 14 }), 'amulet_of_health')).con).toBe(19);
  expect(effectiveAbilityScores(wearing(withStats({ int: 20 }), 'headband_of_intellect')).int).toBe(20);
});

describe('(d) Hit Dice back on a long rest', () => {
  const atLevel6 = (rulesetId: string): Entity => {
    const e = makeEmptyEntity('r');
    return {
      ...e,
      rulesetId: rulesetId as never,
      identity: { ...e.identity, level: 6 },
      resources: { ...e.resources, hitDice: { ...e.resources.hitDice, total: 6 } },
    };
  };
  it('a 2024 character gets all of them back when the rules do not say otherwise', () => {
    expect(hitDiceRecoveryBudget(atLevel6('dnd5e-2024'), DEFAULT_RULES)).toBe(6);
  });
  it('a 2014 character gets half its level back, and the table switch still decides when it is set', () => {
    expect(hitDiceRecoveryBudget(atLevel6('dnd5e-2014'), DEFAULT_RULES)).toBe(3);
    expect(hitDiceRecoveryBudget(atLevel6('dnd5e-2024'), { ...DEFAULT_RULES, customRules: { fullHitDiceOnLongRest: false } })).toBe(3);
    expect(hitDiceRecoveryBudget(atLevel6('dnd5e-2014'), { ...DEFAULT_RULES, customRules: { fullHitDiceOnLongRest: true } })).toBe(6);
  });
});

it("(e) the sheet's skill check uses the beast form's Strength: STR 8 as a Draft Horse rolls Athletics at +4", () => {
  const druid = withStats({ str: 8 });
  const e = startWildShape({ ...druid, identity: { ...druid.identity, level: 6, classId: 'druid' } }, 'draft_horse', DEFAULT_RULES);
  expect(e.wildShapeState?.active).toBe(true);
  expect(skillCheckBonus(e, 'athletics', 'str')).toBe(modifier(18));
});
