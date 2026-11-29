// Records of the person's own categories (decision 4 of 2026-11-25): read, checked and kept as they came.
// The category is the desktop's own test sample (tests/test_app_schemas.cpp, kOccupation), in the shape its package export writes.
import {
  GenericDefinition,
  backupGenericList,
  genericDefinitionProblems,
  groupByCategory,
  displayName,
  planGenericImport,
  copiedCategoryIds,
  readGenericDefinitions,
  categoryFields,
  describeValue,
  planGenericExport,
  sortGenericImport,
  genericKey,
  genericRowType,
  genericTypeOf,
} from '../genericDefinitions';
import { createBackupPack, createPackageContentPack, validateGrimoirePack } from '../backup';
import { validatePackageForImport } from '../packageValidation';

const OCCUPATION: GenericDefinition = {
  type: 'schema',
  id: 'coc.occupation',
  name: 'coc.occupation',
  rulesetId: 'coc7e',
  record: {
    id: 'coc.occupation',
    rulesetId: 'coc7e',
    label: 'Occupation',
    fields: [
      { id: 'name', kind: 'text', label: 'Name' },
      { id: 'era', kind: 'enum', constraints: { options: ['1920s', 'modern'] } },
      { id: 'skills', kind: 'list', constraints: { itemSchema: 'coc.skill_pick', uniqueBy: 'skill', minItems: 1 } },
      { id: 'restricted', kind: 'boolean', constraints: { optional: true } },
    ],
  },
};
const DILETTANTE: GenericDefinition = {
  type: 'coc.occupation',
  id: 'dilettante',
  name: 'Dilettante',
  rulesetId: 'coc7e',
  record: { id: 'dilettante', name: 'Dilettante', era: '1920s', skills: [{ skill: 'Charm' }], unlisted: { keep: ['me', 1.5] } },
};

describe("genericDefinitionProblems (the desktop's checks and words)", () => {
  it('passes an absent or well-formed list', () => {
    expect(genericDefinitionProblems(undefined)).toEqual([]);
    expect(genericDefinitionProblems([OCCUPATION, DILETTANTE])).toEqual([]);
  });
  it('refuses what the desktop refuses', () => {
    expect(genericDefinitionProblems({})).toEqual(['genericDefinitions must be a list.']);
    expect(genericDefinitionProblems([{ type: 'x', id: 'a' }])).toEqual(['genericDefinitions[0] needs a type, an id and a record.']);
    expect(genericDefinitionProblems([{ type: 'race', id: 'a', record: { id: 'a' } }])).toEqual([
      'genericDefinitions[0]: "race" is a built-in content type and belongs under homebrew, not genericDefinitions.',
    ]);
    expect(genericDefinitionProblems([{ type: 'x', id: 'a', record: { id: 'b' } }])).toEqual([
      'genericDefinitions[0]: the record\'s id does not match "a".',
    ]);
    expect(genericDefinitionProblems([DILETTANTE, DILETTANTE])).toEqual([
      'This package contains more than one "coc.occupation" definition with id "dilettante".',
    ]);
  });
  it('keeps a colon in a type apart from one in an id: the stored key encodes the type', () => {
    expect(
      genericDefinitionProblems([
        { type: 'a:b', id: 'c', record: { id: 'c' } },
        { type: 'a', id: 'b:c', record: { id: 'b:c' } },
      ]),
    ).toEqual([]);
    expect(genericKey({ type: 'a:b', id: 'c' })).not.toBe(genericKey({ type: 'a', id: 'b:c' }));
    expect(genericTypeOf(genericRowType('a:b'))).toBe('a:b');
    expect(genericTypeOf('generic:50%off')).toBe('50%off'); // written before encoding: read as it is, never thrown
    expect(genericRowType('coc.occupation')).toBe('generic:coc.occupation'); // a desktop category id is written as it is
  });
  it('does not take a name from the object prototype for a built-in type', () => {
    expect(genericDefinitionProblems([{ type: 'toString', id: 'a', record: { id: 'a' } }])).toEqual([]);
  });
});

describe('readGenericDefinitions', () => {
  it('names an entry from the entry, then the record, then the id, and keeps the record untouched', () => {
    const [a, b, c] = readGenericDefinitions([
      { type: 't', id: 'a', name: 'Entry', record: { id: 'a', name: 'Record' } },
      { type: 't', id: 'b', record: { id: 'b', name: 'Record B' } },
      { type: 't', id: 'c', record: { id: 'c', deep: { x: [1, 2] } } },
    ]);
    expect([a.name, b.name, c.name]).toEqual(['Entry', 'Record B', 'c']);
    expect(c.record).toEqual({ id: 'c', deep: { x: [1, 2] } });
    expect('rulesetId' in c).toBe(false);
  });
});

describe('backupGenericList', () => {
  it("reads a desktop backup's records under `desktop`, a phone backup's at the top level", () => {
    expect(backupGenericList({ desktop: { genericDefinitions: [OCCUPATION] }, genericDefinitions: [DILETTANTE] })).toEqual([OCCUPATION]);
    expect(backupGenericList({ desktop: { genericDefinitions: [] }, genericDefinitions: [DILETTANTE] })).toEqual([DILETTANTE]);
    expect(backupGenericList({})).toBeUndefined();
  });
});

describe("an import of records of the person's own categories", () => {
  const changed: GenericDefinition = { ...DILETTANTE, name: 'Dilettante (revised)', record: { ...DILETTANTE.record, era: 'modern' } };
  const fresh: GenericDefinition = {
    ...DILETTANTE,
    id: 'antiquarian',
    name: 'Antiquarian',
    record: { id: 'antiquarian', name: 'Antiquarian' },
  };

  it('sorts into new, identical and conflicting', () => {
    const sort = sortGenericImport([OCCUPATION, changed, fresh], [OCCUPATION, DILETTANTE]);
    expect(sort.fresh).toEqual([fresh]);
    expect(sort.identical).toEqual([OCCUPATION]);
    expect(sort.conflicts).toEqual([
      { type: 'coc.occupation', id: 'dilettante', localName: 'Dilettante', incomingName: 'Dilettante (revised)' },
    ]);
  });
  it('saves the new ones, and a conflict only when replaced', () => {
    const sort = sortGenericImport([OCCUPATION, changed, fresh], [OCCUPATION, DILETTANTE]);
    expect(planGenericImport(sort, () => undefined)).toEqual([fresh]);
    expect(planGenericImport(sort, key => (key === genericKey(DILETTANTE) ? 'replace' : undefined))).toEqual([changed, fresh]);
    // a copy: a new id, written into the record too; the local record stays as it is
    const copied = planGenericImport(
      sort,
      () => 'copy',
      id => `${id}_copy_x`,
    );
    expect(copied.map(d => [d.id, d.record.id, d.name])).toEqual([
      ['dilettante_copy_x', 'dilettante_copy_x', 'Dilettante (revised)'],
      ['antiquarian', 'antiquarian', 'Antiquarian'],
    ]);
  });
  it("a category imported as a copy takes the package's records of it along, under the copy's id (backlog 2/03)", () => {
    const revised: GenericDefinition = { ...OCCUPATION, record: { ...OCCUPATION.record, label: 'Occupation (revised)' } };
    const same = { ...DILETTANTE }; // identical to the local one, so not asked about
    const sort = sortGenericImport([revised, changed, fresh], [OCCUPATION, DILETTANTE]);
    const plan = planGenericImport(
      sort,
      key => (key === genericKey(revised) ? 'copy' : undefined), // the record's own conflict is left as Keep Local
      id => `${id}_copy_x`,
    );
    expect(plan.map(d => [d.type, d.id, d.record.id])).toEqual([
      ['schema', 'coc.occupation_copy_x', 'coc.occupation_copy_x'],
      ['coc.occupation_copy_x', 'dilettante', 'dilettante'],
      ['coc.occupation_copy_x', 'antiquarian', 'antiquarian'],
    ]);
    // the summary reads which categories went as copies, so their records count as neither kept nor skipped
    expect(copiedCategoryIds(sort, key => (key === genericKey(revised) ? 'copy' : undefined))).toEqual(new Set(['coc.occupation']));
    expect(copiedCategoryIds(sort, () => 'copy')).toEqual(new Set(['coc.occupation'])); // a record's own copy is not a category's
    expect(copiedCategoryIds(sort, () => undefined)).toEqual(new Set());
    // a record identical to the local one goes with the copy too; the local category and its records stay as they are
    const sameSort = sortGenericImport([revised, same], [OCCUPATION, DILETTANTE]);
    expect(
      planGenericImport(
        sameSort,
        () => 'copy',
        id => `${id}_copy_x`,
      ).map(d => genericKey(d)),
    ).toEqual([
      genericKey({ type: 'schema', id: 'coc.occupation_copy_x' }),
      genericKey({ type: 'coc.occupation_copy_x', id: 'dilettante' }),
    ]);
  });
});

describe('a category imported as a copy, and the categories that point at it', () => {
  it("moves the package's pointers at it (an object's or a reference's schema, a list's itemSchema, a choice's value schema) to the copy", () => {
    const revised: GenericDefinition = {
      ...OCCUPATION,
      record: {
        ...OCCUPATION.record,
        fields: [
          ...(OCCUPATION.record.fields as unknown[]),
          { id: 'mentor', kind: 'reference', constraints: { schema: 'coc.occupation' } },
        ],
      },
    };
    const career: GenericDefinition = {
      type: 'schema',
      id: 'coc.career',
      name: 'coc.career',
      record: {
        id: 'coc.career',
        fields: [
          { id: 'name', kind: 'text' },
          { id: 'jobs', kind: 'list', constraints: { itemSchema: 'coc.occupation' } },
          { id: 'first', kind: 'object', constraints: { schema: 'coc.occupation', optional: true } },
          { id: 'pick', kind: 'fixed_or_choice', constraints: { valueKind: 'object', valueConstraints: { schema: 'coc.occupation' } } },
          { id: 'skills', kind: 'list', constraints: { itemSchema: 'coc.skill_pick' } },
        ],
      },
    };
    const sort = sortGenericImport([revised, career], [OCCUPATION]);
    const plan = planGenericImport(
      sort,
      () => 'copy',
      id => `${id}_copy_x`,
    );
    const copy = plan.find(d => d.id === 'coc.occupation_copy_x')!;
    const pointers = (d: GenericDefinition) =>
      (
        d.record.fields as { id: string; constraints?: { schema?: string; itemSchema?: string; valueConstraints?: { schema?: string } } }[]
      ).map(f => f.constraints?.schema ?? f.constraints?.itemSchema ?? f.constraints?.valueConstraints?.schema ?? null);
    // the copy's own pointer at itself goes with it; a pointer at a category that was not copied stays
    expect(pointers(copy)).toEqual([null, null, 'coc.skill_pick', null, 'coc.occupation_copy_x']);
    expect(pointers(plan.find(d => d.id === 'coc.career')!)).toEqual([
      null,
      'coc.occupation_copy_x',
      'coc.occupation_copy_x',
      'coc.occupation_copy_x',
      'coc.skill_pick',
    ]);
    // the local category is not touched, and nothing is moved when nothing is copied
    expect(OCCUPATION.record.fields).toHaveLength(4);
    expect(planGenericImport(sort, () => 'keep_local').find(d => d.id === 'coc.career')).toBe(career);
  });
});

describe('groupByCategory', () => {
  it('lists the category definitions first, then each category under its label', () => {
    const groups = groupByCategory([DILETTANTE, OCCUPATION]);
    expect(groups.map(g => g.label)).toEqual(['Categories', 'Occupation']);
    expect(groupByCategory([DILETTANTE], [])[0].label).toBe('coc.occupation');
  });
  it("a person's own game is under Rulesets, named by its label, as on the desktop (decision 6)", () => {
    const game: GenericDefinition = {
      type: 'ruleset',
      id: 'sea_dogs',
      name: 'sea_dogs',
      record: { id: 'sea_dogs', label: 'Sea Dogs', gameId: 'sea_dogs' },
    };
    const [group] = groupByCategory([game]);
    expect(group.label).toBe('Rulesets');
    expect(displayName(group.entries[0], [])).toBe('Sea Dogs');
  });
});

describe('the pack format keeps them', () => {
  it('is no longer refused, and a package or a backup carries them only when there are some', () => {
    expect(
      validateGrimoirePack({ formatVersion: 1, packType: 'content-pack', characters: [], genericDefinitions: [OCCUPATION] }),
    ).toBeNull();
    expect(createPackageContentPack({}, [], { name: 'P' }, null, '1', [OCCUPATION, DILETTANTE]).genericDefinitions).toEqual([
      OCCUPATION,
      DILETTANTE,
    ]);
    expect('genericDefinitions' in createPackageContentPack({}, [], { name: 'P' }, null, '1')).toBe(false);
    expect(createBackupPack([], {}, null, '1', [DILETTANTE]).genericDefinitions).toEqual([DILETTANTE]);
    expect('genericDefinitions' in createBackupPack([], {}, null, '1')).toBe(false);
  });
  it('an import blocks a malformed entry, checks records against their category, and tells which it could not check', () => {
    const bad = validatePackageForImport(
      { ...createPackageContentPack({}, [], { name: 'P' }, null, '1'), genericDefinitions: [{ type: 'x' }] },
      new Set(),
      () => undefined,
    );
    expect(bad.blocking).toEqual(['genericDefinitions[0] needs a type, an id and a record.']);
    const good = validatePackageForImport(
      createPackageContentPack({}, [], { name: 'P' }, null, '1', [OCCUPATION, DILETTANTE]),
      new Set(['coc7e']),
      () => undefined,
    );
    // OCCUPATION's skills are shaped by coc.skill_pick, which neither the package nor the device has: refused, as on the desktop
    expect(good.blocking).toEqual([
      'category "coc.occupation" cannot be used: it points at a schema that does not exist.',
      'generic "coc.occupation" "dilettante": its category cannot be used: it points at a schema that does not exist.',
    ]);
    const unchecked = validatePackageForImport(
      createPackageContentPack({}, [], { name: 'P' }, null, '1', [DILETTANTE]),
      new Set(['coc7e']),
      () => undefined,
    );
    expect(unchecked.blocking).toEqual([]);
    expect(unchecked.issues.map(i => i.message)).toEqual([
      'This package includes content of type coc.occupation, which this build has no schema to check. It will be imported as the package carries it and its data preserved, but it has not been validated.',
    ]);
  });
});

describe('showing a record', () => {
  it("reads a category's fields with their labels, kinds and whether they are optional", () => {
    expect(categoryFields(OCCUPATION).map(f => [f.id, f.label, f.kind, f.optional])).toEqual([
      ['name', 'Name', 'text', false],
      ['era', 'era', 'enum', false],
      ['skills', 'skills', 'list', false],
      ['restricted', 'restricted', 'boolean', true],
    ]);
    expect(categoryFields(undefined)).toEqual([]);
  });
  it('writes a value as plain text', () => {
    expect(describeValue(true)).toBe('Yes');
    expect(describeValue(null)).toBe('—');
    expect(describeValue(['a', 2])).toBe('a, 2');
    expect(describeValue({ min: 1, max: 2 })).toBe('min: 1\nmax: 2');
    expect(describeValue([{ skill: 'Charm', points: 5 }])).toBe('• skill: Charm\n  points: 5');
    expect(describeValue({ skills: [{ skill: 'Art' }] })).toBe('skills: \n  • skill: Art');
  });
});

describe('what a package carries for picked records (planGenericExport)', () => {
  const PICK: GenericDefinition = {
    type: 'schema',
    id: 'coc.skill_pick',
    name: 'coc.skill_pick',
    record: { id: 'coc.skill_pick', fields: [{ id: 'skill', kind: 'text' }] },
  };
  const local = [OCCUPATION, PICK, DILETTANTE];

  it('a record brings its category, and the category brings the shapes its fields use', () => {
    const plan = planGenericExport([genericKey(DILETTANTE)], local);
    expect(plan.selected).toEqual([DILETTANTE]);
    expect(plan.dependencies.map(d => [d.id, d.requiredBy])).toEqual([
      ['coc.occupation', ['Dilettante']],
      ['coc.skill_pick', ['Occupation']],
    ]);
    expect(plan.missing).toEqual([]);
  });
  it('a picked category is not also a dependency, and a key no longer here is reported', () => {
    const plan = planGenericExport([genericKey(OCCUPATION), genericKey(DILETTANTE), 'generic:coc.occupation:gone'], local);
    expect(plan.selected.map(d => d.id)).toEqual(['coc.occupation', 'dilettante']);
    expect(plan.dependencies.map(d => d.id)).toEqual(['coc.skill_pick']);
    expect(plan.missing).toEqual(['generic:coc.occupation:gone']);
  });
  it('a category this device does not have (one the desktop ships) is left out quietly', () => {
    const plan = planGenericExport([genericKey(DILETTANTE)], [DILETTANTE]);
    expect(plan.dependencies).toEqual([]);
  });
});
