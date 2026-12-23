// The screen stays on while the app is open, also when Android closed the app's screen and opened a new one in the same process.
// The stand-in for the native module does what ExpoKeepAwakeManager.kt does, its early throw without a screen included.
type Screen = { keptOn: boolean };
const mockNative = {
  screen: null as Screen | null,
  tags: new Set<string>(),
  live(): Screen {
    if (!this.screen) throw new Error('The current activity is no longer available');
    return this.screen;
  },
  async activate(tag: string) {
    const s = mockNative.live();
    if (mockNative.tags.size === 0) s.keptOn = true;
    mockNative.tags.add(tag);
  },
  async deactivate(tag: string) {
    const s = mockNative.live();
    if (mockNative.tags.size === 1 && mockNative.tags.has(tag)) s.keptOn = false;
    mockNative.tags.delete(tag);
  },
};
jest.mock('expo-modules-core', () => {
  const real = jest.requireActual('expo-modules-core');
  // looked up at the call: the library is imported before mockNative exists
  const keepAwake = { activate: (tag: string) => mockNative.activate(tag), deactivate: (tag: string) => mockNative.deactivate(tag) };
  return { ...real, requireNativeModule: (name: string) => (name === 'ExpoKeepAwake' ? keepAwake : real.requireNativeModule(name)) };
});

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useScreenStaysOn } from '../keepAwake';

function App() {
  useScreenStaysOn();
  return null;
}

async function open(): Promise<TestRenderer.ReactTestRenderer> {
  mockNative.screen = { keptOn: false };
  let app!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    app = TestRenderer.create(<App />);
  });
  return app;
}

const uncaught = jest.fn();
beforeEach(() => {
  mockNative.tags.clear();
  uncaught.mockClear();
  process.on('unhandledRejection', uncaught);
});
afterEach(() => {
  process.off('unhandledRejection', uncaught);
});

it('keeps the screen on', async () => {
  const app = await open();
  expect(mockNative.screen?.keptOn).toBe(true);
  await act(async () => {
    app.unmount();
  });
});

it('keeps it on again after Android closed the screen before the app could let go, and reports no failure', async () => {
  const first = await open();
  mockNative.screen = null;
  await act(async () => {
    first.unmount();
  });
  await new Promise(done => {
    setTimeout(done, 0);
  });

  const second = await open();
  expect(mockNative.screen).toEqual({ keptOn: true });
  expect(uncaught).not.toHaveBeenCalled();
  await act(async () => {
    second.unmount();
  });
});
