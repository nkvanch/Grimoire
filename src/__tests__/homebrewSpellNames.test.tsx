// A homebrew spell is called by its name wherever the sheet and the DM's pages name a spell, not by its id (audit of 2026-12-24, 15).
jest.mock('../content/spellRepo', () => jest.requireActual('../content/spellRepo.ts'));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ConcentrationIndicator } from '../components/sheet/character/ConcentrationIndicator';
import { ConcentrationModal } from '../components/sheet/ConcentrationModal';
import { applyDamage } from '../engine/combatDamage';
import { buildRestSummaryRows } from '../components/sheet/RestPreviewModal';
import { TabFeatures } from '../components/sheet/TabFeatures';
import { spellName } from '../content/contentResolution';
import { DEFAULT_RULES, makeEmptyEntity } from '../engine/defaults';
import { grantEntitlement } from '../engine/entitlements';
import { recomputeDerived } from '../engine/pipeline';
import type { Entity, Spell } from '../engine/types';
import { useHomebrewStore } from '../store/homebrewStore';

const veil: Spell = {
  id: 'ember_veil',
  name: 'Ember Veil',
  level: 1,
  school: 'Evocation',
  castingTime: '1 action',
  range: 'Self',
  components: ['V'],
  duration: '1 minute',
  description: 'Test spell.',
  upcast: null,
  ritual: false,
  concentration: true,
};
const slots = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(t => [t, { total: 0, used: 0 }]));
const caster = (): Entity => {
  const e = makeEmptyEntity('caster', 'character');
  const withSpell = grantEntitlement(
    {
      ...e,
      spellcasting: {
        ability: 'int',
        slots,
        cantrips: [],
        known: ['ember_veil'],
        prepared: ['ember_veil'],
        concentrating: 'ember_veil',
      } as never,
    },
    { kind: 'spell_access', key: 'ember_veil', sourceKind: 'class', sourceId: 'wizard' },
  );
  return recomputeDerived(withSpell, DEFAULT_RULES, { homebrewSpells: [veil] });
};
function textOf(screen: React.ReactElement): string {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        {screen}
      </SafeAreaProvider>,
    );
  });
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (typeof x === 'string') out.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') ((x as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  act(() => r.unmount());
  return out.join('');
}

beforeEach(() => useHomebrewStore.setState({ spells: [veil] }));
afterEach(() => useHomebrewStore.setState({ spells: [] }));

it('one place gives the name: homebrew, official, or the id when neither has it', () => {
  expect(spellName('ember_veil', [veil])).toBe('Ember Veil');
  expect(spellName('detect_magic', [veil])).toBe('Detect Magic');
  expect(spellName('gone', [veil])).toBe('gone');
});

it('the concentration line, the concentration check and the rest preview use it', () => {
  const e = caster();
  const none = () => {};
  expect(textOf(<ConcentrationIndicator spellcasting={e.spellcasting} entity={e} onEndConcentration={none} />)).toContain('Ember Veil');
  expect(textOf(<ConcentrationModal entity={applyDamage(e, 5)} rules={DEFAULT_RULES} onUpdate={none} />)).toContain(
    'Concentrating on: Ember Veil',
  );
  const rested: Entity = { ...e, spellcasting: { ...e.spellcasting!, concentrating: null } };
  expect(buildRestSummaryRows(e, rested, [veil]).map(r => r.label)).toContain('Concentration on Ember Veil dropped');
});

it('the Features tab lists a homebrew spell with the others', () => {
  const e = caster();
  expect(e.actionCards?.some(c => c.name === 'Ember Veil')).toBe(true);
  expect(textOf(<TabFeatures entity={e} rules={DEFAULT_RULES} onEntityUpdate={() => {}} />)).toContain('Ember Veil');
});
