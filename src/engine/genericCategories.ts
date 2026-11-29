// src/engine/genericCategories.ts
// Whether a category the person defined can be used, in the desktop's words: its id (SchemaBundle::idProblem), its shape
// (Schema.cpp fromJson), each field's declaration (SchemaRegistry.cpp add, FieldKinds.cpp checkDeclaration), the limits, and every
// category its fields point at (SchemaBundle::build). A category that cannot be used is refused with its first reason, the way the
// desktop refuses it: "<reason> (<where>)".
import type { ContentCacheType } from './contentRecords';
import { BUILT_IN_SHAPES, SCHEMA_RECORD_TYPE, type GenericDefinition } from './genericDefinitions';

/** The field kinds both apps know (FieldKinds.cpp addBuiltinFieldKinds). */
export const FIELD_KINDS = [
  'text',
  'number',
  'boolean',
  'enum',
  'reference',
  'reference_list',
  'list',
  'object',
  'opaque',
  'expression',
  'formula',
  'fixed_or_choice',
] as const;
const KINDS: ReadonlySet<string> = new Set(FIELD_KINDS);
const MAX_FIELDS = 200;
const MAX_CATEGORIES = 100;
/** Namespaces the desktop keeps for itself; 'dnd5e.' holds shapes it ships that this app does not have. */
const RESERVED_NAMESPACES = ['grimoire.', 'std.', 'dnd5e.'];
const SHIPPED_ELSEWHERE = 'dnd5e.';
const BUILT_IN_TYPES: Record<ContentCacheType, true> = {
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

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumberIfPresent = (c: Record<string, unknown>, key: string) => !(key in c) || typeof c[key] === 'number';
const isTextIfPresent = (c: Record<string, unknown>, key: string) => !(key in c) || typeof c[key] === 'string';

/** Why a category id cannot be used, or '' (SchemaBundle::idProblem). */
export function categoryIdProblem(id: string): string {
  if (!id) return 'a category needs an id';
  if (id.length > 64) return 'the id is longer than 64 characters';
  if (!/^[a-z0-9]/.test(id)) return 'the id must start with a lowercase letter or digit';
  if (!/^[a-z0-9_.-]+$/.test(id)) return "the id may use only lowercase letters, digits, '_', '-' and '.'";
  const reserved = RESERVED_NAMESPACES.find(ns => id.startsWith(ns));
  if (reserved) return `the id is in the reserved namespace '${reserved}'`;
  if (id === SCHEMA_RECORD_TYPE || id === 'ruleset' || Object.prototype.hasOwnProperty.call(BUILT_IN_TYPES, id))
    return `'${id}' is a built-in content type`;
  return '';
}

/** What is wrong with one field's declaration for its kind (FieldKinds.cpp checkDeclaration), or ''. */
function declarationProblem(kind: string, c: Record<string, unknown>): string {
  switch (kind) {
    case 'text':
      return isNumberIfPresent(c, 'maxLength') ? '' : 'maxLength must be a number';
    case 'number':
      for (const key of ['min', 'max']) if (!isNumberIfPresent(c, key)) return `${key} must be a number`;
      return '';
    case 'enum':
      if (!Array.isArray(c.options) || c.options.length === 0) return 'an enum needs a non-empty options list';
      return c.options.every(o => typeof o === 'string') ? '' : 'enum options must be text';
    case 'reference':
    case 'reference_list':
    case 'object':
      return isTextIfPresent(c, 'schema') ? '' : 'schema must be a schema id';
    case 'list': {
      const hasKind = 'itemKind' in c,
        hasSchema = 'itemSchema' in c;
      if (hasKind === hasSchema) return 'a list needs exactly one of itemKind and itemSchema';
      if (hasSchema && typeof c.itemSchema !== 'string') return 'itemSchema must be a schema id';
      if (hasKind) {
        if (typeof c.itemKind !== 'string' || !KINDS.has(c.itemKind)) return 'itemKind is not a registered field kind';
        if ('itemConstraints' in c && !isObject(c.itemConstraints)) return 'itemConstraints must be an object';
        const inner = declarationProblem(c.itemKind, isObject(c.itemConstraints) ? c.itemConstraints : {});
        if (inner) return inner;
      }
      for (const key of ['minItems', 'maxItems']) if (!isNumberIfPresent(c, key)) return `${key} must be a number`;
      return isTextIfPresent(c, 'uniqueBy') ? '' : 'uniqueBy must be the name of a member';
    }
    case 'expression':
    case 'formula':
      if ('variables' in c && !(Array.isArray(c.variables) && c.variables.every(v => typeof v === 'string')))
        return 'variables must be a list of names';
      if ('allowDice' in c && typeof c.allowDice !== 'boolean') return 'allowDice must be true or false';
      for (const key of ['min', 'max']) if (!isNumberIfPresent(c, key)) return `${key} must be a number`;
      return '';
    case 'fixed_or_choice': {
      const inner = typeof c.valueKind === 'string' ? c.valueKind : '';
      if (!inner) return 'fixed_or_choice needs a valueKind';
      if (inner === 'fixed_or_choice') return 'valueKind cannot be fixed_or_choice itself';
      if (!KINDS.has(inner)) return `valueKind '${inner}' is not a registered field kind`;
      return declarationProblem(inner, isObject(c.valueConstraints) ? c.valueConstraints : {});
    }
    default:
      return '';
  }
}

/** Why a category definition cannot be used, or '': the first problem, as "<reason> (<where>)" like the desktop. Its id is checked
 *  by categoryIdProblem; the categories it points at by usableCategories. */
export function categoryProblem(definition: unknown): string {
  const at = (reason: string, where: string) => `${reason} (${where})`;
  if (!isObject(definition)) return 'a schema must be an object';
  const d = definition;
  if (typeof d.id !== 'string' || !d.id) return at('a schema needs a text id', 'id');
  if ('rulesetId' in d && typeof d.rulesetId !== 'string') return at('rulesetId must be text', 'rulesetId');
  if ('version' in d && !Number.isInteger(d.version)) return at('version must be a whole number', 'version');
  if ('preserveUnknown' in d && typeof d.preserveUnknown !== 'boolean')
    return at('preserveUnknown must be true or false', 'preserveUnknown');
  if ('label' in d && typeof d.label !== 'string') return at('label must be text', 'label');
  if ('part' in d && typeof d.part !== 'boolean') return at('part must be true or false', 'part');
  const groups = d.requireAnyOf;
  if (groups !== undefined) {
    if (!Array.isArray(groups)) return at('requireAnyOf must be a list of groups', 'requireAnyOf');
    for (let g = 0; g < groups.length; g++) {
      const group: unknown = groups[g];
      if (!Array.isArray(group) || group.length === 0) return at('a group must be a non-empty list of member names', `requireAnyOf[${g}]`);
      if (!group.every(n => typeof n === 'string')) return at('a member name must be text', `requireAnyOf[${g}]`);
    }
  }
  if (!Array.isArray(d.fields)) return at('a schema needs a fields list', 'fields');
  const fields: unknown[] = d.fields;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const where = `fields[${i}]`;
    if (!isObject(f)) return at('a field must be an object', where);
    if (typeof f.id !== 'string') return at('a field needs a text id', `${where}.id`);
    if (typeof f.kind !== 'string') return at('a field needs a text kind', `${where}.kind`);
    if ('label' in f && typeof f.label !== 'string') return at('label must be text', `${where}.label`);
    if ('constraints' in f && !isObject(f.constraints)) return at('constraints must be an object', `${where}.constraints`);
  }
  if (fields.length > MAX_FIELDS) return `it has more than ${MAX_FIELDS} fields`;
  const seen = new Set<string>();
  for (const f of fields as Record<string, unknown>[]) {
    const id = f.id as string,
      kind = f.kind as string;
    const c = isObject(f.constraints) ? f.constraints : {};
    const where = `${d.id}.${id}`;
    if (!id) return at('a field needs an id', d.id);
    if (seen.has(id)) return at(`field '${id}' is declared twice`, where);
    seen.add(id);
    if (!KINDS.has(kind)) return at(`field kind '${kind}' is not registered`, where);
    if ('level' in c && c.level !== 'basic' && c.level !== 'advanced' && c.level !== 'expert')
      return at('level must be "basic", "advanced" or "expert"', where);
    for (const flag of ['optional', 'nullable', 'integer', 'allowDice'])
      if (flag in c && typeof c[flag] !== 'boolean') return at(`${flag} must be true or false`, where);
    const declared = declarationProblem(kind, c);
    if (declared) return at(declared, where);
  }
  for (const group of (Array.isArray(groups) ? groups : []) as string[][]) {
    for (const name of group) if (!seen.has(name)) return at(`requireAnyOf names '${name}', which is not a field of this schema`, d.id);
  }
  return '';
}

/** The categories a definition's fields point at (an object's or a reference's schema, a list's itemSchema, a choice's value schema). */
export function categoriesPointedAt(definition: GenericDefinition): string[] {
  const fields = Array.isArray(definition.record.fields) ? definition.record.fields : [];
  return fields.filter(isObject).flatMap(f => {
    const c = isObject(f.constraints) ? f.constraints : {};
    const inner = isObject(c.valueConstraints) ? c.valueConstraints : {};
    return [c.schema, c.itemSchema, inner.schema].filter((s): s is string => typeof s === 'string' && !!s);
  });
}

/** Which of the person's category definitions cannot be used, and why (SchemaBundle::build): its own problems, past the limit, or
 *  pointing at a category that does not exist or cannot be used. A category the desktop ships ('dnd5e.') counts as existing: this
 *  app cannot check inside it, and says so where it imports. Later definitions of an id win (a package's own over the device's). */
export function rejectedCategories(definitions: readonly GenericDefinition[]): Map<string, string> {
  const byId = new Map<string, GenericDefinition>();
  for (const d of definitions) if (d.type === SCHEMA_RECORD_TYPE) byId.set(d.id, d);
  const rejected = new Map<string, string>();
  let count = 0;
  for (const [id, d] of byId) {
    const problem = categoryIdProblem(id) || categoryProblem(d.record);
    if (problem) rejected.set(id, problem);
    else if (++count > MAX_CATEGORIES) rejected.set(id, `there are more than ${MAX_CATEGORIES} categories`);
  }
  const exists = (target: string) =>
    (byId.has(target) && !rejected.has(target)) || BUILT_IN_SHAPES.some(s => s.id === target) || target.startsWith(SHIPPED_ELSEWHERE);
  for (let changed = true; changed;) {
    changed = false;
    for (const [id, d] of byId) {
      if (rejected.has(id)) continue;
      if (categoriesPointedAt(d).some(t => !exists(t))) {
        rejected.set(id, 'it points at a schema that does not exist');
        changed = true;
      }
    }
  }
  return rejected;
}
