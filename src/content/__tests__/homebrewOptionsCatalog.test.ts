import { ownOptionPack } from '../../engine/__tests__/parityOwnOptionScenarios';
import { checkMechanics } from '../../engine/genericMechanics';
import { categoryOf } from '../../engine/genericDefinitions';
import { validatePackageForImport } from '../../engine/packageValidation';
import { registerHomebrewOptions } from '../homebrewOptions';
import { optionLists } from '../homebrewOptionCompile';
import { ALL_SUBCLASSES } from '../subclasses';

afterEach(() => registerHomebrewOptions([]));

it('no two lists of the official classes share an id', () => {
  const lists = optionLists(ALL_SUBCLASSES.map((s, i) => ({ name: `${s.name} ${i}`, from: s })));
  const seen = new Map<string, string>();
  const shared: string[] = [];
  for (const l of lists)
    for (const id of l.ids) {
      if (seen.has(id)) shared.push(`${id}: ${seen.get(id)} / ${l.label}`);
      seen.set(id, l.label);
    }
  expect(shared).toEqual([]);
});

it('travels in a pack that the import takes', () => {
  const { records, text } = ownOptionPack();
  for (const r of records) expect(checkMechanics(r.record, categoryOf(r, []), [])).toEqual([]);
  const result = validatePackageForImport(
    JSON.parse(text),
    new Set(['dnd5e-2014']),
    () => undefined,
    () => false,
    [],
  );
  expect(result.issues.filter(i => i.severity !== 'info')).toEqual([]);
});
