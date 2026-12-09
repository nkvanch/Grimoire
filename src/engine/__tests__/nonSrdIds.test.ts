// The shared code reads the ids of content outside the SRD from one file, ruleset/dnd5eNonSrd.ts, which the public export writes as
// the empty set (scripts/srd-export/strip-nonsrd.js). So the public repo names none of it, and the private app works as before.
import fs from 'node:fs';
import path from 'node:path';
import { NON_SRD } from '../ruleset/dnd5eNonSrd';
import { NO_NON_SRD_IDS } from '../ruleset/nonSrdIds';

const SRC = path.resolve(__dirname, '..', '..');
// the file without its comment lines: the export's name scrub takes those
const code = (rel: string) =>
  fs
    .readFileSync(path.join(SRC, rel), 'utf8')
    .split(/\r?\n/)
    .filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');
const named = (rel: string, ids: string[]) => ids.filter(id => new RegExp(`['"\`]${id}['"\`]|\\b${id}\\s*:`).test(code(rel)));

const thirdCasterSubclasses = NON_SRD.thirdCasters.map(([, subclass]) => subclass);
const ids = [
  ...NON_SRD.infusionClassIds,
  ...NON_SRD.concentrationAdvantageFeatureIds,
  ...NON_SRD.countsAsLargeFeatureIds,
  ...NON_SRD.attunementSetBy.map(([id]) => id),
  ...NON_SRD.attunementAddBy.map(([id]) => id),
  ...thirdCasterSubclasses,
  ...Object.keys(NON_SRD.casterTypeLabels),
  ...Object.keys(NON_SRD.spellsAtFirstLevel),
];

it('the shared files name none of it', () => {
  const files = ['engine/ruleset/dnd5e.ts', 'engine/infusionCapacity.ts', 'content/classes/classBrowse.ts', 'content/creationProgress.ts'];
  expect(files.flatMap(f => named(f, ids).map(id => `${f}: ${id}`))).toEqual([]);
  // spellSlotTables.ts is merged into the public copy, which already lacks the private classes' own tables: only the third casters move
  expect(named('content/classes/spellSlotTables.ts', thirdCasterSubclasses)).toEqual([]);
});

it('the empty set the public export uses has every field, and each is empty', () => {
  expect(Object.keys(NO_NON_SRD_IDS).sort()).toEqual(Object.keys(NON_SRD).sort());
  for (const v of Object.values(NO_NON_SRD_IDS)) expect(Array.isArray(v) ? v : Object.keys(v)).toEqual([]);
});
