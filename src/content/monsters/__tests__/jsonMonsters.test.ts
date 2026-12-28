import { importMonsters } from '../importMonsters';
import { ATTACK, fiveTools, foundry, improvedInitiative, open5e, open5e2, srdApi } from '../__fixtures__/otherTools';

const read = (value: unknown) => importMonsters(JSON.stringify(value), []);

describe('monsters from the files of other tools', () => {
  const [{ monster: wanted }] = read(open5e);

  it('reads one as the stat block it is', () => {
    expect(read(open5e)[0].doubts).toEqual([]);
    expect(wanted).toMatchObject({
      id: 'mire_stalker', name: 'Mire Stalker', size: 'large', type: 'monstrosity', cr: 2, ac: { value: 14, source: 'natural armor' }, hp: { average: 45, dice: '6d10+12' },
      speed: 30, savingThrows: ['con'], skills: { perception: 3 }, stats: { str: 16, dex: 12, con: 14, int: 3, wis: 12, cha: 6 },
    }); // prettier-ignore
    expect(wanted.features.map(f => f.name)).toEqual([
      'Movement',
      'Damage and conditions',
      'Keen Smell',
      'Bite',
      'Bog Breath (Recharge 5-6)',
    ]);
    expect(wanted.features[3].abilityEffects?.[0]).toMatchObject({ dice: '1d10+3' });
    expect(wanted.features[4].activation).toMatchObject({ requiresSave: { ability: 'con', dc: 12 } });
  });

  it.each([
    ['Open5e, second version', open5e2],
    ['the 5e SRD API', srdApi],
    ['Improved Initiative', improvedInitiative],
    ['5etools', fiveTools],
    ['Foundry', foundry],
  ])('reads the same monster from %s', (_, value) => {
    const [{ monster, doubts }] = read(value);
    expect(doubts).toEqual([]);
    expect(monster).toEqual(wanted);
  });

  it('reads the notation of Foundry', () => {
    const feat = (name: string, value: string, activity: object) => ({
      name,
      type: 'feat',
      system: { description: { value }, activities: { x9y8: activity } },
    });
    const items = [
      feat('Beat', '<p>The [[lookup @name lowercase]]{monster} beats: a [[/save activity=x9y8]] saving throw or [[/damage average]] damage and &amp;Reference[prone] for [[lookup @labels.duration activity=x9y8]].</p>', {
        type: 'save', activation: { type: 'action' }, save: { ability: ['dex'], dc: { calculation: 'str', formula: '' } }, duration: { value: '1', units: 'minute' },
        damage: { parts: [{ number: 2, denomination: 6, bonus: '@mod', types: ['bludgeoning'] }] },
      }),
      feat('Mend', '<p>It regains [[/heal average]].</p>', { type: 'heal', activation: { type: 'bonus' }, healing: { number: 2, denomination: 8, bonus: '2', types: ['healing'] } }),
      { name: 'Hair', type: 'weapon', system: { type: { value: 'natural' }, description: { value: '<p>[[/attack extended]]. [[/damage extended]].</p>' }, damage: { base: { number: 1, denomination: 4, bonus: '', types: ['piercing'] } }, range: { reach: 5 },
        activities: { q: { type: 'attack', activation: { type: 'action' }, attack: { ability: '' }, damage: { includeBase: true, parts: [] } } } } },
    ]; // prettier-ignore
    const actor = {
      ...foundry,
      items,
      system: {
        ...foundry.system,
        abilities: { ...foundry.system.abilities, dex: { value: 18, proficient: 0 } },
        details: { ...foundry.system.details, type: { value: 'beast', swarm: 'tiny' } },
      },
    };
    const [{ monster }] = read(actor);
    expect([monster.type.toLowerCase(), ...monster.features.slice(2).map(f => f.description)]).toEqual([
      'swarm of tiny beasts',
      'The mire stalker beats: a DC 13 Dexterity saving throw or 10 (2d6 + 3) bludgeoning damage and prone for 1 minute.',
      'Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 6 (1d4 + 4) piercing damage.',
      'It regains 11 (2d8 + 2) hit points.',
    ]);
  });

  it('finds the monsters wherever a file keeps them', () => {
    const second = { ...open5e, name: 'Bog Imp' };
    for (const file of [
      [open5e, second],
      { results: [open5e, second] },
      { monster: [fiveTools, { ...fiveTools, name: 'Bog Imp' }] },
      { 'Creatures.1': improvedInitiative, 'Creatures.2': { ...improvedInitiative, Name: 'Bog Imp' } },
    ])
      expect(read(file).map(f => f.monster.name)).toEqual(['Mire Stalker', 'Bog Imp']);
  });

  it('takes the monsters of a Grimoire pack as they are, beside those that are here', () => {
    const bite = wanted.features.find(f => f.name === 'Bite')!;
    const pack = {
      formatVersion: 1,
      rules: { beastForms: { records: [{ id: 'baboon', name: 'Baboon', ac: 12, hp: 3 }] } }, // a druid's forms
      homebrew: {
        spells: [{ id: 'fog', name: 'Fog' }],
        monsters: [
          { ...wanted, srd: true },
          { ...wanted, id: 'broken', hp: null },
        ],
      },
    };
    expect(read(pack)).toEqual([{ monster: wanted, doubts: [] }]);
    const [{ monster }] = importMonsters(JSON.stringify(pack), ['mire_stalker']);
    expect(monster).toMatchObject({ id: 'mire_stalker_2', name: 'Mire Stalker', stats: wanted.stats });
    expect(monster.features.find(f => f.name === 'Bite')).toEqual({
      ...bite,
      id: 'mire_stalker_2_bite',
      source: { ...bite.source, refId: 'mire_stalker_2' },
    });
  });

  it('knows one that only flies', () => {
    const [{ monster, doubts }] = read({ ...improvedInitiative, Speed: ['fly 90 ft. (hover)'] });
    expect([monster.speed, doubts]).toEqual([0, []]);
  });

  it('takes armor for no monster', () => {
    expect(read({ item: [{ name: 'Shield', ac: 2 }] })).toEqual([]);
  });

  it('reads 2024 wording as 2024 rules', () => {
    const [{ monster, doubts }] = read({
      ...fiveTools,
      action: [{ name: 'Bite', entries: ['{@atkr m} {@hit 5}, reach 5 ft. {@h}8 ({@damage 1d10 + 3}) Piercing damage.'] }],
    });
    expect([monster.rulesetId, doubts]).toEqual(['dnd5e-2024', []]);
    expect(monster.features.find(f => f.name === 'Bite')).toMatchObject({
      description: 'Melee Attack Roll: +5, reach 5 ft. Hit: 8 (1d10 + 3) Piercing damage.',
      abilityEffects: [{ dice: '1d10+3' }],
    });
  });

  it('writes out the spells, the tables and the parts of 5etools', () => {
    const [{ monster }] = read({
      ...fiveTools,
      spellcasting: [{ name: 'Innate Spellcasting', headerEntries: ['It can cast the following spells:'], will: ['{@spell light}'], daily: { '1e': ['{@spell fog cloud|phb}', '{@spell sleep}'] } }],
      trait: [{ name: 'Moods', entries: ['One of these:', { type: 'list', items: ['{@b Calm.} It rests.', { type: 'item', name: 'Angry.', entry: 'It bites.' }] }] }],
    }); // prettier-ignore
    const said = (name: string) => monster.features.find(f => f.name === name)?.description.replace(/\s+/g, ' ');
    expect(said('Innate Spellcasting')).toBe('It can cast the following spells: At will: light 1/day each: fog cloud, sleep');
    expect(said('Moods')).toBe('One of these: Calm. It rests. Angry. It bites.');
  });

  it('files legendary actions, reactions and bonus actions where they belong', () => {
    const [{ monster }] = read({
      ...open5e,
      legendary_desc: 'The stalker can take 3 legendary actions.',
      legendary_actions: [{ name: 'Claw', desc: ATTACK }],
      reactions: [{ name: 'Parry', desc: 'It adds 2 to its AC.' }],
      bonus_actions: [{ name: 'Slip Away', desc: 'It hides.' }],
    });
    const kind = (name: string) => monster.features.find(f => f.name === name)?.activation?.actionType;
    expect([monster.legendaryActions, kind('Claw'), kind('Parry'), kind('Slip Away')]).toEqual([3, 'free', 'reaction', 'bonus_action']);
  });

  it.each([
    ['{"a": 1}'],
    ['[]'],
    ['{"name": "x", "ac"'],
    ['null'],
    ['{"name":"Odd","ac":null,"hp":"many","speed":7,"action":["x",{"name":3}],"skill":4}'],
  ])('does not fall over %s', text => {
    expect(() => importMonsters(text, [])).not.toThrow();
  });
});
