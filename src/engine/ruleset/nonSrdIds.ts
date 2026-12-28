// What the shared code may know by id about content outside the SRD. The private repo fills it in dnd5eNonSrd.ts; the public
// export writes that file as NO_NON_SRD_IDS (scripts/srd-export/strip-nonsrd.js), so the public code names none of it.
export interface NonSrdIds {
  /** Features that add to the number of attuned items without saying so in an effect (kept from an older record). */
  attunementAddBy: readonly (readonly [string, number])[];
  /** Features that make a character count as Large for weapons that care about size. */
  countsAsLargeFeatureIds: readonly string[];
}

export const NO_NON_SRD_IDS: NonSrdIds = {
  attunementAddBy: [],
  countsAsLargeFeatureIds: [],
};
