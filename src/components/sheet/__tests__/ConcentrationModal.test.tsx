// The window for a concentration save reads what is due from the creature, so it opens on every page that shows the creature.
let mockFocused = true;
jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(() => (mockFocused ? cb() : undefined), [cb]),
}));
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { applyDamage } from '../../../engine/combatDamage';
import { DEFAULT_RULES, makeEmptyEntity } from '../../../engine/defaults';
import type { Entity } from '../../../engine/types';
import { ConcentrationModal } from '../ConcentrationModal';

function holdingBless(hp = 40): Entity {
  const e = makeEmptyEntity('m', 'character');
  return {
    ...e,
    identity: { ...e.identity, name: 'Mira' },
    resources: { ...e.resources, hp: { current: hp, maximum: 40, temp: 0 } },
    spellcasting: { ability: 'wis', slots: {}, known: [], prepared: [], concentrating: 'bless' } as unknown as Entity['spellcasting'],
  };
}
const flat = (x: unknown): string =>
  Array.isArray(x) ? x.map(flat).join('') : typeof x === 'string' || typeof x === 'number' ? String(x) : '';
function open(entity: Entity) {
  const onUpdate = jest.fn();
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<ConcentrationModal entity={entity} rules={DEFAULT_RULES} onUpdate={onUpdate} />);
  });
  const texts = () => r.root.findAllByType(Text).map(t => flat(t.props.children));
  const press = (label: string) => {
    let node = r.root.findAllByType(Text).find(t => flat(t.props.children).includes(label))!.parent;
    while (node && typeof node.props.onPress !== 'function') node = node.parent;
    act(() => void node!.props.onPress());
  };
  return { texts, press, onUpdate, settled: () => onUpdate.mock.calls[0][0] as Entity };
}
beforeEach(() => {
  mockFocused = true;
});

it('opens for a creature that owes a save, and only on the page in front', () => {
  expect(open(holdingBless()).texts()).toEqual([]);
  const hit = applyDamage(holdingBless(), 24);
  expect(open(hit).texts()).toEqual(expect.arrayContaining(['Mira', 'Concentrating on: Bless', 'DC 12 Constitution save (+0)']));
  mockFocused = false;
  expect(open(hit).texts()).toEqual([]);
});

it('Success keeps the spell, Failure ends it, and either answers the save', () => {
  const kept = open(applyDamage(holdingBless(), 24));
  kept.press('Success');
  expect(kept.settled().spellcasting?.concentrating).toBe('bless');
  expect(open(kept.settled()).texts()).toEqual([]);
  const lost = open(applyDamage(holdingBless(), 24));
  lost.press('Failure');
  expect(lost.settled().spellcasting?.concentrating).toBeNull();
});

it('a roll in the app is shown before it counts', () => {
  const w = open(applyDamage(holdingBless(), 24));
  w.press('Roll in App');
  expect(w.onUpdate).not.toHaveBeenCalled();
  expect(w.texts().some(t => /^Rolled \d+: /.test(t))).toBe(true);
  const passed = w.texts().some(t => t.includes('Pass'));
  w.press('Done');
  expect(w.settled().spellcasting?.concentrating).toBe(passed ? 'bless' : null);
});

it('at 0 hit points there is no save: the spell ends', () => {
  const w = open(applyDamage(holdingBless(10), 24));
  expect(w.texts()).toContain('At 0 hit points concentration ends.');
  expect(w.texts().some(t => t.includes('Success'))).toBe(false);
  w.press('Done');
  expect(w.settled().spellcasting?.concentrating).toBeNull();
});

it.each(['app/sheet/[id].tsx', 'app/dm/character/[id].tsx', 'app/dm/encounter.tsx', 'app/live/player.tsx'])('%s shows it', page => {
  expect(fs.readFileSync(path.join(__dirname, '../../../..', page), 'utf8')).toContain('<ConcentrationModal');
});
