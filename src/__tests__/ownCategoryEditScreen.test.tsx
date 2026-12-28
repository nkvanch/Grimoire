// Designing a category on the phone (the last thing decision 4 left to the desktop): made, refused in the desktop's words until it
// can be used, saved, and edited again with every member the form does not touch kept.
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
jest.mock('../db/contentCacheRepo', () => ({
  ...jest.requireActual('../db/contentCacheRepo'),
  saveHomebrewContentBatch: jest.fn(() => Promise.resolve()),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import OwnCategoryEditScreen from '../../app/homebrew/own-category-edit';
import { useHomebrewStore } from '../store/homebrewStore';
import type { GenericDefinition } from '../engine/genericDefinitions';

const texts = (r: TestRenderer.ReactTestRenderer) => {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    if (!n || typeof n !== 'object') return;
    ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  return out.join('|');
};
const press = (r: TestRenderer.ReactTestRenderer, pick: (props: Record<string, unknown>) => boolean) =>
  act(async () => {
    await r.root.findAll(n => typeof n.props.onPress === 'function' && pick(n.props))[0].props.onPress();
  });
const type = (r: TestRenderer.ReactTestRenderer, label: string, value: string) =>
  act(async () => {
    r.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0].props.onChangeText(value);
  });

let r!: TestRenderer.ReactTestRenderer;
afterEach(() => act(() => r.unmount()));
beforeEach(() => {
  mockBack.mockReset();
  mockParams.current = {};
  useHomebrewStore.setState({ generic: [] } as never);
});

it('makes a category: refused until it can be used, then saved with an id from its label', async () => {
  await act(async () => {
    r = TestRenderer.create(<OwnCategoryEditScreen />);
  });
  await type(r, 'Category label', 'Occupation');
  await press(r, p => p.testID === 'own-category-add-field');
  await type(r, 'Field 1 id', 'era');
  await press(r, p => p.accessibilityLabel === 'One of some options');
  await press(r, p => p.testID === 'own-category-save');
  expect(texts(r)).toContain('occupation cannot be used: an enum needs a non-empty options list (occupation.era).');
  expect(mockBack).not.toHaveBeenCalled();

  await type(r, 'Options', '1920s\nmodern\n');
  await press(r, p => p.testID === 'own-category-save');
  expect(mockBack).toHaveBeenCalled();
  expect(useHomebrewStore.getState().generic).toEqual([
    {
      type: 'schema',
      id: 'occupation',
      name: 'occupation',
      record: {
        version: 1,
        fields: [{ id: 'era', kind: 'enum', constraints: { options: ['1920s', 'modern'] } }],
        label: 'Occupation',
        id: 'occupation',
      },
    },
  ]);
});

it('edits a category, keeping every member the form does not touch, and refuses a change that breaks another', async () => {
  const pick: GenericDefinition = {
    type: 'schema',
    id: 'pick',
    name: 'pick',
    rulesetId: 'coc7e',
    record: {
      id: 'pick',
      rulesetId: 'coc7e',
      preserveUnknown: true,
      fields: [{ id: 'skill', kind: 'text', level: 'basic', note: 'kept' }],
    },
  };
  const occupation: GenericDefinition = {
    type: 'schema',
    id: 'occupation',
    name: 'occupation',
    record: { id: 'occupation', fields: [{ id: 'skills', kind: 'list', constraints: { itemSchema: 'pick' } }] },
  };
  useHomebrewStore.setState({ generic: [pick, occupation] } as never);
  mockParams.current = { id: 'pick' };
  await act(async () => {
    r = TestRenderer.create(<OwnCategoryEditScreen />);
  });
  await press(r, p => p.accessibilityLabel === 'Optional');
  await press(r, p => p.testID === 'own-category-save');
  expect(useHomebrewStore.getState().generic.find(d => d.id === 'pick')!.record).toEqual({
    id: 'pick',
    rulesetId: 'coc7e',
    preserveUnknown: true,
    fields: [{ id: 'skill', kind: 'text', level: 'basic', note: 'kept', constraints: { optional: true } }],
  });

  act(() => r.unmount());
  await act(async () => {
    r = TestRenderer.create(<OwnCategoryEditScreen />);
  });
  await press(r, p => p.accessibilityLabel === 'One of some options'); // an enum with no options yet: pick cannot be used
  await press(r, p => p.testID === 'own-category-save');
  expect(texts(r)).toContain('pick cannot be used: an enum needs a non-empty options list (pick.skill).');
  expect(texts(r)).toContain('It would stop occupation from working: it points at a schema that does not exist.');
});
