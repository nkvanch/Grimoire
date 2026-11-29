// A failure nobody caught is shown to the user, the same message at most once every few seconds (finding 1/02).
import { Alert } from '../alert';
import { showUnhandledFailure } from '../unhandledRejections';

it('shows an uncaught failure with its reason, and not again for a few seconds', () => {
  const shown = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  expect(showUnhandledFailure(new Error('disk full'), 1_000)).toBe(true);
  expect(shown).toHaveBeenLastCalledWith('Something did not work', 'disk full');
  expect(showUnhandledFailure(new Error('disk full'), 3_000)).toBe(false);
  expect(showUnhandledFailure('network down', 3_000)).toBe(true);
  expect(showUnhandledFailure(new Error('disk full'), 7_000)).toBe(true);
  expect(shown).toHaveBeenCalledTimes(3);
  shown.mockRestore();
});
