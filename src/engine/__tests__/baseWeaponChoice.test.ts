// A magic weapon whose rules leave the base open ("Weapon (Any Simple or Martial)": Weapon, +1, +2, or +3; Flame Tongue) attacks
// once its owner picks the base, with that weapon's dice and properties; magic ammunition of a chosen kind adds its bonus to the
// weapons that fire it (found 2026-11-19: "Weapon, +1, +2, or +3" had no attack at all).
import { packContentProvider } from '../../content/provider/contentProvider';
import { createCharacter } from '../../content/provider/createCharacter';
import { DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { generateAllActionCards } from '../actionCards';
import { baseWeaponChoices, ammunitionKindChoices } from '../itemMechanics';
import { registerPackWeapons } from '../../content/items/packWeapons';
import type { Entity, Item, ItemInstance, RulesetId } from '../types';
import { shippedSrd51 } from '../../packs/testing/shippedPacks';

const provider = packContentProvider([shippedSrd51()], 'dnd5e-2014' as RulesetId);
const record = (id: string, name: string, description: string, properties: string[], extra: object = {}): Item =>
  ({
    id,
    name,
    weight: 0,
    cost: '—',
    properties,
    features: [
      {
        id: `${id}_f`,
        name,
        description,
        source: { kind: 'item', refId: id },
        level: null,
        effects: [],
        actions: [],
        choices: [],
        passive: true,
        ...extra,
      },
    ],
  }) as unknown as Item;
const attack = (dice: string, type: string) => ({
  passive: false,
  activation: { actionType: 'action', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null },
  abilityEffects: [{ type: 'damage', dice, damageType: type }],
});
const magicWeapon = record(
  't_mw',
  'Weapon, +1, +2, or +3',
  'Weapon (Any Simple or Martial), Uncommon (+1), Rare (+2), or Very Rare (+3).',
  ['magic item', 'weapon'],
);
const flameTongue = record('t_ft', 'Flame Tongue', 'Weapon (Any Melee Weapon), Rare (Requires Attunement).', [
  'magic item',
  'requires attunement',
  'weapon',
]);
const ammo = record('t_ammo', 'Ammunition, +1, +2, or +3', 'Weapon (Any Ammunition), Uncommon (+1), Rare (+2), or Very Rare (+3).', [
  'magic item',
  'weapon',
]);
const rapier = record('t_rapier', 'Rapier', '', ['finesse'], attack('1d8', 'piercing'));
const longbow = record('t_longbow', 'Longbow', '', ['ammunition (range 150/600)', 'heavy', 'two-handed'], attack('1d8', 'piercing'));
const items = [magicWeapon, flameTongue, ammo, rapier, longbow];
/** STR 10 (+0), DEX 16 (+3), proficiency +2; a Fighter is proficient with martial weapons. */
const holding = (insts: Partial<ItemInstance>[]): Entity => {
  const e = createCharacter(
    provider,
    {
      id: 'f',
      name: 'F',
      classId: 'fighter',
      raceId: 'human',
      backgroundId: 'acolyte',
      stats: { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 8 },
      level: 1,
    },
    DEFAULT_RULES,
  );
  return recomputeDerived(
    {
      ...e,
      inventory: {
        ...e.inventory,
        carried: [],
        equipped: insts.map((x, n) => ({ id: `inst-${n}`, quantity: 1, attuned: false, features: [], ...x }) as ItemInstance),
      },
    },
    DEFAULT_RULES,
    { items },
  );
};
const attacks = (e: Entity) => e.derived.attackBonuses.filter(a => a.id !== 'unarmed_strike');

it('offers the base weapons the heading allows, and none for a weapon that names its base or for ammunition', () => {
  const all = baseWeaponChoices(magicWeapon)!;
  expect(all).toEqual(expect.arrayContaining(['longsword', 'dagger', 'longbow', 'light_crossbow']));
  expect(all).not.toContain('net');
  const melee = baseWeaponChoices(flameTongue)!;
  expect(melee).toContain('greatsword');
  expect(melee).not.toContain('longbow');
  expect(baseWeaponChoices(record('x', 'Flame Tongue Longsword', 'Weapon (Any Melee Weapon)', []))).toBeNull();
  expect(baseWeaponChoices(record('x', 'Spikeward', 'Weapon (Any Melee Weapon)', []))).toEqual(melee); // a spike is no pike
  expect(baseWeaponChoices(ammo)).toBeNull();
  expect(ammunitionKindChoices(ammo)).toEqual(['arrows', 'bolts', 'sling bullets', 'firearm bullets', 'needles']);
  expect(ammunitionKindChoices(magicWeapon)).toBeNull();
});

it('no attack until a base is chosen; then the base dice, its finesse, and the magic bonus', () => {
  expect(attacks(holding([{ itemId: 't_mw' }]))).toEqual([]);
  const [a] = attacks(holding([{ itemId: 't_mw', baseWeapon: 't_rapier', magicBonus: 2 }]));
  expect(a).toMatchObject({
    name: 'Weapon, +1, +2, or +3 (Rapier)',
    damageDice: '1d8',
    damageType: 'piercing',
    ability: 'dex',
    bonus: 2 + 3 + 2,
    damageBonus: 3 + 2,
  });
  const card = generateAllActionCards(holding([{ itemId: 't_mw', baseWeapon: 't_rapier', magicBonus: 2 }]), DEFAULT_RULES, { items }).find(
    c => c.featureId === 'inst-0_basic_weapon_attack',
  );
  expect(card).toMatchObject({ name: 'Weapon, +1, +2, or +3 (Rapier)', isWeaponAttack: true });
});

it('magic ammunition of the kind a weapon fires adds its bonus to it, and only once a kind is chosen', () => {
  const bow = (x: Partial<ItemInstance>) => attacks(holding([{ itemId: 't_longbow' }, { itemId: 't_ammo', ...x }]))[0];
  expect(bow({}).bonus).toBe(2 + 3);
  expect(bow({ ammoKind: 'bolts', magicBonus: 3 }).bonus).toBe(2 + 3);
  expect(bow({ ammoKind: 'arrows', magicBonus: 3 })).toMatchObject({ bonus: 2 + 3 + 3, damageBonus: 3 + 3 });
  expect(bow({ ammoKind: 'arrows' }).bonus).toBe(2 + 3 + 1); // the record's first bonus until one is picked
});

it('offers the weapons packs add as their items, as the heading allows, and the chosen one attacks with its dice', () => {
  const katana = record('hb_katana_1', 'Katana', '', ['finesse', 'martial melee'], attack('1d10', 'slashing'));
  const arbalest = record('hb_arbalest', 'Arbalest', '', ['martial ranged'], attack('1d12', 'piercing'));
  registerPackWeapons(
    [
      { id: 'katana', name: 'Katana', martial: true, ranged: false },
      { id: 'arbalest', name: 'Arbalest', martial: true, ranged: true },
      { id: 'bolas', name: 'Bolas', martial: false, ranged: true }, // no item: nothing to attack with
    ],
    [katana, arbalest],
  );
  try {
    expect(baseWeaponChoices(magicWeapon)).toEqual(expect.arrayContaining(['hb_katana_1', 'hb_arbalest']));
    expect(baseWeaponChoices(magicWeapon)).not.toContain('bolas');
    expect(baseWeaponChoices({ ...magicWeapon, name: 'Katana +1' })).toBeNull(); // it names its base
    const melee = baseWeaponChoices(flameTongue)!;
    expect(melee).toContain('hb_katana_1');
    expect(melee).not.toContain('hb_arbalest');
    const e = holding([{ itemId: 't_mw', baseWeapon: 'hb_katana_1', magicBonus: 1 }]);
    const withPack = recomputeDerived(e, DEFAULT_RULES, { items: [...items, katana] });
    expect(attacks(withPack)[0]).toMatchObject({
      name: 'Weapon, +1, +2, or +3 (Katana)',
      damageDice: '1d10',
      damageType: 'slashing',
      ability: 'dex',
    });
  } finally {
    registerPackWeapons([], []);
  }
});
