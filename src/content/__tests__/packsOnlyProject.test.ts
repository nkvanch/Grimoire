// Runs only in the packs-only jest project (jest.config.js), which swaps every built-in catalog module for its empty stand-in and
// installs the bundled packs before each test file (audit 2026-12-08, finding 19). This checks that set-up itself, so a green run
// there means what it says: the tests saw the content the app ships and nothing else.
import * as fs from 'fs';
import * as path from 'path';
import { installedOfficialPacks } from '../../packs/officialPackService';
import { spellRepo } from '../spellRepo';
import { globalContentDB } from '../classes/library';

const content = path.resolve(__dirname, '..');
const { MODULES } = jest.requireActual<{ MODULES: [string, string][] }>('../../../scripts/jest/packsOnlyResolver');

it('every built-in catalog module is its empty stand-in here', () => {
  expect(MODULES.length).toBeGreaterThan(10);
  for (const [from, to] of MODULES) {
    expect(jest.requireActual(path.join(content, from))).toBe(jest.requireActual(path.join(content, 'empty', to)));
  }
});

it('the list is the one metro.config.js builds the app with', () => {
  const metro = fs.readFileSync(path.resolve(__dirname, '../../../metro.config.js'), 'utf8');
  const block = metro.slice(metro.indexOf('const emptyCatalog = new Map(['), metro.indexOf('].map(([from, to])'));
  const pairs = [...block.matchAll(/\['([\w/.]+)', '([\w.]+)'\]/g)].map(m => [m[1], m[2]]);
  expect(pairs).toEqual(MODULES);
});

it('the bundled packs are installed, and the content comes from them', () => {
  expect(installedOfficialPacks().map(p => p.manifest.id)).toEqual(expect.arrayContaining(['grimoire.srd.5.1', 'grimoire.srd.5.2.1']));
  expect(spellRepo.getIndex().length).toBeGreaterThan(300);
  expect(globalContentDB.classes.length).toBeGreaterThan(0);
});

it('every suite listed as catalog-only is there, so the list cannot go stale', () => {
  const lists = jest.requireActual<Record<string, string[]>>('../../../scripts/jest/catalogOnlySuites');
  const root = path.resolve(__dirname, '../../..');
  const missing = Object.values(lists)
    .flat()
    .filter(f => !fs.existsSync(path.join(root, f)));
  expect(missing).toEqual([]);
});
