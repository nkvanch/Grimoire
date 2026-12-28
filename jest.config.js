// jest.config.js
// Standard Expo SDK 56 Jest setup (jest-expo preset handles RN/Expo module
// transforms automatically). Engine tests (src/engine/**) are pure
// TypeScript with no React Native imports, so they run fast under this same
// config without needing a separate runner.
const shared = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg)',
  ],
  // release/ is git-ignored local build output; tests left in it are not part of the suite
  // .claude/ holds agent working copies of this repo; their files are not part of this suite either
  // the parity scenario modules sit beside the tests that use them; they hold data and executors, not tests
  // .prune-fixture-* is a folder pruneUnused.test.ts makes for itself: a run beside it, or one after it was stopped, found it
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/release/', '<rootDir>/.claude/', '/[.]prune-fixture-', '/src/engine/__tests__/parity[A-Za-z]*Scenarios\\.ts$'],
  modulePathIgnorePatterns: ['<rootDir>/.claude/'],
};

const catalogOnly = Object.values(require('./scripts/jest/catalogOnlySuites'))
  .flat()
  .map(f => '<rootDir>/' + f.replace(/[.]/g, '[.]') + '$');

module.exports = {
  collectCoverageFrom: [
    'src/engine/**/*.ts',
    '!src/engine/**/*.d.ts',
  ],
  projects: [
    // Every test, on the built-in catalog (the source the packs are built from).
    {
      ...shared,
      displayName: 'catalog',
      testPathIgnorePatterns: [...shared.testPathIgnorePatterns, '/src/content/__tests__/packsOnlyProject\\.test\\.ts$'],
    },
    // The app as it ships (audit 2026-12-08, finding 19): the catalog modules are the empty ones, as Metro builds the app, and the
    // bundled signed packs are installed before each file. Every suite runs here too except the catalog-only ones, listed with the
    // reason in scripts/jest/catalogOnlySuites.js; packsOnlyProject checks the set-up.
    {
      ...shared,
      displayName: 'packs-only',
      resolver: '<rootDir>/scripts/jest/packsOnlyResolver.js',
      setupFilesAfterEnv: ['<rootDir>/scripts/jest/packsOnlySetup.ts'],
      testPathIgnorePatterns: [...shared.testPathIgnorePatterns, ...catalogOnly],
    },
  ],
};
