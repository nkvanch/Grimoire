// What a record says it is wins over what its name sounds like, and a name is read by its words, not by parts of them: "net" stands in
// Coronet and Signet, "bow" in Bowl, "pike" in Spikes, and a sheet gave a Signet Ring the Net's attack.
import type { ItemIndexEntry } from '../../itemRepo.types';
import { baseWeaponIdFromName, isAmmo, isMartialWeapon, isOpenWeapon, itemCategory, itemMatchesConstraint } from '../itemBrowse';

const entry = (name: string, ...properties: string[]) =>
  ({ id: 'x', name, properties, cost: '', weight: 0, hasDamageEffect: false }) as unknown as ItemIndexEntry;

describe('what an item is', () => {
  it.each([
    ['Garnet Coronet', ['magic item', 'rare'], 'gear'],
    ['Bowl of Commanding Water Elementals', ['magic item', 'rare'], 'gear'],
    ['Hammerstone Helm', ['magic item', 'rare'], 'gear'],
    ['Signet Ring', ['adventuring gear'], 'gear'],
    ['Iron Spikes', ['adventuring gear'], 'gear'],
    ['Hammer', ['adventuring gear'], 'gear'],
    ['Chain (10 feet)', ['adventuring gear'], 'gear'],
    ['Splint', ['adventuring gear'], 'gear'],
    ['Crossbow Bolt Case', ['adventuring gear'], 'gear'],
    ['Feather Token (Whip)', ['magic item', 'wondrous item'], 'gear'],
    ['Wand of Lightning Bolts', ['magic item', 'wand'], 'focus'],
    ['Spear Shield', ['magic item', 'shield'], 'shield'],
    ['Crossbow Bolts (20)', ['adventuring gear'], 'ammunition'],
    ['Ammunition of Slaying', ['magic item', 'weapon'], 'ammunition'],
    ['Defender', ['magic item', 'weapon'], 'weapon'],
    ['Moonblade', ['magic item', 'legendary'], 'weapon'],
    ['Longsword +1', ['magic item'], 'weapon'],
    ['Daggers of the Twins', ['magic item'], 'weapon'],
    ['Dragonlance', ['magic item', 'magic weapon'], 'weapon'],
    ['Chainmail of the Depths', ['magic item'], 'armor'],
    ['Elven Chain', ['magic item', 'rare'], 'armor'],
  ])('%s is %s: %s', (name, properties, category) => {
    expect(itemCategory(entry(name, ...properties))).toBe(category);
  });

  it('a wand of bolts and a case for them are no ammunition', () => {
    expect(['Wand of Lightning Bolts', 'Crossbow Bolt Case', 'Arrow-Catching Shield'].filter(n => isAmmo(entry(n, 'rare')))).toEqual([]);
    expect(isAmmo(entry('Bolt of Ooze Slaying'))).toBe(true);
  });

  it('a magic weapon whose base its owner picks is neither simple nor martial', () => {
    expect(isOpenWeapon(entry('Defender', 'magic item', 'weapon'))).toBe(true);
    expect(['Longsword +1', 'Dragonlance', 'Moonblade'].filter(n => isOpenWeapon(entry(n, 'magic weapon')))).toEqual([]);
    expect(isOpenWeapon(entry('Clockwork Rifle', 'weapon', 'martial ranged'))).toBe(false); // its record says what it is
    expect(isOpenWeapon(entry('Signet Ring', 'adventuring gear'))).toBe(false);
    // starting equipment: "a simple weapon" offers a mace, never a Defender
    const simple = { category: 'weapon', weaponClass: 'simple' } as const;
    expect(
      [entry('Mace'), entry('Defender', 'magic item', 'weapon')].filter(i => itemMatchesConstraint(i, simple)).map(i => i.name),
    ).toEqual(['Mace']);
  });

  it('a magic weapon is found by its base, also at the end of a longer word', () => {
    expect(baseWeaponIdFromName('Flame Tongue Greatsword')).toBe('greatsword');
    expect(baseWeaponIdFromName('Dragonlance')).toBe('lance');
    expect(isMartialWeapon(entry('Dragonlance', 'magic weapon'))).toBe(true);
    expect(['Garnet Coronet', 'Hammerstone Helm', 'Iron Spikes'].map(baseWeaponIdFromName)).toEqual([null, null, null]);
  });
});
