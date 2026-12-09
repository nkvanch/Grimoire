// The app is built without Google's ML Kit (2026-12-09, the owner: replace it, it reports usage to Google). Three settings are needed:
// expo-camera's barcodeScannerEnabled false only takes effect when expo-camera is built from source, because the ready-made library
// Expo ships for it always lists ML Kit (found on the first test build, which still had ML Kit inside). And expo-camera's own
// manifest still asks Google Play services to download the barcode module, so a plugin strikes that line (found on the third).
// Without any one of them, part of ML Kit comes back into the APK without any error.
import app from '../../app.json';
import pkg from '../../package.json';
const { removeMlKitDependency } = require('../../plugins/withoutMlKit');

it('expo-camera is set to leave its barcode scanner out, and is built from source so that setting counts', () => {
  const camera = (app.expo.plugins as unknown[]).find(p => Array.isArray(p) && p[0] === 'expo-camera') as
    [string, Record<string, unknown>] | undefined;
  expect(camera?.[1]).toMatchObject({ barcodeScannerEnabled: false });
  const autolinking = (pkg.expo as { autolinking?: { android?: { buildFromSource?: string[] } } }).autolinking;
  expect(autolinking?.android?.buildFromSource).toContain('expo-camera');
});

it('the ML Kit download request in the merged manifest is struck out', () => {
  expect(app.expo.plugins).toContain('./plugins/withoutMlKit');
  const manifest = {
    manifest: { $: {}, application: [{ $: {}, 'meta-data': [{ $: { 'android:name': 'other', 'android:value': 'x' } }] }] },
  };
  removeMlKitDependency(manifest);
  removeMlKitDependency(manifest); // running prebuild twice adds it once
  expect(manifest.manifest.application[0]['meta-data']).toEqual([
    { $: { 'android:name': 'other', 'android:value': 'x' } },
    { $: { 'android:name': 'com.google.mlkit.vision.DEPENDENCIES', 'tools:node': 'remove' } },
  ]);
  expect(manifest.manifest.$).toMatchObject({ 'xmlns:tools': 'http://schemas.android.com/tools' });
});
