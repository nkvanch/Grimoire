// Draconic Resilience: 13 + DEX (2014) or 10 + DEX + CHA (2024), and only while not wearing armor (a shield is fine).
// Found 2026-12-08 next to audit finding 8 and fixed 2026-12-09: the 2014 effect said a flat 13 with no Dexterity since the first
// commit, and neither edition's effect had the "no armor" condition, so the formula also replaced worn armor.
import { packContentProvider } from '../../content/provider/contentProvider';
import { createCharacter } from '../../content/provider/createCharacter';
import { DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import type { Entity, RulesetId } from '../types';
import { shippedSrd51, shippedSrd521 } from '../../packs/testing/shippedPacks';

const packs = [shippedSrd51(), shippedSrd521()];
// DEX 18 (+4), CHA 16 (+3)
const STATS = { str: 10, dex: 18, con: 14, int: 10, wis: 10, cha: 16 };
const make = (edition: '2014' | '2024'): Entity => {
  const p = packContentProvider(packs, (edition === '2024' ? 'dnd5e-2024' : 'dnd5e-2014') as RulesetId);
  return createCharacter(
    p,
    {
      id: 'c',
      name: 'C',
      classId: edition === '2024' ? 'sorcerer_2024' : 'sorcerer',
      subclassId: edition === '2024' ? 'draconic_2024' : 'draconic_bloodline',
      raceId: p.races()[0].id,
      backgroundId: p.backgrounds()[0].id,
      stats: STATS,
      level: edition === '2024' ? 3 : 1,
    },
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
const mod = (e: Entity, ab: 'dex' | 'cha') => Math.floor((e.stats[ab] - 10) / 2);
const FEATURE = { '2014': 'draconic_resilience', '2024': 'sorcerer_2024_draconic_resilience' } as const;
// the copy a character made before the fix holds: no condition, and in 2014 no Dexterity in the formula
const savedBefore = (e: Entity, edition: '2014' | '2024'): Entity => ({
  ...e,
  features: e.features.map(f =>
    f.id !== FEATURE[edition]
      ? f
      : {
          ...f,
          effects: f.effects.map(x =>
            x.type !== 'base_ac_formula'
              ? x
              : edition === '2014'
                ? { type: 'base_ac_formula', target: 'ac', operation: 'set', value: 13, condition: null }
                : { ...x, condition: null },
          ),
        },
  ),
});

describe('Draconic Resilience', () => {
  it('2014: 13 + DEX without armor, a shield on top', () => {
    const e = make('2014');
    expect(e.features.some(f => f.id === FEATURE['2014'])).toBe(true);
    expect(ac(e)).toBe(13 + mod(e, 'dex'));
    expect(ac(e, 'shield')).toBe(13 + mod(e, 'dex') + 2);
  });

  it('2024: 10 + DEX + CHA without armor', () => {
    const e = make('2024');
    expect(e.features.some(f => f.id === FEATURE['2024'])).toBe(true);
    expect(ac(e)).toBe(10 + mod(e, 'dex') + mod(e, 'cha'));
  });

  it.each(['2014', '2024'] as const)('%s: worn armor is used instead', edition => {
    const e = make(edition);
    expect(ac(e, 'leather_armor')).toBe(11 + mod(e, 'dex'));
    expect(ac(e, 'chain_shirt')).toBe(13 + Math.min(mod(e, 'dex'), 2));
  });

  it.each(['2014', '2024'] as const)('%s: reaches a character saved before the fix', edition => {
    const e = savedBefore(make(edition), edition);
    expect(ac(e)).toBe(edition === '2014' ? 13 + mod(e, 'dex') : 10 + mod(e, 'dex') + mod(e, 'cha'));
    expect(ac(e, 'leather_armor')).toBe(11 + mod(e, 'dex'));
  });
});
