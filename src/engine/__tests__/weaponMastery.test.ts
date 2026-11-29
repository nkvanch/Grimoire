import { WEAPON_MASTERY_TABLE, MASTERY_RULES, isEligibleForMastery, masteryTable, masteryEntryFor, masteryInPropertiesText, setMasteryInPropertiesText } from '../../content/weaponMastery';
import { registerPackVocabulary } from '../../content/vocabulary';
import { applyGrant } from '../levelingGrants';
import { baseWeaponIdFromName } from '../../content/items/itemBrowse';
import { registerPackWeapons } from '../../content/items/packWeapons';
import type { Item } from '../types';
import { recomputeDerived } from '../pipeline';
import { generateAllActionCards } from '../actionCards';
import { DEFAULT_RULES } from '../defaults';
import { FULL_ITEM_LIBRARY } from '../../content/items/index';
import { newChar, toLevel } from '../../content/classes2024/testKit';
import { weaponMasteryCapacity, weaponMasteryRules, eligibleMasteryWeapons, setWeaponMasteryPicks, masteredWeaponIds, masteryPropertyFor } from '../weaponMastery';

describe('Weapon Mastery data (SRD 5.2.1)', () => {
  it('lists every weapon once with exactly one of the eight mastery properties', () => {
    const ids = WEAPON_MASTERY_TABLE.map(w => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(WEAPON_MASTERY_TABLE).toHaveLength(38);
    for (const w of WEAPON_MASTERY_TABLE) expect(Object.keys(MASTERY_RULES)).toContain(w.mastery);
    expect(Object.keys(MASTERY_RULES)).toHaveLength(8);
  });

  it('spot-checks known assignments', () => {
    const by = (id: string) => WEAPON_MASTERY_TABLE.find(w => w.id === id)!.mastery;
    expect([by('greataxe'), by('dagger'), by('longsword'), by('rapier'), by('war_pick'), by('glaive'), by('longbow')])
      .toEqual(['cleave', 'nick', 'sap', 'vex', 'sap', 'graze', 'slow']);
  });

  it('every weapon id matches a weapon in the item catalog (the Musket and Pistol included)', () => {
    const itemIds = new Set(FULL_ITEM_LIBRARY.map((i: any) => i.id));
    expect(WEAPON_MASTERY_TABLE.filter(w => !itemIds.has(w.id)).map(w => w.id)).toEqual([]);
  });

  it('class eligibility rules filter the table', () => {
    const greataxe = WEAPON_MASTERY_TABLE.find(w => w.id === 'greataxe')!;
    const longbow = WEAPON_MASTERY_TABLE.find(w => w.id === 'longbow')!;
    const shortbow = WEAPON_MASTERY_TABLE.find(w => w.id === 'shortbow')!;
    expect(isEligibleForMastery(greataxe, 'melee')).toBe(true);
    expect(isEligibleForMastery(longbow, 'melee')).toBe(false);
    expect(isEligibleForMastery(longbow, 'any')).toBe(true);
    expect(isEligibleForMastery(shortbow, 'finesse_or_light')).toBe(true);
    expect(isEligibleForMastery(longbow, 'finesse_or_light')).toBe(false);
    expect(isEligibleForMastery(greataxe, 'finesse_or_light')).toBe(false);
  });
});

describe('Weapon Mastery as a tracked property', () => {
  it('classes without the feature have no capacity; Barbarian is melee-only', () => {
    expect(weaponMasteryCapacity(newChar('wizard'))).toBe(0);
    const barb = newChar('barbarian');
    expect(weaponMasteryCapacity(barb)).toBe(2);
    expect(weaponMasteryRules(barb)).toEqual(['melee']);
    expect(eligibleMasteryWeapons(barb).some((w: any) => w.kind === 'ranged')).toBe(false);
  });

  it('picks are capped at capacity and dropped when ineligible', () => {
    let e = newChar('barbarian');
    e = setWeaponMasteryPicks(e, ['greataxe', 'longbow', 'handaxe', 'warhammer']);
    expect(masteredWeaponIds(e)).toEqual(['greataxe', 'handaxe']);   // the Longbow is ranged, the third is over capacity
    expect(masteryPropertyFor(e, 'greataxe')).toBe('cleave');
    expect(masteryPropertyFor(e, 'warhammer')).toBeNull();
  });

  it('capacity grows with level and surplus picks stay recorded', () => {
    let e = newChar('barbarian');
    e = setWeaponMasteryPicks(e, ['greataxe', 'handaxe']);
    e = toLevel(e, 'barbarian', 4);
    expect(weaponMasteryCapacity(e)).toBe(3);
    e = setWeaponMasteryPicks(e, ['greataxe', 'handaxe', 'warhammer']);
    expect(masteredWeaponIds(e)).toHaveLength(3);
  });
});

describe('Weapon Mastery offers the weapons packs add (decision 5)', () => {
  const item = (id: string, name: string, properties: string[]) => ({ id, name, properties, weight: 0, cost: '', features: [] }) as unknown as Item;
  beforeAll(() => registerPackWeapons(
    [
      { id: 'katana', name: 'Katana', martial: true, ranged: false },
      { id: 'atlatl', name: 'Atlatl', martial: false, ranged: true },
      { id: 'longsword', name: 'Long Sword', martial: true, ranged: false },   // a books' id renames the Longsword, it adds no weapon
      { id: 'bolas', name: 'Bolas', martial: false, ranged: true },          // no item: a name only
    ],
    [
      item('hb_katana_1', 'Katana', ['finesse', 'martial melee', 'Mastery: Vex']),
      item('hb_atlatl', 'Atlatl', ['simple ranged']),                         // says no mastery
      item('longsword', 'Long Sword', ['mastery: push']),
    ],
  ));
  afterAll(() => registerPackWeapons([], []));

  it('a pack weapon whose item says its mastery joins the table; the books\' entries stay as they are', () => {
    const pack = masteryTable().slice(WEAPON_MASTERY_TABLE.length);
    expect(pack).toEqual([expect.objectContaining({ id: 'katana', name: 'Katana', category: 'martial', kind: 'melee', mastery: 'vex' })]);
    expect(masteryEntryFor('longsword')?.mastery).toBe('sap');
    expect(masteryEntryFor('hb_katana_1')?.id).toBe('katana');   // a card finds it by the item it attacks with
    expect(masteryEntryFor('Katana')?.id).toBe('katana');
    expect(masteryEntryFor('atlatl')).toBeUndefined();
    expect(isEligibleForMastery(masteryEntryFor('katana')!, 'finesse_or_light')).toBe(true);   // its finesse comes from the item
  });

  it('it can be picked and its property shows on the item', () => {
    let e = newChar('barbarian');
    expect(eligibleMasteryWeapons(e).map((w: any) => w.id)).toContain('katana');
    e = setWeaponMasteryPicks(e, ['katana', 'greataxe']);
    expect(masteredWeaponIds(e)).toEqual(['katana', 'greataxe']);
    expect(masteryPropertyFor(e, 'hb_katana_1')).toBe('vex');
  });
});

it("a magic weapon with a chosen base shows the base's mastery on its card", () => {
  const mw = { id: 't_mw', name: 'Weapon, +1, +2, or +3', weight: 0, cost: '—', properties: ['magic item', 'weapon'],
    features: [{ id: 'f', name: 'w', description: 'Weapon (Any Simple or Martial), Uncommon (+1).', source: { kind: 'item', refId: 't_mw' },
      level: null, effects: [], actions: [], choices: [], passive: true }] } as unknown as Item;
  let e = setWeaponMasteryPicks(newChar('barbarian'), ['greataxe']);
  e = recomputeDerived({ ...e, inventory: { ...e.inventory, equipped: [{ id: 'inst-mw', itemId: 't_mw', baseWeapon: 'greataxe', quantity: 1, attuned: false, features: [] }] } },
    DEFAULT_RULES, { items: [mw] });
  const card = generateAllActionCards(e, DEFAULT_RULES, { items: [mw] }).find(c => c.featureId === 'inst-mw_basic_weapon_attack');
  expect(card?.layer3).toContain('Mastery: Cleave');
});

it('a magic weapon named for a pack weapon ("Katana +1") is that weapon: its attack and its mastery', () => {
  const feature = (id: string, extra: object = {}) =>
    ({ id: `${id}_f`, name: id, description: '', source: { kind: 'item', refId: id }, level: null, effects: [], actions: [], choices: [], passive: true, ...extra });
  const katana = { id: 'hb_katana_1', name: 'Katana', weight: 0, cost: '', properties: ['finesse', 'martial melee', 'mastery: vex'],
    features: [feature('hb_katana_1', { passive: false, abilityEffects: [{ type: 'damage', dice: '1d10', damageType: 'slashing' }],
      activation: { actionType: 'action', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null } })] } as unknown as Item;
  const plus1 = { id: 'hb_katana_plus_1', name: 'Katana +1', weight: 0, cost: '', properties: ['magic item'], features: [feature('hb_katana_plus_1')] } as unknown as Item;
  const type = { id: 'katana', name: 'Katana', martial: true, ranged: false };
  registerPackVocabulary([{ type: 'dnd5e.weapon_type', id: 'katana', name: 'Katana', record: type }]);
  registerPackWeapons([type], [katana]);
  try {
    let e = setWeaponMasteryPicks(newChar('barbarian'), ['katana']);
    e = recomputeDerived({ ...e, inventory: { ...e.inventory, equipped: [{ id: 'inst-k', itemId: plus1.id, quantity: 1, attuned: false, features: [] }] } },
      DEFAULT_RULES, { items: [katana, plus1] });
    expect(e.derived.attackBonuses.find(a => a.instanceId === 'inst-k')).toMatchObject({ damageDice: '1d10', damageType: 'slashing' });
    const card = generateAllActionCards(e, DEFAULT_RULES, { items: [katana, plus1] }).find(c => c.featureId === 'inst-k_basic_weapon_attack');
    expect(card?.layer3).toContain('Mastery: Vex');
    // one the item builder made carries its own attack; its card still names the mastery of the weapon its name names, once
    const plus2 = { ...katana, id: 'hb_katana_plus_2', name: 'Katana +2', properties: ['magic item'],
      features: [{ ...katana.features[0], id: 'hb_katana_plus_2_f', source: { kind: 'item', refId: 'hb_katana_plus_2' } }] } as unknown as Item;
    let e2 = setWeaponMasteryPicks(newChar('barbarian'), ['katana']);
    e2 = recomputeDerived({ ...e2, inventory: { ...e2.inventory, equipped: [{ id: 'inst-2', itemId: plus2.id, quantity: 1, attuned: false, features: [] }] } },
      DEFAULT_RULES, { items: [katana, plus2] });
    const own = generateAllActionCards(e2, DEFAULT_RULES, { items: [katana, plus2] }).find(c => c.featureId?.startsWith('hb_katana_plus_2_f'));
    expect(own?.layer3?.match(/Mastery: Vex/g)).toHaveLength(1);
    expect(baseWeaponIdFromName('Elven Katana Longsword')).toBe('longsword'); // the longer name wins, books' or pack's
    expect(baseWeaponIdFromName('Katana of Ash')).toBe('hb_katana_1');
  } finally {
    registerPackWeapons([], []);
    registerPackVocabulary([]);
  }
});

it("the item builder's mastery is one entry of the properties text, set and cleared without touching the others", () => {
  expect(masteryInPropertiesText('finesse, Mastery: Vex, rare')).toBe('vex');
  expect(masteryInPropertiesText('finesse, mastery: wobble')).toBeNull();
  expect(setMasteryInPropertiesText('finesse, mastery: vex, rare', 'topple')).toBe('finesse, rare, mastery: topple');
  expect(setMasteryInPropertiesText('finesse, mastery: vex', null)).toBe('finesse');
  expect(setMasteryInPropertiesText('', 'sap')).toBe('mastery: sap');
});

it('a proficiency in the weapon an item names counts for it ("katana" for "Katana +1", "longsword" for "Longsword +1"), as on the desktop', () => {
  const attackFeature = (id: string) => ({ id: `${id}_f`, name: id, description: '', source: { kind: 'item', refId: id }, level: null, effects: [],
    actions: [], choices: [], passive: false, abilityEffects: [{ type: 'damage', dice: '1d10', damageType: 'slashing' }],
    activation: { actionType: 'action', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null } });
  const weapon = (id: string, name: string): Item => ({ id, name, weight: 0, cost: '', properties: ['magic item'], features: [attackFeature(id)] }) as unknown as Item;
  const katana: Item = { ...weapon('hb_katana_1', 'Katana'), properties: ['martial melee'] };
  const type = { id: 'katana', name: 'Katana', martial: true, ranged: false };
  registerPackVocabulary([{ type: 'dnd5e.weapon_type', id: 'katana', name: 'Katana', record: type }]);
  registerPackWeapons([type], [katana]);
  try {
    const items = [katana, weapon('hb_k1', 'Katana +1'), weapon('hb_ls1', 'Longsword +1')];
    const bonusWith = (itemId: string, profs: string[]) => {
      const e = applyGrant(newChar('wizard'), { kind: 'proficiency', value: { weapons: profs } }, 1, 'test');
      const held = { ...e, inventory: { ...e.inventory, equipped: [{ id: 'inst', itemId, quantity: 1, attuned: false, features: [] }] } };
      return recomputeDerived(held, DEFAULT_RULES, { items }).derived.attackBonuses.find(a => a.instanceId === 'inst')!.bonus;
    };
    expect(bonusWith('hb_k1', ['katana']) - bonusWith('hb_k1', [])).toBe(2);
    expect(bonusWith('hb_ls1', ['longsword']) - bonusWith('hb_ls1', [])).toBe(2);
  } finally {
    registerPackWeapons([], []);
    registerPackVocabulary([]);
  }
});
