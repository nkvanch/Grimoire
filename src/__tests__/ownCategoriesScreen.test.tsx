// Your Own Categories (decision 4 of 2026-11-25, the "show" pass): records grouped by category, a record opened shows its fields
// under the labels its category gives them and keeps every other member visible; a pack's detail opens one directly.
const mockParams: { current: Record<string, string> } = { current: {} };
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams.current,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import OwnCategoriesScreen from '../../app/homebrew/own-categories';
import { useHomebrewStore } from '../store/homebrewStore';
import type { GenericDefinition } from '../engine/genericDefinitions';
import { d20Template } from '../engine/dmSide';

const OCCUPATION: GenericDefinition = {
  type: 'schema',
  id: 'coc.occupation',
  name: 'coc.occupation',
  record: {
    id: 'coc.occupation',
    label: 'Occupation',
    fields: [
      { id: 'name', kind: 'text', label: 'Name' },
      { id: 'era', kind: 'enum', label: 'Era' },
    ],
  },
};
const DILETTANTE: GenericDefinition = {
  type: 'coc.occupation',
  id: 'dilettante',
  name: 'Dilettante',
  record: { id: 'dilettante', name: 'Dilettante', era: '1920s', unlisted: { keep: true } },
};

const texts = (r: TestRenderer.ReactTestRenderer): string[] => {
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
  return out;
};

let r!: TestRenderer.ReactTestRenderer;
afterEach(() => act(() => r.unmount()));

beforeEach(() => {
  mockParams.current = {};
  useHomebrewStore.setState({ generic: [OCCUPATION, DILETTANTE] } as never);
});

it('groups the records, names a category by its label, and opens a record to its labelled fields', async () => {
  await act(async () => {
    r = TestRenderer.create(<OwnCategoriesScreen />);
  });
  const t = texts(r).join('');
  expect(t).toContain('CATEGORIES (1)');
  expect(t).toContain('OCCUPATION (1)');
  expect(texts(r)).toContain('Occupation');
  expect(t).not.toContain('1920s');

  const open = r.root.findAll(n => n.props.accessibilityLabel === 'Dilettante, open' && typeof n.props.onPress === 'function')[0];
  await act(async () => {
    open.props.onPress();
  });
  const after = texts(r).join('|');
  expect(after).toContain('Era|1920s');
  expect(after).toContain('Also kept');
  expect(after).toContain('unlisted|: |keep: Yes');
});

it("opens the record a pack's detail points at", async () => {
  mockParams.current = { focus: 'generic:coc.occupation:dilettante' };
  await act(async () => {
    r = TestRenderer.create(<OwnCategoriesScreen />);
  });
  expect(texts(r).join('|')).toContain('Era|1920s');
});

it("a game of the person's own is under Rulesets and opens to what its DM side hides (decision 6)", async () => {
  const record = { id: 'sea_dogs', label: 'Sea Dogs', gameId: 'sea_dogs', dmSide: d20Template() };
  useHomebrewStore.setState({ generic: [{ type: 'ruleset', id: 'sea_dogs', name: 'sea_dogs', record }] } as never);
  mockParams.current = { focus: 'generic:ruleset:sea_dogs' };
  await act(async () => {
    r = TestRenderer.create(<OwnCategoriesScreen />);
  });
  const t = texts(r).join('');
  expect(t).toContain('RULESETS (1)');
  expect(t).toContain("Players don't see: Armor class, Initiative bonus");
  expect(t).toContain('Shown as a band: Hit points');
  expect(t).not.toContain('definition is not on this device');
});

it('says what to do when there are none', async () => {
  useHomebrewStore.setState({ generic: [] } as never);
  await act(async () => {
    r = TestRenderer.create(<OwnCategoriesScreen />);
  });
  expect(texts(r).join('')).toContain('Nothing yet.');
});
