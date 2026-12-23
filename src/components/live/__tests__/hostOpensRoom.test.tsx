// Starting (or resuming) a room tells the caller, so a page outside the Live Session screen can open the room and its code.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));
jest.mock('../../QrScannerModal', () => ({ QrScannerModal: () => null }));
jest.mock('../../../db/packRegistryRepo', () => ({ loadInstalledPacks: () => Promise.resolve([]) }));
jest.mock('../../../utils/alert', () => ({ Alert: { alert: jest.fn() } }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { HostModal } from '../LiveSessionStart';
import { getSessionRuntime } from '../../../store/sessionRuntime';

async function startWith(outcome: () => Promise<void>) {
  const startHosting = jest.spyOn(getSessionRuntime(), 'startHosting').mockImplementation(outcome);
  const onClose = jest.fn(),
    onHosted = jest.fn();
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<HostModal visible onClose={onClose} onHosted={onHosted} nickname="Pat" initialRole="host+dm" />);
  });
  const button = tree.root.findAll(n => n.props?.testID === 'live-start-hosting' && typeof n.props.onPress === 'function')[0];
  await act(async () => {
    button.props.onPress();
  });
  await act(async () => {
    tree.unmount();
  });
  expect(startHosting).toHaveBeenCalledTimes(1);
  return { onClose, onHosted };
}
afterEach(() => jest.restoreAllMocks());

it('closes and reports the room once it runs', async () => {
  const { onClose, onHosted } = await startWith(() => Promise.resolve());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onHosted).toHaveBeenCalledTimes(1);
});

it('stays open and reports nothing when the room could not start', async () => {
  const { onClose, onHosted } = await startWith(() => Promise.reject(new Error('no network')));
  expect(onClose).not.toHaveBeenCalled();
  expect(onHosted).not.toHaveBeenCalled();
});
