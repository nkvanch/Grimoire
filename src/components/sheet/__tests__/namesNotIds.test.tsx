// The sheet and the DM's screens printed inner ids ("brown_bear", "hb_moonstruck"), "(+-1)" for a negative save, and spell slot dots a
// screen reader could not name (audit 2026-12-28, finding 20).
jest.mock('expo-router', () => ({ useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]) }));
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { conditionName } from '../../../content/conditions/lookup';
import { registerHomebrewConditions } from '../../../content/conditions/index';
import { ConditionsSection } from '../character/ConditionsSection';
import { MultiTargetPanel } from '../../dm/MultiTargetPanel';
import { SpellSlotsSection } from '../character/SpellSlotsSection';
import { ConcentrationModal } from '../ConcentrationModal';
import { applyDamage } from '../../../engine/combatDamage';
import { DEFAULT_RULES, makeEmptyEntity } from '../../../engine/defaults';

const noop = () => undefined;
const flat = (x: unknown): string =>
  Array.isArray(x) ? x.map(flat).join('') : typeof x === 'string' || typeof x === 'number' ? String(x) : '';
const draw = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => flat(t.props.children));

beforeAll(() => registerHomebrewConditions([{ id: 'hb_1', name: 'Moonstruck', features: [] } as never]));
afterAll(() => registerHomebrewConditions([]));

it('names a condition: official, homebrew, one this device does not know, and one typed by hand', () => {
  expect([conditionName('blinded'), conditionName('hb_1'), conditionName('star_sick'), conditionName('Silenced (half-dead)')]).toEqual([
    'Blinded',
    'Moonstruck',
    'Star Sick',
    'Silenced (half-dead)',
  ]);
});

it('the sheet shows the name of an active condition, and says which one its ✕ removes', () => {
  const entity = makeEmptyEntity('t');
  const conditions = [{ id: 'hb_1', sourceId: 'dm' }] as never;
  const r = draw(
    <ConditionsSection
      setCondModal={noop}
      exhaustion={0}
      entity={entity}
      resources={entity.resources}
      conditions={conditions}
      onRemoveCondition={noop}
      onEntityUpdate={noop}
      onEndTurn={noop}
      derived={entity.derived}
    />,
  );
  expect(texts(r).some(t => t.startsWith('Moonstruck'))).toBe(true);
  expect(r.root.findAll(n => n.props.accessibilityLabel === 'Remove Moonstruck').length).toBeGreaterThan(0);
});

it('the list for several creatures at once has each condition one time, by name', () => {
  const r = draw(
    <MultiTargetPanel
      entities={[makeEmptyEntity('a'), makeEmptyEntity('b')]}
      onDamage={noop}
      onHeal={noop}
      onKill={noop}
      onAddCondition={noop}
      onRemoveCondition={noop}
      onRuling={noop}
      onClose={noop}
    />,
  );
  act(
    () =>
      void r.root
        .findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(Text).some(t => /Cond$/.test(flat(t.props.children))))
        .pop()!
        .props.onPress(),
  );
  const rows = texts(r).filter(t => t.startsWith('+ '));
  expect(rows).toContain('+ Blinded (to all selected)');
  expect(rows).toEqual([...new Set(rows)]);
});

it('each spell slot dot has a name', () => {
  const r = draw(
    <SpellSlotsSection
      spellcasting={{ slots: { 1: { total: 2, used: 1 } } } as never}
      SLOT_TIERS={['1', '2', '3', '4', '5', '6', '7', '8', '9']}
      onSpendSlot={noop}
      onRestoreSlot={noop}
    />,
  );
  expect(r.root.findAll(n => n.props.accessibilityLabel === 'Spend a level 1 slot, 1 of 2 left').length).toBeGreaterThan(0);
});

it('a negative Constitution save has one sign', () => {
  const empty = makeEmptyEntity('t');
  empty.stats.con = 6;
  empty.resources.hp = { current: 20, maximum: 20, temp: 0 };
  empty.spellcasting = { ability: 'wis', slots: {}, known: [], prepared: [], concentrating: 'bless' } as never;
  const r = draw(<ConcentrationModal entity={applyDamage(empty, 5)} rules={DEFAULT_RULES} onUpdate={noop} />);
  expect(texts(r).find(t => t.startsWith('DC '))).toBe('DC 10 Constitution save (-2)');
});

it('no screen prints an id where a name belongs', () => {
  const root = path.resolve(__dirname, '../../../..');
  const files = ['app/dm', 'app/sheet', 'src/components/dm', 'src/components/sheet']
    .flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true }).map(f => path.join(root, d, String(f))))
    .filter(f => f.endsWith('.tsx') && !f.includes('__tests__'));
  const bad = files.flatMap(f =>
    (fs.readFileSync(f, 'utf8').match(/<Text[^>]*>[^<]*?\{(?:c|c\.id|\w+\.formId)\}/g) ?? [])
      .filter(m => !m.includes('version-change'))
      .map(m => `${path.basename(f)}: ${m}`),
  );
  expect(bad).toEqual([]);
});
