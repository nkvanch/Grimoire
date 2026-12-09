// expo-camera's own AndroidManifest asks Google Play services to download the ML Kit barcode module ("barcode_ui"), even when the
// app is built without ML Kit (barcodeScannerEnabled false). This strikes that line from the merged manifest. See noMlKitBuild.test.ts.
const { withAndroidManifest } = require('expo/config-plugins');

const NAME = 'com.google.mlkit.vision.DEPENDENCIES';

function removeMlKitDependency(manifest) {
  const root = manifest.manifest;
  root.$ = { ...root.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
  const app = root.application[0];
  const meta = (app['meta-data'] = app['meta-data'] ?? []);
  if (!meta.some(m => m.$['android:name'] === NAME)) meta.push({ $: { 'android:name': NAME, 'tools:node': 'remove' } });
  return manifest;
}

module.exports = config => withAndroidManifest(config, c => ({ ...c, modResults: removeMlKitDependency(c.modResults) }));
module.exports.removeMlKitDependency = removeMlKitDependency;
