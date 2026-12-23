// Settings, Colours: the pick is kept at once, and the restart it needs is the person's to start (it would close an open live room).
const mockAlert = jest.fn();
const mockReload = jest.fn();
const mockChoose = jest.fn();
jest.mock('../utils/alert', () => ({ Alert: { alert: (...a: unknown[]) => mockAlert(...a) } }));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), reloadAppAsync: (...a: unknown[]) => mockReload(...a) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: () => {} }) }));
jest.mock('../theme', () => ({ ...jest.requireActual('../theme'), themeChoice: 'system', chooseTheme: (c: string) => mockChoose(c) }));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));
jest.mock('../io/exportShare', () => ({
  ...jest.requireActual('../io/exportShare'),
  savedSheetTheme: () => Promise.resolve('illuminated'),
}));

import TestRenderer, { act } from 'react-test-renderer';
import SettingsScreen from '../../app/settings';

it('keeps the theme picked, and restarts only when told to', async () => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<SettingsScreen />);
  });
  const row = (id: string) => r.root.findAll(n => n.props.testID === `theme-${id}` && typeof n.props.onPress === 'function')[0];
  const selected = () => ['system', 'light', 'dark'].filter(id => row(id).props.accessibilityState.selected);
  expect(selected()).toEqual(['system']);

  await act(async () => {
    row('system').props.onPress();
  }); // already so: nothing to restart for
  expect(mockAlert).not.toHaveBeenCalled();

  await act(async () => {
    row('light').props.onPress();
  });
  expect(mockChoose).toHaveBeenCalledWith('light');
  expect(selected()).toEqual(['light']);
  expect(mockReload).not.toHaveBeenCalled();
  const buttons = mockAlert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find(b => b.text === 'Restart now')!.onPress!();
  expect(mockReload).toHaveBeenCalledTimes(1);

  // a choice that cannot be kept is said, and the old one stays picked
  mockAlert.mockClear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockChoose.mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  await act(async () => {
    row('dark').props.onPress();
  });
  expect(mockAlert.mock.calls[0][0]).toBe('The theme was not saved');
  expect(selected()).toEqual(['light']);
});
