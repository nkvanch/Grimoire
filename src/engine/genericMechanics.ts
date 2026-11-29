// src/engine/genericMechanics.ts
// The desktop's mechanic check (core/schema/Mechanics.cpp checkMechanics, with the registry core/app/AppSchemas.cpp builds): a category
// marks a field as a place for a mechanic ("mechanicKind"; "mechanicOperatorKey" names the member that says which, default "type";
// "mechanicChildrenKey" holds nested ones, as a requirement tree does). Each mechanic there must be one the app knows, with its
// parameters as its own shape says. Only declared fields are visited, so a member the category does not list is never read as a
// rule. Run where the desktop runs it: on import (GenericPackage.cpp genericCheckFor) and when a record is saved (SchemaBundle::check).
import { SCHEMA_RECORD_TYPE, categoryOf, categoryFields, type GenericDefinition } from './genericDefinitions';
import { checkGenericRecord, type FormIssue } from './genericForm';

const MANUAL = 'grimoire.manual_instruction';
/** A rule no specific mechanic exists for, written down for the table (Mechanics.cpp addBuiltinMechanicSchemas). */
const MANUAL_PARAMS: GenericDefinition = {
  type: SCHEMA_RECORD_TYPE,
  id: 'grimoire.manual_instruction.params',
  name: 'grimoire.manual_instruction.params',
  record: {
    id: 'grimoire.manual_instruction.params',
    version: 1,
    fields: [
      { id: 'type', kind: 'text' },
      { id: 'description', kind: 'text', constraints: { maxLength: 2000 } },
      { id: 'resolutionAuthority', kind: 'enum', constraints: { options: ['gm', 'player', 'table'] } },
    ],
  },
};
/** The predicates a requirement tree may name (Dnd5eSchemasV2.cpp addDnd5eRequirementPredicates): checked at the table. */
const REQUIREMENT_PREDICATES = ['ability_score_at_least', 'level_at_least', 'has_feature', 'has_proficiency'];
const MAX_DEPTH = 16;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const join = (parent: string, child: string) =>
  !parent ? child : !child ? parent : child.startsWith('[') ? parent + child : `${parent}.${child}`;

/** The mechanic the app knows by this name in this kind of place (exact kind first, then one allowed anywhere), and its parameters' shape. */
function knownMechanic(kind: string, op: string): { params?: GenericDefinition } | undefined {
  if (kind === 'requirement_predicate' && REQUIREMENT_PREDICATES.includes(op)) return {};
  if (op === MANUAL) return { params: MANUAL_PARAMS };
  return undefined;
}

export function checkMechanics(
  record: Record<string, unknown>,
  category: GenericDefinition | undefined,
  known: readonly GenericDefinition[],
): FormIssue[] {
  const out: FormIssue[] = [];

  function checkOne(kind: string, payload: unknown, path: string, opKey: string, childrenKey: string, depth: number): void {
    if (!isObject(payload)) return void out.push({ path, message: `a mechanic must be an object with a ${opKey}` });
    if (depth > MAX_DEPTH) return void out.push({ path, message: `nesting is deeper than ${MAX_DEPTH} levels` });
    const children = childrenKey ? payload[childrenKey] : undefined;
    if (Array.isArray(children))
      children.forEach((c, i) => checkOne(kind, c, `${join(path, childrenKey)}[${i}]`, opKey, childrenKey, depth + 1));
    // a node that only combines its children names no operator of its own
    if (childrenKey && !(opKey in payload) && childrenKey in payload) return;
    const op = payload[opKey];
    if (typeof op !== 'string' || !op) return void out.push({ path: join(path, opKey), message: `a mechanic needs a text ${opKey}` });
    const mechanic = knownMechanic(kind, op);
    if (!mechanic) return void out.push({ path, message: `unrecognized ${kind} operator '${op}'` });
    // parameter shapes speak of "type", whichever member names the operator here
    if (mechanic.params)
      for (const issue of checkGenericRecord({ ...payload, type: op }, mechanic.params, known))
        out.push({ path: join(path, issue.path), message: issue.message });
  }

  function walk(shape: GenericDefinition, value: unknown, path: string, depth: number): void {
    if (!isObject(value) || depth > MAX_DEPTH) return;
    for (const f of categoryFields(shape)) {
      if (!(f.id in value)) continue;
      const v = value[f.id];
      const here = join(path, f.id);
      const c = f.constraints;
      if (typeof c.mechanicKind === 'string') {
        const opKey = typeof c.mechanicOperatorKey === 'string' ? c.mechanicOperatorKey : 'type';
        const childrenKey = typeof c.mechanicChildrenKey === 'string' ? c.mechanicChildrenKey : '';
        if (Array.isArray(v)) v.forEach((e, i) => checkOne(c.mechanicKind as string, e, `${here}[${i}]`, opKey, childrenKey, 0));
        else if (v !== null) checkOne(c.mechanicKind, v, here, opKey, childrenKey, 0);
        continue;
      }
      if (f.kind === 'object' && typeof c.schema === 'string') {
        const sub = categoryOf({ type: c.schema }, known);
        if (sub) walk(sub, v, here, depth + 1);
      } else if (f.kind === 'list' && typeof c.itemSchema === 'string' && Array.isArray(v)) {
        const sub = categoryOf({ type: c.itemSchema }, known);
        if (sub) v.forEach((e, i) => walk(sub, e, `${here}[${i}]`, depth + 1));
      }
    }
  }

  if (category) walk(category, record, '', 0);
  return out;
}
