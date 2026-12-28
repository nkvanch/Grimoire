// Items edited in the builder. The native desktop app replays the same cases (tests/fixtures/parity/item-edits.json there) and must open the
// form with the same draft and save the same record after every edit.
import { compileItemFields, type ItemDraft } from '../../content/homebrewCompile';
import { editItemFields, itemDraftOf } from '../../content/itemEdit';
import { newDraftTrait } from '../../content/traitCompiler';
import type { DraftTrait, Feature, Item } from '../types';
import { buildItemCases } from './parityHomebrewScenarios';

export const feature = (id: string, over: Partial<Feature> = {}): Feature => ({
  id,
  name: 'Reef Blade',
  description: '',
  source: { kind: 'item', refId: 'reef_blade' },
  level: null,
  effects: [],
  actions: [],
  choices: [],
  passive: true,
  ...over,
});
export const RESIST_COLD = {
  type: 'grant_resistance',
  target: 'cold',
  operation: 'resistance',
  value: null,
  condition: null,
} as Feature['effects'][number];
const MAIL_AC = {
  type: 'base_ac_formula',
  target: 'ac',
  operation: 'set',
  value: 14,
  condition: null,
  formulaAbilities: ['dex'],
  formulaAbilityCap: { dex: 2 },
} as Feature['effects'][number];

/** As a pack keeps a magic weapon: a text with its effect, and the attack on its own. */
export const REEF_BLADE: Item = {
  id: 'reef_blade',
  name: 'Reef Blade',
  weight: 3,
  cost: '900 gp',
  properties: ['magic item', 'magic weapon', 'rare', 'Requires Attunement', 'martial', 'melee', 'finesse', 'versatile (1d10)'],
  features: [
    feature('reef_blade_desc', { description: 'It hums near water.', effects: [RESIST_COLD] }),
    feature('reef_blade_attack', {
      description: 'A coral sword.',
      passive: false,
      abilityEffects: [{ type: 'damage', dice: '1d8', damageType: 'slashing' }],
      activation: { actionType: 'action', resourceCost: null, range: '20/60 feet', target: 'single', requiresSave: null },
    }),
  ],
};
/** A magic armor of a pack: the armor class beside another effect. */
export const REEF_MAIL: Item = {
  id: 'reef_mail',
  name: 'Reef Mail',
  weight: 40,
  cost: '-',
  properties: ['magic item', 'uncommon', 'medium armor', 'STR 13 required'],
  features: [feature('reef_mail_desc', { name: 'Reef Mail', description: 'Scales.', effects: [RESIST_COLD, MAIL_AC] })],
};
const ROPE: Item = { id: 'rope', name: 'Rope', weight: 10, cost: '1 gp', properties: ['gear'], features: [] };

export const RESIST_FIRE: DraftTrait = { ...newDraftTrait('Effect'), effectKind: 'damage_resistance', damageType: 'fire' };
const NO_EFFECT = newDraftTrait('Effect');

/** An item, and the edits made to it one after the other. */
export type ItemEditCase = { name: string; item: Item; edits: Partial<ItemDraft>[] };

export function buildItemEditCases(): ItemEditCase[] {
  const [text, attack] = REEF_BLADE.features;
  const made = (name: string) => {
    const c = buildItemCases().find(x => x.name === name)!;
    return compileItemFields(c.draft, c.id);
  };
  const warmed: Feature = feature('reef_blade_feat', {
    effects: [Object.fromEntries(Object.entries({ ...RESIST_COLD, target: 'fire' }).reverse()) as Feature['effects'][number]],
  });
  return [
    { name: 'nothing', item: REEF_BLADE, edits: [{}] },
    {
      name: 'name',
      item: {
        ...REEF_BLADE,
        features: [
          ...REEF_BLADE.features,
          feature('reef_blade_call', { name: 'Tide Call' }),
          feature('reef_blade_2', { name: 'Reef Blade: Surge' }),
        ],
      },
      edits: [{ name: ' Tide Blade ' }, { name: ' ' }],
    },
    { name: 'text', item: REEF_BLADE, edits: [{ description: ' It sings. ' }, { description: '' }, { description: 'It hums.' }] },
    {
      name: 'damage',
      item: REEF_BLADE,
      edits: [
        {
          weaponDamage: [
            { dice: ' 2d6 ', damageType: 'cold' },
            { dice: '1d4', damageType: 'acid' },
          ],
        },
        { weaponDamage: [{ dice: '', damageType: 'cold' }] },
        { weaponDamage: [{ dice: '1d10', damageType: 'force' }] },
      ],
    },
    {
      name: 'damage-beside-another-effect',
      item: { ...REEF_BLADE, features: [{ ...attack, abilityEffects: [{ type: 'temp_hp', dice: '1d4' }, ...attack.abilityEffects!] }] },
      edits: [{ weaponDamage: [{ dice: '1d6', damageType: 'piercing' }] }, { category: 'gear' }],
    },
    {
      name: 'properties',
      item: REEF_BLADE,
      edits: [
        { rarity: 'legendary', weaponProps: ['light', 'thrown'], weaponClass: 'simple', weaponRangeSel: 'ranged' },
        { extraProps: 'magic weapon, Requires Attunement, returning' },
        { rarity: null, extraProps: '' },
      ],
    },
    {
      name: 'property-that-lists-several',
      item: { ...ROPE, properties: ['gear', 'rope, torch, chalk'] },
      edits: [{ category: 'tool' }, { extraProps: 'gear, rope, chalk' }],
    },
    {
      name: 'weapon-to-ring-to-weapon',
      item: REEF_BLADE,
      edits: [{ category: 'ring' }, { category: 'weapon', weaponDamage: [{ dice: '1d8', damageType: 'slashing' }] }],
    },
    {
      name: 'armor-class',
      item: REEF_MAIL,
      edits: [
        { acValue: '15', acAddsDex: false },
        { armorCategory: 'heavy armor', acValue: '17' },
        { acValue: 'none' },
        { acValue: '12', acAddsDex: true },
      ],
    },
    {
      name: 'armor-class-under-a-condition',
      item: { ...REEF_MAIL, features: [{ ...REEF_MAIL.features[0], effects: [{ ...MAIL_AC, condition: 'wading' }] }] },
      edits: [{ acValue: '13' }],
    },
    { name: 'shield', item: made('shield'), edits: [{ acValue: '3', rarity: 'rare' }] },
    {
      name: 'effect-on-a-pack-weapon',
      item: REEF_BLADE,
      edits: [
        { trait: RESIST_FIRE },
        { trait: { ...RESIST_FIRE, damageType: 'cold' }, description: 'It sings.' },
        { trait: { ...RESIST_FIRE, description: 'Warm to the touch.' } },
        { trait: NO_EFFECT },
      ],
    },
    {
      name: 'effect-with-its-members-in-another-order',
      item: {
        ...REEF_BLADE,
        features: [text, attack, warmed],
        homebrewDraft: { ...compileItemFields({ ...itemDraftOf(REEF_BLADE), trait: RESIST_FIRE }, 'reef_blade').homebrewDraft },
      },
      edits: [{ trait: { ...RESIST_FIRE, damageType: 'acid' } }],
    },
    {
      name: 'plain-gear',
      item: ROPE,
      edits: [
        { cost: '2 gp', weight: '5.5' },
        { cost: '', weight: '' },
        { description: 'Fifty feet.' },
        { trait: RESIST_FIRE },
        { rarity: 'common' },
      ],
    },
    { name: 'source', item: REEF_BLADE, edits: [{ origin: { name: 'A Book', link: 'https://example.org/reef' } }, { origin: undefined }] },
    {
      name: 'members-the-form-does-not-know',
      item: {
        ...REEF_BLADE,
        resources: [{ resourceId: 'r' }],
        extension: 1,
        homebrewDraft: { mine: true },
        features: REEF_BLADE.features.map(f => ({ ...f, actions: [{ id: 'hidden' }], extension: { keep: true } })),
      } as unknown as Item,
      edits: [{ description: 'New.', weaponDamage: [{ dice: '1d4', damageType: 'fire' }] }, { category: 'ring' }],
    },
    {
      name: 'made-before-drafts-were-kept',
      item: { ...REEF_BLADE, features: [{ ...attack, id: 'reef_blade_feat' }, text] },
      edits: [{ description: 'Edited.' }, { trait: RESIST_FIRE }],
    },
    {
      name: 'made-in-the-builder',
      item: made('weapon-with-trait'),
      edits: [{ weaponDamage: [{ dice: '2d4', damageType: 'force' }] }, { trait: NO_EFFECT, rarity: 'rare' }],
    },
  ];
}

/** What the form opens with and what it saves, edit by edit, and what it opens with after the last one. */
export function runItemEditCase(c: ItemEditCase) {
  let item = c.item;
  const steps = c.edits.map(changes => {
    const opened = itemDraftOf(item);
    item = editItemFields(item, { ...opened, ...changes });
    return { opened, saved: item };
  });
  return { steps, reopened: itemDraftOf(item) };
}
