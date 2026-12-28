// The filters of the species, class and background pages: the same ones for homebrew as for the books' records, and the abilities and
// gifts of a species counted with its subraces (backlog of 2026-12-28).
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => {},
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RaceScreen from '../../app/creation/race';
import ClassScreen from '../../app/creation/class';
import BackgroundScreen from '../../app/creation/background';
import { CreationList } from '../components/creation/CreationList';
import { globalContentDB } from '../content/classes/library';
import { entryDetail, raceToBrowsable, subraceToBrowsable } from '../content/compendiumBrowse';
import { useBrowseStateStore } from '../store/browseStateStore';
import { useHomebrewStore } from '../store/homebrewStore';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const feature = (name: string, effects: object[]) => ({ id: name, name, description: '', effects });
const raises = (target: string) => ({ type: 'stat_modifier', target, operation: 'add', value: 1 });

const races = [
  {
    id: 'own_fixed',
    name: 'Fixed Folk',
    size: 'Large',
    features: [
      feature('Ability Score Increase', [raises('cha')]),
      feature('Wings', [{ type: 'grant_movement', movementType: 'fly', value: 30 }]),
      feature('Night Eyes', [{ type: 'grant_sense', senseType: 'darkvision', senseRange: 60 }]),
      feature('Ash Skin', [{ type: 'grant_resistance', target: 'fire' }]),
    ],
  },
  { id: 'own_parent', name: 'Parent Folk', size: 'Medium', features: [] },
  { id: 'own_chooser', name: 'Chooser Folk', size: 'Small', features: [], flexibleAsi: { prompt: '', mode: { kind: 'two_and_one' } } },
];
const subraces = [
  {
    id: 'own_child',
    name: 'Child Folk',
    parentId: 'own_parent',
    features: [feature('Gift', [raises('cha')]), feature('Spark', [{ type: 'grant_spell', cantripIds: ['light'] }])],
  },
];
const classes = [
  { id: 'own_guard', name: 'Own Guard', hitDie: 12, savingThrows: ['str'], armorProfs: ['heavy'], weaponProfs: ['martial'], features: [] },
];
const backgrounds = [
  {
    id: 'own_smith',
    name: 'Own Smith',
    features: [],
    toolProficiencies: ["Smith's Tools"],
    flexibleAsi: { prompt: '', mode: { kind: 'two_one_or_three_one', restrictTo: ['str', 'con', 'int'] } },
  },
];

let r: TestRenderer.ReactTestRenderer | undefined;
/** The names a page lists with these filters on, the books' first. */
function listed(Screen: React.ComponentType, key: string, filters: Record<string, unknown>): string[] {
  useBrowseStateStore.getState().setBrowseState(key, { search: '', sort: 'name_asc', filters });
  act(() => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <Screen />
      </SafeAreaProvider>,
    );
  });
  const lists = r!.root.findAllByType(CreationList as never); // a page with nothing left shows no list
  const names = lists.flatMap(l => [...l.props.official, ...l.props.homebrew].map((x: { name: string }) => x.name));
  act(() => r!.unmount());
  return names;
}

beforeEach(() => useHomebrewStore.setState({ races, subraces, classes, backgrounds } as never));
afterEach(() => useHomebrewStore.setState({ races: [], subraces: [], classes: [], backgrounds: [] }));

describe('species', () => {
  const species = (filters: Record<string, unknown>) => listed(RaceScreen, 'race_picker', filters);

  it('are found by an ability they raise themselves, by a subrace, or by choice', () => {
    expect(species({ abilityFilter: ['cha'] })).toEqual(
      expect.arrayContaining(['Fixed Folk', 'Parent Folk', 'Chooser Folk', 'Tiefling', 'Half-Elf']),
    );
    const strong = species({ abilityFilter: ['str'] });
    expect(strong).toContain('Chooser Folk');
    expect(strong).not.toContain('Fixed Folk');
  });

  it('are found by what they give, with the subraces and the picks counted', () => {
    expect(species({ givesFilter: ['resistances'] })).toEqual(expect.arrayContaining(['Fixed Folk', 'Dragonborn']));
    expect(species({ givesFilter: ['resistances'] })).not.toContain('Chooser Folk');
    expect(species({ givesFilter: ['spells'] })).toEqual(expect.arrayContaining(['Parent Folk', 'Tiefling']));
    expect(species({ givesFilter: ['proficiencies'] })).toContain('Dwarf');
  });

  it.each([
    ['size', { sizeFilter: 'Large' }, 'Fixed Folk'],
    ['movement', { movementFilter: ['fly'] }, 'Fixed Folk'],
    ['darkvision', { darkvisionOnly: true }, 'Fixed Folk'],
    ['subraces', { hasSubracesOnly: true }, 'Parent Folk'],
  ])('of the person’s own answer to the %s filter as the books do', (_, filters, kept) => {
    const own = species(filters).filter(n => races.some(o => o.name === n));
    expect(own).toEqual([kept]);
  });
});

it('classes of the person’s own answer to every filter', () => {
  const found = (filters: Record<string, unknown>) => listed(ClassScreen, 'class_picker', filters);
  expect(found({ armorFilter: ['heavy'] })).toEqual(expect.arrayContaining(['Own Guard', 'Fighter']));
  for (const filters of [
    { armorFilter: ['light'] },
    { weaponFilter: ['simple'] },
    { saveFilter: ['wis'] },
    { hitDieFilter: 6 },
    { casterFilter: 'Full Caster' },
  ]) {
    expect(found(filters)).not.toContain('Own Guard');
  }
});

it('backgrounds are found by the abilities they can raise', () => {
  const found = (ability: string) => listed(BackgroundScreen, 'background_picker', { abilityFilter: [ability] });
  expect(found('int')).toContain('Own Smith');
  expect(found('wis')).not.toContain('Own Smith');
});

it('no short list of a species or subrace says only that abilities increase', () => {
  for (const race of [...globalContentDB.races, ...(races as never[] as typeof globalContentDB.races)]) {
    const rows = [
      entryDetail(raceToBrowsable(race, false)),
      ...(race.subraces ?? []).map(s => entryDetail(subraceToBrowsable({ ...s, parentRaceId: race.id, parentRaceName: race.name }, false))),
    ];
    for (const row of rows) expect(row.features).not.toContain('Ability Score Increase');
  }
  expect(entryDetail(raceToBrowsable(races[0] as never, true)).features).toEqual(['+1 CHA', 'Wings', 'Night Eyes', 'Ash Skin']);
});
