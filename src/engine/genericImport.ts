// src/engine/genericImport.ts
// The import's check of records of the person's own categories, as the desktop makes it (core/homebrew/GenericPackage.cpp
// appGenericChecks): the categories this device has plus the ones the package brings (the package's own win), a category that
// cannot be used refused with its reason, each record checked against its category and its mechanics (genericMechanics.ts), and a
// record that no category describes carried as it is, with the desktop's warning. Used by a package import and by a backup restore.
import { GenericDefinition, SCHEMA_RECORD_TYPE, categoryOf } from './genericDefinitions';
import { rejectedCategories } from './genericCategories';
import { checkGenericRecord } from './genericForm';
import { checkMechanics } from './genericMechanics';
import { RULESET_RECORD_TYPE, rulesetProblem } from './dmSide';
import { RULESETS } from '../content/rulesets';

export type GenericImportCheck = {
  /** Each line refuses the file, in the desktop's words. */
  problems: string[];
  /** Categories of records no category describes: carried as they are, not checked. */
  uncheckedTypes: string[];
};

export function checkGenericImport(incoming: readonly GenericDefinition[], local: readonly GenericDefinition[]): GenericImportCheck {
  const brought = new Set(incoming.filter(d => d.type === SCHEMA_RECORD_TYPE).map(d => d.id));
  const pool = [...local.filter(d => !(d.type === SCHEMA_RECORD_TYPE && brought.has(d.id))), ...incoming];
  const rejected = rejectedCategories(pool);
  const out: GenericImportCheck = { problems: [], uncheckedTypes: [] };
  for (const d of incoming) {
    if (d.type === SCHEMA_RECORD_TYPE) {
      const why = rejected.get(d.id);
      if (why) out.problems.push(`category "${d.id}" cannot be used: ${why}.`);
      continue;
    }
    // a person's own game is checked as a declaration, and cannot take the id of one this build has (AppSchemas.cpp)
    if (d.type === RULESET_RECORD_TYPE) {
      const id = typeof d.record.id === 'string' ? d.record.id : '';
      const why =
        rulesetProblem(d.record) ??
        (Object.prototype.hasOwnProperty.call(RULESETS, id)
          ? `ruleset "${id}": this build already has a ruleset with that id, which a declaration cannot replace.`
          : null);
      if (why) out.problems.push(why);
      continue;
    }
    const why = rejected.get(d.type);
    if (why) {
      out.problems.push(`generic "${d.type}" "${d.id}": its category cannot be used: ${why}.`);
      continue;
    }
    const category = categoryOf(d, pool);
    if (!category) {
      if (!out.uncheckedTypes.includes(d.type)) out.uncheckedTypes.push(d.type);
      continue;
    }
    for (const issue of [...checkGenericRecord(d.record, category, pool), ...checkMechanics(d.record, category, pool)]) {
      out.problems.push(`generic "${d.type}" "${d.id}": ${issue.path ? `${issue.path}: ` : ''}${issue.message}`);
    }
  }
  return out;
}

/** The desktop's warning for records nothing describes (PackageImport.cpp, package_unchecked_generic). */
export const uncheckedWarning = (types: readonly string[]): string =>
  `This package includes content of type ${types.join(', ')}, which this build has no schema to check. It will be imported as the package carries it and its data preserved, but it has not been validated.`;
