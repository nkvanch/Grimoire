// The packs-only test project (jest.config.js): before each test file the signed packs the app bundles are installed, as on a fresh
// start of the app, so the catalog the tests read is the packs' (audit 2026-12-08, finding 19).
import { BUNDLED_PACKS, installBundledPacks } from '../../src/packs/bundledPacks';
import { resetOfficialPackService, PackStore } from '../../src/packs/officialPackService';
import { clearOfficialPacks } from '../../src/content/officialPacks';

const store: PackStore = { save: async () => {}, load: async () => [], remove: async () => {} };

beforeAll(async () => {
  resetOfficialPackService();
  clearOfficialPacks();
  const result = await installBundledPacks(BUNDLED_PACKS.map(p => p.id), store);
  if (!result.ok) throw new Error(`the bundled packs did not install: ${JSON.stringify(result)}`);
});
