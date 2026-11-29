// An offline campaign's banned subclasses (decision 8 of 2026-11-25): found by name and banned with a tap, a banned one allowed again
// with a tap, one no longer on this device still listed by its id; the two editions' subclasses of one name told apart.
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { BannedSubclassesSection } from '../campaign/BannedSubclassesSection';

/** The chips' labels, each once (the pressable and the view it renders both carry it). */
const labels = (r: TestRenderer.ReactTestRenderer) => [
  ...new Set(
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string')
      .map(n => n.props.accessibilityLabel as string),
  ),
];
const press = (r: TestRenderer.ReactTestRenderer, label: string) =>
  act(() => {
    r.root.findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label)[0].props.onPress();
  });

it('finds a subclass by name and bans it; a banned one is allowed again', () => {
  const onUpdate = jest.fn();
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<BannedSubclassesSection bannedSubclassIds={[]} onUpdate={onUpdate} />);
  });
  expect(labels(r)).toEqual([]);
  act(() => {
    r.root.findByProps({ testID: 'campaign-subclass-search' }).props.onChangeText('thief');
  });
  expect(labels(r)).toEqual(['Thief (Rogue, 5e · 2014): tap to ban', 'Thief (Rogue, 5.5e · 2024): tap to ban']);
  press(r, 'Thief (Rogue, 5e · 2014): tap to ban');
  expect(onUpdate).toHaveBeenLastCalledWith(['thief']);

  act(() => {
    r.update(<BannedSubclassesSection bannedSubclassIds={['thief', 'gone_subclass']} onUpdate={onUpdate} />);
  });
  // the banned ones first; the search no longer offers one already banned
  expect(labels(r)).toEqual([
    'Thief (Rogue, 5e · 2014): banned, tap to allow',
    'gone_subclass: banned, tap to allow',
    'Thief (Rogue, 5.5e · 2024): tap to ban',
  ]);
  press(r, 'Thief (Rogue, 5e · 2014): banned, tap to allow');
  expect(onUpdate).toHaveBeenLastCalledWith(['gone_subclass']);
  act(() => r.unmount());
});
