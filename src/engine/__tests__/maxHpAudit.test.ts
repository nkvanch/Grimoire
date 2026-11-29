// The max HP breakdown (asked 2026-11-19): hit dice, Constitution, max_hp effects, and a line for whatever is left, adding up to the stored maximum.
import { explainValue } from '../audit';
import { DEFAULT_RULES, makeEmptyEntity } from '../defaults';
import type { Entity } from '../types';

const char = (maximum: number, hitDice: Entity['resources']['hitDice'], hp: Partial<Entity['resources']['hp']> = {}): Entity => {
  const e = makeEmptyEntity('t');
  return { ...e, identity: { ...e.identity, level: hitDice.total }, resources: { ...e.resources, hitDice, hp: { current: maximum, maximum, temp: 0, conModApplied: 2, ...hp } } };
};
const lines = (e: Entity, rules = DEFAULT_RULES) => explainValue(e, 'maxHp', rules).entries.map(x => `${x.label}=${x.value}`);

it('a level 3 Fighter with CON +2 on average hit points: 10 + 2 × 6 + 6', () => {
  const e = char(28, { die: 10, total: 3, remaining: 3 });
  expect(lines(e, { ...DEFAULT_RULES, hpMode: 'fixed' })).toEqual(['Level 1: d10 at its highest=10', '2 more × d10 at the average (6)=12', 'CON modifier (+2) × 3 levels=6']);
  expect(explainValue(e, 'maxHp').total).toBe(28);
});

it('rolls above the average get their own line, so the total is still the real maximum', () => {
  const e = char(31, { die: 10, total: 3, remaining: 3 });
  const t = explainValue(e, 'maxHp', { ...DEFAULT_RULES, hpMode: 'rolled' });
  expect(t.entries.at(-1)).toMatchObject({ label: 'Hit dice rolls and other changes', value: 3 });
  expect(t.total).toBe(31);
});

it('a multiclass character lists each die; a max_hp bonus is its own line', () => {
  const e = char(10 + 6 + 4 + 6 + 3, { die: 6, total: 3, remaining: 3, pools: [{ die: 10, total: 2, remaining: 2 }, { die: 6, total: 1, remaining: 1 }] }, { bonusApplied: 3 });
  expect(lines(e, { ...DEFAULT_RULES, hpMode: 'fixed' })).toEqual(['Level 1: d10 at its highest=10', '1 more × d10 at the average (6)=6',
    '1 more × d6 at the average (4)=4', 'CON modifier (+2) × 3 levels=6', 'Features and items=3']);
});
