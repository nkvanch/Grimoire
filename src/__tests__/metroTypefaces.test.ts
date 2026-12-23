// The app's files get Text and TextInput in the app's typefaces, in the Android app and in the browser version, where Babel writes the
// import another way (found 2026-12-23: the browser version showed the system font and colour emoji). Everything else keeps the real one.
import path from 'path';

jest.mock('expo/metro-config', () => ({ getDefaultConfig: () => ({ resolver: { assetExts: [] } }) })); // only our own rules are tested

const ROOT = path.resolve(__dirname, '../..');
const config = require('../../metro.config') as {
  resolver: { resolveRequest: (c: object, name: string, platform: string) => { filePath: string } };
};

function leadsTo(from: string, name: string, platform: string): string {
  const context = {
    originModulePath: path.join(ROOT, from),
    resolveRequest: (_: object, n: string) => ({ type: 'sourceFile', filePath: path.join(ROOT, 'real', n) }),
  };
  return path
    .relative(ROOT, config.resolver.resolveRequest(context, name, platform).filePath)
    .split(path.sep)
    .join('/');
}

const WEB = 'react-native-web/dist/exports/';

it.each([
  ['app/about.tsx', 'react-native', 'android', 'src/components/native/reactNative.ts'],
  ['app/about.tsx', WEB + 'Text', 'web', 'src/components/native/Text.web.ts'],
  ['src/components/HelpLinks.tsx', WEB + 'TextInput', 'web', 'src/components/native/TextInput.web.ts'],
  ['app/about.tsx', WEB + 'View', 'web', `real/${WEB}View`],
  ['src/components/native/AppText.tsx', WEB + 'Text', 'web', `real/${WEB}Text`],
  ['src/components/native/reactNative.ts', 'react-native', 'android', 'real/react-native'],
  ['node_modules/expo-router/build/x.js', WEB + 'Text', 'web', `real/${WEB}Text`],
])('%s: %s on %s leads to %s', (from, name, platform, to) => {
  expect(leadsTo(from, name, platform)).toBe(to);
});
