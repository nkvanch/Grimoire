// What a character gets from its race and subrace, with what was picked for them. The one way it is given: the race page and
// createCharacter both come here.
import { spokenLanguagesOf } from '../content/spokenLanguages';
import { flexibleAsiFeature } from './flexibleAsi';
import { applyGrant, grantLanguages, queueChoice } from './levelingGrants';
import type { Ability, CampaignRules, Entity, Race, Subrace } from './types';

/** The ancestry asked for. A subrace's own question replaces the race's; the two never combine. */
export const ancestryChoiceOf = (race: Race, subrace?: Subrace | null) => subrace?.ancestryChoice ?? race.ancestryChoice;
/** The abilities the player raises, by the same rule. */
export const flexibleAsiOf = (race: Race, subrace?: Subrace | null) => subrace?.flexibleAsi ?? race.flexibleAsi;

/** The race's own traits this subrace leaves in place. A trait that is replaced takes its later spells with it (`<trait id>_<spell id>`). */
export const raceTraitsLeft = (race: Race, subrace?: Subrace | null) =>
  race.features.filter(f => !subrace?.replacesBaseFeatureIds?.some(id => f.id === id || f.id.startsWith(`${id}_`)));

export type SpeciesPicks = {
  ancestryId?: string | null;
  /** In the order picked: the first gets the +2 where there is one. */
  abilities?: Ability[];
};

export function grantSpecies(
  before: Entity,
  race: Race,
  subrace: Subrace | null | undefined,
  picks: SpeciesPicks,
  rules: CampaignRules,
): Entity {
  let entity = before;
  const feature = (f: Race['features'][number]) => {
    // the level a feature names is kept: a spell of a later level waits for it
    entity = applyGrant(entity, { kind: 'feature', value: { ...f, isActive: true } }, f.level ?? 0);
  };
  raceTraitsLeft(race, subrace).forEach(feature);
  // the source is named: the class may have been picked first, and these are not its resources
  for (const resource of race.resources ?? []) {
    entity = applyGrant(entity, { kind: 'resource', value: resource }, 0, undefined, { kind: 'race', id: race.id });
  }
  if (subrace) {
    subrace.features.forEach(feature);
    for (const resource of subrace.resources ?? []) {
      entity = applyGrant(entity, { kind: 'resource', value: resource }, 0, undefined, { kind: 'subrace', id: subrace.id });
    }
  }
  const ancestry = ancestryChoiceOf(race, subrace)?.options.find(o => o.id === picks.ancestryId);
  if (ancestry?.feature) feature(ancestry.feature);
  ancestry?.features?.forEach(feature);
  if (ancestry?.pendingChoice) entity = queueChoice(entity, ancestry.pendingChoice, 0);
  const asi = flexibleAsiOf(race, subrace);
  if (asi && picks.abilities?.length) {
    const raised = flexibleAsiFeature(entity, { kind: 'race', refId: race.id }, asi, picks.abilities, rules);
    entity = applyGrant(entity, { kind: 'feature', value: raised }, 0);
  }
  // the languages every member speaks, and the picks still to be made
  const speaks = spokenLanguagesOf(race, subrace ?? undefined);
  for (const choice of speaks.pendingChoices) entity = queueChoice(entity, choice, 0);
  return grantLanguages(entity, speaks.names, { kind: 'race', id: race.id });
}
