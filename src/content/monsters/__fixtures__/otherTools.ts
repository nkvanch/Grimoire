// The same invented monster, as five tools write it (their published formats, looked up 2026-12-28).
export const ATTACK = 'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 8 (1d10 + 3) piercing damage.';
const SMELL = 'The stalker has advantage on Wisdom (Perception) checks that rely on smell.';
const BREATH =
  'Each creature in a 15-foot cone must make a DC 12 Constitution saving throw, taking 10 (3d6) poison damage on a failed save.';
const SCORES = { strength: 16, dexterity: 12, constitution: 14, intelligence: 3, wisdom: 12, charisma: 6 };

export const open5e = {
  slug: 'mire-stalker', name: 'Mire Stalker', size: 'Large', type: 'Monstrosity', subtype: '', alignment: 'unaligned', armor_class: 14,
  armor_desc: 'natural armor', hit_points: 45, hit_dice: '6d10+12', speed: { walk: 30, swim: 40 }, ...SCORES, strength_save: null,
  constitution_save: 4, skills: { perception: 3 }, damage_vulnerabilities: '', damage_resistances: 'poison', damage_immunities: '',
  condition_immunities: 'poisoned', senses: 'darkvision 60 ft., passive Perception 13', languages: '', challenge_rating: '2', cr: 2,
  actions: [{ name: 'Bite', desc: ATTACK, attack_bonus: 5 }, { name: 'Bog Breath (Recharge 5-6)', desc: BREATH }], bonus_actions: null, reactions: null,
  legendary_desc: '', legendary_actions: [], special_abilities: [{ name: 'Keen Smell', desc: SMELL }],
}; // prettier-ignore

export const open5e2 = {
  key: 'x_mire-stalker', name: 'Mire Stalker', type: { name: 'Monstrosity', key: 'monstrosity' }, size: { name: 'Large', key: 'large' },
  alignment: 'unaligned', challenge_rating: 2.0, speed: { walk: 30, unit: 'feet', swim: 40 }, languages: { as_string: '', data: [] },
  armor_class: 14, armor_detail: 'natural armor', hit_points: 45, hit_dice: '6d10+12', ability_scores: SCORES, saving_throws: { constitution: 4 },
  skill_bonuses: { perception: 3 }, passive_perception: 13, darkvision_range: 60, normal_sight_range: 10560, blindsight_range: null,
  resistances_and_immunities: { damage_resistances_display: 'poison', damage_immunities_display: '', damage_vulnerabilities_display: '', condition_immunities_display: 'poisoned' },
  actions: [
    { name: 'Bite', desc: ATTACK, action_type: 'ACTION', usage_limits: null },
    { name: 'Bog Breath', desc: BREATH, action_type: 'ACTION', usage_limits: { type: 'RECHARGE_ON_ROLL', param: 5 } },
  ],
  traits: [{ name: 'Keen Smell', desc: SMELL }],
}; // prettier-ignore

export const srdApi = {
  index: 'mire-stalker', name: 'Mire Stalker', size: 'Large', type: 'monstrosity', alignment: 'unaligned', armor_class: [{ type: 'natural', value: 14 }],
  hit_points: 45, hit_dice: '6d10', hit_points_roll: '6d10+12', speed: { walk: '30 ft.', swim: '40 ft.' }, ...SCORES,
  proficiencies: [
    { value: 4, proficiency: { index: 'saving-throw-con', name: 'Saving Throw: CON' } },
    { value: 3, proficiency: { index: 'skill-perception', name: 'Skill: Perception' } },
  ],
  damage_vulnerabilities: [], damage_resistances: ['poison'], damage_immunities: [], condition_immunities: [{ index: 'poisoned', name: 'Poisoned' }],
  senses: { darkvision: '60 ft.', passive_perception: 13 }, languages: '', challenge_rating: 2, proficiency_bonus: 2, xp: 450,
  special_abilities: [{ name: 'Keen Smell', desc: SMELL }],
  actions: [{ name: 'Bite', desc: ATTACK }, { name: 'Bog Breath', desc: BREATH, usage: { type: 'recharge on roll', dice: '1d6', min_value: 5 } }],
}; // prettier-ignore

export const improvedInitiative = {
  Name: 'Mire Stalker', Type: 'Large monstrosity, unaligned', HP: { Value: 45, Notes: '(6d10+12)' }, AC: { Value: 14, Notes: '(natural armor)' },
  Speed: ['30 ft.', 'swim 40 ft.'], Abilities: { Str: 16, Dex: 12, Con: 14, Int: 3, Wis: 12, Cha: 6 }, DamageVulnerabilities: [],
  DamageResistances: ['poison'], DamageImmunities: [], ConditionImmunities: ['poisoned'], Saves: [{ Name: 'Con', Modifier: 4 }],
  Skills: [{ Name: 'Perception', Modifier: 3 }], Senses: ['darkvision 60 ft.', 'passive Perception 13'], Languages: [], Challenge: '2',
  Traits: [{ Name: 'Keen Smell', Content: SMELL }], Actions: [{ Name: 'Bite', Content: ATTACK }, { Name: 'Bog Breath', Content: BREATH, Usage: 'Recharge 5-6' }],
  Reactions: [], LegendaryActions: [],
}; // prettier-ignore

export const fiveTools = {
  name: 'Mire Stalker', source: 'BOG', size: ['L'], type: 'monstrosity', alignment: ['U'], ac: [{ ac: 14, from: ['natural armor'] }],
  hp: { average: 45, formula: '6d10 + 12' }, speed: { walk: 30, swim: 40 }, str: 16, dex: 12, con: 14, int: 3, wis: 12, cha: 6, save: { con: '+4' },
  skill: { perception: '+3' }, senses: ['darkvision 60 ft.'], passive: 13, resist: ['poison'], conditionImmune: ['poisoned'], cr: '2',
  trait: [{ name: 'Keen Smell', entries: [SMELL] }],
  action: [
    { name: 'Bite', entries: ['{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}8 ({@damage 1d10 + 3}) piercing damage.'] },
    { name: 'Bog Breath {@recharge 5}', entries: ['Each creature in a 15-foot cone must make a {@dc 12} Constitution saving throw, taking 10 ({@damage 3d6}) poison damage on a failed save.'] },
  ],
}; // prettier-ignore

export const foundry = {
  name: 'Mire Stalker', type: 'npc',
  system: {
    abilities: { str: { value: 16, proficient: 0 }, dex: { value: 12, proficient: 0 }, con: { value: 14, proficient: 1 }, int: { value: 3, proficient: 0 }, wis: { value: 12, proficient: 0 }, cha: { value: 6, proficient: 0 } },
    attributes: { ac: { flat: 14, calc: 'natural' }, hp: { value: 45, max: 45, formula: '6d10 + 12' }, movement: { walk: 30, swim: 40, fly: 0, units: 'ft', hover: false }, senses: { darkvision: 60, blindsight: 0, units: 'ft', special: '' } },
    details: { alignment: 'Unaligned', type: { value: 'monstrosity', subtype: '' }, cr: 2 },
    traits: { size: 'lg', dr: { value: ['poison'], custom: '' }, di: { value: [] }, dv: { value: [] }, ci: { value: ['poisoned'] }, languages: { value: [], custom: '' } },
    skills: { prc: { value: 1, ability: 'wis' }, ste: { value: 0, ability: 'dex' } },
    source: { rules: '2014' },
  },
  items: [
    { name: 'Keen Smell', type: 'feat', system: { description: { value: `<p>The stalker has advantage on Wisdom (Perception) checks that rely on smell.</p>` }, activities: {} } },
    { name: 'Bite', type: 'weapon', system: {
      description: { value: '<p>[[/attack extended]]. [[/damage extended]].</p>' }, damage: { base: { number: 1, denomination: 10, bonus: '', types: ['piercing'] } }, range: { value: null, reach: 5, units: 'ft' }, properties: [],
      activities: { a: { type: 'attack', activation: { type: 'action', value: 1 }, attack: { ability: '', bonus: '', type: { value: '', classification: '' } }, damage: { includeBase: true, parts: [] } } } } },
    { name: 'Bog Breath', type: 'feat', system: {
      description: { value: '<p>Each creature in a 15-foot cone must make a [[/save activity=b7c8]] saving throw, taking [[/damage average]] damage on a failed save.</p>' }, uses: { max: '1', recovery: [{ period: 'recharge', formula: '5' }] },
      activities: { b7c8: { type: 'save', activation: { type: 'action', value: 1 }, save: { ability: ['con'], dc: { calculation: '', formula: '12' } }, damage: { parts: [{ number: 3, denomination: 6, bonus: '', types: ['poison'] }] } } } } },
  ],
}; // prettier-ignore
