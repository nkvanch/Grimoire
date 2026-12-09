// A preview's result is installed on the character as it is when the player confirms, not as it was when the pop-up opened
// (audit 2026-12-08, finding 10: with the Equip preview open, a DM's damage was accepted, then Confirm put the old HP back).
import { DEFAULT_RULES, makeEmptyEntity } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { onCurrent, simulate } from '../simulate';
import type { Entity } from '../types';

const start = (): Entity => {
  const e = makeEmptyEntity('p');
  return { ...e, resources: { ...e.resources, hp: { current: 20, maximum: 20, temp: 0 } } };
};
const rename = (e: Entity): Entity => ({ ...e, identity: { ...e.identity, name: 'Renamed in the pop-up' } });
const damaged = (e: Entity): Entity => ({ ...e, resources: { ...e.resources, hp: { ...e.resources.hp, current: 11 } } });

describe('onCurrent', () => {
  it('hands back the previewed result itself while the character has not changed', () => {
    const entity = start();
    const { after } = simulate(entity, rename, DEFAULT_RULES);
    expect(onCurrent(after, entity)).toBe(after);
  });

  it('applies the preview again when the character changed while the pop-up was open', () => {
    const entity = start();
    const { after } = simulate(entity, rename, DEFAULT_RULES);
    const now = damaged(entity); // the DM's 9 damage, accepted with the pop-up open
    const installed = recomputeDerived(onCurrent(after, now), DEFAULT_RULES);
    expect(installed.identity.name).toBe('Renamed in the pop-up');
    expect(installed.resources.hp.current).toBe(11);
  });

  it('leaves alone a result no preview made', () => {
    const entity = start();
    const made = rename(entity);
    expect(onCurrent(made, damaged(entity))).toBe(made);
  });
});
