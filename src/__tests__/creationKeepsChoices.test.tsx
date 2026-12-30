// What a person chose while making a character stays chosen (audit 2026-12-28, findings 3 to 6): a subrace the search hides, a skill
// asked for twice, a starting level changed after the class, and nothing left of a feat that was taken off.
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, dismissTo: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({ addListener: () => () => undefined }),
}));
jest.mock('../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([]),
  saveCustomRuleProfile: jest.fn(),
  deleteCustomRuleProfile: jest.fn(),
}));

import React from 'react';
import { Alert, TextInput } from 'react-native';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RaceDetail from '../../app/creation/race-detail';
import Skills from '../../app/creation/skills';
import NameScreen from '../../app/creation/name';
import Feats from '../../app/creation/feats';
import ClassDetail from '../../app/creation/class-detail';
import { useCharacterStore } from '../store/characterStore';
import { useHomebrewStore } from '../store/homebrewStore';
import * as draftRepo from '../db/draftRepo';
import { makeEmptyEntity } from '../engine/defaults';
import { queueChoice } from '../engine/levelingGrants';
import { applyFeatToEntity } from '../engine/levelingAsiFeats';
import { applySubclassToEntity } from '../engine/leveling';
import { getSubclassEntryMerged } from '../content/subclasses/subclassBrowse';
import { FEATS_BY_ID } from '../content/feats';
import type { ChoiceDefinition, Entity, Feature } from '../engine/types';

let r: TestRenderer.ReactTestRenderer;
const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = async (el: React.ReactElement) => {
  act(() => r?.unmount());
  await act(async () => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>);
  });
};
const texts = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : texts(c))).join('');
const buttons = (re: RegExp) => {
  const all = r.root.findAll(n => typeof n.props.onPress === 'function' && re.test(texts(n)));
  return all.filter(n => !n.findAll(c => c !== n && typeof c.props.onPress === 'function' && re.test(texts(c))).length);
};
const press = (re: RegExp, i = 0) => {
  const b = buttons(re)[i];
  if (!b) throw new Error(`no button ${re}`);
  if (!b.props.disabled)
    act(() => {
      b.props.onPress();
    });
};
const draft = () => useCharacterStore.getState().draft!;
const rules = () => useCharacterStore.getState().rules;
beforeEach(() => {
  jest.spyOn(draftRepo, 'saveDraftState').mockResolvedValue(undefined);
  mockPush.mockClear();
  mockParams = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});
afterAll(() => act(() => r?.unmount()));

it('a chosen subrace stays chosen when the search no longer shows it', async () => {
  // the search is there from seven subraces on: a dwarf with seven of an invented name (the SRD gives each race one)
  const dwarf = useHomebrewStore
    .getState()
    .getMergedContentDB()
    .races.find(x => x.id === 'dwarf')!;
  const race = {
    ...dwarf,
    id: 'many_dwarf',
    name: 'Many Dwarf',
    subraces: [1, 2, 3, 4, 5, 6, 7].map(n => ({ ...dwarf.subraces![0], id: `clan_${n}`, name: `Clan ${n}`, parentRaceId: 'many_dwarf' })),
  };
  useHomebrewStore.setState({ races: [race] });
  useCharacterStore.setState({ draft: makeEmptyEntity('d') });
  mockParams = { id: race.id };
  await show(<RaceDetail />);
  press(/Clan 1/);
  act(() => {
    r.root.findAllByType(TextInput)[0].props.onChangeText('zzzz');
  });
  press(/Select Race/);
  expect(draft().identity).toMatchObject({ raceId: 'many_dwarf', subRaceId: 'clan_1' });
  useHomebrewStore.setState({ races: [] });
});

it('a skill picked in one choice cannot be picked again in another', async () => {
  const def = (id: string) =>
    ({
      id,
      prompt: 'Choose one skill',
      kind: 'skill',
      count: 1,
      pool: 'all',
      grants: [],
      required: true,
      resolved: false,
    }) as unknown as ChoiceDefinition;
  useCharacterStore.setState({ draft: queueChoice(queueChoice(makeEmptyEntity('d'), def('one'), 0), def('two'), 0) });
  await show(<Skills />);
  press(/^\W*Arcana/, 0);
  expect(texts(buttons(/^\W*Arcana/)[1])).toMatch(/Picked in the other choice/);
  press(/^\W*Arcana/, 1); // off: nothing happens
  press(/^\W*History/, 1);
  press(/Confirm|Continue/);
  expect(
    Object.entries(draft().skills.skills)
      .filter(([, s]) => s.trained)
      .map(([k]) => k)
      .sort(),
  ).toEqual(['arcana', 'history']);
  expect(draft().choices.every(c => c.resolved)).toBe(true);
});

describe('the starting level changed after the class was chosen', () => {
  async function fighterAt(level: number) {
    useCharacterStore.setState({ draft: null });
    await show(<NameScreen />);
    act(() => {
      r.root.findAllByType(TextInput)[0].props.onChangeText('Mira');
    });
    press(new RegExp(`^${level}$`));
    press(/^Continue$/);
    mockParams = { id: 'fighter' };
    await show(<ClassDetail />);
    press(/^Select Class$/);
    expect(draft().identity.level).toBe(level);
  }
  const setLevel = async (level: number) => {
    await show(<NameScreen />);
    press(new RegExp(`^${level}$`));
    press(/^Continue$/);
  };

  it('higher: the levels are added and every choice made stays', async () => {
    await fighterAt(3);
    const sub = draft().choices.find(c => c.definition.kind === 'subclass')!;
    const champion = getSubclassEntryMerged('fighter', 'champion', [])!;
    useCharacterStore.setState({ draft: applySubclassToEntity(draft(), sub.id, 'champion', champion.progression, rules()) });
    const before = draft()
      .choices.filter(c => c.resolved)
      .map(c => c.id);
    await setLevel(7);
    expect(draft().identity).toMatchObject({ level: 7, subclassId: 'champion' });
    expect(draft().resources.hitDice.total).toBe(7);
    expect(
      draft()
        .choices.filter(c => c.resolved)
        .map(c => c.id),
    ).toEqual(expect.arrayContaining(before));
    expect(draft().features.some(f => f.id === 'remarkable_athlete')).toBe(true); // the subclass's own level 7
  });

  it('lower: asked first, because the picks of the class are made again', async () => {
    await fighterAt(5);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await setLevel(2);
    expect(draft().identity.level).toBe(5);
    const go = (alert.mock.calls[0][2] ?? []).find(b => b.style !== 'cancel')!;
    act(() => {
      go.onPress?.();
    });
    expect(draft().identity).toMatchObject({ level: 2, classId: 'fighter', name: 'Mira' });
    expect(draft().resources.hitDice.total).toBe(2);
    expect(mockPush).toHaveBeenLastCalledWith('/creation/hub');
  });
});

describe('a feat taken off', () => {
  const taken = (id: string, choiceId: string, base: Entity) => {
    const f = FEATS_BY_ID[id];
    const feature = { ...f.feature, id: `${id}_feature`, source: { kind: 'feat', refId: id } } as unknown as Feature;
    return applyFeatToEntity(base, choiceId, 1, feature, id, rules(), f.pendingChoices, f.resources);
  };

  it('leaves no choice, no uses and no proficiency behind', async () => {
    const withParts = Object.values(FEATS_BY_ID).filter(f => f.resources?.length || f.pendingChoices?.length);
    expect(withParts.length).toBeGreaterThan(1);
    for (const f of withParts) {
      useCharacterStore.setState({ draft: taken(f.id, 'creation_feat_0', makeEmptyEntity('d')) });
      await show(<Feats />);
      press(/^Remove$/);
      expect({
        feat: f.id,
        features: draft().features.length,
        choices: draft().choices.length,
        pools: draft().resources.custom.length,
        held: (draft().entitlements ?? []).length,
      }).toEqual({ feat: f.id, features: 0, choices: 0, pools: 0, held: 0 });
    }
  });

  it('that came from a choice of the species or the class opens that choice again', async () => {
    const base = queueChoice(
      makeEmptyEntity('d'),
      {
        id: 'human_feat',
        prompt: 'A feat',
        kind: 'feat',
        count: 1,
        pool: 'all',
        grants: [],
        required: true,
        resolved: false,
      } as unknown as ChoiceDefinition,
      0,
    );
    useCharacterStore.setState({ draft: taken('grappler', base.choices[0].id, base) });
    await show(<Feats />);
    press(/^Remove$/);
    expect(draft().choices).toMatchObject([{ resolved: false, selections: [] }]);
  });
});
