// The picture the players see: two fingers make it larger, one moves it, a double tap puts it back.
import TestRenderer, { act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { ZoomPicture } from '../components/campaign/PagePicture';

type Point = [number, number];
let clock = 1000;
let before: Point[] = [];
/** One touch event as React Native hands it to a responder: the fingers now on the glass, and where each was before. */
function touch(fingers: Point[]) {
  clock += 16;
  const touchBank = fingers.map(([x, y], i) => {
    const [fromX, fromY] = before[i] ?? [x, y];
    return {
      touchActive: true,
      startPageX: x,
      startPageY: y,
      startTimeStamp: clock,
      currentPageX: x,
      currentPageY: y,
      currentTimeStamp: clock,
      previousPageX: fromX,
      previousPageY: fromY,
      previousTimeStamp: clock - 16,
    };
  });
  before = fingers;
  return {
    nativeEvent: { touches: fingers.map(([pageX, pageY]) => ({ pageX, pageY })) },
    touchHistory: { touchBank, numberActiveTouches: fingers.length, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: clock },
  };
}

let mounted: TestRenderer.ReactTestRenderer;
function open() {
  before = [];
  act(() => void (mounted = TestRenderer.create(<ZoomPicture uri="data:image/png;base64,AAAA" label="Dunmar" />)));
  const hands = mounted.root.findAll(n => n.props.onResponderMove)[0].props;
  const send = (name: 'onResponderGrant' | 'onResponderStart' | 'onResponderMove', fingers: Point[]) =>
    act(() => void hands[name](touch(fingers)));
  const seen = () => {
    const picture = mounted.root.findAll(n => n.props.accessibilityLabel === 'Dunmar' && typeof n.type === 'string')[0];
    return Object.assign({}, ...StyleSheet.flatten(picture.props.style).transform) as {
      translateX: number;
      translateY: number;
      scale: number;
    };
  };
  return { hands, send, seen };
}
afterEach(() => act(() => mounted.unmount()));

test('two fingers moving apart make it larger, and one then moves it', () => {
  const { send, seen } = open();
  send('onResponderGrant', [[100, 300]]);
  send('onResponderStart', [[100, 300], [200, 300]]); // prettier-ignore
  send('onResponderMove', [[100, 300], [200, 300]]); // prettier-ignore
  send('onResponderMove', [[50, 300], [250, 300]]); // prettier-ignore
  expect(seen().scale).toBeCloseTo(2);
  send('onResponderMove', [[50, 300]]);
  send('onResponderMove', [[90, 330]]);
  expect(seen()).toMatchObject({ scale: 2, translateX: 40, translateY: 30 });
});

test('a double tap puts it back', () => {
  const { send, seen } = open();
  send('onResponderGrant', [[100, 300]]);
  send('onResponderMove', [[100, 300], [200, 300]]); // prettier-ignore
  send('onResponderMove', [[50, 300], [250, 300]]); // prettier-ignore
  expect(seen().scale).toBeCloseTo(2);
  send('onResponderGrant', [[100, 300]]);
  send('onResponderGrant', [[100, 300]]);
  expect(seen()).toMatchObject({ scale: 1, translateX: 0, translateY: 0 });
});

test('the second finger does not hand the gesture to the pop-up around it', () => {
  expect(open().hands.onResponderTerminationRequest(touch([[100, 300], [200, 300]]))).toBe(false); // prettier-ignore
});
