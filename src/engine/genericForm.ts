// src/engine/genericForm.ts
// Editing a record of one of the person's own categories (decision 4 of 2026-11-25, the "edit" pass): its values checked against
// the category's fields in the desktop's words (core/schema/FieldKinds.cpp, SchemaRegistry.cpp), a blank value of a field's kind,
// and immutable writes at a path. Only the members a person edits change; every other member stays exactly as it was.
import { GenericDefinition, categoryFields, categoryOf, type CategoryField } from './genericDefinitions';
import { FIELD_KINDS } from './genericCategories';
import { checkExpressionText } from './genericExpression';

const KNOWN_KINDS: ReadonlySet<string> = new Set(FIELD_KINDS);

export type Path = (string | number)[];
export type FormIssue = { path: string; message: string };

/** The kinds the phone's form edits with a field of their own. A player choice has its own editor; the rest (raw data, an object
 *  or list whose shape is not on this device) are edited as data (JSON). */
export const EDITABLE_KINDS = new Set([
  'text',
  'expression',
  'number',
  'formula',
  'boolean',
  'enum',
  'reference',
  'reference_list',
  'list',
  'object',
]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const describe = (v: unknown): string =>
  // the desktop's words (FieldKinds.cpp describe)
  v === null
    ? 'null'
    : Array.isArray(v)
      ? 'a list'
      : typeof v === 'object'
        ? 'an object'
        : typeof v === 'string'
          ? 'text'
          : typeof v === 'number'
            ? 'a number'
            : typeof v === 'boolean'
              ? 'true/false'
              : 'null';

/** The fields of the category a nested shape names, when it is on this device. */
function shapeFields(schemaId: unknown, known: readonly GenericDefinition[]): CategoryField[] | undefined {
  if (typeof schemaId !== 'string') return undefined;
  const shape = categoryOf({ type: schemaId }, known);
  return shape ? categoryFields(shape) : undefined;
}

/** Whether the form can edit this field here (its kind, and for an object or a list of objects, its shape on this device). */
export function canEdit(field: CategoryField, known: readonly GenericDefinition[]): boolean {
  if (!EDITABLE_KINDS.has(field.kind)) return false;
  if (field.kind === 'object') return !!shapeFields(field.constraints.schema, known);
  if (field.kind === 'list') {
    if (typeof field.constraints.itemSchema === 'string') return !!shapeFields(field.constraints.itemSchema, known);
    return (
      EDITABLE_KINDS.has(String(field.constraints.itemKind)) &&
      field.constraints.itemKind !== 'list' &&
      field.constraints.itemKind !== 'object'
    );
  }
  return true;
}

/** A list of plain values is checked item by item as a field of its item kind. */
const itemField = (field: CategoryField): CategoryField => ({
  id: field.id,
  label: field.label,
  kind: String(field.constraints.itemKind ?? ''),
  optional: false,
  constraints: isObject(field.constraints.itemConstraints) ? field.constraints.itemConstraints : {},
});

/** The field a player-choice field holds a fixed value of (FieldKinds.cpp innerField). */
export const innerField = (field: CategoryField): CategoryField => ({
  id: field.id,
  label: field.label,
  kind: typeof field.constraints.valueKind === 'string' ? field.constraints.valueKind : '',
  optional: false,
  constraints: isObject(field.constraints.valueConstraints) ? field.constraints.valueConstraints : {},
});

type ValueContract = { kind: string; constraints: Record<string, unknown> };

/** What the choice with this id, among a record's own `choices`, produces (ChoiceOutputs.cpp choiceLookupFor). */
export function choiceOutput(root: Record<string, unknown>, choiceId: string): ValueContract | undefined {
  const choices = Array.isArray(root.choices) ? root.choices : [];
  const choice = choices.find(c => isObject(c) && c.id === choiceId);
  if (!isObject(choice) || !isObject(choice.output) || typeof choice.output.kind !== 'string') return undefined;
  return { kind: choice.output.kind, constraints: isObject(choice.output.constraints) ? choice.output.constraints : {} };
}

const jsonText = (v: unknown) => JSON.stringify(v);

/** Why what a choice produces does not fit the field it fills (FieldKinds.cpp contractMisfit), one reason per line. */
function contractMisfit(field: CategoryField, offered: ValueContract): string[] {
  const why: string[] = [];
  const formulaFromNumber = (field.kind === 'formula' || field.kind === 'expression') && offered.kind === 'number';
  const formulaFromFormula = field.kind === 'formula' && (offered.kind === 'expression' || offered.kind === 'formula');
  if (offered.kind !== field.kind && !formulaFromNumber && !formulaFromFormula) {
    return [`the choice produces ${offered.kind} but this field takes ${field.kind}`];
  }
  const want = field.constraints,
    have = offered.constraints;
  if (field.kind === 'enum') {
    if (!Array.isArray(have.options) || have.options.length === 0) why.push('the choice does not say which options it can produce');
    else
      for (const o of have.options) {
        const allowed = Array.isArray(want.options) && want.options.some(w => jsonText(w) === jsonText(o));
        if (!allowed) why.push(`the choice can produce '${typeof o === 'string' ? o : jsonText(o)}', which this field does not accept`);
      }
  } else if (field.kind === 'number') {
    for (const bound of ['min', 'max'] as const) {
      if (typeof want[bound] !== 'number') continue;
      if (typeof have[bound] !== 'number') {
        why.push(`the choice has no ${bound}, but this field requires one`);
        continue;
      }
      const outside = bound === 'min' ? have[bound] < want[bound] : have[bound] > want[bound];
      if (outside) why.push(`the choice's ${bound} ${jsonText(have[bound])} is outside this field's ${bound} ${jsonText(want[bound])}`);
    }
    if (want.integer === true && have.integer !== true) why.push('the choice may produce a fraction, but this field needs a whole number');
  } else if (field.kind === 'text') {
    if (typeof want.maxLength === 'number' && (typeof have.maxLength !== 'number' || have.maxLength > want.maxLength)) {
      why.push("the choice's text may be longer than this field allows");
    }
  } else if (field.kind === 'reference' || field.kind === 'reference_list') {
    if ((typeof want.schema === 'string' ? want.schema : '') !== (typeof have.schema === 'string' ? have.schema : '')) {
      why.push('the choice refers to a different kind of content');
    }
  } else if (field.kind === 'list') {
    if ((typeof want.itemKind === 'string' ? want.itemKind : '') !== (typeof have.itemKind === 'string' ? have.itemKind : '')) {
      why.push('the choice produces a different kind of list');
    }
  }
  return why;
}

type Context = {
  known: readonly GenericDefinition[];
  /** The record being checked: its own `choices` are what a player-choice field may point at. */
  root: Record<string, unknown>;
  out: FormIssue[];
};
const MAX_DEPTH = 16;
const under = (at: string, member: string) => (at ? `${at}.${member}` : member);
/** A shape the desktop ships that this app does not have ('dnd5e.'): what is inside it is left to the desktop to check. */
const shippedElsewhere = (schemaId: string) => schemaId.startsWith('dnd5e.');

/** A value against its field (FieldKinds.cpp validateValue and each kind's validate). */
function checkValue(field: CategoryField, value: unknown, at: string, ctx: Context, depth: number): void {
  const add = (message: string, path = at): void => {
    ctx.out.push({ path, message });
  };
  if (depth > MAX_DEPTH) return add(`nesting is deeper than ${MAX_DEPTH} levels`);
  if (!KNOWN_KINDS.has(field.kind)) return add(`no validator for field kind '${field.kind}'`);
  if (value === null) {
    if (field.constraints.nullable === true || (field.constraints.nullable === undefined && field.kind === 'opaque')) return;
    return add('a value is required here, not null');
  }
  const c = field.constraints;
  switch (field.kind) {
    case 'text':
      if (typeof value !== 'string') return add(`expected text, found ${describe(value)}`);
      if (num(c.maxLength) !== undefined && value.length > num(c.maxLength)!) add(`text is longer than ${num(c.maxLength)}`);
      return;
    case 'expression':
      if (typeof value !== 'string') return add(`expected a formula written as text, found ${describe(value)}`);
      return expressionProblems(field, value).forEach(m => add(m));
    case 'formula':
      if (typeof value === 'string') return expressionProblems(field, value).forEach(m => add(m));
      if (typeof value !== 'number') return add(`expected a number or a formula, found ${describe(value)}`);
      return checkValue({ ...field, kind: 'number' }, value, at, ctx, depth);
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return add(`expected a number, found ${describe(value)}`);
      if (c.integer === true && !Number.isInteger(value)) return add('expected a whole number');
      if (num(c.min) !== undefined && value < num(c.min)!) return add(`must be at least ${num(c.min)}`);
      if (num(c.max) !== undefined && value > num(c.max)!) return add(`must be at most ${num(c.max)}`);
      return;
    case 'boolean':
      if (typeof value !== 'boolean') add(`expected true or false, found ${describe(value)}`);
      return;
    case 'enum': {
      if (typeof value !== 'string') return add(`expected one of the options, found ${describe(value)}`);
      const options = Array.isArray(c.options) ? c.options : null;
      if (!options) return add('this field has no options to choose from');
      if (!options.includes(value)) add(`'${value}' is not one of the options`);
      return;
    }
    case 'reference':
      if (typeof value !== 'string') add(`expected an id, found ${describe(value)}`);
      return;
    case 'reference_list':
      if (!Array.isArray(value)) return add(`expected a list of ids, found ${describe(value)}`);
      value.forEach((e, i) => {
        if (typeof e !== 'string') add(`expected an id, found ${describe(e)}`, `${at}[${i}]`);
      });
      return;
    case 'opaque':
      return;
    case 'object': {
      if (!isObject(value)) return add(`expected an object, found ${describe(value)}`);
      if (typeof c.schema !== 'string') return;
      const shape = categoryOf({ type: c.schema }, ctx.known);
      if (shape) return checkBody(shape, value, at, ctx, depth + 1);
      if (!shippedElsewhere(c.schema)) add(`unknown schema '${c.schema}'`);
      return;
    }
    case 'list': {
      if (!Array.isArray(value)) return add(`expected a list, found ${describe(value)}`);
      if (typeof c.uniqueBy === 'string') {
        const member = c.uniqueBy;
        const seen = new Set<string>();
        value.forEach((e, i) => {
          if (!isObject(e) || !(member in e)) return;
          const k = jsonText(e[member]);
          if (seen.has(k)) add(`'${member}' ${k} is used by more than one entry`, `${at}[${i}].${member}`);
          seen.add(k);
        });
      }
      if (num(c.minItems) !== undefined && value.length < num(c.minItems)!) add(`needs at least ${num(c.minItems)} entries`);
      if (num(c.maxItems) !== undefined && value.length > num(c.maxItems)!) add(`allows at most ${num(c.maxItems)} entries`);
      value.forEach((e, i) => {
        const itemAt = `${at}[${i}]`;
        if (typeof c.itemSchema === 'string') {
          const shape = categoryOf({ type: c.itemSchema }, ctx.known);
          if (shape) checkBody(shape, e, itemAt, ctx, depth + 1);
          else if (!shippedElsewhere(c.itemSchema)) add(`unknown schema '${c.itemSchema}'`, itemAt);
        } else if (typeof c.itemKind === 'string') {
          checkValue(itemField(field), e, itemAt, ctx, depth + 1);
        }
      });
      return;
    }
    case 'fixed_or_choice': {
      if (!isObject(value)) return add(`expected {"fixed": ...} or {"choiceId": ...}, found ${describe(value)}`);
      const hasFixed = 'fixed' in value,
        hasChoice = 'choiceId' in value;
      if (hasFixed === hasChoice)
        return add(hasFixed ? 'give either a fixed value or a choice, not both' : 'give a fixed value or a choice; neither is here');
      const extra = Object.keys(value).find(k => k !== 'fixed' && k !== 'choiceId');
      if (extra) return add(`unexpected member '${extra}'`, under(at, extra));
      const inner = innerField(field);
      if (hasFixed) return checkValue(inner, value.fixed, under(at, 'fixed'), ctx, depth + 1);
      const id = value.choiceId;
      if (typeof id !== 'string' || !id) return add('choiceId must be the id of a choice', under(at, 'choiceId'));
      const offered = choiceOutput(ctx.root, id);
      if (!offered) return add(`no choice with id '${id}'`, under(at, 'choiceId'));
      return contractMisfit(inner, offered).forEach(m => add(m, under(at, 'choiceId')));
    }
    default:
      return;
  }
}

/** A value against a whole shape (SchemaRegistry::validateBody): its fields, then its "at least one of" groups. */
function checkBody(shape: GenericDefinition, value: unknown, at: string, ctx: Context, depth: number): void {
  if (depth > MAX_DEPTH) {
    ctx.out.push({ path: at, message: `nesting is deeper than ${MAX_DEPTH} levels` });
    return;
  }
  if (!isObject(value)) {
    ctx.out.push({ path: at, message: `expected an object for ${shape.id}` });
    return;
  }
  for (const f of categoryFields(shape)) {
    const fieldAt = under(at, f.id);
    if (!(f.id in value) || value[f.id] === undefined) {
      if (!f.optional) ctx.out.push({ path: fieldAt, message: `required field missing: ${f.id}` });
      continue;
    }
    checkValue(f, value[f.id], fieldAt, ctx, depth + 1);
  }
  const groups = Array.isArray(shape.record.requireAnyOf) ? shape.record.requireAnyOf : [];
  for (const group of groups) {
    if (!Array.isArray(group) || group.some(name => typeof name === 'string' && name in value)) continue;
    ctx.out.push({ path: at, message: `needs at least one of: ${group.join(', ')}` });
  }
}

/** What is wrong with a record of this category, field by field (empty = it can be saved), as the desktop checks it on import and in
 *  its form (SchemaRegistry::validateDefinition with the record's own choices). A record whose category is not on this device
 *  cannot be checked, so it has nothing to report here. */
export function checkGenericRecord(
  record: Record<string, unknown>,
  category: GenericDefinition | undefined,
  known: readonly GenericDefinition[],
): FormIssue[] {
  const ctx: Context = { known, root: record, out: [] };
  if (category) checkBody(category, record, '', ctx, 0);
  return ctx.out;
}

/** A formula's problems against its field: its variables (when the field lists them) and whether dice are allowed. */
function expressionProblems(field: CategoryField, text: string): string[] {
  const variables = Array.isArray(field.constraints.variables)
    ? field.constraints.variables.filter((v): v is string => typeof v === 'string')
    : null;
  return checkExpressionText(text, variables, field.constraints.allowDice !== false);
}

/** A blank value of a field's kind (the desktop's blankRecord fills a required field the same way): it may not yet pass the checks. */
export function blankValue(field: CategoryField, known: readonly GenericDefinition[], depth = 0): unknown {
  const c = field.constraints;
  switch (field.kind) {
    case 'number':
      return num(c.min) ?? 0;
    case 'boolean':
      return false;
    case 'enum':
      return Array.isArray(c.options) && typeof c.options[0] === 'string' ? c.options[0] : '';
    case 'reference_list':
    case 'list':
      return [];
    case 'object': {
      const fields = shapeFields(c.schema, known);
      return fields && depth < 16 ? blankMembers(fields, known, depth + 1) : {};
    }
    case 'opaque':
      return null;
    case 'fixed_or_choice':
      // a fixed value of its kind to start from (the form offers the player's choice next to it)
      return depth < 16 ? { fixed: blankValue(innerField(field), known, depth + 1) } : null;
    default:
      return '';
  }
}

function blankMembers(fields: CategoryField[], known: readonly GenericDefinition[], depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) if (!f.optional) out[f.id] = blankValue(f, known, depth);
  return out;
}

/** A new record of a category: its id, then every required field with a blank value. */
export function blankRecord(category: GenericDefinition, id: string, known: readonly GenericDefinition[]): Record<string, unknown> {
  const { id: _ignored, ...required } = blankMembers(categoryFields(category), known, 0);
  return { id, ...required };
}

/** The value at a path, or undefined. */
export function getAt(root: unknown, path: Path): unknown {
  let at: unknown = root;
  for (const step of path) {
    if (at === null || typeof at !== 'object') return undefined;
    at = (at as Record<string | number, unknown>)[step];
  }
  return at;
}

/** A copy with the value at `path` replaced (undefined removes an object member; a list entry is removed with removeAt). */
export function setAt<T>(root: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path;
  if (Array.isArray(root)) {
    const copy = [...root];
    copy[head as number] = setAt(copy[head as number], rest, value);
    return copy as T;
  }
  const obj: Record<string, unknown> = isObject(root) ? { ...root } : {};
  const next = setAt(obj[head as string], rest, value);
  if (next === undefined) delete obj[head as string];
  else obj[head as string] = next;
  return obj as T;
}

/** A copy with the list entry at `path` (whose last step is its index) taken out. */
export function removeAt<T>(root: T, path: Path): T {
  const list = getAt(root, path.slice(0, -1));
  if (!Array.isArray(list)) return root;
  return setAt(
    root,
    path.slice(0, -1),
    list.filter((_, i) => i !== path[path.length - 1]),
  );
}

/** An id for a new record made from its name, not used yet by another record of the same category. */
export function newRecordId(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'record';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}
