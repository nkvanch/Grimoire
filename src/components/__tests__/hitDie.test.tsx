// The hit point die is as full as the character is healthy, and its fill follows a change.
import TestRenderer, { act } from 'react-test-renderer';
import { Path } from 'react-native-svg';
import { StyleSheet } from 'react-native';
import { HitDie } from '../Pieces';
import { Colors } from '../../theme';

it('fills by the hit points left, and turns to the low colour at a quarter', async () => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<HitDie value={32} maximum={32} size={100} />);
  });
  const fill = () => {
    const box = r.root.findAll(n => n.props.testID === 'hit-die-fill')[0];
    return { height: StyleSheet.flatten(box.props.style).height, colour: box.findByType(Path).props.fill };
  };
  const at = (value: number, maximum = 32) =>
    act(async () => {
      r.update(<HitDie value={value} maximum={maximum} size={100} />);
    });

  expect(fill()).toEqual({ height: 100, colour: Colors.die });
  await at(16);
  expect(fill()).toEqual({ height: 50, colour: Colors.die });
  await at(8);
  expect(fill()).toEqual({ height: 25, colour: Colors.dieLow });
  await at(0);
  expect(fill().height).toBe(0);
  await at(40);
  expect(fill().height).toBe(100); // more than the maximum is a full die
  await at(0, 0);
  expect(fill().height).toBe(0);
});
