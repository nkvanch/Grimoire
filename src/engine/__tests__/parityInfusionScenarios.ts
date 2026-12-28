// Learning infusions and putting them on items, for the native-parity fixtures: an invented class that infuses, invented infusions, and
// each step the sheet offers. The pack goes with the cases, so both apps read the same records. Pure data (no I/O).
import { applyInfusionChoiceToEntity, applyPoolChoiceToEntity, replacePoolOption } from '../levelingPoolChoices';
import { forgetInfusion, infuseItem, learnInfusion, swapInfusion } from '../knownInfusions';
import { removeItemInfusion } from '../inventory';
import { recomputeDerived } from '../pipeline';
import { DEFAULT_RULES } from '../defaults';
import type { Entity } from '../types';

type Json = Record<string, unknown>;

const effect = (target: string, operation: string, value: unknown, extra: Json = {}): Json => ({
  type: operation === 'resistance' ? 'grant_resistance' : 'stat_modifier',
  target,
  operation,
  value,
  condition: null,
  ...extra,
});
const infusion = (id: string, name: string, minLevel: number, itemType: string, effects: Json[]): Json => ({
  id,
  name,
  description: `${name}, in words.`,
  minLevel,
  itemType,
  feature: effects.length
    ? {
        id: `infusion_${id}`,
        name,
        description: `${name}, in words.`,
        source: { kind: 'item', refId: `infusion_${id}` },
        level: null,
        effects,
        actions: [],
        choices: [],
        passive: true,
      }
    : null,
});
const twice = (target: string): Json[] => [effect(target, 'add', 1), effect(target, 'add', 1, { minLevel: 10 })];

const table = (from: [number, number][]): number[] =>
  Array.from({ length: 20 }, (_, i) => from.filter(([level]) => level <= i + 1).pop()?.[1] ?? 0);

/** A class of nobody's book that infuses, and five infusions. */
export const INFUSION_TEST_PACK = {
  formatVersion: 1,
  packType: 'content-pack',
  createdAt: 0,
  appVersion: 'test',
  deviceId: null,
  characters: [],
  schemaVersion: 1,
  packageId: 'test.infusions',
  name: 'Infusions, for tests',
  packageVersion: '1.0.0',
  compatibleRulesets: ['dnd5e-2014'],
  manifest: {
    manifestVersion: 1,
    id: 'test.infusions',
    version: '1.0.0',
    name: 'Infusions, for tests',
    ruleset: 'dnd5e-2014',
    sourceFamily: 'HOMEBREW',
    license: 'none',
    attribution: 'Invented for the tests.',
    contentHash: '0'.repeat(64),
    dependencies: [],
    replaces: [],
    author: 'Tests',
    officialFirstPartyPack: false,
    counts: {},
  },
  homebrew: {
    classes: [
      {
        id: 'gearwright',
        name: 'Gearwright',
        hitDie: 8,
        savingThrows: ['con', 'int'],
        features: [],
        infusedItemsByLevel: table([
          [2, 2],
          [6, 3],
          [10, 4],
        ]),
        rawProgression: { classId: 'gearwright', entries: [] },
      },
    ],
  },
  rules: {
    infusions: {
      records: [
        infusion('keen_edge', 'Keen Edge', 2, 'weapon', twice('this_weapon')),
        infusion('plated_seams', 'Plated Seams', 2, 'armor or shield', twice('ac')),
        infusion('told_only', 'Told Only', 2, 'any item', []),
        infusion('warded_lining', 'Warded Lining', 6, 'armor', [effect('__CHOOSE_DAMAGE_TYPE__', 'resistance', null)]),
        infusion('high_craft', 'High Craft', 10, 'any item', [effect('ac', 'add', 1)]),
      ],
    },
  },
};

export type InfusionOp =
  | { name: 'choose'; args: { choiceId: string; ids: string[] } }
  | { name: 'learn' | 'forget'; args: { id: string } }
  | { name: 'swap'; args: { id: string; other: string } }
  | { name: 'infuse'; args: { itemId: string; instanceId: string; id: string; damageType?: string } }
  | { name: 'takeOff'; args: { itemId: string; instanceId: string } }
  | { name: 'pick'; args: { choiceId: string; ids: string[] } }
  | { name: 'swapOption'; args: { choiceId: string; from: string; to: string } };
export type InfusionCase = { name: string; entity: Entity; ops: InfusionOp[] };

const choice = (selections: string[]): Json => ({
  id: 'ch_infusions',
  definition: { id: 'infusions_2', kind: 'infusion', prompt: 'Choose infusions', count: 2, pool: null },
  resolved: selections.length > 0,
  selections,
  grantedAt: 2,
});
const item = (id: string, itemId: string): Json => ({ id, itemId, quantity: 1, attuned: false, features: [] });

export function buildInfusionCases(base: Entity): InfusionCase[] {
  const out: InfusionCase[] = [];
  const make = (
    name: string,
    level: number,
    known: string[],
    ops: InfusionOp[],
    equipped: Json[],
    tweak: (e: Entity & Json) => void = () => undefined,
  ) => {
    const e = JSON.parse(JSON.stringify(base)) as Entity & Json;
    Object.assign(e.identity as unknown as Json, {
      classId: 'gearwright',
      subclassId: null,
      level,
      classes: [{ classId: 'gearwright', subclassId: null, level }],
    });
    Object.assign(e.inventory as unknown as Json, { equipped, carried: [item('i-spare', 'dagger')] });
    Object.assign(e, { spellcasting: null, features: [], knownInfusionIds: known, choices: [choice(known.slice(0, 2))] });
    tweak(e);
    out.push({ name, entity: e, ops });
  };
  const put = (itemId: string, instanceId: string, id: string, damageType?: string): InfusionOp => ({
    name: 'infuse',
    args: { itemId, instanceId, id, ...(damageType ? { damageType } : {}) },
  });
  const swords = () => [item('i-a', 'longsword'), item('i-b', 'longsword')];

  make('choose', 2, [], [{ name: 'choose', args: { choiceId: 'ch_infusions', ids: ['keen_edge', 'told_only'] } }], []);
  make('weapon', 2, ['keen_edge'], [put('longsword', 'i-b', 'keen_edge')], swords());
  make('weapon-at-ten', 10, ['keen_edge'], [put('longsword', 'i-b', 'keen_edge')], swords());
  make(
    'armor-and-off-again',
    2,
    ['plated_seams'],
    [put('chain_mail', 'i-chain', 'plated_seams'), { name: 'takeOff', args: { itemId: 'chain_mail', instanceId: 'i-chain' } }],
    [item('i-chain', 'chain_mail')],
  );
  make('armor-at-ten', 10, ['plated_seams'], [put('chain_mail', 'i-chain', 'plated_seams')], [item('i-chain', 'chain_mail')]);
  make('told-only', 2, ['told_only'], [put('dagger', 'i-spare', 'told_only')], []);
  make(
    'resists-the-picked-type',
    6,
    ['warded_lining'],
    [put('chain_mail', 'i-chain', 'warded_lining', 'cold')],
    [item('i-chain', 'chain_mail')],
  );
  make('asks-for-the-type', 6, ['warded_lining'], [put('chain_mail', 'i-chain', 'warded_lining')], [item('i-chain', 'chain_mail')]);
  make('too-high-a-level', 2, ['high_craft'], [put('longsword', 'i-a', 'high_craft')], swords());
  make('not-known', 2, ['keen_edge'], [put('longsword', 'i-a', 'told_only')], swords());
  make(
    'one-item-one-infusion',
    2,
    ['keen_edge', 'told_only'],
    [put('longsword', 'i-a', 'keen_edge'), put('longsword', 'i-a', 'told_only')],
    swords(),
  );
  const all = ['keen_edge', 'told_only', 'plated_seams'];
  const three = [put('longsword', 'i-a', 'keen_edge'), put('longsword', 'i-b', 'told_only'), put('dagger', 'i-spare', 'plated_seams')];
  make('each-on-one-item', 2, ['keen_edge'], [put('longsword', 'i-a', 'keen_edge'), put('longsword', 'i-b', 'keen_edge')], swords());
  make('no-more-than-two', 2, all, three, swords());
  make('a-feature-adds-one', 2, all, three, swords(), e => {
    e.features = [
      {
        id: 'hb_more_hands',
        name: 'More Hands',
        description: '',
        source: { kind: 'feat', refId: 'hb_more_hands' },
        level: null,
        actions: [],
        choices: [],
        passive: true,
        isActive: true,
        effects: [effect('infusion_capacity', 'add', 1)],
      } as never,
    ];
  });
  make(
    'swap-comes-off',
    2,
    ['keen_edge', 'told_only'],
    [put('longsword', 'i-a', 'keen_edge'), { name: 'swap', args: { id: 'keen_edge', other: 'plated_seams' } }],
    swords(),
  );
  make(
    'forget-comes-off-then-learn',
    2,
    ['keen_edge', 'told_only'],
    [put('longsword', 'i-a', 'keen_edge'), { name: 'forget', args: { id: 'keen_edge' } }, { name: 'learn', args: { id: 'plated_seams' } }],
    swords(),
  );
  make('learn-past-the-number', 2, ['keen_edge', 'told_only'], [{ name: 'learn', args: { id: 'plated_seams' } }], swords());
  make('learn-of-a-higher-level', 2, ['keen_edge'], [{ name: 'learn', args: { id: 'high_craft' } }], swords());
  return out;
}

export function runInfusionOps(entity: Entity, ops: InfusionOp[]): Entity {
  // a pick that is refused leaves the character as it was
  const kept = (e: Entity, act: () => Entity): Entity => {
    try {
      return act();
    } catch {
      return e;
    }
  };
  const step = (e: Entity, op: InfusionOp): Entity => {
    switch (op.name) {
      case 'choose':
        return applyInfusionChoiceToEntity(e, op.args.choiceId, op.args.ids, DEFAULT_RULES);
      case 'learn':
        return learnInfusion(e, op.args.id, DEFAULT_RULES);
      case 'forget':
        return forgetInfusion(e, op.args.id, DEFAULT_RULES);
      case 'swap':
        return swapInfusion(e, op.args.id, op.args.other, DEFAULT_RULES);
      case 'infuse':
        return infuseItem(e, op.args.itemId, op.args.id, op.args.damageType, op.args.instanceId);
      case 'takeOff':
        return removeItemInfusion(e, op.args.itemId, op.args.instanceId);
      case 'pick':
        return kept(e, () => applyPoolChoiceToEntity(e, op.args.choiceId, op.args.ids, DEFAULT_RULES));
      case 'swapOption':
        return kept(e, () => replacePoolOption(e, op.args.choiceId, op.args.from, op.args.to, DEFAULT_RULES));
    }
  };
  return recomputeDerived(ops.reduce(step, entity), DEFAULT_RULES);
}
