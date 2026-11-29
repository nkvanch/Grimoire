import { Alert as RNAlert, Platform } from 'react-native';
import { Alert, reportFailure } from '../alert';

it('reportFailure shows what failed and why, for an Error and for any other thrown value', async () => {
  const shown = jest.spyOn(RNAlert, 'alert').mockImplementation(() => {});
  await Promise.reject(new Error('disk full')).catch(reportFailure('save the item'));
  reportFailure('join the session')('timeout');
  expect(shown.mock.calls.map(c => c.slice(0, 2))).toEqual([['Could not save the item', 'disk full'], ['Could not join the session', 'timeout']]);
});

describe('on the web, an alert with two actions asks about each in turn', () => {
  const g = globalThis as unknown as { window?: { confirm: (t: string) => boolean } };
  let saved: typeof g.window;
  beforeEach(() => {
    saved = g.window;
    jest.replaceProperty(Platform, 'OS', 'web');
  });
  afterEach(() => {
    g.window = saved;
    jest.restoreAllMocks();
  });
  const ask = (answers: boolean[]) => {
    const asked: string[] = [];
    g.window = { confirm: (t: string) => { asked.push(t); return answers.shift() ?? false; } };
    const pressed: string[] = [];
    Alert.alert('Past the ability cap', 'STR 20', [
      { text: 'Cancel', style: 'cancel', onPress: () => pressed.push('cancel') },
      { text: 'Raise the cap to 22', onPress: () => pressed.push('raise') },
      { text: 'Overrule', onPress: () => pressed.push('overrule') },
    ]);
    return { asked, pressed };
  };
  it('OK on the first takes it; Cancel then OK takes the second; Cancel on both cancels', () => {
    expect(ask([true])).toEqual({ asked: ['Past the ability cap\n\nSTR 20\n\nRaise the cap to 22?'], pressed: ['raise'] });
    expect(ask([false, true]).pressed).toEqual(['overrule']);
    expect(ask([false, false]).pressed).toEqual(['cancel']);
  });
});

