// The tables of the SRD 5.2.1 pack: a line for each row, its cells separated by " | " (scripts/gen-texts-2024.ts writes them). The first
// extraction ran a table's columns together ("Omen Weal Woe ... Good Bad") and lost the numbers that stood alone on a line.
import type { Item, Spell } from '../../engine/types';
import type { RulesReference } from '../rules/rulesReference';

const pack = require('../../../assets/packs/grimoire.srd.5.2.1.json') as {
  homebrew: { items: Item[]; spells: Spell[] };
  rules: { reference: RulesReference };
};
const { glossary, toolbox, equipment } = pack.rules.reference;
const texts = new Map([
  ...pack.homebrew.items.map(i => [i.name, i.features.map(f => f.description).join('\n')] as const),
  ...pack.homebrew.spells.map(s => [s.name, s.description] as const),
  ...[...glossary, ...toolbox, ...equipment].map(e => [e.name, e.text] as const),
]);

describe('SRD 5.2.1 tables', () => {
  it.each([
    ['Carpet of Flying', '01–20 | 3 ft. × 5 ft. | 200 lb. | 80 feet'],
    ['Staff of the Magi', 'Conjure Elemental | 7'],
    ['Horn of Valhalla', '91–00 | Iron | 5 | Proficiency with all Martial weapons'],
    ['Ring of Shooting Stars', '4 | 2d4'],
    [
      'Apparatus of the Crab',
      '6 | The apparatus walks or swims forward provided its legs are extended. | The apparatus walks or swims backward provided its legs are extended.',
    ],
    ['Augury', 'Weal and woe | Good and bad'],
    ['Creation', 'Gems | 10 minutes'],
    ['Reincarnate', '10 | Tiefling'],
    ['Confusion', "2-6 | The target doesn't move or take actions."],
    ['Control Weather', '5 | Torrential rain, driving hail, or blizzard'],
    ['Divine Word', '41-50 | The target has the Deafened condition for 1 minute.'],
    ['Prismatic Spray', '8 | Special. The target is struck by two rays. Roll twice, rerolling any 8.'],
    ['Scrying', 'Extensive (know the target well) | -5'],
    ['Teleport', 'Viewed once or described | 01-43 | 44-53 | 54-73 | 74-00'],
    ['Damage Types', 'Acid | Corrosive liquids, digestive enzymes'],
    ['Breaking Objects', '17 | Stone'],
    ['Travel Pace', 'Arctic | Fast* | 6d6 × 10 feet | 20 | 10 | 10'],
    ['Fear Effects', 'A portal to the Abyss opens, revealing a nightmarish realm of torment and slaughter. | 20'],
    ['Step 2: Determine Your XP Budget', '20 | 6,400 | 13,200 | 22,000'],
    ['Spiked Pit', '5–10 | 30 feet | 10 (3d6) Bludgeoning plus 13 (3d8) Piercing'],
    ['Hirelings', 'Messenger | 2 CP per mile'],
    ['Spellcasting', '9 | City only | 100,000 GP'],
    ['Cantrips', '9 | 120 days | 50,000 GP'],
  ])('%s has the row "%s"', (name, row) => {
    expect(texts.get(name)?.split('\n')).toContain(row);
  });

  it('a text that sends the reader to a table holds it', () => {
    const without = [...texts]
      .filter(([, t]) => /\b(?:following|below|[A-Z][a-z]+) tables?\b|\btables? below\b/.test(t) && !t.includes(' | '))
      .map(([name]) => name);
    // a Holy Symbol's three forms are items of their own, the Spell Scroll Costs table is printed with Cantrips
    expect(without).toEqual(['Holy Symbol', 'Time and Cost']);
  });

  it.each([
    ['Magic Weapon', 'The bonus increases to +2 with a level 3-5 spell slot.'],
    ['Hex', '3-4 (up to 8 hours)'],
    ["Hunter's Mark", 'level 3-4 (up to 8 hours)'],
    ['Bestow Curse', '8 hours (level 5-6 slot) or 24 hours (level 7-8 slot)'],
    ['False Life', '5 additional Temporary Hit Points'],
  ])('%s tells what a higher-level slot does', (name, words) => {
    const spell = pack.homebrew.spells.find(s => s.name === name)!;
    expect(spell.upcast).toContain(words);
    expect(spell.description).not.toContain('Using a Higher-Level Spell Slot');
  });

  it('no spell has a word cut in two or a lost dash', () => {
    const cut = /[a-z]{2,}- (?!and|or|to)[a-z]|\d(?:foot|-foot(?:high|by|wide|long))/; // "profi- ciency", "10foot", "40-foothigh"
    expect(pack.homebrew.spells.filter(s => cut.test(JSON.stringify(s))).map(s => s.name)).toEqual([]);
    expect(texts.get('Storm of Vengeance')).toContain('Turns 5-10.');
  });

  it('a table printed beside another text is not in that text', () => {
    expect(texts.get('Armor of Resistance')).toMatch(/\n10 \| Thunder$/);
    expect(texts.get('1: Choose Abilities')).not.toContain('Travel Terrain');
  });

  it('each trap, poison and contagion is an entry of its own', () => {
    const names = toolbox.map(e => e.name);
    for (const n of [
      'Cackle Fever',
      'Sight Rot',
      "Assassin's Blood (150 GP)",
      'Collapsing Roof',
      'Fire-Casting Statue',
      'Poisoned Darts',
      'Spiked Pit',
    ])
      expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
  });
});
