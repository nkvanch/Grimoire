// Editing a record of the person's own categories (decision 4 of 2026-11-25, the "edit" pass): the form comes from the category,
// a save is refused with the desktop's words until the record passes, and a saved record keeps every member it did not edit.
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
import OwnRecordEditScreen from '../../app/homebrew/own-record-edit';
import { useHomebrewStore } from '../store/homebrewStore';
import type { GenericDefinition } from '../engine/genericDefinitions';

const OCCUPATION: GenericDefinition = {
  type: 'schema',
  id: 'coc.occupation',
  name: 'coc.occupation',
  rulesetId: 'coc7e',
  record: {
    id: 'coc.occupation',
    label: 'Occupation',
    fields: [
      { id: 'name', kind: 'text', label: 'Name' },
      { id: 'era', kind: 'enum', label: 'Era', constraints: { options: ['1920s', 'modern'] } },
      { id: 'credit', kind: 'number', label: 'Credit', constraints: { integer: true, max: 99 } },
      { id: 'income', kind: 'fixed_or_choice', constraints: { valueKind: 'number', optional: true } },
      { id: 'choices', kind: 'list', constraints: { itemSchema: 'std.choice', uniqueBy: 'id', optional: true } },
    ],
  },
};
const DILETTANTE: GenericDefinition = {
  type: 'coc.occupation',
  id: 'dilettante',
  name: 'Dilettante',
  rulesetId: 'coc7e',
  record: {
    id: 'dilettante',
    name: 'Dilettante',
    era: '1920s',
    credit: 50,
    income: { choiceId: 'c1' },
    choices: [{ id: 'c1', output: { kind: 'number' } }],
    unlisted: { keep: true },
  },
};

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
const byLabel = (r: TestRenderer.ReactTestRenderer, label: string) =>
  r.root.findAll(
    n => n.props.accessibilityLabel === label && (typeof n.props.onPress === 'function' || typeof n.props.onChangeText === 'function'),
  )[0];
const save = (r: TestRenderer.ReactTestRenderer) =>
  act(async () => {
    await r.root.findAll(n => n.props.testID === 'own-record-save' && typeof n.props.onPress === 'function')[0].props.onPress();
  });

let r!: TestRenderer.ReactTestRenderer;
afterEach(() => act(() => r.unmount()));
beforeEach(() => {
  mockBack.mockReset();
  useHomebrewStore.setState({ generic: [OCCUPATION, DILETTANTE] } as never);
});

it("edits a record: refused in the desktop's words, then saved with every unedited member kept", async () => {
  mockParams.current = { key: 'generic:coc.occupation:dilettante' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  expect(texts(r)).toContain('Edit Occupation');
  expect(texts(r)).toContain('The player’s choice'); // the player-choice field, on the record's own choice c1

  await act(async () => {
    byLabel(r, 'modern').props.onPress();
  });
  await act(async () => {
    byLabel(r, 'Credit').props.onChangeText('120');
  });
  await save(r);
  expect(texts(r)).toContain('Credit|must be at most 99'); // under the field
  expect(texts(r)).toContain('Not saved yet|credit|: |must be at most 99'); // and in the list above Save
  expect(mockBack).not.toHaveBeenCalled();

  await act(async () => {
    byLabel(r, 'Credit').props.onChangeText('60');
  });
  await save(r);
  expect(mockBack).toHaveBeenCalled();
  const saved = useHomebrewStore.getState().generic.find(d => d.id === 'dilettante')!;
  expect(saved.record).toEqual({
    id: 'dilettante',
    name: 'Dilettante',
    era: 'modern',
    credit: 60,
    income: { choiceId: 'c1' },
    choices: [{ id: 'c1', output: { kind: 'number' } }],
    unlisted: { keep: true },
  });
  expect(saved.rulesetId).toBe('coc7e');
});

it('makes a new record with an id from its name, not one already used', async () => {
  mockParams.current = { category: 'coc.occupation' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  await act(async () => {
    byLabel(r, 'Name').props.onChangeText('Dilettante');
  });
  await save(r);
  const made = useHomebrewStore.getState().generic.find(d => d.id === 'dilettante_2')!;
  expect(made).toMatchObject({ type: 'coc.occupation', name: 'Dilettante', rulesetId: 'coc7e' });
  expect(made.record).toEqual({ id: 'dilettante_2', name: 'Dilettante', era: '1920s', credit: 0 });
});

it('does not edit a category itself, nor a record whose category is not here', async () => {
  mockParams.current = { key: 'generic:schema:coc.occupation' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  expect(texts(r)).toContain('A category is designed on its own screen: open it from Your Own Categories.');
  act(() => r.unmount());
  useHomebrewStore.setState({ generic: [DILETTANTE] } as never);
  mockParams.current = { key: 'generic:coc.occupation:dilettante' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  expect(texts(r)).toContain('not on this device');
});

it('edits a player choice, raw data and a shape this device lacks, and refuses text that is not JSON', async () => {
  const kit: GenericDefinition = {
    type: 'schema',
    id: 'kit',
    name: 'kit',
    record: {
      id: 'kit',
      label: 'Kit',
      fields: [
        { id: 'name', kind: 'text' },
        { id: 'bonus', kind: 'fixed_or_choice', constraints: { valueKind: 'number', valueConstraints: { max: 5 } } },
        { id: 'notes', kind: 'opaque', constraints: { optional: true } },
        { id: 'health', kind: 'object', constraints: { schema: 'dnd5e.item.v1', optional: true } },
      ],
    },
  };
  const bag: GenericDefinition = {
    type: 'kit',
    id: 'bag',
    name: 'Bag',
    record: { id: 'bag', name: 'Bag', bonus: { fixed: 1 }, health: { hitDie: 8 } },
  };
  useHomebrewStore.setState({ generic: [kit, bag] } as never);
  mockParams.current = { key: 'generic:kit:bag' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  expect(texts(r)).toContain('its shape (dnd5e.item.v1) is not on this device');

  await act(async () => {
    byLabel(r, 'Value').props.onChangeText('9');
  }); // the fixed value, over its max
  await act(async () => {
    byLabel(r, 'notes').props.onChangeText('{ not json');
  });
  await save(r);
  expect(texts(r)).toContain('bonus.fixed|: |must be at most 5');
  expect(texts(r)).toContain('notes|: |that is not valid JSON');

  await act(async () => {
    byLabel(r, 'Value').props.onChangeText('4');
  });
  await act(async () => {
    byLabel(r, 'notes').props.onChangeText('{"seen": [1, 2]}');
  });
  await act(async () => {
    byLabel(r, 'health').props.onChangeText('{"hitDie": 10}');
  });
  await save(r);
  expect(useHomebrewStore.getState().generic.find(d => d.id === 'bag')!.record).toEqual({
    id: 'bag',
    name: 'Bag',
    bonus: { fixed: 4 },
    health: { hitDie: 10 },
    notes: { seen: [1, 2] },
  });
});

it("refuses a save whose rule the app does not know (the desktop's mechanic check), and saves a written-down one", async () => {
  const creature: GenericDefinition = {
    type: 'schema',
    id: 'house.creature',
    name: 'house.creature',
    record: {
      id: 'house.creature',
      fields: [
        { id: 'name', kind: 'text' },
        { id: 'rules', kind: 'opaque', constraints: { optional: true, mechanicKind: 'creature_rule' } },
      ],
    },
  };
  const moth: GenericDefinition = {
    type: 'house.creature',
    id: 'moth',
    name: 'Moth',
    record: { id: 'moth', name: 'Moth', rules: { type: 'only_at_night' } },
  };
  useHomebrewStore.setState({ generic: [creature, moth] } as never);
  mockParams.current = { key: 'generic:house.creature:moth' };
  await act(async () => {
    r = TestRenderer.create(<OwnRecordEditScreen />);
  });
  await save(r);
  expect(texts(r)).toContain("rules|: |unrecognized creature_rule operator 'only_at_night'");
  expect(mockBack).not.toHaveBeenCalled();

  await act(async () => {
    byLabel(r, 'rules').props.onChangeText(
      '{"type": "grimoire.manual_instruction", "description": "Only at night.", "resolutionAuthority": "gm"}',
    );
  });
  await save(r);
  expect(mockBack).toHaveBeenCalled();
});
