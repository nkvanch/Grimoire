// The shared code reads the ids of content outside the SRD from one file, ruleset/dnd5eNonSrd.ts, which is the empty set here.
import { NON_SRD } from '../ruleset/dnd5eNonSrd';
import { NO_NON_SRD_IDS } from '../ruleset/nonSrdIds';

it('the empty set the public export uses has every field, and each is empty', () => {
  expect(Object.keys(NO_NON_SRD_IDS).sort()).toEqual(Object.keys(NON_SRD).sort());
  for (const v of Object.values(NO_NON_SRD_IDS)) expect(Array.isArray(v) ? v : Object.keys(v)).toEqual([]);
});
