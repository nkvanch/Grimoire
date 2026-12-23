// What Android draws itself (message boxes, the typing cursor) has the app's main colour in both themes.
import { DARK, LIGHT } from '../theme';

const { ACCENT } = require('../../plugins/androidAccent') as { ACCENT: { light: string; dark: string } };

it('the Android accent is the main colour of each theme', () => {
  expect(ACCENT).toEqual({ light: LIGHT.gold, dark: DARK.gold });
});
