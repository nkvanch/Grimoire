// Pages that threw work away without a word, and the house-rule page's silent buttons (audit 2026-12-28, findings 7, 8, 9 and 16).
const mockParams: Record<string, string> = {};
const mockBack = jest.fn();
let mockEdited = false;
const mockLeave = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({ addListener: () => () => undefined }),
  Stack: { Screen: () => null },
}));
jest.mock('../hooks/useLeaveGuard', () => ({
  useLeaveGuard: (edited: boolean) => {
    mockEdited = edited;
    return mockLeave;
  },
}));

jest.mock('../db/encounterRepo', () => ({
  saveEncounter: jest.fn(async () => undefined),
  loadAllEncounters: jest.fn(async () => []),
  deleteEncounter: jest.fn(async () => undefined),
}));

import React from 'react';
import { Alert, TextInput } from 'react-native';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import EncounterBuilder from '../../app/dm/encounter-builder';
import OwnRecordEdit from '../../app/homebrew/own-record-edit';
import OwnCategoryEdit from '../../app/homebrew/own-category-edit';
import GameEdit from '../../app/homebrew/game-edit';
import RuleProfile from '../../app/homebrew/rule-profile';
import { useEncounterStore } from '../store/encounterStore';
import { useHomebrewStore } from '../store/homebrewStore';
import { useCustomRuleProfileStore } from '../store/customRuleProfileStore';
import { newPreparedCombatant, newPreparedEncounter } from '../engine/preparedEncounter';
import { makeCustomRuleProfile } from '../engine/customRuleProfiles';
import { asRulesetId, type Condition, type PreparedEncounter } from '../engine/types';

let r: TestRenderer.ReactTestRenderer;
const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const settle = () =>
  act(() => {
    jest.advanceTimersByTime(400);
  });
const show = (el: React.ReactElement) => {
  act(() => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>);
  });
  settle();
};
const texts = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : texts(c))).join('');
const buttons = (re: RegExp) => r.root.findAll(n => typeof n.props.onPress === 'function' && re.test(texts(n)));
const press = (re: RegExp) => {
  const b = buttons(re).pop();
  if (!b) throw new Error(`no button ${re}`);
  act(() => {
    b.props.onPress();
  });
};
const type = (i: number, text: string) =>
  act(() => {
    r.root.findAllByType(TextInput)[i].props.onChangeText(text);
  });
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

beforeEach(() => {
  jest.useFakeTimers();
  for (const k of Object.keys(mockParams)) delete mockParams[k];
  mockEdited = false;
  mockLeave.mockClear();
  mockBack.mockClear();
  alert.mockClear();
});
afterEach(() => {
  act(() => r.unmount());
  jest.useRealTimers();
});

describe('a page left with changes asks first', () => {
  const category = { type: 'schema', id: 'oath', name: 'oath', record: { version: 1, id: 'oath', label: 'Oath', fields: [] } };
  it.each([
    ['a record of an own category', OwnRecordEdit, { category: 'oath' }],
    ['an own category', OwnCategoryEdit, {}],
    ['a game', GameEdit, {}],
    ['a rule profile', RuleProfile, {}],
  ])('%s', (_name, Page, params) => {
    useHomebrewStore.setState({ generic: [category] as never });
    Object.assign(mockParams, params);
    show(<Page />);
    expect(mockEdited).toBe(false);
    type(0, 'Something typed');
    expect(mockEdited).toBe(true);
  });
});

describe('preparing a fight', () => {
  const open = (change: Partial<PreparedEncounter> = {}) => {
    const encounter = {
      ...newPreparedEncounter('Ambush', 'c1'),
      combatants: [newPreparedCombatant('goblin')],
      ...change,
    };
    useEncounterStore.setState({ encounters: [encounter] });
    mockParams.id = encounter.id;
    show(<EncounterBuilder />);
  };

  it('asks before it is left with changes, and no longer once they are saved', async () => {
    open();
    expect(mockEdited).toBe(false);
    type(0, 'Night ambush');
    expect(mockEdited).toBe(true);
    await act(async () => {
      buttons(/^Save/).pop()!.props.onPress();
    });
    settle();
    expect(alert.mock.calls.pop()![0]).toBe('Saved');
    expect(mockEdited).toBe(false);
  });

  it('offers every condition, homebrew ones too, for a combatant and for the surroundings', () => {
    const own = { id: 'moonstruck', name: 'Moonstruck', features: [] } as unknown as Condition;
    useHomebrewStore.setState({ conditions: [own] });
    open({ environment: [{ id: 'e', label: 'Fog', visibility: 'public' }] as never });
    const named = (name: string) => buttons(new RegExp(`^${name}$`)).filter(b => typeof b.type !== 'string').length > 0;
    for (const c of ['Blinded', 'Stunned', 'Unconscious', 'Moonstruck']) expect([c, named(c)]).toEqual([c, true]);
    act(() => {
      r.root
        .findAll(n => typeof n.props.onPress === 'function' && /Goblin/i.test(texts(n)))
        .pop()!
        .props.onPress();
    });
    const count = (name: string) => r.root.findAll(n => typeof n.type === 'string' && texts(n) === name).length;
    const once = count('None (descriptive only)'); // a chip of the surroundings alone
    for (const c of ['Blinded', 'Stunned', 'Unconscious', 'Moonstruck']) expect([c, count(c)]).toEqual([c, 2 * once]);
  });

  it('can show every monster there is', () => {
    open();
    press(/Add Monster/);
    const total = Number(/Show all (\d+)/.exec(texts(r.root))?.[1]);
    expect(total).toBeGreaterThan(300);
    press(/^Show all/);
    expect(texts(r.root)).toContain('Zombie');
  });
});

describe('a rule profile', () => {
  it('says why it cannot be saved', () => {
    show(<RuleProfile />);
    press(/^Save Profile$/);
    expect(alert.mock.calls.pop()!.slice(0, 2)).toEqual(['Not saved', expect.stringMatching(/name/)]);
    type(0, 'House rules');
    type(1, 'ten');
    press(/^Save Profile$/);
    expect(alert.mock.calls.pop()!.slice(0, 2)).toEqual(['Not saved', expect.stringMatching(/Maximum level/)]);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('asks before it is deleted', async () => {
    const profile = makeCustomRuleProfile({ name: 'House rules', baseRulesetId: asRulesetId('dnd5e-2014'), rules: {} });
    const remove = jest.fn(async () => ({ ok: true as const }));
    useCustomRuleProfileStore.setState({ profiles: [profile], remove } as never);
    mockParams.editId = profile.id;
    show(<RuleProfile />);
    await act(async () => {
      buttons(/^Delete Profile$/)
        .pop()!
        .props.onPress();
    });
    expect(remove).not.toHaveBeenCalled();
    const yes = alert.mock.calls[0][2]!.find(b => b.style === 'destructive')!;
    await act(async () => {
      yes.onPress!();
    });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
