import { rememberParty } from '../campaignParty';

const aria = { characterId: 'c1', name: 'Aria', hp: 20, maxHp: 28, ac: 16 };
const bren = { characterId: 'c2', name: 'Bren', hp: 9, maxHp: 9, ac: 12 };

describe('rememberParty', () => {
  it('adds a character the first time a session shows it', () => {
    expect(rememberParty(undefined, [aria], 100)).toEqual([{ ...aria, seenAt: 100 }]);
  });

  it('replaces the entry of a character whose values changed, and keeps one who is away', () => {
    const before = [{ ...aria, seenAt: 100 }, { ...bren, seenAt: 100 }];
    expect(rememberParty(before, [{ ...aria, hp: 3 }], 200)).toEqual([{ ...aria, hp: 3, seenAt: 200 }, { ...bren, seenAt: 100 }]);
  });

  it('reports no change when everything seen is already remembered as it is', () => {
    expect(rememberParty([{ ...aria, seenAt: 100 }], [aria], 200)).toBeNull();
    expect(rememberParty(undefined, [], 200)).toBeNull();
  });

  // what a guest reports is not trusted: one device could go on reporting new characters, or one with a name of any length
  it('holds at most 32, and lets go of those away longest, never of one at the table', () => {
    const away = Array.from({ length: 32 }, (_, i) => ({ ...aria, characterId: `away${i}`, seenAt: 100 + i }));
    const party = rememberParty([{ ...bren, seenAt: 1 }, ...away], [bren, aria], 500)!;
    expect(party).toHaveLength(32);
    expect(party.map(m => m.characterId)).toEqual(expect.arrayContaining(['c1', 'c2', 'away31']));
    expect(party.map(m => m.characterId)).not.toContain('away0');
  });

  it('cuts a very long name, and is then done with it', () => {
    const long = { ...aria, name: 'A'.repeat(5000) };
    const party = rememberParty(undefined, [long], 100)!;
    expect(party[0].name).toHaveLength(80);
    expect(rememberParty(party, [long], 200)).toBeNull();
  });

  it('takes a character two devices report from the first of them', () => {
    const party = rememberParty(undefined, [aria, { ...aria, hp: 1 }], 100)!;
    expect(party).toEqual([{ ...aria, seenAt: 100 }]);
    expect(rememberParty(party, [aria, { ...aria, hp: 1 }], 200)).toBeNull();
  });
});
