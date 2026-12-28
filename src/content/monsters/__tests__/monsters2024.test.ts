// The monsters of the SRD 5.2.1. The numbers below were read from the printed stat blocks, not from the generated file.
import { MONSTERS_2024 } from '../monsters2024Data';
import {
  MONSTER_SIZE_ORDER,
  monsterSaves,
  monsterSkills,
  monsterMovementTypes,
  monsterResistances,
  monsterImmunities,
  monsterConditionImmunities,
} from '../monsterBrowse';
import type { MonsterTemplate } from '../types';
import { globalContentDB } from '../../classes/library';
import { resolveMonsterHp, spawnMonster } from '../../../engine/monsterFactory';
import { modifier } from '../../../engine/abilityMath';
import { SKILL_LABELS } from '../../skills';
import { spellRepo } from '../../spellRepo';

const get = (id: string): MonsterTemplate => {
  const found = MONSTERS_2024.find(m => m.id === `${id}_2024`);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const feature = (id: string, name: string) => {
  const found = get(id).features.find(f => f.name === name);
  if (!found)
    throw new Error(
      `${id} has no ${name}: ${get(id)
        .features.map(f => f.name)
        .join(', ')}`,
    );
  return found;
};
/** What a card shows of an action: its dice and conditions, in a line each. */
const results = (id: string, name: string) =>
  (feature(id, name).abilityEffects ?? []).map(e =>
    e.type === 'damage'
      ? `${e.dice} ${e.damageType}${e.saveOnSuccess === 'half' ? ', half on a success' : ''}`
      : e.type === 'apply_condition'
        ? `${e.conditionId} ${e.duration.unit === 'permanent' ? 'until ended' : `${e.duration.remaining} ${e.duration.unit}`}`
        : e.type,
  );

describe('the monsters of the SRD 5.2.1', () => {
  it('are all there, each once, marked as 5.5e and as SRD', () => {
    expect(MONSTERS_2024).toHaveLength(330);
    expect(new Set(MONSTERS_2024.map(m => m.id)).size).toBe(330);
    for (const m of MONSTERS_2024)
      expect([m.id, m.srd, m.rulesetId]).toEqual([expect.stringMatching(/^[a-z0-9_]+_2024$/), true, 'dnd5e-2024']);
  });

  it('hold numbers that agree with each other, and words the app knows', () => {
    const wrong: string[] = [],
      conditions = new Set(globalContentDB.conditions.filter(c => c.rulesetId === 'dnd5e-2024').map(c => c.id));
    for (const m of MONSTERS_2024) {
      const dice = /^(\d+)d(\d+)([+-]\d+)?$/.exec(m.hp.dice);
      const average = dice ? Math.max(1, Math.floor((Number(dice[1]) * (Number(dice[2]) + 1)) / 2) + Number(dice[3] ?? 0)) : null;
      if (average !== m.hp.average) wrong.push(`${m.name}: ${m.hp.average} hit points from ${m.hp.dice}`);
      if (!MONSTER_SIZE_ORDER.includes(m.size)) wrong.push(`${m.name}: size ${m.size}`);
      for (const s of Object.keys(m.skills)) if (!(s in SKILL_LABELS)) wrong.push(`${m.name}: skill ${s}`);
      const perception = m.senses.find(s => s.startsWith('passive Perception '));
      const expected = 10 + (m.skills.perception ?? modifier(m.stats.wis));
      if (perception !== `passive Perception ${expected}`) wrong.push(`${m.name}: ${perception}, expected ${expected}`);
      if (new Set(m.features.map(f => f.id)).size !== m.features.length) wrong.push(`${m.name}: two features with one id`);
      for (const f of m.features) {
        if (!/[.!?)"]$|\bDay(?: Each)?: [^.]*$|At Will: [^.]*$/.test(f.description))
          wrong.push(`${m.name}, ${f.name}: ends in "${f.description.slice(-30)}"`);
        if (/System Reference|\.{4}/.test(f.description)) wrong.push(`${m.name}, ${f.name}: a line of the page is in it`);
        for (const e of f.abilityEffects ?? [])
          if (e.type === 'apply_condition' && !conditions.has(e.conditionId)) wrong.push(`${m.name}, ${f.name}: ${e.conditionId}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('name only spells the app knows', () => {
    const known = new Set(spellRepo.getIndex().map(s => s.name.toLowerCase()));
    const unknown: string[] = [];
    let named = 0;
    for (const m of MONSTERS_2024)
      for (const f of m.features)
        for (const [, list] of f.description.matchAll(/^(?:At Will|\d\/Day(?: Each)?): (.+)$/gm)) {
          for (const spell of list.replace(/ \([^)]*\)/g, '').split(', ')) {
            named += 1;
            if (!known.has(spell.toLowerCase())) unknown.push(`${m.name}: ${spell}`);
          }
        }
    expect(unknown).toEqual([]);
    expect(named).toBeGreaterThan(300);
  });

  it('read a legendary monster with its lair, limits and forms: the vampire', () => {
    const vampire = get('vampire');
    expect([vampire.cr, vampire.size, vampire.type, vampire.alignment, vampire.ac.value, vampire.speed]).toEqual([
      13,
      'medium',
      'undead',
      'lawful evil',
      16,
      40,
    ]);
    expect(vampire.hp).toEqual({ dice: '23d8+92', average: 195 });
    expect(vampire.stats).toEqual({ str: 18, dex: 18, con: 18, int: 17, wis: 15, cha: 18 });
    expect(monsterSaves(vampire)).toBe('DEX +9, CON +9, WIS +7, CHA +9');
    expect(monsterSkills(vampire)).toBe('Perception +7, Stealth +9');
    expect([...monsterMovementTypes(vampire)]).toEqual(['climb']);
    expect([...monsterResistances(vampire)]).toEqual(['necrotic']);
    expect(vampire.senses).toEqual(['darkvision 120 ft', 'passive Perception 17']);
    expect(vampire.languages).toEqual(['Common plus two other languages']);
    expect(vampire.legendaryActions).toBe(3);
    expect(vampire.resources!.map(r => [r.name, r.maximum, r.recharge])).toEqual([
      ['Legendary Resistance', 3, 'long_rest'],
      ['Legendary Actions', 3, 'start_of_turn'],
    ]);
    expect(
      feature('vampire', 'Vampire Weakness')
        .description.split('\n')
        .map(l => l.split('.')[0]),
    ).toEqual(['The vampire has these weaknesses:', 'Forbiddance', 'Running Water', 'Stake to the Heart', 'Sunlight']);
    expect(results('vampire', 'Grave Strike (Vampire Form Only)')).toEqual(['1d8+4 bludgeoning', '2d6 necrotic', 'grappled until ended']);
    const bite = feature('vampire', 'Bite (Bat or Vampire Form Only)');
    expect(bite.activation).toMatchObject({
      actionType: 'action',
      range: '5 feet',
      target: 'single',
      requiresSave: { ability: 'con', dc: 17 },
    });
    expect(results('vampire', 'Bite (Bat or Vampire Form Only)')).toEqual(['1d4+4 piercing', '3d8 necrotic']);
    expect(feature('vampire', 'Beguile').activation).toMatchObject({
      actionType: 'free',
      resourceCost: { resourceId: 'legendary_actions', quantity: 1 },
    });
  });

  it('read breath, spells and immunities: the adult red dragon', () => {
    const dragon = get('adult_red_dragon');
    expect([dragon.cr, dragon.type, dragon.hp.average, dragon.ac.value]).toEqual([17, 'dragon (chromatic)', 256, 19]);
    expect([...monsterMovementTypes(dragon)].sort()).toEqual(['climb', 'fly']);
    expect([...monsterImmunities(dragon)]).toEqual(['fire']);
    expect(feature('adult_red_dragon', 'Fire Breath (Recharge 5-6)').activation).toMatchObject({
      range: '60 feet cone',
      target: 'area',
      requiresSave: { ability: 'dex', dc: 21 },
    });
    expect(results('adult_red_dragon', 'Fire Breath (Recharge 5-6)')).toEqual(['17d6 fire, half on a success']);
    expect(feature('adult_red_dragon', 'Spellcasting').description.split('\n').slice(1)).toEqual([
      'At Will: Command (level 2 version), Detect Magic, Scorching Ray',
      '1/Day: Fireball',
    ]);
  });

  it('take from a text only what always happens', () => {
    // "plus 2 (1d4) if the attack roll had Advantage" and "or 12 (2d8+3) if the target is Grappled" are told, not counted
    expect(results('goblin_warrior', 'Scimitar')).toEqual(['1d6+2 slashing']);
    expect(results('mimic', 'Bite')).toEqual(['1d8+3 piercing', '1d8 acid']);
    expect(results('swarm_of_venomous_snakes', 'Bites')).toEqual(['1d8+4 piercing', '3d6 poison']);
    // a charge's extra damage, and what happens at the start of each turn
    expect(results('minotaur_of_baphomet', 'Gore (Recharge 5-6)')).toEqual(['4d6+4 piercing']);
    expect(results('stirge', 'Proboscis')).toEqual(['1d6+3 piercing']);
    // the first of two failures; the worse one is a later turn's
    expect(results('basilisk', 'Petrifying Gaze (Recharge 4-6)')).toEqual(['restrained until ended']);
    // "Failure by 5 or More" is not the usual failure
    expect(results('homunculus', 'Bite')).toEqual(['1 piercing', 'poisoned 1 rounds']);
    expect(feature('homunculus', 'Bite').activation!.requiresSave).toEqual({ ability: 'con', dc: 12 });
    // paralyzed for as long as it is poisoned, which ends after a minute
    expect(results('chuul', 'Paralyzing Tentacles')).toEqual(['poisoned 1 minutes', 'paralyzed 1 minutes']);
    expect(results('water_elemental', 'Whelm (Recharge 4-6)')).toEqual([
      '4d8+4 bludgeoning, half on a success',
      'grappled until ended',
      'restrained until ended',
    ]);
    expect(results('solar', 'Slaying Bow')).toEqual(['4d8+6 piercing', '8d8 radiant']);
    expect(results('phase_spider', 'Bite')).toEqual(['1d10+3 piercing', '2d8 poison']);
  });

  it('take every condition of a sentence, and what a grapple, a curse or a swallow brings with it', () => {
    expect(results('kraken', 'Tentacle')).toEqual(['4d6+10 bludgeoning', 'grappled until ended', 'restrained until ended']);
    expect(results('roper', 'Tentacle')).toEqual(['grappled until ended', 'poisoned until ended']);
    expect(results('balor', 'Flame Whip')).toEqual(['3d6+8 force', '5d6 fire', 'prone until ended']);
    expect(results('cloaker', 'Attach')).toEqual(['3d6+3 piercing', 'blinded until ended']);
    expect(results('lamia', 'Corrupting Touch')).toEqual(['3d8 psychic', 'charmed 1 hours', 'poisoned 1 hours']);
    expect(results('gelatinous_cube', 'Engulf')).toEqual(['3d6 acid, half on a success', 'restrained until ended']);
    expect(results('djinni', 'Create Whirlwind')).toEqual(['restrained until ended']);
    // the damage at the start of each later turn is told, not counted: "10 (3d6) Acid damage plus 10 (3d6) Fire damage at the start of"
    for (const swallower of ['tarrasque', 'purple_worm', 'remorhaz', 'behir'])
      expect([swallower, ...results(swallower, 'Swallow')]).toEqual([swallower, 'blinded until ended', 'restrained until ended']);
    expect(results('kraken', 'Swallow')).toEqual(['3d8+10 piercing', 'restrained until ended']);
    // only after a run of 20 feet, or only when it drops to 0 Hit Points
    expect(results('warhorse', 'Hooves')).toEqual(['2d4+4 bludgeoning']);
    expect(results('vampire_familiar', 'Umbral Dagger')).not.toContain('paralyzed until ended');
  });

  it('say so when a stat block gives two sizes', () => {
    expect(get('commoner').size).toBe('medium');
    expect(feature('commoner', 'Size').description).toBe('Medium or Small.');
    expect(get('goblin_warrior').features.map(f => f.name)).not.toContain('Size');
  });

  it('keep what a stat block says in words: gear, defences, unusual speech', () => {
    expect(feature('goblin_warrior', 'Gear').description).toBe('Leather Armor, Scimitar, Shield, Shortbow.');
    expect([...monsterResistances(get('swarm_of_venomous_snakes'))].sort()).toEqual(['bludgeoning', 'piercing', 'slashing']);
    expect(monsterConditionImmunities(get('swarm_of_venomous_snakes')).size).toBe(8);
    expect([...monsterImmunities(get('mimic'))]).toEqual(['acid']);
    expect([...monsterConditionImmunities(get('mimic'))]).toEqual(['prone']);
    expect(get('mimic').languages).toEqual([]);
    expect(get('kraken').languages).toEqual([
      "Understands Abyssal, Celestial, Infernal, and Primordial but can't speak",
      'telepathy 120 ft.',
    ]);
    expect(get('djinni').senses).toEqual(['darkvision 120 ft', 'passive Perception 13']);
    expect(feature('djinni', 'Movement').description).toBe('Speed 30 ft., Fly 90 ft. (hover).');
  });

  it('stand in a fight with the printed numbers and their limited uses', () => {
    const vampire = spawnMonster(get('vampire'), undefined, { mode: 'average' });
    expect([vampire.resources.hp.maximum, vampire.resources.ac, vampire.derived.initiative]).toEqual([195, 16, 14]);
    expect(resolveMonsterHp(get('vampire'), 'max')).toBe(23 * 8 + 92);
    const pools = vampire.resources.custom.map(r => [r.name, r.maximum]);
    expect(pools).toEqual(
      expect.arrayContaining([
        ['Legendary Resistance', 3],
        ['Legendary Actions', 3],
        ['Charm (Recharge)', 1],
      ]),
    );
    const aboleth = spawnMonster(get('aboleth'));
    const mind = aboleth.features.find(f => f.name === 'Dominate Mind (2/Day)')!;
    expect(aboleth.resources.custom.find(r => r.id === mind.activation!.resourceCost!.resourceId)).toMatchObject({
      name: 'Dominate Mind',
      maximum: 2,
    });
  });
});
