const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Stub Node.js built-ins that some npm packages reference.
// These modules do not exist in React Native.
config.resolver.extraNodeModules = {
  'node:fs':     require.resolve('./src/mocks/node-stub.js'),
  'node:path':   require.resolve('./src/mocks/node-stub.js'),
  'node:os':     require.resolve('./src/mocks/node-stub.js'),
  'node:crypto': require.resolve('./src/mocks/node-stub.js'),
  'node:buffer': require.resolve('./src/mocks/node-stub.js'),
  'fs':          require.resolve('./src/mocks/node-stub.js'),
  'path':        require.resolve('./src/mocks/node-stub.js'),
  'os':          require.resolve('./src/mocks/node-stub.js'),
  'crypto':      require.resolve('./src/mocks/node-stub.js'),
};

// On web (the browser build and the desktop app) expo-sqlite runs wa-sqlite in a worker; its .wasm is bundled as an asset (below),
// and react-native-tcp-socket is replaced by a shim over the desktop shell's bridge (src/platform/tcpSocket.web.ts).
// The built-in catalog is not part of the app: each module that holds catalog data is replaced by an empty one with the same
// exports (src/content/empty/). Content comes only from installed content packs. Jest and the build scripts do not go through
// Metro, so they keep the real modules, which are the source the packs are built from.
const emptyCatalog = new Map([
  ['spells/index.ts', 'spells.ts'], ['items/index.ts', 'items.ts'], ['classes/index.ts', 'classes.ts'], ['races/index.ts', 'races.ts'],
  ['backgrounds/index.ts', 'backgrounds.ts'], ['feats/index.ts', 'feats.ts'], ['subclasses/index.ts', 'subclasses.ts'],
  ['monsters/srd.ts', 'monsters.ts'], ['beastforms/index.ts', 'beastforms.ts'], ['infusions/index.ts', 'infusions.ts'],
  ['companions/index.ts', 'companions.ts'], ['conditions/index.ts', 'conditions.ts'], ['conditions/conditions2024.ts', 'conditions2024.ts'],
  ['spells/spellVersions2024.ts', 'spellVersions2024.ts'], ['feats/origin2024.ts', 'origin2024.ts'],
  ['rules/rulesReference2024Data.ts', 'rulesReference2024Data.ts'], ['builtinHomebrew.ts', 'builtinHomebrew.ts'],
].map(([from, to]) => [path.resolve(__dirname, 'src/content', from), path.resolve(__dirname, 'src/content/empty', to)]));

// The private packs are bundled only when the private build has put their files in assets/packs/private (src/packs/privateBundledPacks.ts).
// Metro resolves every require when it bundles, so all three files must be there or none is used.
if (!['grimoire.nonsrd.5.1', 'grimoire.srd.5.1.unverified', 'grimoire-private-homebrew'].every(f => require('fs').existsSync(path.resolve(__dirname, `assets/packs/private/${f}.json`)))) {
  emptyCatalog.set(path.resolve(__dirname, 'src/packs/privateBundledPacks.ts'), path.resolve(__dirname, 'src/packs/empty/privateBundledPacks.ts'));
}

// Metro remembers where an import leads for a whole folder, not for one file, so the files that need the real react-native have a folder of their own.
const appFile = /^(app|src)[\\/](?!components[\\/]native[\\/])/;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'react-native-tcp-socket') {
    return { type: 'sourceFile', filePath: path.resolve(__dirname, 'src/platform/tcpSocket.web.ts') };
  }
  // the app's own files get Text and TextInput in the app's typefaces (src/components/native/reactNative.ts)
  // on web Babel has already turned the import into one of react-native-web's own file for Text or TextInput
  const native = moduleName === 'react-native' ? 'reactNative.ts' : /^react-native-web\/dist\/exports\/(Text|TextInput)$/.exec(moduleName)?.[1].concat('.web.ts');
  if (native && appFile.test(path.relative(__dirname, context.originModulePath))) {
    return { type: 'sourceFile', filePath: path.resolve(__dirname, 'src/components/native', native) };
  }
  const resolved = context.resolveRequest(context, moduleName, platform);
  if (resolved?.type !== 'sourceFile') return resolved;
  const replacement = emptyCatalog.get(path.resolve(resolved.filePath));
  return replacement ? { type: 'sourceFile', filePath: replacement } : resolved;
};

// expo-sqlite on web ships wa-sqlite as a .wasm that Metro must treat as an asset.
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');

module.exports = config;
