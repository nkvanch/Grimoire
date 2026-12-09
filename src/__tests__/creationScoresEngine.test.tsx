// Audit 2026-12-08, finding 18: the Scores and Review screens of character creation added ability bonuses up themselves, counting only
// plain "add" effects, so a score an effect sets (or raises to a floor) showed one number in creation and another on the saved sheet.
// Both now show the engine's numbers.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));
jest.mock('../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([]),
  saveCustomRuleProfile: jest.fn(),
  deleteCustomRuleProfile: jest.fn(),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ScoresScreen from '../../app/creation/scores';
import ReviewScreen from '../../app/creation/review';
import { useCharacterStore } from '../store/characterStore';
import { makeEmptyEntity, DEFAULT_RULES } from '../engine/defaults';
import { recomputeDerived } from '../engine/pipeline';
import type { Effect, Entity } from '../engine/types';

const stat = (target: string, value: number, extra: Partial<Effect> = {}): Effect => ({
  type: 'stat_modifier',
  target,
  operation: 'add',
  value,
  condition: null,
  ...extra,
});

function draft(): Entity {
  const e = makeEmptyEntity('draft');
  const feature = {
    id: 'gift',
    name: 'Gift',
    description: '',
    source: { kind: 'race', refId: 'x' },
    level: null,
    actions: [],
    choices: [],
    passive: true,
    isActive: true,
    effects: [stat('str', 2), stat('con', 19, { operation: 'set', atLeast: true }), stat('dex', -2)],
  };
  return recomputeDerived(
    {
      ...e,
      creationAbilityMode: 'pointbuy',
      stats: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      features: [feature as never],
    },
    DEFAULT_RULES,
  );
}

const texts = (r: TestRenderer.ReactTestRenderer): string[] => {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  return out;
};

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let r: TestRenderer.ReactTestRenderer;
beforeEach(() => useCharacterStore.setState({ draft: draft(), rules: DEFAULT_RULES }));
afterEach(() => {
  act(() => r.unmount());
  useCharacterStore.setState({ draft: null });
});

it('Review shows the score the saved sheet will have: CON 13 raised to 19 by an effect', async () => {
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ReviewScreen />
      </SafeAreaProvider>,
    );
  });
  const t = texts(r);
  const con = t.indexOf('CON');
  expect(t.slice(con + 1, con + 3)).toEqual(['19', '+4']);
  const str = t.indexOf('STR');
  expect(t.slice(str + 1, str + 3)).toEqual(['17', '+3']);
});

it('Scores shows the same totals next to the chosen scores', async () => {
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ScoresScreen />
      </SafeAreaProvider>,
    );
  });
  const t = texts(r).join('');
  expect(t).toContain('= 19 (+4)');
  expect(t).toContain('= 17 (+3)');
});

// Found 2026-12-08, fixed 2026-12-09: the bonus read "+-2" when negative, and was labelled "race" though a background or feat
// can give it too.
it('Scores writes a negative bonus with one sign and does not call every bonus racial', async () => {
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ScoresScreen />
      </SafeAreaProvider>,
    );
  });
  const t = texts(r).join('');
  expect(t).toContain('-2 bonus');
  expect(t).toContain('+2 bonus');
  expect(t).not.toContain('+-');
  expect(t).not.toContain('race');
});
