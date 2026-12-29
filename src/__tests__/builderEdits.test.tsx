// A record that came with a pack, opened in its builder: what the person changes changes, the rest stays as the pack has it.
const mockParams: { current: Record<string, string> } = { current: {} };
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams.current,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: () => undefined }));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => mockBack }));
// a builder's own question ("Save anyway?") is answered with yes
jest.mock('../utils/alert', () => ({
  Alert: {
    alert: (_title: string, _text?: string, buttons: { style?: string; onPress?: () => void }[] = []) =>
      buttons
        .filter(b => b.style !== 'cancel')
        .slice(-1)[0]
        ?.onPress?.(),
  },
}));
jest.mock('../db/contentCacheRepo', () => ({
  ...jest.requireActual('../db/contentCacheRepo'),
  saveHomebrewContent: jest.fn(() => Promise.resolve()),
}));

import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';
import srd51 from '../../assets/packs/grimoire.srd.5.1.json';
import srd521 from '../../assets/packs/grimoire.srd.5.2.1.json';
import BackgroundBuilderScreen from '../../app/homebrew/background-builder';
import ClassBuilderScreen from '../../app/homebrew/class-builder';
import ConditionBuilderScreen from '../../app/homebrew/condition-builder';
import FeatBuilderScreen from '../../app/homebrew/feat-builder';
import FeatureEditorScreen from '../../app/homebrew/feature-editor';
import ItemBuilderScreen from '../../app/homebrew/item-builder';
import MonsterBuilderScreen from '../../app/homebrew/monster-builder';
import RaceBuilderScreen from '../../app/homebrew/race-builder';
import SpellBuilderScreen from '../../app/homebrew/spell-builder';
import SpellListBuilderScreen from '../../app/homebrew/spell-list-builder';
import SubclassBuilderScreen from '../../app/homebrew/subclass-builder';
import SubraceBuilderScreen from '../../app/homebrew/subrace-builder';
import { compileBackgroundFields, compileMonsterFields, compileRaceFields } from '../content/homebrewCompile';
import { newDraftTrait } from '../content/traitCompiler';
import type { Item } from '../engine/types';
import { useHomebrewStore } from '../store/homebrewStore';

const source = { kind: 'item' as const, refId: 'reef_blade' };
const REEF_BLADE = {
  id: 'reef_blade',
  name: 'Reef Blade',
  weight: 3,
  cost: '900 gp',
  properties: ['magic item', 'magic weapon', 'rare', 'requires attunement', 'martial', 'melee', 'finesse', 'versatile (1d10)'],
  origin: { name: 'Tide Book', link: 'https://example.org/reef-blade' },
  features: [
    {
      id: 'reef_blade_desc',
      name: 'Reef Blade',
      description: 'It hums near water.',
      source,
      level: null,
      effects: [{ type: 'grant_resistance', target: 'resistance', operation: 'add', value: 'cold', condition: null }],
      actions: [],
      choices: [],
      passive: true,
    },
    {
      id: 'reef_blade_attack',
      name: 'Reef Blade',
      description: 'A sword of coral.',
      source,
      level: null,
      effects: [],
      actions: [],
      choices: [],
      passive: false,
      activation: { actionType: 'action', resourceCost: null, range: '20/60 feet', target: 'single', requiresSave: null },
      abilityEffects: [{ type: 'damage', dice: '1d8', damageType: 'slashing' }],
    },
  ],
} as unknown as Item;

type Json = Record<string, any>;
let r!: TestRenderer.ReactTestRenderer;
const open = (Screen: React.ComponentType, id: string) =>
  act(async () => {
    mockParams.current = { editId: id };
    r = TestRenderer.create(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 740 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}
      >
        <Screen />
      </SafeAreaProvider>,
    );
  });
const type = (now: string, value: string) =>
  act(async () => {
    r.root.findAll(n => n.props.value === now && typeof n.props.onChangeText === 'function')[0].props.onChangeText(value);
  });
const says = (n: TestRenderer.ReactTestInstance) =>
  n
    .findAll(t => (t.type as unknown) === 'Text')
    .map(t =>
      [t.props.children]
        .flat(9)
        .filter(c => typeof c === 'string')
        .join(''),
    )
    .join(' ');
const press = (label: RegExp) =>
  act(async () => {
    await r.root
      .findAll(n => typeof n.props.onPress === 'function' && label.test(says(n)))
      .slice(-1)[0]
      .props.onPress();
  });
const saved = (list: string) => (useHomebrewStore.getState() as Json)[list][0] as Json;
afterEach(() => act(() => r.unmount()));

/** What a record says: no draft of the builder's, nothing for what is empty or off, lists of choices in any order. */
const content = (x: unknown): unknown => {
  if (Array.isArray(x)) return x.map(content);
  if (!x || typeof x !== 'object') return x;
  const kept = Object.entries(x)
    .filter(([k]) => k !== 'homebrewDraft')
    .map(([k, v]) => [k, content(v)] as const)
    .filter(([, v]) => v != null && v !== false && !(typeof v === 'object' && Object.keys(v).length === 0));
  const out: Json = Object.fromEntries(kept.sort(([a], [b]) => a.localeCompare(b)));
  if (Array.isArray(out.pendingChoices)) out.pendingChoices.sort((a: Json, b: Json) => a.id.localeCompare(b.id));
  return out;
};
const byLevel = (rec: Json) => {
  const rows: Record<string, string[]> = {};
  for (const e of rec.entries) for (const given of [...e.grants, ...e.choices]) (rows[e.level] ??= []).push(JSON.stringify(content(given)));
  return { ...rec, entries: Object.fromEntries(Object.entries(rows).map(([level, given]) => [level, given.sort()])) };
};
// [the store's list, its page, how the builder writes the same thing differently]
const BUILDERS: [string, React.ComponentType, ((rec: Json) => Json)?][] = [
  ['races', RaceBuilderScreen],
  [
    'classes',
    ClassBuilderScreen,
    rec => ({ ...rec, spellcastingStyle: rec.spellcastingStyle ?? 'full', spellPreparationPolicy: rec.spellPreparationPolicy ?? 'known' }),
  ],
  ['subclasses', SubclassBuilderScreen, byLevel], // a level is one row
  ['backgrounds', BackgroundBuilderScreen],
  ['feats', FeatBuilderScreen, rec => ({ ...rec, origin: null, feature: { ...rec.feature, description: rec.description } })], // the source book is its origin, its text is one
  ['spells', SpellBuilderScreen],
  ['items', ItemBuilderScreen, rec => ({ ...rec, features: rec.features.map((f: Json) => ({ ...f, name: f.name.replace(/ X+$/, '') })) })], // named after the item
  ['monsters', MonsterBuilderScreen, rec => ({ ...rec, languages: rec.languages?.join(', ') })], // a list with commas
  ['conditions', ConditionBuilderScreen],
  ['subraces', SubraceBuilderScreen],
  ['spellLists', SpellListBuilderScreen],
  ['features', FeatureEditorScreen],
];
// what the free rules have no list of: subraces come with their species, the other two are made up
const PACKS = [srd51, srd521].map(pack => pack.homebrew as Json);
const OTHERS: Record<string, Json[]> = {
  subraces: PACKS.flatMap(p => p.races).flatMap((race: Json) => race.subraces ?? []),
  spellLists: [
    {
      id: 'tide_list',
      name: 'Tide List',
      classId: 'wizard',
      spellIds: ['light', 'shield'],
      rulesetId: 'dnd5e-2014',
      origin: REEF_BLADE.origin,
    },
  ],
  features: [{ ...REEF_BLADE.features[1], id: 'tide_strike', name: 'Tide Strike', level: 3, origin: REEF_BLADE.origin }],
};

it.each(BUILDERS)(
  '%s: a record renamed twice keeps everything else',
  async (list, Screen, written = rec => rec) => {
    const all: Json[] = OTHERS[list] ?? PACKS.flatMap(pack => pack[list]);
    const some = all.filter((_, i) => i % Math.ceil(all.length / 10) === 0);
    for (const rec of [...some, ...all.filter(x => x.subraces?.length > 0)]) {
      useHomebrewStore.setState({ [list]: [rec] } as never);
      for (const [from, to] of [
        [rec.name, `${rec.name} X`],
        [`${rec.name} X`, `${rec.name} XX`],
      ]) {
        await open(Screen, rec.id);
        await type(from, to);
        await press(/^Save /);
        expect(content(written(saved(list)))).toEqual(content(written({ ...rec, name: to })));
        act(() => r.unmount());
      }
    }
  },
  60000,
);

it('an item: a new text and rarity stay one text, and the attack stays one attack', async () => {
  useHomebrewStore.setState({ items: [REEF_BLADE] } as never);
  await open(ItemBuilderScreen, 'reef_blade');
  await type('It hums near water.', 'It sings near water.');
  await press(/^very rare$/);
  await press(/^Save Item$/);
  const [text, attack] = REEF_BLADE.features;
  expect(saved('items').features).toEqual([{ ...text, description: 'It sings near water.' }, attack]);
  expect(saved('items').properties).toEqual([...REEF_BLADE.properties.filter(p => p !== 'rare'), 'very rare']);
});

it('a subrace from a pack: an ability increase given to it joins what it has at the first save', async () => {
  const rec = OTHERS.subraces.find(sr => sr.id === 'high_elf')!;
  useHomebrewStore.setState({ subraces: [rec] } as never);
  await open(SubraceBuilderScreen, rec.id);
  expect(says(r.root)).toContain('Kept as they are: Ability Score Increase, Cantrip, Elf Weapon Training, Extra Language.');
  await act(async () =>
    r.root.findAll(n => n.props.placeholder === '0' && typeof n.props.onChangeText === 'function')[0].props.onChangeText('2'),
  );
  await press(/^Save Subrace$/);
  const [given, ...rest] = saved('subraces').features;
  expect(given.effects).toEqual([{ type: 'stat_modifier', target: 'str', operation: 'add', value: 2, condition: null }]);
  expect(rest).toEqual(rec.features);
});

it('a species and a background from a pack: the form names what it keeps', async () => {
  const [elf, acolyte] = [srd51.homebrew.races.find(x => x.id === 'elf')!, srd51.homebrew.backgrounds[0]];
  useHomebrewStore.setState({ races: [elf], backgrounds: [acolyte] } as never);
  await open(RaceBuilderScreen, 'elf');
  expect(says(r.root)).toContain('Kept as they are: Ability Score Increase, Darkvision, Fey Ancestry, Keen Senses, Trance.');
  expect(says(r.root)).toContain('Kept as they are: High Elf.'); // where the subraces are
  act(() => r.unmount());
  await open(BackgroundBuilderScreen, acolyte.id);
  expect(says(r.root)).toContain(`Kept as they are: ${acolyte.features.map(f => f.name).join(', ')}.`);
});

it('what is taken out of the form is gone from the record', async () => {
  const none = { str: '', dex: '', con: '', int: '', wis: '', cha: '' };
  const race = compileRaceFields(
    {
      name: 'Tidefolk',
      age: '',
      size: 'Small',
      speed: '35',
      languages: '',
      description: '',
      abiBonuses: { ...none, str: '2' },
      senses: [],
      movement: {},
      traits: [],
      subraces: [],
    },
    'tidefolk',
  );
  useHomebrewStore.setState({ races: [race] } as never);
  await open(RaceBuilderScreen, 'tidefolk');
  await type('2', '');
  await type('35', '30');
  await press(/^Save /);
  expect(saved('races').features).toEqual([]);
  act(() => r.unmount());

  const background = compileBackgroundFields(
    { name: 'Diver', skills: ['athletics', 'nature'], toolProfs: [], languages: 'Aquan', equipmentNote: 'A net.', features: [] },
    'diver',
  );
  useHomebrewStore.setState({ backgrounds: [background] } as never);
  await open(BackgroundBuilderScreen, 'diver');
  await type('Aquan', '');
  await type('A net.', '');
  await press(/^Save /);
  expect(saved('backgrounds').features).toEqual([background.features[0]]);
});

it('a monster whose attack was changed rolls what its new text says, and every other trait and pool stays', async () => {
  const dragon: Json = srd51.homebrew.monsters.find(m => m.id === 'adult_black_dragon')!;
  const bite: Json = dragon.features.find((f: Json) => f.name === 'Bite');
  useHomebrewStore.setState({ monsters: [dragon] } as never);
  await open(MonsterBuilderScreen, dragon.id);
  await press(/^Bite/);
  await type(bite.description, bite.description.replace('17 (2d10 + 6)', '28 (4d10 + 6)'));
  await press(/^Save /);
  const now = saved('monsters');
  expect(now.features.find((f: Json) => f.id === bite.id).abilityEffects).toEqual([
    { ...bite.abilityEffects[0], dice: '4d10+6' },
    bite.abilityEffects[1],
  ]);
  expect(now.features.filter((f: Json) => f.id !== bite.id)).toEqual(dragon.features.filter((f: Json) => f.id !== bite.id));
  expect(now.resources).toEqual(dragon.resources);
});

it('a trait taken off a monster takes its uses with it', async () => {
  const dragon: Json = srd51.homebrew.monsters.find(m => m.id === 'adult_black_dragon')!;
  const resistance: Json = dragon.features.find((f: Json) => f.name.startsWith('Legendary Resistance'));
  useHomebrewStore.setState({ monsters: [dragon] } as never);
  await open(MonsterBuilderScreen, dragon.id);
  const list = r.root.find(n => Array.isArray(n.props.traits) && typeof n.props.onChange === 'function');
  await act(async () => list.props.onChange(list.props.traits.filter((t: Json) => t.name !== resistance.name)));
  await press(/^Save /);
  expect(saved('monsters').features).toEqual(dragon.features.filter((f: Json) => f.id !== resistance.id));
  expect(saved('monsters').resources).toEqual(dragon.resources.filter((p: Json) => p.resourceId !== resistance.id));
  expect(dragon.resources.length).toBe(2);
});

it('a limited-use trait given to a monster adds its uses to those the monster has', () => {
  const draft: Json = {
    stats: {},
    hpDice: '1d8',
    hpAverage: '4',
    acValue: '10',
    acSource: '',
    speed: '30',
    senses: '',
    languages: '',
    legendaryActions: '3',
  };
  const roar = { ...newDraftTrait('Roar'), limitedUse: true };
  const had = [{ resourceId: 'legendary_actions', name: 'Legendary Actions', maximum: 3, recharge: 'start_of_turn' }] as never;
  const made = compileMonsterFields(
    { ...draft, name: 'Beast', type: 'beast', alignment: '', savingThrows: [], traits: [roar] } as never,
    'beast',
    { resources: had },
  );
  expect(made.resources!.map(r => r.name)).toEqual(['Legendary Actions', 'Roar (Uses)']);
});
