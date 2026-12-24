// What a person types into stays above the on-screen keyboard on Android, where an edge-to-edge window is not resized for it.
// Found 2026-11-18 for pop-ups (a short bottom sheet sat wholly behind the keyboard) and 2026-12-25 for screens (the last field of a
// builder and its Save button did). Android's height of the keyboard leaves out the navigation bar, which lies behind it.
import React from 'react';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';
import { AboveKeyboard, Modal } from '../AppModal';

const BAR = 24;
const listeners: Record<string, (e: unknown) => void> = {};
const os = Platform.OS;
let r: TestRenderer.ReactTestRenderer;

function show(what: React.ReactElement): void {
  const insets = { top: 48, right: 0, bottom: BAR, left: 0 };
  act(() => {
    r = TestRenderer.create(<SafeAreaInsetsContext.Provider value={insets}>{what}</SafeAreaInsetsContext.Provider>);
  });
}
const open = () => act(() => listeners.keyboardDidShow({ endCoordinates: { height: 300 } }));
const close = () => act(() => listeners.keyboardDidHide({ endCoordinates: { height: 0, screenY: 840 } }));

beforeEach(() => {
  Platform.OS = 'android';
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: (e: unknown) => void) => {
    listeners[name] = fn;
    return { remove: () => undefined };
  }) as never);
});
afterEach(() => {
  act(() => r.unmount());
  Platform.OS = os;
  jest.restoreAllMocks();
});

it('the strip under a pop-up covers the navigation bar, and the keyboard with the bar behind it while that is open', () => {
  const strip = () => (r.root.findAllByType(View).at(-1)?.props.style as { height: number }).height;
  show(
    <Modal visible>
      <Text>sheet</Text>
    </Modal>,
  );
  expect(strip()).toBe(BAR);
  open();
  expect(strip()).toBe(300 + BAR);
  close();
  expect(strip()).toBe(BAR);
});

it('the screens end above the keyboard, and take the whole window again when it closes', () => {
  // a screen keeps clear of the navigation bar itself, so that part is not added here
  const room = () => StyleSheet.flatten(r.root.findAllByType(View)[0].props.style as object) as { paddingBottom: number };
  show(
    <AboveKeyboard>
      <Text>screen</Text>
    </AboveKeyboard>,
  );
  expect(room().paddingBottom).toBe(0);
  open();
  expect(room().paddingBottom).toBe(300);
  close();
  expect(room().paddingBottom).toBe(0);
});
