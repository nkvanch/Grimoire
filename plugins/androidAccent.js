// The colour Android gives what it draws itself: the buttons of a message box, the typing cursor, selected text. Its own is a teal that is
// in neither theme. The two are Colors.gold of LIGHT and DARK (src/theme.ts); androidAccent.test.ts holds them together.
const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require('expo/config-plugins');

const ACCENT = { light: '#694f1c', dark: '#d2b06a' };
const setColour = value => c => ({ ...c, modResults: AndroidConfig.Colors.assignColorValue(c.modResults, { name: 'colorAccent', value }) });

module.exports = config =>
  withAndroidStyles(withAndroidColorsNight(withAndroidColors(config, setColour(ACCENT.light)), setColour(ACCENT.dark)), c => ({
    ...c,
    modResults: AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name: 'colorAccent', value: '@color/colorAccent',
    }),
  }));
module.exports.ACCENT = ACCENT;
