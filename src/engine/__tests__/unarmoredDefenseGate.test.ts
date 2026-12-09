// Unarmored Defense gives its AC only without armor (Barbarian) or without armor and shield (Monk). Audit 2026-12-08, finding 8:
// the effect had no such condition, so a Monk with a shield showed 18 where the rule gives 15.
import { packContentProvider } from '../../content/provider/contentProvider';
import { createCharacter } from '../../content/provider/createCharacter';
import { DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import type { Entity, RulesetId } from '../types';
import { shippedSrd51, shippedSrd521 } from '../../packs/testing/shippedPacks';

const packs = [shippedSrd51(), shippedSrd521()];
const providers = {
  '2014': packContentProvider(packs, 'dnd5e-2014' as RulesetId),
  '2024': packContentProvider(packs, 'dnd5e-2024' as RulesetId),
};
// DEX 14 (+2), CON 18 (+4), WIS 16 (+3); a species bonus of +1 changes no modifier
const STATS = { str: 10, dex: 14, con: 18, int: 10, wis: 16, cha: 10 };
const make = (edition: '2014' | '2024', cls: string): Entity => {
  const p = providers[edition];
  const classId = edition === '2024' ? `${cls}_2024` : cls;
  return createCharacter(
    p,
    { id: 'c', name: 'C', classId, raceId: p.races()[0].id, backgroundId: p.backgrounds()[0].id, stats: STATS, level: 1 },
    DEFAULT_RULES,
  );
};
const ac = (e: Entity, ...itemIds: string[]) =>
  recomputeDerived(
    {
      ...e,
      inventory: {
        ...e.inventory,
        carried: [],
        equipped: itemIds.map(itemId => ({ id: `inst-${itemId}`, itemId, quantity: 1, attuned: false, features: [] }) as never),
      },
    },
    DEFAULT_RULES,
  ).derived.ac;
// the copy of the feature a character made before this fix holds: no condition on the effect
const savedBefore = (e: Entity): Entity => ({
  ...e,
  features: e.features.map(f => (/unarmored_defense/.test(f.id) ? { ...f, effects: f.effects.map(x => ({ ...x, condition: null })) } : f)),
});

describe.each(['2014', '2024'] as const)('Unarmored Defense, %s rules', edition => {
  const dex = Math.floor((make(edition, 'barbarian').stats.dex - 10) / 2);
  const con = Math.floor((make(edition, 'barbarian').stats.con - 10) / 2);
  const wis = Math.floor((make(edition, 'monk').stats.wis - 10) / 2);

  it('Barbarian: counts without armor, and with a shield', () => {
    const e = make(edition, 'barbarian');
    expect(ac(e)).toBe(10 + dex + con);
    expect(ac(e, 'shield')).toBe(10 + dex + con + 2);
  });

  it('Barbarian: does not count in a chain shirt', () => {
    const e = make(edition, 'barbarian');
    expect(ac(e, 'chain_shirt')).toBe(13 + Math.min(dex, 2));
    expect(ac(e, 'chain_shirt', 'shield')).toBe(13 + Math.min(dex, 2) + 2);
  });

  it('Monk: counts without armor and shield only', () => {
    const e = make(edition, 'monk');
    const monkDex = Math.floor((e.stats.dex - 10) / 2);
    expect(ac(e)).toBe(10 + monkDex + wis);
    expect(ac(e, 'shield')).toBe(10 + monkDex + 2);
    expect(ac(e, 'leather_armor')).toBe(11 + monkDex);
  });

  it('reaches a character saved before the fix, whose copy of the feature has no condition', () => {
    const barbarian = savedBefore(make(edition, 'barbarian'));
    expect(ac(barbarian)).toBe(10 + dex + con);
    expect(ac(barbarian, 'chain_shirt')).toBe(13 + Math.min(dex, 2));
    const monk = savedBefore(make(edition, 'monk'));
    const monkDex = Math.floor((monk.stats.dex - 10) / 2);
    expect(ac(monk, 'shield')).toBe(10 + monkDex + 2);
  });
});
