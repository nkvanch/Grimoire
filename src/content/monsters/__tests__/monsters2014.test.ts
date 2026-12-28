// The monsters of the SRD 5.1. The numbers below were read from the printed stat blocks, not from the generated file.
import { MONSTERS_2014 } from '../monsters2014Data';
import {
  monsterConditionImmunities,
  monsterImmunities,
  monsterMovementTypes,
  monsterResistances,
  monsterSaves,
  monsterSkills,
} from '../monsterBrowse';
import type { MonsterTemplate } from '../types';
import { globalContentDB } from '../../classes/library';
import { spawnMonster } from '../../../engine/monsterFactory';
import { modifier } from '../../../engine/abilityMath';
import { SKILL_LABELS } from '../../skills';

const get = (id: string): MonsterTemplate => {
  const found = MONSTERS_2014.find(m => m.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const feature = (id: string, name: string) => {
  const found = get(id).features.find(f => f.name === name);
  if (!found) throw new Error(`${id} has no ${name}`);
  return found;
};
/** What a card shows of an action: its dice and conditions, in a line each. */
const results = (id: string, name: string) =>
  (feature(id, name).abilityEffects ?? []).map(e =>
    e.type === 'damage'
      ? `${e.dice} ${e.damageType}${e.saveOnSuccess === 'half' ? ', half on a success' : ''}`
      : e.type === 'apply_condition'
        ? `${e.conditionId} ${e.duration.unit === 'permanent' ? 'until ended' : `${e.duration.remaining} ${e.duration.unit}`}`
        : e.type === 'heal'
          ? `heals ${e.dice}`
          : e.type,
  );

describe('the monsters of the SRD 5.1', () => {
  it('are all there, each once, marked as SRD', () => {
    expect(MONSTERS_2014).toHaveLength(322);
    expect(new Set(MONSTERS_2014.map(m => m.id)).size).toBe(322);
    expect(MONSTERS_2014.every(m => m.srd === true && m.rulesetId === undefined)).toBe(true);
  });

  it('hold numbers that agree with each other, and words the app knows', () => {
    const wrong: string[] = [];
    const conditions = new Set(globalContentDB.conditions.map(c => c.id));
    for (const m of MONSTERS_2014) {
      const [, count, die, plus] = /^(\d+)d(\d+)([+-]\d+)?$/.exec(m.hp.dice)!;
      const average = Math.max(1, Math.floor((Number(count) * (Number(die) + 1)) / 2) + Number(plus ?? 0));
      if (average !== m.hp.average) wrong.push(`${m.name}: ${m.hp.average} hit points from ${m.hp.dice}`);
      for (const s of Object.keys(m.skills)) if (!(s in SKILL_LABELS)) wrong.push(`${m.name}: skill ${s}`);
      if (new Set(m.features.map(f => f.id)).size !== m.features.length) wrong.push(`${m.name}: two features with one id`);
      for (const f of m.features) {
        if (!/[.!?)"]$|\): [^.]*$|(?:At will|day(?: each)?): [^.]*$|next 24 hours$/.test(f.description))
          wrong.push(`${m.name}, ${f.name}: ends in "${f.description.slice(-30)}"`);
        if (/System Reference|\*\*\*/.test(f.description)) wrong.push(`${m.name}, ${f.name}: something of the page is in it`);
        const hit = /^(?:Melee|Ranged|Melee or Ranged) (?:Weapon|Spell) Attack: \+(\d+) to hit/.exec(f.description);
        const reached = Object.values(m.stats).some(score =>
          [2, 3, 4, 5, 6, 7, 8, 9].some(pb => hit && Number(hit[1]) === modifier(score) + pb),
        );
        if (hit && (!reached || (/Hit: \d/.test(f.description) && !f.abilityEffects?.some(e => e.type === 'damage'))))
          wrong.push(`${m.name}, ${f.name}: ${f.description.slice(0, 60)}`);
        for (const e of f.abilityEffects ?? [])
          if (e.type === 'apply_condition' && !conditions.has(e.conditionId)) wrong.push(`${m.name}, ${f.name}: ${e.conditionId}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('have the printed numbers where the hand-typed list was wrong', () => {
    expect(get('cult_fanatic').hp).toEqual({ dice: '6d8+6', average: 33 });
    expect(get('basilisk').ac).toEqual({ value: 15, source: 'natural armor' });
    expect(monsterSkills(get('black_bear'))).toBe('Perception +3');
    expect(monsterSkills(get('half_red_dragon_veteran'))).toBe('Athletics +5, Perception +2');
    expect(monsterSaves(get('ogre_zombie'))).toBe('WIS +0');
    expect(get('doppelganger').alignment).toBe('neutral');
    expect(get('hunter_shark').senses).toEqual(['blindsight 30 ft', 'passive Perception 12']);
    expect([get('reef_shark').speed, ...monsterMovementTypes(get('reef_shark'))]).toEqual([0, 'swim']);
    expect([get('werebear').speed, feature('werebear', 'Movement').description]).toEqual([
      30,
      'Speed 30 ft. (40 ft., climb 30 ft. in bear or hybrid form).',
    ]);
    expect(get('manticore').languages).toEqual(['Common']);
    expect(feature('young_red_dragon', 'Fire Breath (Recharge 5-6)').activation!.requiresSave).toEqual({ ability: 'dex', dc: 17 });
  });

  it('read a legendary monster with its defences, limits and legendary actions: the vampire', () => {
    const vampire = get('vampire');
    expect([vampire.cr, vampire.type, vampire.alignment, vampire.ac.value, vampire.hp.average]).toEqual([
      13,
      'undead (shapechanger)',
      'lawful evil',
      16,
      144,
    ]);
    // "bludgeoning, piercing, and slashing from nonmagical attacks" is told, not applied: a magic sword is not halved
    expect([...monsterResistances(vampire)]).toEqual(['necrotic']);
    expect(feature('vampire', 'Damage and conditions').description).toBe(
      'Resistances: necrotic; bludgeoning, piercing, and slashing from nonmagical attacks.',
    );
    expect(
      feature('vampire', 'Vampire Weaknesses')
        .description.split('\n')
        .map(l => l.split('.')[0]),
    ).toEqual([
      'The vampire has the following flaws:',
      'Forbiddance',
      'Harmed by Running Water',
      'Stake to the Heart',
      'Sunlight Hypersensitivity',
    ]);
    expect(vampire.resources!.map(r => [r.name, r.maximum, r.recharge])).toEqual([
      ['Legendary Resistance', 3, 'long_rest'],
      ['Children of the Night', 1, 'long_rest'],
      ['Legendary Actions', 3, 'start_of_turn'],
    ]);
    expect(results('vampire', 'Bite (Bat or Vampire Form Only)')).toEqual(['1d6+4 piercing', '3d6 necrotic']);
    // the legendary bite is the bite, for two of the three legendary actions
    expect(results('vampire', 'Bite (Costs 2 Actions)')).toEqual(['1d6+4 piercing', '3d6 necrotic']);
    expect(feature('vampire', 'Bite (Costs 2 Actions)').activation).toMatchObject({
      actionType: 'free',
      range: '5 feet',
      resourceCost: { resourceId: 'legendary_actions', quantity: 2 },
    });
  });

  it('give every monster with legendary actions the pool they are paid from', () => {
    const legendary = MONSTERS_2014.filter(m => m.features.some(f => f.activation?.resourceCost?.resourceId === 'legendary_actions'));
    expect(legendary).toHaveLength(30);
    for (const m of legendary)
      expect([m.name, m.legendaryActions, m.resources!.find(r => r.resourceId === 'legendary_actions')?.maximum]).toEqual([m.name, 3, 3]);
  });

  it('take from an action only what always happens', () => {
    expect(results('wolf', 'Bite')).toEqual(['2d4+2 piercing', 'prone until ended']);
    expect(feature('wolf', 'Bite').activation!.requiresSave).toEqual({ ability: 'str', dc: 11 });
    // the save halves the poison, not the sting
    expect(results('wyvern', 'Stinger')).toEqual(['2d6+4 piercing', '7d6 poison, half on a success']);
    // "or 5 (1d8 + 1) if used with two hands" is the other way to do the same hit
    expect(results('guard', 'Spear')).toEqual(['1d6+1 piercing']);
    expect(results('behir', 'Constrict')).toEqual([
      '2d10+6 bludgeoning',
      '2d10+6 slashing',
      'grappled until ended',
      'restrained until ended',
    ]);
    expect(results('cockatrice', 'Bite')).toEqual(['1d4+1 piercing', 'restrained until ended', 'petrified 24 hours']);
    expect(results('chuul', 'Tentacles')).toEqual(['poisoned 1 minutes', 'paralyzed 1 minutes']);
    // who can be bitten is not what the bite does; what a swallowed creature suffers is not part of the kraken's bite
    expect(results('vampire_spawn', 'Bite')).toEqual(['1d6+3 piercing', '2d6 necrotic']);
    expect(results('kraken', 'Bite')).toEqual(['3d8+10 piercing']);
    expect(results('ice_devil', 'Wall of Ice (Recharge 6)')).toEqual(['10d6 cold, half on a success']);
    expect(results('deva', 'Healing Touch (3/Day)')).toEqual(['heals 4d8+2']);
    // of two breath weapons, the first
    expect(results('adult_brass_dragon', 'Breath Weapons (Recharge 5-6)')).toEqual(['13d6 fire, half on a success']);
    expect(feature('basilisk', 'Petrifying Gaze').activation).toMatchObject({ range: '30 feet', requiresSave: { ability: 'con', dc: 12 } });
  });

  it('keep the traits the hand-typed list had left out or put together', () => {
    expect(get('troll').features.map(f => f.name)).toEqual(['Keen Smell', 'Regeneration', 'Multiattack', 'Bite', 'Claw']);
    expect(feature('androsphinx', 'Cast a Spell (Costs 3 Actions)').activation!.resourceCost).toEqual({
      resourceId: 'legendary_actions',
      quantity: 3,
    });
    expect(get('wolf').features.map(f => f.name)).toEqual(['Keen Hearing and Smell', 'Pack Tactics', 'Bite']);
    expect(get('iron_golem').features.map(f => f.name)).toEqual(
      expect.arrayContaining(['Fire Absorption', 'Immutable Form', 'Magic Resistance', 'Magic Weapons']),
    );
    expect([...monsterImmunities(get('iron_golem'))].sort()).toEqual(['fire', 'poison', 'psychic']);
    expect(monsterConditionImmunities(get('iron_golem')).size).toBe(5);
  });

  it('read the printed variants', () => {
    expect([...monsterMovementTypes(get('swarm_of_beetles'))].sort()).toEqual(['burrow', 'climb']);
    expect([get('swarm_of_wasps').speed, ...monsterMovementTypes(get('swarm_of_wasps'))]).toEqual([5, 'fly']);
    expect(get('swarm_of_spiders').features.map(f => f.name)).toEqual(expect.arrayContaining(['Spider Climb', 'Web Sense', 'Web Walker']));
    expect([get('giant_rat').cr, get('giant_rat_diseased').cr]).toEqual([0.125, 0.125]);
    expect(feature('giant_rat_diseased', 'Bite').activation!.requiresSave).toEqual({ ability: 'con', dc: 10 });
  });

  it('stand in a fight with their limited uses', () => {
    const dragon = spawnMonster(get('adult_black_dragon'));
    expect(dragon.resources.custom.map(r => [r.name, r.maximum])).toEqual(
      expect.arrayContaining([
        ['Legendary Resistance', 3],
        ['Legendary Actions', 3],
        ['Acid Breath (Recharge)', 1],
      ]),
    );
  });
});
