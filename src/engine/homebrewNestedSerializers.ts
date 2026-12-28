import type { Background, ChoiceDefinition, DraftTrait, Feature, Grant, LevelEntry, ResourceGrant } from './types';
import { buildTraitFeature } from '../content/traitCompiler';
import type { DraftChoice } from '../content/choiceDefinitionCompiler';
import type { FeaturePoolOwner } from '../content/featurePoolChoice';
import { definitionToDraftChoice, draftChoiceToDefinition } from '../content/choiceDefinitionCompiler';

export type LosslessDraftChoice = DraftChoice & { originalChoice?: ChoiceDefinition };
export type LeveledLosslessDraftChoice = LosslessDraftChoice & { level: number };

export function hydrateLosslessChoices(original: ChoiceDefinition[] | undefined, prefix: string): LosslessDraftChoice[] {
  return (original ?? []).flatMap(choice => {
    const draft = definitionToDraftChoice(choice, prefix);
    return draft ? [{ ...draft, originalChoice: choice }] : [];
  });
}

function mergePool(original: ChoiceDefinition['pool'], edited: ChoiceDefinition['pool']): ChoiceDefinition['pool'] {
  if (!Array.isArray(original) || !Array.isArray(edited)) return edited;
  const originals = new Map(original.map(option => [String(option.value ?? option.id), option]));
  return edited.map(option => ({ ...originals.get(String(option.value ?? option.id)), ...option }));
}

function serializeDraft(draft: LosslessDraftChoice, prefix: string, owner?: FeaturePoolOwner): ChoiceDefinition {
  const compiled = draftChoiceToDefinition(draft, prefix, owner);
  const original = draft.originalChoice;
  if (!original) return compiled;
  // no option pool to merge: what the editor holds is the choice, over any member of the original it does not know
  if (draft.kind === 'asi' || draft.kind === 'spell' || draft.kind === 'feature_pool') return { ...original, ...compiled };
  const baselineDraft = definitionToDraftChoice(original, prefix);
  if (!baselineDraft) return original;
  const result: ChoiceDefinition = { ...original };
  if (draft.kind !== baselineDraft.kind) result.kind = compiled.kind;
  if (draft.count !== baselineDraft.count) result.count = compiled.count;
  if (draft.prompt !== baselineDraft.prompt) result.prompt = compiled.prompt;
  if (draft.poolMode !== baselineDraft.poolMode
    || JSON.stringify(draft.categories) !== JSON.stringify(baselineDraft.categories)
    || JSON.stringify(draft.restrictedIds) !== JSON.stringify(baselineDraft.restrictedIds)) {
    result.pool = mergePool(original.pool, compiled.pool);
  }
  return result;
}

export function serializeLosslessChoices(
  original: ChoiceDefinition[] | undefined, drafts: LosslessDraftChoice[], prefix: string, owner?: FeaturePoolOwner,
): ChoiceDefinition[] | undefined {
  const draftByOriginal = new Map(drafts.filter(d => d.originalChoice).map(d => [d.originalChoice!.id, d]));
  const kept = (original ?? []).flatMap(choice => {
    const representable = definitionToDraftChoice(choice, prefix) !== null;
    if (!representable) return [choice];
    const draft = draftByOriginal.get(choice.id);
    return draft ? [serializeDraft(draft, prefix, owner)] : [];
  });
  const added = drafts.filter(d => !d.originalChoice).map(d => serializeDraft(d, prefix, owner));
  const result = [...kept, ...added];
  return result.length > 0 ? result : undefined;
}

export function hydrateLeveledChoices(
  groups: { level: number; choices: ChoiceDefinition[] }[] | undefined, id: string,
): LeveledLosslessDraftChoice[] {
  return (groups ?? []).flatMap(group => hydrateLosslessChoices(group.choices, id + '_l' + group.level + '_')
    .map(choice => ({ ...choice, level: group.level })));
}

export function serializeLeveledChoices(
  original: { level: number; choices: ChoiceDefinition[] }[] | undefined,
  drafts: LeveledLosslessDraftChoice[], id: string, owner?: FeaturePoolOwner,
): { level: number; choices: ChoiceDefinition[] }[] | undefined {
  const levels = new Set([...(original ?? []).map(x => x.level), ...drafts.map(x => x.level)]);
  const groups = [...levels].sort((a, b) => a - b).flatMap(level => {
    const old = original?.find(x => x.level === level)?.choices;
    const choices = serializeLosslessChoices(old, drafts.filter(x => x.level === level), id + '_l' + level + '_', owner);
    return choices ? [{ level, choices }] : [];
  });
  return groups.length > 0 ? groups : undefined;
}

export type SubclassFeatureDraft = DraftTrait & { level: number; originalFeature?: Feature };
export type SubclassFeatureEdit = { level: number; originalFeatureId?: string; grants: Grant[] };

export function mergeSubclassEntries(
  original: LevelEntry[] | undefined,
  featureEdits: SubclassFeatureEdit[],
  choices: LeveledLosslessDraftChoice[],
  hpDie: LevelEntry['hpDie'],
  subclassId: string,
  owner?: FeaturePoolOwner,
): LevelEntry[] {
  const levels = new Set([...(original ?? []).map(e => e.level), ...featureEdits.map(e => e.level), ...choices.map(c => c.level)]);
  return [...levels].sort((a, b) => a - b).map(level => {
    const old = original?.find(e => e.level === level);
    const edits = featureEdits.filter(e => e.level === level);
    const editByOriginal = new Map(edits.filter(e => e.originalFeatureId).map(e => [e.originalFeatureId!, e]));
    const retained: Grant[] = [];
    for (const grant of old?.grants ?? []) {
      if (grant.kind !== 'feature') { retained.push(grant); continue; }
      const id = (grant.value as Feature).id;
      const edit = editByOriginal.get(id);
      if (edit) retained.push(...edit.grants);
      // Missing edit means intentional removal; untouched originals are supplied as identity edits by the builder hydrator.
    }
    for (const edit of edits.filter(e => !e.originalFeatureId)) retained.push(...edit.grants);
    const serializedChoices = serializeLosslessChoices(old?.choices, choices.filter(c => c.level === level), subclassId + '_l' + level + '_', owner) ?? [];
    return { ...(old ?? { level, choices: [], grants: [] }), level, hpDie, grants: retained, choices: serializedChoices };
  });
}



export type TraitOwner = { localId: string; featureIds: string[]; resourceIds: string[] };
export type NestedBuilderDraft = { traitOwners?: TraitOwner[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function mergeArray(original: unknown[], baseline: unknown[], edited: unknown[]): unknown[] {
  if (same(baseline, edited)) return original;
  const result = [...original];
  for (let i = 0; i < baseline.length; i++) {
    const base = baseline[i] as Record<string, unknown>;
    const index = result.findIndex(value => {
      const candidate = value as Record<string, unknown>;
      return (base?.id !== undefined && candidate?.id === base.id) || same(value, baseline[i]);
    });
    if (index < 0) continue;
    if (i < edited.length) result[index] = mergeRepresented(result[index], baseline[i], edited[i]);
    else result.splice(index, 1);
  }
  for (let i = baseline.length; i < edited.length; i++) result.push(edited[i]);
  return result;
}
function mergeRepresented(original: any, baseline: any, edited: any): any {
  if (same(baseline, edited)) return original;
  if (Array.isArray(baseline) && Array.isArray(edited) && Array.isArray(original)) return mergeArray(original, baseline, edited);
  if (baseline && edited && original && typeof baseline === 'object' && typeof edited === 'object' && typeof original === 'object') {
    const result = { ...original };
    for (const key of new Set([...Object.keys(baseline), ...Object.keys(edited)])) {
      if (!(key in edited)) delete result[key];
      else result[key] = mergeRepresented(original[key], baseline[key], edited[key]);
    }
    return result;
  }
  return edited;
}

function compileTrait(trait: DraftTrait, idPrefix: string, sourceKind: Feature['source']['kind'], sourceRefId: string) {
  const built = buildTraitFeature(trait, { idPrefix, sourceKind, sourceRefId, level: null });
  return { features: [built.feature, ...(built.extraFeatures ?? [])], resources: [built.resource, ...(built.extraResources ?? [])].filter(Boolean) as ResourceGrant[] };
}

/**
 * The saved entries each draft had made (by localId, in the order of its ids), and the rest.
 * Two traits of one name share an id, so an id takes one entry at a time, in the order they were saved.
 */
function claimEntries<T>(entries: T[], idOf: (entry: T) => string, generatedBefore: string[], owners: [localId: string, ids: string[]][]) {
  const rest = [...entries];
  const take = (id: string) => {
    const i = rest.findIndex(entry => idOf(entry) === id);
    return i < 0 ? undefined : rest.splice(i, 1)[0];
  };
  generatedBefore.forEach(take);
  const own = new Map(owners.map(([localId, ids]) => [localId, ids.map(take)]));
  /** What came from elsewhere stays, unless something made now has its id. */
  const kept = (made: T[]) => rest.filter(entry => !made.some(m => idOf(m) === idOf(entry)));
  return { own, kept };
}

export function serializeDraftTraits(args: {
  originalFeatures: Feature[]; originalResources?: ResourceGrant[]; originalDrafts: DraftTrait[];
  editedDrafts: DraftTrait[]; idPrefix: string; sourceKind: Feature['source']['kind']; sourceRefId: string;
  /** What the form's own fields (not its traits) make now, and the ids of what they had made at the last save. */
  generatedFeatures?: Feature[]; generatedBefore?: string[]; owners?: TraitOwner[];
  /** What the original's ids begin with, when an edit changes it (a subrace is called after its name). */
  originalIdPrefix?: string;
}): { features: Feature[]; resources: ResourceGrant[]; owners: TraitOwner[] } {
  const originalByLocal = new Map(args.originalDrafts.map(d => [d.localId, d]));
  const ownerByLocal = new Map((args.owners ?? []).map(o => [o.localId, o]));
  const inferred = args.originalDrafts.map(draft => {
    const compiled = compileTrait(draft, args.originalIdPrefix ?? args.idPrefix, args.sourceKind, args.sourceRefId);
    return ownerByLocal.get(draft.localId) ?? { localId: draft.localId, featureIds: compiled.features.map(f => f.id), resourceIds: compiled.resources.map(r => r.resourceId) };
  });
  const savedFeatures = claimEntries(args.originalFeatures, f => f.id, args.generatedBefore ?? [], inferred.map(o => [o.localId, o.featureIds]));
  const savedResources = claimEntries(args.originalResources ?? [], r => r.resourceId, [], inferred.map(o => [o.localId, o.resourceIds]));
  const generated = args.generatedFeatures ?? [];
  const features: Feature[] = [];
  const resources: ResourceGrant[] = [];
  const owners: TraitOwner[] = [];
  for (const edited of args.editedDrafts) {
    const previous = originalByLocal.get(edited.localId);
    const oldCompiled = previous ? compileTrait(previous, args.idPrefix, args.sourceKind, args.sourceRefId) : null;
    const newCompiled = compileTrait(edited, args.idPrefix, args.sourceKind, args.sourceRefId);
    const mergedFeatures = newCompiled.features.map((next, i) => {
      const actual = savedFeatures.own.get(edited.localId)?.[i];
      return actual && oldCompiled?.features[i] ? mergeRepresented(actual, oldCompiled.features[i], next) : next;
    });
    const mergedResources = newCompiled.resources.map((next, i) => {
      const actual = savedResources.own.get(edited.localId)?.[i];
      return actual && oldCompiled?.resources[i] ? mergeRepresented(actual, oldCompiled.resources[i], next) : next;
    });
    features.push(...mergedFeatures); resources.push(...mergedResources);
    owners.push({ localId: edited.localId, featureIds: mergedFeatures.map(f => f.id), resourceIds: mergedResources.map(r => r.resourceId) });
  }
  return {
    features: [...generated, ...savedFeatures.kept([...generated, ...features]), ...features],
    resources: [...savedResources.kept(resources), ...resources],
    owners,
  };
}

export type BackgroundFeatureDraft = { localId: string; name: string; description: string };
function compileBackgroundFeature(draft: BackgroundFeatureDraft, id: string): Feature {
  const slug = draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return { id: id + '_' + slug, name: draft.name, description: draft.description.trim() || draft.name,
    source: { kind: 'background', refId: id }, level: null, actions: [], choices: [], passive: true, effects: [] };
}
export function serializeBackgroundFeatures(original: Background | null | undefined, originalDrafts: BackgroundFeatureDraft[], editedDrafts: BackgroundFeatureDraft[], id: string, generated: Feature[], generatedBefore: string[]): { features: Feature[]; owners: TraitOwner[] } {
  const originalByLocal = new Map(originalDrafts.map(d => [d.localId, d]));
  const storedOwners = ((original?.homebrewDraft as NestedBuilderDraft | undefined)?.traitOwners ?? []);
  const ownerByLocal = new Map(storedOwners.map(o => [o.localId, o]));
  const inferred = originalDrafts.map(d => ownerByLocal.get(d.localId) ?? { localId: d.localId, featureIds: [compileBackgroundFeature(d, id).id], resourceIds: [] });
  const saved = claimEntries(original?.features ?? [], f => f.id, generatedBefore, inferred.map(o => [o.localId, o.featureIds]));
  const features: Feature[] = [];
  const owners: TraitOwner[] = [];
  for (const draft of editedDrafts) {
    const next = compileBackgroundFeature(draft, id); const previous = originalByLocal.get(draft.localId);
    const actual = saved.own.get(draft.localId)?.[0];
    const merged = actual && previous ? mergeRepresented(actual, compileBackgroundFeature(previous, id), next) : next;
    features.push(merged); owners.push({ localId: draft.localId, featureIds: [merged.id], resourceIds: [] });
  }
  return { features: [...generated, ...saved.kept([...generated, ...features]), ...features], owners };
}
