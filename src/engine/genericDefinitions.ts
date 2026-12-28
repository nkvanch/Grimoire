// src/engine/genericDefinitions.ts
// Records of the person's own categories (decision 4 of 2026-11-25: keep, show and edit them on the phone). A category is a record of
// type "schema"; a record of that category has the category's id as its type. They travel in a package's top-level `genericDefinitions`
// list, each entry {type, id, name, rulesetId?, record}: the desktop's format (core/homebrew/PackageImport.h, HomebrewLibrary.cpp).
// The phone keeps each record as it came. It does not check a record against its category on import, as the desktop does.
import type { ContentCacheType } from './contentRecords';
import { deepDiff } from './diff';
import { RULESET_RECORD_TYPE } from './dmSide';

export type GenericDefinition = {
  type: string;
  id: string;
  name: string;
  rulesetId?: string;
  record: Record<string, unknown>;
};

/** The type of a record that defines a category (the desktop's kSchemaRecordType). */
export const SCHEMA_RECORD_TYPE = 'schema';

/** How the homebrew table and an installed pack's itemRefs name the type of such a record: never one of the built-in types. The
 *  category is written encoded, so it holds no ':' and the key "generic:<category>:<id>" always splits one way. */
export type GenericRowType = `generic:${string}`;
export const genericRowType = (type: string): GenericRowType => `generic:${encodeURIComponent(type)}`;
export const isGenericRowType = (type: string): type is GenericRowType => type.startsWith('generic:');
/** The category a "generic:<category>" row type names. */
export function genericTypeOf(row: GenericRowType): string {
  const written = row.slice('generic:'.length);
  try {
    return decodeURIComponent(written);
  } catch {
    return written; // written before categories were encoded (a lone '%'): read as it is rather than throw on a screen
  }
}
/** The key a record goes by in an import's choices and a pack's itemRefs ("generic:<category>:<id>"). */
export const genericKey = (d: { type: string; id: string }): string => `${genericRowType(d.type)}:${d.id}`;

// a Record, so adding a built-in type without listing it here does not compile
const BUILT_IN: Record<ContentCacheType, true> = {
  race: true,
  subrace: true,
  class: true,
  subclass: true,
  spell: true,
  background: true,
  feature: true,
  item: true,
  feat: true,
  monster: true,
  condition: true,
  spellList: true,
};
const isBuiltIn = (type: string) => Object.prototype.hasOwnProperty.call(BUILT_IN, type);

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What is wrong with a package's `genericDefinitions`, in the desktop's words (PackageImport.cpp). Empty = fine or absent. */
export function genericDefinitionProblems(list: unknown): string[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return ['genericDefinitions must be a list.'];
  const problems: string[] = [];
  const seen = new Set<string>();
  list.forEach((entry: unknown, index) => {
    const at = `genericDefinitions[${index}]`;
    const e = isObject(entry) ? entry : {};
    const type = text(e.type),
      id = text(e.id);
    if (!type || !id || !isObject(e.record)) {
      problems.push(`${at} needs a type, an id and a record.`);
      return;
    }
    if (isBuiltIn(type)) {
      problems.push(`${at}: "${type}" is a built-in content type and belongs under homebrew, not genericDefinitions.`);
      return;
    }
    if (text(e.record.id) !== id) {
      problems.push(`${at}: the record's id does not match "${id}".`);
      return;
    }
    const key = genericKey({ type, id });
    if (seen.has(key)) problems.push(`This package contains more than one "${type}" definition with id "${id}".`);
    seen.add(key);
  });
  return problems;
}

/** The entries of a list genericDefinitionProblems passed, each with a name (the desktop always writes one; a file made by hand may not). */
export function readGenericDefinitions(list: unknown): GenericDefinition[] {
  if (!Array.isArray(list)) return [];
  return (list as Record<string, unknown>[]).map(e => {
    const record = e.record as Record<string, unknown>;
    const rulesetId = text(e.rulesetId);
    return {
      type: text(e.type),
      id: text(e.id),
      name: text(e.name) || text(record.name) || text(e.id),
      ...(rulesetId ? { rulesetId } : {}),
      record,
    };
  });
}

/** A backup's records: the desktop puts its own in `desktop.genericDefinitions` (core/app/Backup.cpp), a phone at the top level. */
export function backupGenericList(pack: unknown): unknown {
  const desktop = isObject(pack) && isObject(pack.desktop) ? pack.desktop.genericDefinitions : undefined;
  if (Array.isArray(desktop) && desktop.length > 0) return desktop;
  return isObject(pack) ? pack.genericDefinitions : undefined;
}

export type GenericConflict = { type: string; id: string; localName: string; incomingName: string };
export type GenericImportSort = {
  /** Not on this device yet. */
  fresh: GenericDefinition[];
  /** On this device already, exactly the same: skipped without a question. */
  identical: GenericDefinition[];
  /** On this device already and different: kept unless the person chooses Replace. */
  conflicts: GenericConflict[];
  incoming: GenericDefinition[];
};

export function sortGenericImport(incoming: GenericDefinition[], local: readonly GenericDefinition[]): GenericImportSort {
  const byKey = new Map(local.map(d => [genericKey(d), d]));
  const out: GenericImportSort = { fresh: [], identical: [], conflicts: [], incoming };
  for (const d of incoming) {
    const mine = byKey.get(genericKey(d));
    if (!mine) out.fresh.push(d);
    else if (deepDiff(mine, d) === undefined) out.identical.push(d);
    else out.conflicts.push({ type: d.type, id: d.id, localName: mine.name, incomingName: d.name });
  }
  return out;
}

export type GenericResolution = 'keep_local' | 'replace' | 'copy';

/** A copy's id: the record's own id, "_copy_" and a part unique to this import (the desktop's copyIdFrom; it never holds a ':'). */
export const genericCopyId = (id: string): string =>
  `${id}_copy_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.replace(/:/g, '');

/** The categories an import copies (Import As Copy chosen for a category); the package's records of each go with the copy, so the
 *  import's summary counts none of them as kept or already installed (the desktop counts them the same way). */
export const copiedCategoryIds = (sort: GenericImportSort, choose: (key: string) => GenericResolution | undefined): Set<string> =>
  new Set(sort.conflicts.filter(c => c.type === SCHEMA_RECORD_TYPE && choose(genericKey(c)) === 'copy').map(c => c.id));

/** What an import saves: every fresh record, each conflict the person chose to replace, and each one they chose to import as a copy,
 *  under a new id (its `id` member too). A conflict with no choice keeps the local record. A category imported as a copy takes the
 *  package's records of it along, under the copy's id as their type (backlog 2/03; the desktop's planImport did not): under a new
 *  category nothing can clash, so each goes there whatever was chosen for it, and the local ones stay as they are. */
export function planGenericImport(
  sort: GenericImportSort,
  choose: (key: string) => GenericResolution | undefined,
  newId: (id: string) => string = genericCopyId,
): GenericDefinition[] {
  const chosen = new Map(sort.conflicts.map(c => [genericKey(c), choose(genericKey(c)) ?? 'keep_local'] as const));
  const copiedCategory = new Map([...copiedCategoryIds(sort, choose)].map(id => [id, newId(id)] as const));
  return planEntries(sort, chosen, copiedCategory, newId).map(d => repointAtCopies(d, copiedCategory));
}

/** A category of the package with every pointer at a copied category (the pointers categoriesPointedAt reads) moved to the copy:
 *  the package's categories were written against the package's version, which is now the copy. Others are returned as they are. */
function repointAtCopies(d: GenericDefinition, copies: ReadonlyMap<string, string>): GenericDefinition {
  if (d.type !== SCHEMA_RECORD_TYPE || copies.size === 0 || !Array.isArray(d.record.fields)) return d;
  const to = (v: unknown) => (typeof v === 'string' && copies.get(v)) || v;
  const moved = (c: Record<string, unknown>, key: string) => (key in c ? { [key]: to(c[key]) } : {});
  const fields = d.record.fields.map(f => {
    if (!isObject(f) || !isObject(f.constraints)) return f;
    const c = f.constraints;
    const inner = isObject(c.valueConstraints)
      ? { valueConstraints: { ...c.valueConstraints, ...moved(c.valueConstraints, 'schema') } }
      : {};
    return { ...f, constraints: { ...c, ...moved(c, 'schema'), ...moved(c, 'itemSchema'), ...inner } };
  });
  return JSON.stringify(fields) === JSON.stringify(d.record.fields) ? d : { ...d, record: { ...d.record, fields } };
}

function planEntries(
  sort: GenericImportSort,
  chosen: ReadonlyMap<string, GenericResolution>,
  copiedCategory: ReadonlyMap<string, string>,
  newId: (id: string) => string,
): GenericDefinition[] {
  return sort.incoming.flatMap(d => {
    const copyType = copiedCategory.get(d.type);
    if (copyType) return [{ ...d, type: copyType }];
    const copyId = d.type === SCHEMA_RECORD_TYPE ? copiedCategory.get(d.id) : undefined;
    if (copyId) return [{ ...d, id: copyId, record: { ...d.record, id: copyId } }];
    if (sort.fresh.includes(d)) return [d];
    const choice = chosen.get(genericKey(d));
    if (choice === 'replace') return [d];
    if (choice !== 'copy') return [];
    const id = newId(d.id);
    return [{ ...d, id, record: { ...d.record, id } }];
  });
}

/** What a person calls a category: its definition's label, else its id. The definitions themselves are "Category". */
export function categoryLabel(type: string, known: readonly GenericDefinition[]): string {
  if (type === SCHEMA_RECORD_TYPE) return 'Category';
  if (type === RULESET_RECORD_TYPE) return 'Ruleset'; // a person's own game (decision 6), named as the desktop names it
  const definition = known.find(d => d.type === SCHEMA_RECORD_TYPE && d.id === type) ?? BUILT_IN_CATEGORIES.find(d => d.id === type);
  return text(definition?.record.label) || type;
}

/** How a record is named on screen: a category definition by its label (the desktop names that record by its id), any other by its name. */
export function displayName(d: GenericDefinition, known: readonly GenericDefinition[]): string {
  if (d.type === RULESET_RECORD_TYPE) return text(d.record.label) || d.name;
  return d.type === SCHEMA_RECORD_TYPE ? categoryLabel(d.id, [d, ...known]) : d.name;
}

/** A heading over a category's records: the definitions themselves are "Categories". */
export const groupHeading = (type: string, known: readonly GenericDefinition[]): string =>
  type === SCHEMA_RECORD_TYPE ? 'Categories' : type === RULESET_RECORD_TYPE ? 'Rulesets' : categoryLabel(type, known);

export type CategoryGroup = { type: string; label: string; entries: GenericDefinition[] };

/** Records grouped by category: the category definitions first, then each category by label, every group sorted by name.
 *  `known` names the categories (the records themselves, plus any already on the device). */
export function groupByCategory(list: readonly GenericDefinition[], known: readonly GenericDefinition[] = list): CategoryGroup[] {
  const groups = new Map<string, GenericDefinition[]>();
  for (const d of list) groups.set(d.type, [...(groups.get(d.type) ?? []), d]);
  return [...groups.entries()]
    .map(([type, entries]) => ({
      type,
      label: groupHeading(type, known),
      entries: [...entries].sort((a, b) => displayName(a, known).localeCompare(displayName(b, known))),
    }))
    .sort((a, b) => (a.type === SCHEMA_RECORD_TYPE ? -1 : b.type === SCHEMA_RECORD_TYPE ? 1 : a.label.localeCompare(b.label)));
}

/** The definition of a record's category, if it is on this device (a category definition's own category is not a record). */
export function categoryOf(d: { type: string }, known: readonly GenericDefinition[]): GenericDefinition | undefined {
  return (
    known.find(k => k.type === SCHEMA_RECORD_TYPE && k.id === d.type) ??
    BUILT_IN_CATEGORIES.find(s => s.id === d.type) ??
    BUILT_IN_SHAPES.find(s => s.id === d.type)
  );
}

const shape = (id: string, fields: unknown[], extra: Record<string, unknown> = {}): GenericDefinition => ({
  type: SCHEMA_RECORD_TYPE,
  id,
  name: id,
  record: { id, version: 1, ...extra, fields },
});
const OPTIONAL = { optional: true };
/** The shapes the desktop ships for every category to use (core/ruleset/dnd5e/Dnd5eSchemasV2.cpp): a record's `choices` (std.choice,
 *  what each produces: std.value_contract) and a requirement tree (std.requirement). Never records, never listed; known so a record
 *  that uses them can be checked and edited inside. */
export const BUILT_IN_SHAPES: readonly GenericDefinition[] = [
  shape('std.value_contract', [
    { id: 'kind', kind: 'text' },
    { id: 'constraints', kind: 'opaque', constraints: OPTIONAL },
  ]),
  shape('std.choice', [
    { id: 'id', kind: 'text' },
    { id: 'prompt', kind: 'text', constraints: OPTIONAL },
    { id: 'output', kind: 'object', constraints: { schema: 'std.value_contract' } },
  ]),
  shape(
    'std.requirement',
    [
      { id: 'id', kind: 'text', constraints: OPTIONAL },
      { id: 'predicate', kind: 'text', constraints: OPTIONAL },
      { id: 'combine', kind: 'enum', constraints: { options: ['all', 'any', 'not'], optional: true } },
      { id: 'parameters', kind: 'opaque', constraints: OPTIONAL },
      { id: 'children', kind: 'list', constraints: { itemSchema: 'std.requirement', optional: true } },
    ],
    { requireAnyOf: [['predicate', 'children']] },
  ),
  ...dnd5eV2Shapes(),
];

/** The desktop's v2 class and race shapes (Dnd5eSchemasV2.cpp kHealth to kRace), member for member: a record of `dnd5e.class.v2` or
 *  `dnd5e.race.v2` is checked as there, its requirement trees and custom spell learning by checkMechanics (genericMechanics.ts). */
function dnd5eV2Shapes(): GenericDefinition[] {
  const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const v2 = { rulesetId: 'dnd5e', version: 2 };
  const hp = { valueKind: 'formula', valueConstraints: { variables: ['con_modifier', 'level', 'hit_die'], min: 1 }, optional: true };
  const requirement = {
    schema: 'std.requirement',
    mechanicKind: 'requirement_predicate',
    mechanicOperatorKey: 'predicate',
    mechanicChildrenKey: 'children',
    optional: true,
  };
  const opaque = (id: string) => ({ id, kind: 'opaque', constraints: OPTIONAL });
  const texts = (id: string) => ({ id, kind: 'list', constraints: { itemKind: 'text', optional: true } });
  const opaques = (id: string) => ({ id, kind: 'list', constraints: { itemKind: 'opaque', optional: true } });
  return [
    shape(
      'dnd5e.class.v2.health',
      [
        { id: 'hitDie', kind: 'number', constraints: { integer: true, min: 1 } },
        { id: 'hpAbility', kind: 'enum', constraints: { options: ABILITIES, optional: true } },
        { id: 'startingHp', kind: 'fixed_or_choice', constraints: hp },
        { id: 'hpPerLevel', kind: 'fixed_or_choice', constraints: hp },
      ],
      v2,
    ),
    shape(
      'dnd5e.class.v2.equipment_entry',
      [
        { id: 'item', kind: 'text' },
        { id: 'qty', kind: 'number', constraints: { integer: true, min: 1 } },
      ],
      v2,
    ),
    shape(
      'dnd5e.class.v2.equipment_package',
      [
        { id: 'id', kind: 'text' },
        { id: 'label', kind: 'text', constraints: OPTIONAL },
        { id: 'items', kind: 'list', constraints: { itemSchema: 'dnd5e.class.v2.equipment_entry' } },
      ],
      v2,
    ),
    shape(
      'dnd5e.class.v2.equipment_alternative',
      [
        { id: 'id', kind: 'text' },
        { id: 'label', kind: 'text', constraints: OPTIONAL },
        { id: 'choose', kind: 'number', constraints: { integer: true, min: 1, optional: true } },
        { id: 'options', kind: 'list', constraints: { itemSchema: 'dnd5e.class.v2.equipment_package', uniqueBy: 'id', minItems: 2 } },
      ],
      v2,
    ),
    shape(
      'dnd5e.class.v2.equipment',
      [
        { id: 'fixed', kind: 'list', constraints: { itemSchema: 'dnd5e.class.v2.equipment_entry', optional: true } },
        { id: 'packages', kind: 'list', constraints: { itemSchema: 'dnd5e.class.v2.equipment_package', uniqueBy: 'id', optional: true } },
        {
          id: 'alternatives',
          kind: 'list',
          constraints: { itemSchema: 'dnd5e.class.v2.equipment_alternative', uniqueBy: 'id', optional: true },
        },
        { id: 'wealth', kind: 'formula', constraints: OPTIONAL },
      ],
      v2,
    ),
    // "custom" learning is written in customLearning, which may only be a manual instruction: the app never pretends to run it
    shape(
      'dnd5e.class.v2.casting',
      [
        { id: 'id', kind: 'text' },
        { id: 'style', kind: 'enum', constraints: { options: ['full', 'half', 'pact'], optional: true } },
        {
          id: 'ability',
          kind: 'fixed_or_choice',
          constraints: { valueKind: 'enum', valueConstraints: { options: ABILITIES }, optional: true },
        },
        {
          id: 'learningModel',
          kind: 'enum',
          constraints: { options: ['known', 'spellbook_prepared', 'full_list_prepared', 'custom'], optional: true },
        },
        { id: 'customLearning', kind: 'object', constraints: { mechanicKind: 'casting_learning', optional: true } },
        { id: 'ritualCasting', kind: 'enum', constraints: { options: ['known', 'prepared', 'spellbook'], optional: true } },
        { id: 'startLevel', kind: 'number', constraints: { integer: true, min: 1, optional: true } },
        opaque('spellListSource'),
      ],
      v2,
    ),
    shape(
      'dnd5e.class.v2',
      [
        { id: 'id', kind: 'text' },
        { id: 'name', kind: 'text' },
        { id: 'description', kind: 'text', constraints: OPTIONAL },
        { id: 'rulesetId', kind: 'text', constraints: OPTIONAL },
        { id: 'equipmentNotes', kind: 'text', constraints: OPTIONAL },
        { id: 'health', kind: 'object', constraints: { schema: 'dnd5e.class.v2.health' } },
        { id: 'savingThrows', kind: 'list', constraints: { itemKind: 'enum', itemConstraints: { options: ABILITIES }, optional: true } },
        texts('armorProfs'),
        texts('weaponProfs'),
        texts('toolProfs'),
        { id: 'asiLevels', kind: 'list', constraints: { itemKind: 'number', optional: true } },
        { id: 'startingEquipment', kind: 'object', constraints: { schema: 'dnd5e.class.v2.equipment', optional: true } },
        { id: 'casting', kind: 'list', constraints: { itemSchema: 'dnd5e.class.v2.casting', uniqueBy: 'id', optional: true } },
        { id: 'choices', kind: 'list', constraints: { itemSchema: 'std.choice', uniqueBy: 'id', optional: true } },
        { id: 'parentClass', kind: 'reference', constraints: { schema: 'dnd5e.class.v2', optional: true } },
        { id: 'entryRequirements', kind: 'object', constraints: requirement },
        { id: 'multiclassEntryRequirements', kind: 'object', constraints: requirement },
        opaque('levelFeatures'),
        opaque('levelChoices'),
        opaque('multiclassProficiencies'),
        opaques('features'),
        opaque('rawProgression'),
        opaque('origin'),
        opaque('provenance'),
        { id: 'srd', kind: 'boolean', constraints: OPTIONAL },
      ],
      v2,
    ),
    shape(
      'dnd5e.race.v2',
      [
        { id: 'id', kind: 'text' },
        { id: 'name', kind: 'text' },
        { id: 'features', kind: 'list', constraints: { itemKind: 'opaque' } },
        { id: 'description', kind: 'text', constraints: OPTIONAL },
        { id: 'rulesetId', kind: 'text', constraints: OPTIONAL },
        { id: 'age', kind: 'text', constraints: OPTIONAL },
        opaque('ageMechanics'),
        { id: 'creatureType', kind: 'text', constraints: OPTIONAL },
        {
          id: 'size',
          kind: 'fixed_or_choice',
          constraints: {
            valueKind: 'enum',
            valueConstraints: { options: ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'] },
            optional: true,
          },
        },
        {
          id: 'languages',
          kind: 'fixed_or_choice',
          constraints: { valueKind: 'list', valueConstraints: { itemKind: 'text' }, optional: true },
        },
        { id: 'parentRace', kind: 'reference', constraints: { schema: 'dnd5e.race.v2', optional: true } },
        { id: 'choices', kind: 'list', constraints: { itemSchema: 'std.choice', uniqueBy: 'id', optional: true } },
        opaques('subraces'),
        opaques('resources'),
        opaques('pendingChoices'),
        opaque('ancestryChoice'),
        opaque('flexibleAsi'),
        opaque('origin'),
        opaque('homebrewDraft'),
        opaque('provenance'),
        { id: 'subracesOptional', kind: 'boolean', constraints: OPTIONAL },
        { id: 'srd', kind: 'boolean', constraints: OPTIONAL },
      ],
      v2,
    ),
  ];
}

const OWN_OPTION_FIELDS = [
  { id: 'id', kind: 'text' },
  { id: 'name', kind: 'text' },
  { id: 'description', kind: 'text', constraints: OPTIONAL },
  { id: 'minLevel', kind: 'number', constraints: { integer: true, min: 1, max: 20, optional: true } },
  { id: 'feature', kind: 'opaque', constraints: OPTIONAL },
  { id: 'homebrewDraft', kind: 'opaque', constraints: OPTIONAL },
];

/** The categories the desktop ships for the game's vocabulary (Dnd5eSchemasV2.cpp kSkill, kTool, kLanguage, kWeaponType): a pack adds
 *  skills, tools, languages and weapon types as records of these (decision 5; content/vocabulary.ts merges them). Known here so such
 *  records are checked, shown under their names and edited; they are not records themselves. */
export const BUILT_IN_CATEGORIES: readonly GenericDefinition[] = [
  shape(
    'dnd5e.skill',
    [
      { id: 'id', kind: 'text' },
      { id: 'name', kind: 'text' },
      { id: 'ability', kind: 'enum', constraints: { options: ['str', 'dex', 'con', 'int', 'wis', 'cha'] } },
    ],
    { rulesetId: 'dnd5e', label: 'Skill' },
  ),
  shape(
    'dnd5e.tool',
    [
      { id: 'id', kind: 'text' },
      { id: 'name', kind: 'text' },
      { id: 'group', kind: 'text' },
    ],
    { rulesetId: 'dnd5e', label: 'Tool' },
  ),
  shape(
    'dnd5e.language',
    [
      { id: 'id', kind: 'text' },
      { id: 'name', kind: 'text' },
      { id: 'group', kind: 'text' },
    ],
    { rulesetId: 'dnd5e', label: 'Language' },
  ),
  shape(
    'dnd5e.weapon_type',
    [
      { id: 'id', kind: 'text' },
      { id: 'name', kind: 'text' },
      { id: 'martial', kind: 'boolean' },
      { id: 'ranged', kind: 'boolean' },
    ],
    { rulesetId: 'dnd5e', label: 'Weapon type' },
  ),
  // an infusion, and an option added to lists a class picks from (content/homebrewOptions.ts reads them)
  shape('dnd5e.infusion', [...OWN_OPTION_FIELDS, { id: 'itemType', kind: 'text', constraints: OPTIONAL }], {
    rulesetId: 'dnd5e',
    label: 'Infusion',
  }),
  shape('dnd5e.option', [...OWN_OPTION_FIELDS, { id: 'lists', kind: 'list', constraints: { itemKind: 'text' } }], {
    rulesetId: 'dnd5e',
    label: 'Class option',
  }),
];

export type CategoryField = { id: string; label: string; kind: string; optional: boolean; constraints: Record<string, unknown> };

/** A category definition's fields, as the desktop's SchemaField (id, label, kind, constraints); an entry without an id is left out. */
export function categoryFields(category: GenericDefinition | undefined): CategoryField[] {
  const fields = category?.record.fields;
  if (!Array.isArray(fields)) return [];
  return fields.filter(isObject).flatMap(f => {
    const id = text(f.id);
    if (!id) return [];
    const constraints = isObject(f.constraints) ? f.constraints : {};
    return [{ id, label: text(f.label) || id, kind: text(f.kind), optional: constraints.optional === true, constraints }];
  });
}

/** A value as plain text for reading: lists joined, members as "name: value", nothing shown as a dash. */
export function describeValue(value: unknown, indent = ''): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '—';
    if (value.every(v => typeof v !== 'object' || v === null)) return value.map(v => describeValue(v)).join(', ');
    // each item on its own line; at the top there is no "name:" before the list, so no line break before its first item
    const lines = value.map(v => `\n${indent}• ${describeValue(v, `${indent}  `).trimStart()}`).join('');
    return indent === '' ? lines.slice(1) : lines;
  }
  const members = Object.entries(value);
  if (members.length === 0) return '—';
  return members.map(([k, v], i) => `${i === 0 ? '' : `\n${indent}`}${k}: ${describeValue(v, `${indent}  `)}`).join('');
}

/** The categories a category's fields are built from (an object's or a list item's shape, a reference's target). */
function categoriesUsedBy(category: GenericDefinition): string[] {
  return categoryFields(category).flatMap(f =>
    [f.constraints.schema, f.constraints.itemSchema].filter((s): s is string => typeof s === 'string' && !!s),
  );
}

export type GenericExportPlan = {
  selected: GenericDefinition[];
  /** Category definitions the selected records need, found on this device, each with the names of what needs it. */
  dependencies: (GenericDefinition & { requiredBy: string[] })[];
  /** Selected keys no longer on this device. */
  missing: string[];
};

/** What a package carries for these picks: the records, and every category definition on this device they need, through the
 *  categories those are built from (the desktop's planExport does the same). A category this device does not have, such as one
 *  the desktop ships, is left out without a warning. */
export function planGenericExport(keys: readonly string[], local: readonly GenericDefinition[]): GenericExportPlan {
  const byKey = new Map(local.map(d => [genericKey(d), d]));
  const selected = keys.flatMap(k => byKey.get(k) ?? []);
  const missing = keys.filter(k => !byKey.has(k));
  const chosen = new Set(selected.map(genericKey));
  const deps = new Map<string, GenericDefinition & { requiredBy: string[] }>();
  const queue = [...selected];
  while (queue.length > 0) {
    const d = queue.shift()!;
    const needs = [...(d.type === SCHEMA_RECORD_TYPE ? categoriesUsedBy(d) : [d.type])];
    for (const id of needs) {
      const definition = byKey.get(genericKey({ type: SCHEMA_RECORD_TYPE, id }));
      if (!definition) continue;
      const key = genericKey(definition);
      if (chosen.has(key)) continue;
      const known = deps.get(key);
      if (known) {
        if (!known.requiredBy.includes(displayName(d, local))) known.requiredBy.push(displayName(d, local));
        continue;
      }
      deps.set(key, { ...definition, requiredBy: [displayName(d, local)] });
      queue.push(definition);
    }
  }
  return { selected, dependencies: [...deps.values()], missing };
}
