// A character carries its own copy of what its class and species gave it, so correcting the rules does not reach the ones made before.
// This is what they get when they are opened: a count's formula, the choices of a second class, the later spells of a species, the spells of a
// subclass, and today's version of a trait whose old one spoke about the app or did not do what its text says.
import { correctOlderCharacter, type CurrentRules } from '../olderCharacter';
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { removeFeature } from '../levelingAsiFeats';
import { forgetSpell } from '../levelingSpells';
import { recomputeDerived } from '../pipeline';
import type { CharClass, ChoiceDefinition, Entity, Feature, LevelEntry, Race } from '../types';

const trait = (id: string, level: number | null): Feature => ({
  id,
  name: id,
  description: '',
  source: { kind: 'race', refId: 'lantern_folk' },
  level,
  effects: [],
  actions: [],
  choices: [],
  passive: true,
});
const minstrel = {
  id: 'minstrel',
  name: 'Minstrel',
  hitDie: 8,
  features: [],
  multiclassProficiencies: {
    armor: ['light', 'medium'],
    choices: [
      {
        id: 'minstrel_second',
        prompt: 'Choose a skill.',
        kind: 'skill',
        count: 1,
        pool: 'all',
        grants: [],
        required: true,
        resolved: false,
      },
    ],
  },
} as unknown as CharClass;
const folk = {
  id: 'lantern_folk',
  name: 'Lantern Folk',
  features: [trait('glow', null), { ...trait('flare', 3), activation: { resourceCost: { resourceId: 'flare_pool', amount: 1 } } }],
  resources: [{ resourceId: 'flare_pool', name: 'Flare', maximum: 1, recharge: 'long_rest' }],
} as unknown as Race;
const rules: CurrentRules = {
  classes: [minstrel],
  race: folk,
  traits: new Map(),
  subclasses: [],
  choices: new Map(),
  counts: [{ resourceId: 'song_pool', name: 'Songs', maximum: 1, recharge: 'long_rest', perAbilityModifier: 'cha' }, ...folk.resources!],
};

const older = (): Entity => {
  const e = makeEmptyEntity('old');
  return {
    ...e,
    stats: { ...e.stats, cha: 18 },
    identity: {
      ...e.identity,
      raceId: 'lantern_folk',
      classId: 'guard',
      level: 4,
      classes: [
        { classId: 'guard' as never, subclassId: null, level: 3 },
        { classId: 'minstrel' as never, subclassId: null, level: 1 },
      ],
    },
    features: [{ ...trait('glow', null), isActive: true }],
    resources: {
      ...e.resources,
      custom: [{ id: 'song_pool', name: 'Songs (scales with Charisma modifier)', current: 2, maximum: 3, recharge: 'long_rest' }],
    },
  };
};

describe("an older character is brought up to today's rules", () => {
  it('its count gets the formula, and what was spent stays spent', () => {
    const song = recomputeDerived(correctOlderCharacter(older(), rules), DEFAULT_RULES).resources.custom.find(r => r.id === 'song_pool');
    expect(song).toMatchObject({ name: 'Songs', maximum: 4, current: 3 });
  });

  it('a second class asks what it never asked, and gives the armor it left out', () => {
    const e = correctOlderCharacter(older(), rules);
    expect(e.choices.filter(c => !c.resolved).map(c => [c.definition.id, c.definition.forClassId])).toEqual([
      ['minstrel_second', 'minstrel'],
    ]);
    expect(e.proficiencies.armor).toEqual(expect.arrayContaining(['light', 'medium']));
  });

  it('a first class is not asked', () => {
    const e = older();
    const first = { ...e, identity: { ...e.identity, classes: [{ classId: 'minstrel' as never, subclassId: null, level: 4 }] } };
    expect(correctOlderCharacter(first, rules).choices).toEqual([]);
  });

  it('its species gives the trait of a later level, with the uses it needs', () => {
    const e = correctOlderCharacter(older(), rules);
    expect(e.features.map(f => f.id)).toEqual(['glow', 'flare']);
    expect(e.resources.custom.find(r => r.id === 'flare_pool')).toMatchObject({ maximum: 1, sourceKind: 'race', sourceId: 'lantern_folk' });
  });

  it('a trait of the species that the player took off stays off', () => {
    const e = removeFeature(correctOlderCharacter(older(), rules), 'flare');
    expect(correctOlderCharacter(e, rules).features.map(f => f.id)).toEqual(['glow']);
  });

  it('is done once: a second time changes nothing', () => {
    const once = correctOlderCharacter(older(), rules);
    expect(correctOlderCharacter(once, rules)).toEqual(once);
  });

  it('a character that is right already stays the same object', () => {
    const e = makeEmptyEntity('new');
    expect(
      correctOlderCharacter(e, { classes: [minstrel], race: null, counts: [], traits: new Map(), subclasses: [], choices: new Map() }),
    ).toBe(e);
  });
});

describe('a species with lineages', () => {
  const own = (id: string, spellId: string, level = 3): Feature => ({
    ...trait(id, level),
    source: { kind: 'race', refId: 'reed_folk' },
    effects: [
      {
        type: 'grant_spell',
        target: '',
        operation: 'add',
        value: null,
        condition: null,
        spellIds: [spellId],
        spellcastingAbility: 'wis',
        minLevel: level,
      },
    ],
  });
  const lineage = (id: string, spellId: string) => ({
    id,
    name: id,
    blurb: '',
    feature: { ...trait(`reed_${id}`, null), source: { kind: 'race' as const, refId: 'reed_folk' } },
    features: [own(`reed_${id}_${spellId}`, spellId)],
  });
  const reed = {
    id: 'reed_folk',
    name: 'Reed Folk',
    features: [],
    ancestryChoice: { prompt: 'Which?', options: [lineage('marsh', 'fog_cloud'), lineage('river', 'jump')] },
  } as unknown as Race;
  const now: CurrentRules = { ...rules, race: reed };
  // every lineage's spell was given to everyone
  const before = (chosen: string | null): Entity => {
    const e = older();
    const all = reed.ancestryChoice!.options.flatMap(o => o.features!);
    return {
      ...e,
      identity: { ...e.identity, raceId: 'reed_folk', classes: [] },
      features: [...(chosen ? [reed.ancestryChoice!.options.find(o => o.id === chosen)!.feature!] : []), ...all].map(f => ({
        ...f,
        isActive: true,
      })),
      entitlements: ['fog_cloud', 'jump'].map(key => ({
        kind: 'spell_access',
        key,
        sourceKind: 'race',
        sourceId: 'reed_folk',
        minLevel: 3,
      })),
    };
  };
  const spells = (e: Entity) => (e.entitlements ?? []).filter(x => x.kind === 'spell_access').map(x => x.key);

  it('keeps the spells of the one that was chosen', () => {
    const e = correctOlderCharacter(before('river'), now);
    expect([e.features.map(f => f.id), spells(e)]).toEqual([['reed_river', 'reed_river_jump'], ['jump']]);
    expect(correctOlderCharacter(e, now)).toEqual(e);
  });

  it('takes nothing when it is not known which one was chosen', () => {
    expect(spells(correctOlderCharacter(before(null), now))).toEqual(['fog_cloud', 'jump']);
  });

  it('gives the later spell the chosen one did not have', () => {
    const e = before('river');
    const none = { ...e, features: e.features.filter(f => f.id === 'reed_river'), entitlements: [] };
    expect(spells(correctOlderCharacter(none, now))).toEqual(['jump']);
  });
});

describe("today's version of a trait", () => {
  const held = (more: Partial<Feature>): Entity => {
    const e = older();
    return {
      ...e,
      identity: { ...e.identity, raceId: null as never, classes: [] },
      resources: { ...e.resources, custom: [] },
      features: [{ ...trait('nimble', 2), source: { kind: 'class', refId: 'guard' }, isActive: true, ...more }] as Entity['features'],
    };
  };
  const faster = [{ type: 'stat_modifier', target: 'initiative', operation: 'add', value: 2, condition: null }] as Feature['effects'];
  const today: Feature = {
    ...trait('nimble', 2),
    name: 'Nimble',
    source: { kind: 'class', refId: 'guard' },
    description: 'You are quick.',
    effects: faster,
  };
  const with_ = (t: Feature, counts: CurrentRules['counts'] = []): CurrentRules => ({
    ...rules,
    race: null,
    counts,
    traits: new Map([[`guard:${t.id}`, t]]),
  });
  const first = (e: Entity) => e.features[0];

  it('replaces a text that spoke about the app, and does what it says', () => {
    const e = correctOlderCharacter(
      held({ description: 'You are quick. No engine hook exists for this, apply it manually.' }),
      with_(today),
    );
    expect(first(e)).toMatchObject({ name: 'Nimble', description: 'You are quick.', effects: faster, level: 2, isActive: true });
  });

  it("gives the effects an old one lacks, and leaves the player's own words", () => {
    expect(first(correctOlderCharacter(held({ description: 'Quick as a fox.' }), with_(today)))).toMatchObject({
      description: 'Quick as a fox.',
      effects: faster,
    });
  });

  it('brings the uses it now costs', () => {
    const costs = {
      ...today,
      effects: [],
      activation: {
        actionType: 'action',
        resourceCost: { resourceId: 'nimble_pool', quantity: 1 },
        range: 'self',
        target: 'self',
        requiresSave: null,
      },
    } as Feature;
    const e = correctOlderCharacter(
      held({ activation: { ...costs.activation!, resourceCost: null } }),
      with_(costs, [{ resourceId: 'nimble_pool', name: 'Nimble', maximum: 2, recharge: 'long_rest' }]),
    );
    expect(first(e).activation?.resourceCost).toEqual({ resourceId: 'nimble_pool', quantity: 1 });
    expect(e.resources.custom).toMatchObject([{ id: 'nimble_pool', maximum: 2, sourceKind: 'class', sourceId: 'guard' }]);
  });

  it('grows with the level as the rule says', () => {
    const hit = (more: object) => [{ type: 'damage', dice: '1d8', damageType: 'fire', ...more }] as Feature['abilityEffects'];
    const grows = { ...today, effects: [], abilityEffects: hit({ diceByLevel: [{ level: 14, dice: '2d8' }] }) };
    expect(first(correctOlderCharacter(held({ abilityEffects: hit({}) }), with_(grows))).abilityEffects).toEqual(grows.abilityEffects);
  });

  it('brings the spell it teaches', () => {
    const teaches = {
      ...today,
      effects: [
        { type: 'grant_spell', target: '', operation: 'add', value: null, condition: null, spellIds: ['jump'], spellcastingAbility: 'wis' },
      ],
    } as Feature;
    expect(correctOlderCharacter(held({}), with_(teaches)).entitlements).toMatchObject([
      { kind: 'spell_access', key: 'jump', sourceKind: 'class', sourceId: 'guard' },
    ]);
  });

  it('leaves alone a trait that is as it should be, and one of the same name from elsewhere', () => {
    const right = held({ effects: faster }),
      other = held({ source: { kind: 'class', refId: 'scout' } });
    expect(correctOlderCharacter(right, with_(today))).toBe(right);
    expect(correctOlderCharacter(other, with_(today))).toBe(other);
  });
});

describe('the spells of a subclass', () => {
  const choice = (id: string, more: Partial<ChoiceDefinition>): ChoiceDefinition => ({
    id,
    prompt: id,
    kind: 'skill',
    count: 1,
    pool: 'all',
    grants: [],
    required: true,
    resolved: false,
    ...more,
  });
  const lands = [
    {
      id: 'coast',
      label: 'Coast',
      value: {
        ...trait('coast', 3),
        effects: [{ type: 'grant_spell', target: '', operation: 'add', value: null, condition: null, spellIds: ['misty_step'] }],
      },
    },
  ];
  const list = {
    ...trait('grove_list', 1),
    source: { kind: 'subclass', refId: 'grove' },
    effects: [{ type: 'stat_modifier', target: 'spell_list:guard', operation: 'add', value: ['jump'], condition: null }],
  } as Feature;
  const entries = [
    {
      level: 1,
      hpDie: 8,
      choices: [],
      grants: [
        { kind: 'known_spells', value: { spellIds: ['bless', 'jump'], cantripIds: ['light'] } },
        { kind: 'feature', value: list },
        { kind: 'feature', value: trait('grove_walk', 1) },
      ],
    },
    {
      level: 3,
      hpDie: 8,
      choices: [
        choice('grove_land', { kind: 'feature_pool', pool: lands }),
        choice('grove_skill', {}),
        choice('grove_cantrip', { kind: 'spell' }),
      ],
      grants: [],
    },
    { level: 5, hpDie: 8, choices: [], grants: [{ kind: 'known_spells', value: { spellIds: ['fly'] } }] },
  ] as LevelEntry[];
  const now: CurrentRules = {
    ...rules,
    race: null,
    counts: [],
    subclasses: [{ classId: 'guard', subclassId: 'grove', level: 3, entries }],
  };
  const caster = (): Entity => {
    const e = older();
    const slots = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(t => [t, { total: 0, used: 0 }]));
    return {
      ...e,
      identity: { ...e.identity, raceId: null as never, classes: [{ classId: 'guard' as never, subclassId: 'grove' as never, level: 3 }] },
      resources: { ...e.resources, custom: [] },
      features: [],
      spellcasting: { ability: 'wis', slots, cantrips: [], known: [], prepared: [], concentrating: null } as never,
    };
  };
  const spells = (e: Entity) => (e.entitlements ?? []).filter(x => /_access$/.test(x.kind)).map(x => `${x.key} ${x.sourceKind}`);

  it('are given up to the level of the class', () => {
    expect(spells(correctOlderCharacter(caster(), now))).toEqual(['light subclass', 'bless subclass', 'jump subclass']);
  });

  it('are not given twice when a level-up gave them in the name of the class', () => {
    const e = { ...caster(), entitlements: [{ kind: 'spell_access', key: 'bless', sourceKind: 'class', sourceId: 'guard' }] } as Entity;
    expect(spells(correctOlderCharacter(e, now))).toEqual(['bless class', 'light subclass', 'jump subclass']);
  });

  it('a trait that only brings spells is given, any other is not', () => {
    expect(correctOlderCharacter(caster(), now).features.map(f => f.id)).toEqual(['grove_list']);
  });

  it('a choice that brings spells is asked, once, any other is not', () => {
    const once = correctOlderCharacter(caster(), now);
    expect(once.choices.map(c => [c.definition.id, c.definition.forClassId])).toEqual([
      ['grove_land', 'guard'],
      ['grove_cantrip', 'guard'],
    ]);
    expect(correctOlderCharacter(once, now)).toEqual(once);
  });

  it('one the player took off stays off', () => {
    const given = recomputeDerived(correctOlderCharacter(caster(), now), DEFAULT_RULES);
    const without = removeFeature(forgetSpell(given, 'bless', DEFAULT_RULES), 'grove_list');
    const again = correctOlderCharacter(without, now);
    expect([spells(again), again.features]).toEqual([['light subclass', 'jump subclass'], []]);
  });

  it('a question still open is asked as today', () => {
    const e = correctOlderCharacter(caster(), now);
    const asked = {
      ...now,
      choices: new Map([['grove_cantrip', choice('grove_cantrip', { kind: 'spell', prompt: 'Any list.', spellFilter: { lists: 'any' } })]]),
    };
    expect(correctOlderCharacter(e, asked).choices.find(c => c.definition.id === 'grove_cantrip')!.definition).toMatchObject({
      prompt: 'Any list.',
      spellFilter: { lists: 'any' },
      forClassId: 'guard',
    });
  });
});
