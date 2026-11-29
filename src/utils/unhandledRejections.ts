// A promise that fails with nothing to catch it is dropped in a release build: React Native tracks unhandled rejections in
// development only (react-native/Libraries/Core/polyfillPromise.js). A save or a network call started with `void` then failed
// without a word and its button looked dead (finding 1/02). Installed once from index.ts, this shows every such failure, the
// same message at most once every few seconds (a retry loop must not stack dialogs).
import { Platform } from 'react-native';
import { Alert } from './alert';

const QUIET_MS = 5000;
const lastShown = new Map<string, number>();

/** Shows one failure nobody caught; false when the same message was shown in the last few seconds. */
export function showUnhandledFailure(reason: unknown, now = Date.now()): boolean {
  const text = reason instanceof Error ? reason.message : String(reason);
  if ((lastShown.get(text) ?? -Infinity) > now - QUIET_MS) return false;
  lastShown.set(text, now);
  Alert.alert('Something did not work', text);
  return true;
}

type Tracker = {
  enablePromiseRejectionTracker?: (o: {
    allRejections: boolean;
    onUnhandled: (id: number, r: unknown) => void;
    onHandled: () => void;
  }) => void;
};

export function reportUnhandledRejections(): void {
  if (Platform.OS === 'web') {
    window.addEventListener('unhandledrejection', e => {
      showUnhandledFailure(e.reason);
    });
    return;
  }
  if (__DEV__) return; // development keeps React Native's own warning, which this would replace
  (globalThis as { HermesInternal?: Tracker }).HermesInternal?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id, reason) => {
      showUnhandledFailure(reason);
    },
    onHandled: () => {},
  });
}
