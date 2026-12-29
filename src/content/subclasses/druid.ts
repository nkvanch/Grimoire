// ============================================================================
// FILE: src/content/subclasses/druid.ts
// Stars, Wildfire, the Shepherd, plus Circle of the Primeval — a deferred
// ============================================================================
import { ClassProgression } from '../../engine/types';
import { readySpellsOption, type SpellsByLevel } from './ownSpells';

export type SubclassProgression = ClassProgression & { name: string };

/** Circle Spells of the Circle of the Land: the spells of the chosen land, by druid level. */
const LANDS = ([
  ['arctic', { 3: ['hold_person', 'spike_growth'], 5: ['sleet_storm', 'slow'], 7: ['freedom_of_movement', 'ice_storm'], 9: ['commune_with_nature', 'cone_of_cold'] }],
  ['coast', { 3: ['mirror_image', 'misty_step'], 5: ['water_breathing', 'water_walk'], 7: ['control_water', 'freedom_of_movement'], 9: ['conjure_elemental', 'scrying'] }],
  ['desert', { 3: ['blur', 'silence'], 5: ['create_food_and_water', 'protection_from_energy'], 7: ['blight', 'hallucinatory_terrain'], 9: ['insect_plague', 'wall_of_stone'] }],
  ['forest', { 3: ['barkskin', 'spider_climb'], 5: ['call_lightning', 'plant_growth'], 7: ['divination', 'freedom_of_movement'], 9: ['commune_with_nature', 'tree_stride'] }],
  ['grassland', { 3: ['invisibility', 'pass_without_trace'], 5: ['daylight', 'haste'], 7: ['divination', 'freedom_of_movement'], 9: ['dream', 'insect_plague'] }],
  ['mountain', { 3: ['spider_climb', 'spike_growth'], 5: ['lightning_bolt', 'meld_into_stone'], 7: ['stone_shape', 'stoneskin'], 9: ['passwall', 'wall_of_stone'] }],
  ['swamp', { 3: ['melfs_acid_arrow', 'darkness'], 5: ['water_walk', 'stinking_cloud'], 7: ['freedom_of_movement', 'locate_creature'], 9: ['insect_plague', 'scrying'] }],
] as [string, SpellsByLevel][]).map(([land, spells]) => readySpellsOption(`circle_land_${land}`, land[0].toUpperCase() + land.slice(1), 'circle_land', 3, spells));

export const circleOfTheLandProgression: SubclassProgression = {
  classId: 'druid', name: 'Circle of the Land', srd: true,
  entries: [
    { level: 2, hpDie: 8,
      choices: [{ id: 'circle_land_bonus_cantrip', prompt: 'Choose 1 more druid cantrip.', kind: 'spell', count: 1, pool: 'all', grants: [], required: true, resolved: false }],
      grants: [{ kind: 'feature', value: { id: 'bonus_cantrip', name: 'Bonus Cantrip', description: 'Learn one additional druid cantrip of your choice.', source: { kind: 'subclass', refId: 'circle_land' }, level: 2, effects: [], actions: [], choices: [], passive: true } }, { kind: 'feature', value: { id: 'natural_recovery', name: 'Natural Recovery', description: 'Once between long rests, regain expended spell slots during a short rest. Total levels ≤ half druid level (rounded up). No slots above 5th.', source: { kind: 'subclass', refId: 'circle_land' }, level: 2, effects: [], actions: [], choices: [], passive: false, activation: { actionType: 'free', resourceCost: { resourceId: 'natural_recovery_pool', quantity: 1 }, range: 'self', target: 'self', requiresSave: null } } }, { kind: 'resource', value: { resourceId: 'natural_recovery_pool', name: 'Natural Recovery', maximum: 1, recharge: 'long_rest' } }] },
    { level: 3, hpDie: 8, grants: [],
      choices: [{ id: 'circle_land_spells', prompt: 'Circle Spells: choose the land where you became a druid.', kind: 'feature_pool', count: 1, pool: LANDS, grants: [], required: true, resolved: false }] },
    { level: 6, hpDie: 8, choices: [], grants: [{ kind: 'feature', value: { id: 'lands_stride', name: "Land's Stride", description: 'Moving through nonmagical difficult terrain costs no extra movement. Pass through nonmagical plants without being slowed or damaged. Advantage on saves against plants created by magic.', source: { kind: 'subclass', refId: 'circle_land' }, level: 6, effects: [], actions: [], choices: [], passive: true } }] },
    { level: 10, hpDie: 8, choices: [], grants: [{ kind: 'feature', value: { id: 'natures_ward', name: "Nature's Ward", description: 'Immune to poison and disease. Immune to charm and fear from elementals and fey.', source: { kind: 'subclass', refId: 'circle_land' }, level: 10, effects: [{ type: 'condition_immunity', target: 'poison', operation: 'immunity', value: null, condition: null }, { type: 'condition_immunity', target: 'disease', operation: 'immunity', value: null, condition: null }], actions: [], choices: [], passive: true } }] },
    { level: 14, hpDie: 8, choices: [], grants: [{ kind: 'feature', value: { id: 'natures_sanctuary', name: "Nature's Sanctuary", description: 'Beasts and plants must make a WIS save when attacking you or be compelled to choose a different target.', source: { kind: 'subclass', refId: 'circle_land' }, level: 14, effects: [], actions: [], choices: [], passive: true } }] },
  ],
};

export const DRUID_SUBCLASSES: SubclassProgression[] = [
  circleOfTheLandProgression,
];
