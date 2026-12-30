// What the content the app holds now says about one character's classes, subclasses, species and feats: what engine/olderCharacter.ts corrects them by.
import { traitKey, type CurrentRules } from '../engine/olderCharacter';
import { getClassLevels } from '../engine/multiclass';
import type { CharClass, ChoiceDefinition, Entity, Feat, Feature, HomebrewSubclass, Race, ResourceGrant } from '../engine/types';
import { getProgressionForClass } from './classes/progressions';
import { infusions } from './runtimeRules';
import { getSubclassEntryMerged } from './subclasses/subclassBrowse';

type Held = { counts: ResourceGrant[]; traits: Feature[]; choices: ChoiceDefinition[] };
const read = new WeakMap<object, Held>();

/** Every count, trait and choice a record gives, wherever it stands in it (a level's grants, an option to pick). A record is read once. */
function heldIn(record: object): Held {
  const known = read.get(record);
  if (known) return known;
  const found: Held = { counts: [], traits: [], choices: [] };
  const visit = (x: unknown): void => {
    if (!x || typeof x !== 'object') return;
    const r = x as Partial<ResourceGrant & Feature & ChoiceDefinition>;
    if (typeof r.resourceId === 'string' && typeof r.maximum === 'number') found.counts.push(r as ResourceGrant);
    if (typeof r.id === 'string' && Array.isArray(r.effects) && r.source) found.traits.push(r as Feature);
    if (typeof r.id === 'string' && r.kind && typeof r.prompt === 'string') found.choices.push(r as ChoiceDefinition);
    Object.values(x).forEach(visit);
  };
  visit(record);
  read.set(record, found);
  return found;
}

export function currentRulesFor(
  entity: Entity,
  content: { classes: readonly CharClass[]; races: readonly Race[]; feats?: readonly Feat[] },
  homebrewSubclasses: HomebrewSubclass[],
): CurrentRules {
  const race = content.races.find(r => r.id === entity.identity.raceId) ?? null;
  const subrace = race?.subraces?.find(s => s.id === entity.identity.subRaceId) ?? null;
  const classLevels = getClassLevels(entity);
  const subclasses = classLevels.flatMap(({ classId, subclassId, level }) => {
    const entries = subclassId
      ? getSubclassEntryMerged(classId, subclassId, homebrewSubclasses, entity.rulesetId)?.progression.entries
      : undefined;
    return subclassId && entries ? [{ classId, subclassId, level, entries }] : [];
  });
  const held = [
    ...classLevels.map(l => content.classes.find(c => c.id === l.classId)).map(cls => cls && getProgressionForClass(cls)),
    ...subclasses.map(s => s.entries),
    race,
    subrace,
    ...infusions().filter(i => entity.knownInfusionIds?.includes(i.id)),
    ...(content.feats ?? []).filter(feat => entity.features.some(f => f.source.kind === 'feat' && f.source.refId === feat.id)),
  ].flatMap(record => (record ? [heldIn(record)] : []));
  return {
    classes: content.classes,
    race,
    subrace,
    subclasses,
    counts: held.flatMap(h => h.counts),
    traits: new Map(held.flatMap(h => h.traits).map(f => [traitKey(f), f])),
    choices: new Map(held.flatMap(h => h.choices).map(c => [c.id, c])),
  };
}
