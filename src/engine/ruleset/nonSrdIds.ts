// What the shared code may know by id about content outside the SRD. The private repo fills it in dnd5eNonSrd.ts; the public
// export writes that file as NO_NON_SRD_IDS (scripts/srd-export/strip-nonsrd.js), so the public code names none of it.
export interface NonSrdIds {
  /** Classes whose level sets how many items can be infused at once. */
  infusionClassIds: readonly string[];
  /** Features that give advantage on Constitution saves to keep concentration. */
  concentrationAdvantageFeatureIds: readonly string[];
  /** Features that set the number of attuned items (the first held wins). */
  attunementSetBy: readonly (readonly [string, number])[];
  /** Features that add to the number of attuned items. */
  attunementAddBy: readonly (readonly [string, number])[];
  /** Features that make a character count as Large for weapons that care about size. */
  countsAsLargeFeatureIds: readonly string[];
  /** [class, subclass] pairs that cast from the third-caster table. */
  thirdCasters: readonly (readonly [string, string])[];
  /** The browse label of a class's caster type ('Half Caster'). */
  casterTypeLabels: Readonly<Record<string, string>>;
  /** The cantrips and spells a class picks at 1st level. */
  spellsAtFirstLevel: Readonly<Record<string, { cantrips: number; spells: number }>>;
}

export const NO_NON_SRD_IDS: NonSrdIds = {
  infusionClassIds: [],
  concentrationAdvantageFeatureIds: [],
  attunementSetBy: [],
  attunementAddBy: [],
  countsAsLargeFeatureIds: [],
  thirdCasters: [],
  casterTypeLabels: {},
  spellsAtFirstLevel: {},
};
