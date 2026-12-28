// An edit in the item builder changes what the person changed and nothing else, for an item of the builder's own and for one from a pack.
import srd51 from '../../../assets/packs/grimoire.srd.5.1.json';
import srd521 from '../../../assets/packs/grimoire.srd.5.2.1.json';
import { buildItemCases } from '../../engine/__tests__/parityHomebrewScenarios';
import {
  buildItemEditCases,
  REEF_BLADE as BLADE,
  REEF_MAIL as MAIL,
  RESIST_COLD as cold,
  RESIST_FIRE as fire,
  runItemEditCase,
} from '../../engine/__tests__/parityItemEditScenarios';
import type { Item } from '../../engine/types';
import { compileItemFields, type ItemDraft } from '../homebrewCompile';
import { editItemFields, itemDraftOf } from '../itemEdit';
import { toItemIndexEntry } from '../itemRepo.types';
import { isAmmo, isWeapon } from '../items/itemBrowse';
import { newDraftTrait } from '../traitCompiler';

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const edit = (item: Item, changes: Partial<ItemDraft>) => plain(editItemFields(item, { ...itemDraftOf(item), ...changes }));

const [TEXT, ATTACK] = BLADE.features;

describe('a new name changes the name and nothing else', () => {
  it.each([
    ['SRD 5.1', srd51],
    ['SRD 5.2.1', srd521],
  ])('for every item of the %s pack', (_name, pack) => {
    const items = (pack as unknown as { homebrew: { items: Item[] } }).homebrew.items;
    expect(items.length).toBeGreaterThan(100);
    const follows = (n: string, item: Item) => (n.startsWith(item.name) ? 'Renamed' + n.slice(item.name.length) : n);
    for (const item of items) {
      expect(edit(item, { name: 'Renamed' })).toEqual({
        ...item,
        name: 'Renamed',
        features: item.features.map(f => ({ ...f, name: follows(f.name, item) })),
      });
    }
  });
});

describe('a new type is the type it opens with', () => {
  const TYPES: ItemDraft['category'][] = [
    'weapon',
    'armor',
    'wondrous',
    'potion',
    'scroll',
    'ring',
    'wand',
    'staff',
    'rod',
    'tool',
    'gear',
  ];
  it.each(TYPES)('%s, for every item of the SRD packs', category => {
    for (const pack of [srd51, srd521]) {
      for (const item of (pack as unknown as { homebrew: { items: Item[] } }).homebrew.items) {
        if (category === 'weapon' && isAmmo(toItemIndexEntry(item))) continue; // a weapon once it has damage
        const saved = edit(item, { category });
        const opens = itemDraftOf(saved).category;
        expect([item.name, opens]).toEqual([item.name, category === 'gear' && opens === 'other' ? opens : category]); // a magic thing of no type is "other"
        if (category !== 'weapon') expect([item.name, isWeapon(toItemIndexEntry(saved))]).toEqual([item.name, false]);
      }
    }
  });
});

describe('the form opens with what the record says', () => {
  it('a weapon', () => {
    expect(itemDraftOf(BLADE)).toMatchObject({
      description: 'It hums near water.',
      category: 'weapon',
      rarity: 'rare',
      weaponClass: 'martial',
      weaponRangeSel: 'melee',
      weaponProps: ['finesse'],
      extraProps: 'magic weapon, Requires Attunement, versatile (1d10)',
      weaponDamage: [{ dice: '1d8', damageType: 'slashing' }],
      cost: '900 gp',
      weight: '3',
    });
    expect(itemDraftOf(BLADE).trait.mechanicsSummary).toContain('Resist cold');
  });
  it('an armor', () => {
    expect(itemDraftOf(MAIL)).toMatchObject({
      category: 'armor',
      armorCategory: 'medium armor',
      acValue: '14',
      acAddsDex: true,
      rarity: 'uncommon',
      extraProps: 'STR 13 required',
      cost: '',
    });
  });
  it.each([
    [['ring', 'magic item', 'rare'], 'ring'],
    [['wondrous item', 'magic item'], 'wondrous'],
    [['staff', 'magic item', 'rare'], 'staff'],
    [['tool'], 'tool'],
    [['magic item', 'rare'], 'other'],
    [['adventuring gear'], 'gear'],
    [[], 'gear'],
  ])('%j is of the category %s', (properties, category) => {
    const item = { ...BLADE, name: 'Thing', properties, features: [] };
    expect(itemDraftOf(item).category).toBe(category);
    expect(edit(item, { cost: '1 gp' })).toEqual({ ...item, cost: '1 gp' });
  });
});

describe('a change goes where the record keeps it', () => {
  it('the text', () =>
    expect(edit(BLADE, { description: ' It sings. ' }).features).toEqual([{ ...TEXT, description: 'It sings.' }, ATTACK]));
  it('the damage, with the range it has', () =>
    expect(edit(BLADE, { weaponDamage: [{ dice: '2d6', damageType: 'cold' }] }).features).toEqual([
      TEXT,
      { ...ATTACK, abilityEffects: [{ type: 'damage', dice: '2d6', damageType: 'cold' }] },
    ]));
  it('the armor class, beside its other effects', () => {
    const [ac] = edit(MAIL, { acValue: '15', acAddsDex: false }).features;
    expect(ac.effects).toEqual([
      cold,
      { type: 'base_ac_formula', target: 'ac', operation: 'set', value: 15, condition: null, formulaAbilities: [] },
    ]);
  });
  it('the rarity and the properties, the others spelled as they were', () => {
    expect(edit(BLADE, { rarity: 'legendary' }).properties).toEqual([...BLADE.properties.filter(p => p !== 'rare'), 'legendary']);
    expect(edit(BLADE, { extraProps: 'magic weapon, Requires Attunement, returning' }).properties).toEqual([
      ...BLADE.properties.filter(p => !p.startsWith('versatile')),
      'returning',
    ]);
  });
  it('one thing out of a property that lists several', () => {
    const pack = { ...BLADE, name: 'Kit', properties: ['gear', 'rope, torch, chalk'], features: [] };
    expect(edit(pack, { extraProps: 'gear, rope, chalk' }).properties).toEqual(['gear', 'rope', 'chalk']);
  });
  it('a weapon made into a ring has no attack left', () => {
    const ring = edit(BLADE, { category: 'ring' });
    expect(ring.features).toEqual([TEXT]);
    expect(ring.properties).toEqual(['magic item', 'rare', 'Requires Attunement', 'versatile (1d10)', 'ring']);
  });
  it('a text for plain gear that had none', () => {
    const rope = { ...BLADE, id: 'rope', name: 'Rope', properties: ['gear'], features: [] };
    expect(edit(rope, { description: 'Fifty feet.' }).features).toMatchObject([
      { id: 'rope_feat', name: 'Rope', description: 'Fifty feet.', effects: [] },
    ]);
  });
});

it('what the form does not know stays in the features it writes to', () => {
  const unknown = { actions: [{ id: 'hidden' }], choices: [{ id: 'hidden' }], extension: { keep: true } };
  const item = {
    ...BLADE,
    resources: [{ resourceId: 'r' }],
    extension: 1,
    features: BLADE.features.map(f => ({ ...f, ...unknown })),
  } as unknown as Item;
  const saved = edit(item, {
    description: 'New.',
    weaponDamage: [{ dice: '1d4', damageType: 'fire' }],
    trait: { ...newDraftTrait('Effect'), effectKind: 'ac_bonus' },
  });
  expect(saved).toMatchObject({
    resources: [{ resourceId: 'r' }],
    extension: 1,
    features: [{ ...unknown, description: 'New.' }, { ...unknown, abilityEffects: [{ dice: '1d4' }] }, {}],
  });
  // a weapon no longer: the attack goes, the feature that held it stays for the rest it holds
  expect(edit(item, { category: 'ring' }).features).toMatchObject([unknown, unknown]);
});

it('an item the builder made before it kept drafts is still its own', () => {
  const [other] = BLADE.features;
  const old = { ...BLADE, features: [{ ...ATTACK, id: 'reef_blade_feat' }, other] };
  expect(edit(old, { description: 'Edited.' }).features).toEqual([{ ...ATTACK, id: 'reef_blade_feat', description: 'Edited.' }, other]);
});

describe('an effect added to an item from a pack', () => {
  const warm = edit(BLADE, { trait: fire });

  it('is a feature of its own, and what the item had stays', () => {
    expect(warm.features).toHaveLength(3);
    expect(warm.features.slice(0, 2)).toEqual(BLADE.features);
    expect(warm.features[2]).toMatchObject({
      id: 'reef_blade_feat',
      name: 'Reef Blade',
      description: 'Resist fire',
      effects: [{ type: 'grant_resistance', target: 'fire' }],
    });
    expect(warm.features[2].abilityEffects).toBeUndefined();
  });
  it('opens again as it was made, is changed in place and goes when it is taken out', () => {
    expect(itemDraftOf(warm).trait).toEqual(plain(fire));
    const colder = edit(warm, { trait: { ...fire, damageType: 'cold' }, description: 'It sings.' });
    expect(colder.features.map(f => f.id)).toEqual(['reef_blade_desc', 'reef_blade_attack', 'reef_blade_feat']);
    expect(colder.features[0]).toEqual({ ...TEXT, description: 'It sings.' });
    expect(colder.features[2]).toMatchObject({ effects: [{ target: 'cold' }], description: 'Resist cold' });
    expect(edit(warm, { trait: newDraftTrait('Effect') })).toEqual(BLADE);
  });
});

it('an effect is the same whatever order its members are kept in (the other app may write another one)', () => {
  const { steps } = runItemEditCase(buildItemEditCases().find(c => c.name === 'effect-with-its-members-in-another-order')!);
  expect(steps[0].saved.features.map(f => f.effects.map(e => e.target))).toEqual([['cold'], [], ['acid']]);
});

it("an item of the builder's own, edited into any other, is what the builder makes for that other", () => {
  const drafts = buildItemCases()
    .map(c => c.draft)
    .filter(d => d.name.trim());
  for (const from of drafts) {
    for (const to of drafts) expect(plain(editItemFields(compileItemFields(from, 'x'), to))).toEqual(plain(compileItemFields(to, 'x')));
  }
});
