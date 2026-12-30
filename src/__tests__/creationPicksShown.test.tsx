// The picks made while creating a character can be read again: the hub names them under each finished row, and a finished step opens on
// them, with their texts, and lets each be changed (note of 2026-12-28: only species, class, background and subclass were named).
const mockDismissTo = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: mockDismissTo, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({ addListener: () => () => undefined }),
}));

import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FeatureChoices from '../../app/creation/feature-choices';
import RepeatedChoice from '../../app/creation/repeated-choice';
import { useCharacterStore } from '../store/characterStore';
import * as draftRepo from '../db/draftRepo';
import { DEFAULT_RULES, makeEmptyEntity } from '../engine/defaults';
import { queueChoice } from '../engine/levelingGrants';
import { applyPoolChoiceToEntity } from '../engine/levelingPoolChoices';
import { applyLanguageChoiceToEntity, applyToolChoiceToEntity } from '../engine/levelingProficiencyChoices';
import type { ChoiceDefinition, Entity } from '../engine/types';

let r: TestRenderer.ReactTestRenderer;
const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = async (el: React.ReactElement) => {
  await act(async () => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>);
  });
};
const texts = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : texts(c))).join('');
const page = () => texts(r.root);
const press = (re: RegExp, i = 0) => {
  const all = r.root.findAll(n => typeof n.props.onPress === 'function' && re.test(texts(n)));
  const b = all.filter(n => !n.findAll(c => c !== n && typeof c.props.onPress === 'function' && re.test(texts(c))).length)[i];
  if (!b) throw new Error(`no button ${re}`);
  act(() => {
    b.props.onPress();
  });
};
const draft = () => useCharacterStore.getState().draft!;

const option = (id: string, label: string, requires?: string) => ({
  id,
  label,
  ...(requires ? { requires: [{ kind: 'has_option', optionId: requires, label: requires }] } : {}),
  value: {
    id: `feature_${id}`,
    name: label,
    description: `What ${label} does.`,
    source: { kind: 'class', refId: 'fighter' },
    level: 1,
    effects: [],
    actions: [],
    choices: [],
    passive: true,
  },
});
const ask = (id: string, kind: string, count: number, pool: unknown): ChoiceDefinition =>
  ({ id, prompt: `Choose for ${id}.`, kind, count, pool, grants: [], required: true, resolved: false }) as unknown as ChoiceDefinition;

function made(): Entity {
  let e = makeEmptyEntity('draft');
  e = {
    ...e,
    rulesetId: 'dnd5e-2014' as never,
    identity: { ...e.identity, classId: 'fighter', level: 2, classes: [{ classId: 'fighter', level: 2 }] } as never,
  };
  e = queueChoice(e, ask('style', 'feature_pool', 1, [option('dueling', 'Dueling'), option('defense', 'Defense')]), 1);
  e = queueChoice(e, ask('trade', 'tool', 1, 'all'), 1);
  e = queueChoice(e, ask('speech', 'language', 1, 'all'), 1);
  e = applyPoolChoiceToEntity(e, 'style_1', ['dueling'], DEFAULT_RULES);
  e = applyToolChoiceToEntity(e, 'trade_1', ['smiths_tools'], DEFAULT_RULES);
  return applyLanguageChoiceToEntity(e, 'speech_1', ['draconic'], DEFAULT_RULES);
}

beforeEach(() => {
  jest.spyOn(draftRepo, 'saveDraftState').mockResolvedValue(undefined);
  mockDismissTo.mockClear();
  mockParams = {};
  act(() => useCharacterStore.setState({ draft: made(), rules: DEFAULT_RULES }));
});

afterEach(() => act(() => r.unmount()));

it('leaving the picker of a pick being changed keeps the old one', async () => {
  await show(<FeatureChoices />);
  press(/^Change$/);
  press(/^✕$/);
  expect(draft().choices.find(c => c.id === 'style_1')).toMatchObject({ resolved: true, selections: ['dueling'] });
  expect(page()).toContain('What Dueling does.');
});

it.each([
  ['tool', "Smith's Tools", "Cook's Utensils", 'cooks_utensils', 'tools'],
  ['language', 'Draconic', 'Elvish', 'elvish', 'languages'],
] as const)('a finished %s step opens on its pick, which can be changed', async (kind, had, wanted, id, list) => {
  mockParams = { kind };
  await show(<RepeatedChoice />);
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(page()).toContain(had);
  press(new RegExp(`^${had}`));
  press(new RegExp(`^${wanted}`));
  press(/Grant Proficiency|Learn 1/);
  expect(draft().proficiencies[list]).toEqual([id]);
});
