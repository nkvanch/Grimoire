// src/engine/genericDesign.ts
// Designing a category on the phone (what the desktop's HomebrewViewModel::defineCategory does): a new category's id, a blank field
// of each kind, changing a field's kind, and the check before a save: the category as it would be used, with everything already
// defined, refused if it cannot be used or if it would stop another category from working. A category is a record of type
// "schema" whose JSON is the desktop's SchemaDefinition; every member the form does not touch is kept as it was.
import { categoryIdProblem, rejectedCategories } from './genericCategories';
import { GenericDefinition, SCHEMA_RECORD_TYPE } from './genericDefinitions';

/** The kinds a list entry or a player choice's value may be without a shape of its own. */
export const PLAIN_KINDS = ['text', 'number', 'boolean', 'enum', 'reference', 'expression', 'formula'] as const;

/** The members of a field's constraints that are not about its kind: kept when its kind changes. */
const KIND_FREE = ['optional', 'nullable', 'level'];

/** The constraints a field of this kind starts with: what the kind needs to be usable, left for the person to fill where it has no
 *  sensible default (an enum's options). */
export function blankConstraints(kind: string): Record<string, unknown> {
  switch (kind) {
    case 'enum':
      return { options: [] };
    case 'list':
      return { itemKind: 'text' };
    case 'fixed_or_choice':
      return { valueKind: 'number' };
    default:
      return {};
  }
}

/** A field with a new kind: the kind's own settings start again, everything else about the field stays. */
export function withKind(field: Record<string, unknown>, kind: string): Record<string, unknown> {
  const old =
    typeof field.constraints === 'object' && field.constraints !== null && !Array.isArray(field.constraints)
      ? (field.constraints as Record<string, unknown>)
      : {};
  const kept = Object.fromEntries(Object.entries(old).filter(([k]) => KIND_FREE.includes(k)));
  const constraints = { ...blankConstraints(kind), ...kept };
  const { constraints: _old, ...rest } = field;
  return Object.keys(constraints).length > 0 ? { ...rest, kind, constraints } : { ...rest, kind };
}

/** An id for a new category made from its label, by the desktop's id rules, not one already used. */
export function newCategoryId(label: string, taken: ReadonlySet<string>): string {
  let base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, '_')
      .replace(/^[^a-z0-9]+/, '')
      .replace(/_+$/, '')
      .slice(0, 60) || 'category';
  if (categoryIdProblem(base)) base = `my_${base}`.slice(0, 60);
  let id = base;
  for (let n = 2; taken.has(id) || categoryIdProblem(id); n++) id = `${base}_${n}`;
  return id;
}

/** Why a category cannot be saved as it is, in the desktop's words (defineCategory): its id, then the category as it would be used
 *  in place of any earlier definition of the same id, then every other category it would stop from working. Empty = it can be saved. */
export function categorySaveProblems(definition: GenericDefinition, local: readonly GenericDefinition[], isNew: boolean): string[] {
  const id = definition.id;
  const problems: string[] = [];
  if (!id) return ['A category needs a text id.'];
  if (isNew && local.some(d => d.type === SCHEMA_RECORD_TYPE && d.id === id))
    problems.push(`"${id}" is already the id of another category.`);
  const others = local.filter(d => d.type === SCHEMA_RECORD_TYPE && d.id !== id);
  const before = rejectedCategories(local);
  const after = rejectedCategories([...others, definition]);
  const own = categoryIdProblem(id) || after.get(id);
  if (own) problems.push(`${id} cannot be used: ${own}.`);
  for (const [other, reason] of after) {
    if (other === id || before.has(other)) continue;
    problems.push(`It would stop ${other} from working: ${reason}.`);
  }
  return problems;
}
