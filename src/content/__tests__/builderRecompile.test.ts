// A species, a subrace or a background made in its builder and edited there again: nothing of the earlier edit is left behind.
import { buildBackgroundCases, buildRaceCases, trait } from '../../engine/__tests__/parityHomebrewScenarios';
import { buildSubraceCases } from '../../engine/__tests__/paritySubraceScenarios';
import { compileBackgroundFields, compileRaceFields, compileSubraceFields } from '../homebrewCompile';

const json = (x: unknown): unknown => JSON.parse(JSON.stringify(x));
const pairs = <T extends { name: string }>(cases: T[]) => cases.flatMap(from => cases.map(to => [from.name, to.name, from, to] as const));

it.each(pairs(buildRaceCases()))('species: %s edited into %s', (_from, _to, from, to) => {
  const edited = compileRaceFields(to.draft, 'x', compileRaceFields(from.draft, 'x'));
  expect(json(edited)).toEqual(json(compileRaceFields(to.draft, 'x')));
});

it.each(pairs(buildBackgroundCases()))('background: %s edited into %s', (_from, _to, from, to) => {
  const edited = compileBackgroundFields(to.draft, 'x', compileBackgroundFields(from.draft, 'x'));
  expect(json(edited)).toEqual(json(compileBackgroundFields(to.draft, 'x')));
});

it.each(pairs(buildSubraceCases()))('subrace: %s edited into %s', (_from, _to, from, to) => {
  const edited = compileSubraceFields(to.draft, to.parentId, compileSubraceFields(from.draft, from.parentId));
  expect(json(edited)).toEqual(json(compileSubraceFields(to.draft, to.parentId)));
});

it('a subrace saved without a list of what its traits made (the desktop app keeps none) is renamed without doubling them', () => {
  const { draft, parentId } = buildSubraceCases().find(c => c.name === 'scores-and-traits')!;
  const made = compileSubraceFields(draft, parentId);
  const { traitOwners, ...saved } = made.homebrewDraft as Record<string, unknown>;
  expect(traitOwners).toBeDefined();
  const renamed = compileSubraceFields({ ...draft, name: 'Far Dwarf' }, parentId, { ...made, homebrewDraft: saved });
  expect(renamed.features.map(f => f.name)).toEqual(made.features.map(f => f.name));
  expect(renamed.resources?.map(x => x.name)).toEqual(made.resources?.map(x => x.name));
});

it('a trait written under the name of one that came with a pack takes its place, once and for good', () => {
  const { draft } = buildRaceCases().find(c => c.name === 'minimal')!;
  const { features: fromPack } = compileRaceFields({ ...draft, traits: [trait('Keel'), trait('Gills')] }, 'x');
  const written = { ...draft, traits: [trait('Gills', { description: 'You breathe water.' })] };
  const once = compileRaceFields(written, 'x', { id: 'x', name: 'Merfolk', features: fromPack });
  expect(once.features.map(f => [f.name, f.description])).toEqual([
    ['Keel', 'Keel'],
    ['Gills', 'You breathe water.'],
  ]);
  expect(compileRaceFields(written, 'x', once).features).toEqual(once.features);
  expect(compileRaceFields(draft, 'x', once).features).toEqual([fromPack[0]]);
});
