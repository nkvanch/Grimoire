// The inventory row of a magic armor whose rules leave the base open offers the choice, limited to what the item allows.
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { ItemRow } from '../ItemRow';
import type { Item, ItemInstance } from '../../../engine/types';
import { registerPackWeapons } from '../../../content/items/packWeapons';

const adamantine = {
  id: 't_adam', name: 'Adamantine Armor', weight: 0, cost: '—', properties: ['magic item', 'armor'],
  features: [{ id: 'f', name: 'Adamantine Armor', description: 'Armor (Any Medium or Heavy, Except Hide Armor), Uncommon.', source: { kind: 'item', refId: 't_adam' },
    level: null, effects: [], actions: [], choices: [], passive: true }],
} as unknown as Item;
const inst = (baseArmor?: string): ItemInstance => ({ id: 'i1', itemId: 't_adam', quantity: 1, attuned: false, features: [], baseArmor });
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => [].concat(t.props.children).join(''));
const press = (r: TestRenderer.ReactTestRenderer, label: RegExp) => {
  const hit = r.root.findAll(n => typeof n.props.onPress === 'function' && label.test(texts({ root: n } as never).join(' ')))[0];
  act(() => { hit.props.onPress(); });
};

it('asks for a base when none is chosen, lists only the allowed bases, and passes the pick on', () => {
  const picked: string[] = [];
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<ItemRow instance={inst()} equipped allItems={[adamantine]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={c => picked.push(c.baseArmor!)} />); });
  expect(texts(r).some(t => /Choose base armor/.test(t))).toBe(true);
  press(r, /Choose base armor/);
  const options = texts(r).filter(t => / · AC /.test(t));
  expect(options[0]).toBe('Chain Shirt · AC 13 + Dex (max 2)');
  expect(options.some(t => /^Hide /.test(t) || /^Leather /.test(t))).toBe(false);
  press(r, /^Plate · AC 18$/);
  expect(picked).toEqual(['plate']);
});

it('shows the chosen base, and nothing for an item whose base is fixed or that has no handler', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<ItemRow instance={inst('half plate')} equipped allItems={[adamantine]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={() => {}} />); });
  expect(texts(r).some(t => /Base armor: Half Plate/.test(t))).toBe(true);
  act(() => { r.update(<ItemRow instance={inst()} equipped allItems={[adamantine]} onToggle={() => {}} onRemove={() => {}} />); });
  expect(texts(r).some(t => /base armor/i.test(t))).toBe(false);
});

it('a record that covers +1, +2 and +3 offers the bonus, after the base when it needs one', () => {
  const plus = { ...adamantine, id: 't_plus', name: 'Armor, +1, +2, or +3' };
  const picked: unknown[] = [];
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<ItemRow instance={{ ...inst('plate'), itemId: 't_plus' }} equipped allItems={[plus]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={c => picked.push(c)} />); });
  expect(texts(r).some(t => /Choose its bonus \(\+1 until chosen\)/.test(t))).toBe(true);
  press(r, /Choose its bonus/);
  press(r, /^\+2$/);
  expect(picked).toEqual([{ magicBonus: 2 }]);
});

it('a magic weapon with an open base asks for it and passes the pick on; magic ammunition asks for its kind', () => {
  const mw = { id: 't_mw', name: 'Weapon, +1, +2, or +3', weight: 0, cost: '—', properties: ['magic item', 'weapon'],
    features: [{ id: 'f', name: 'w', description: 'Weapon (Any Melee Weapon), Uncommon (+1).', source: { kind: 'item', refId: 't_mw' }, level: null,
      effects: [], actions: [], choices: [], passive: true }] } as unknown as Item;
  const ammo = { ...mw, id: 't_am', name: 'Ammunition, +1, +2, or +3', features: [{ ...mw.features[0], description: 'Weapon (Any Ammunition), Uncommon (+1).' }] };
  const picked: object[] = [];
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<ItemRow instance={{ ...inst(), itemId: 't_mw' }} equipped allItems={[mw]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={c => picked.push(c)} />); });
  press(r, /Choose base weapon/);
  expect(texts(r)).not.toContain('Longbow');
  press(r, /^Longsword$/);
  act(() => { r.update(<ItemRow instance={{ ...inst(), itemId: 't_am' }} equipped allItems={[ammo]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={c => picked.push(c)} />); });
  press(r, /Choose its kind/);
  press(r, /^Arrows$/);
  expect(picked).toEqual([{ baseWeapon: 'longsword' }, { ammoKind: 'arrows' }]);
});

it('a weapon a pack adds is offered by its name, though its item id is not its name (decision 5)', () => {
  const mw = { id: 't_mw', name: 'Weapon, +1, +2, or +3', weight: 0, cost: '—', properties: ['magic item', 'weapon'],
    features: [{ id: 'f', name: 'w', description: 'Weapon (Any Melee Weapon), Uncommon (+1).', source: { kind: 'item', refId: 't_mw' }, level: null,
      effects: [], actions: [], choices: [], passive: true }] } as unknown as Item;
  const katana = { id: 'katana_test', name: 'Katana', weight: 3, cost: '-', properties: ['martial melee'], features: [] } as unknown as Item;
  registerPackWeapons([{ id: 'katana', name: 'Katana', martial: true, ranged: false }], [katana]);
  try {
    const picked: object[] = [];
    let r!: TestRenderer.ReactTestRenderer;
    act(() => { r = TestRenderer.create(<ItemRow instance={{ ...inst(), itemId: 't_mw' }} equipped allItems={[mw]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={c => picked.push(c)} />); });
    press(r, /Choose base weapon/);
    expect(texts(r)).not.toContain('Katana Test');
    press(r, /^Katana$/);
    expect(picked).toEqual([{ baseWeapon: 'katana_test' }]);
    act(() => { r.update(<ItemRow instance={{ ...inst(), itemId: 't_mw', baseWeapon: 'katana_test' }} equipped allItems={[mw]} onToggle={() => {}} onRemove={() => {}} onSetItemChoices={() => {}} />); });
    expect(texts(r).some(t => /Base weapon: Katana/.test(t))).toBe(true);
  } finally {
    registerPackWeapons([], []);
  }
});
