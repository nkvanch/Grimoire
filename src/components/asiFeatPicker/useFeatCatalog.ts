import { useMemo } from 'react';
import { evaluatePrerequisite } from '../../engine/featPrereq';
import { featGrantsAsi, featGrantsProficiency, featGrantsActivation, featSortOptions } from '../../content/feats/featBrowse';
import { sortByOption } from '../../content/contentQuery';
import { ALL_FEATS } from '../../content/feats/index';
import { globalContentDB } from '../../content/classes/library';
import { useHomebrewStore, homebrewWinsById } from '../../store/homebrewStore';
import { Entity, Feat } from '../../engine/types';
import { filterFeatsByRuleset, REQUIREMENT_CHECKS } from './asiFeatPickerModel';
import type { FeatBrowseState } from './useFeatBrowseState';

/** The feats this character can pick from (official + homebrew, their ruleset only), each prerequisite checked, then searched, filtered and sorted. */
export function useFeatCatalog(entity: Entity, browse: FeatBrowseState) {
  const { search, sort, prereqFilter, officialFilter, sourceFilter, requirementFilter, grantsFilter, eligibilityFilter } = browse;
  const homebrewFeatures = useHomebrewStore(s => s.features);

  // Homebrew "features" (built in the Feature Editor) are authored with
  // source: {kind:'feat', refId: id} — they're standalone custom feats.
  // Reshape them to the Feat type so they slot into the same list, search,
  // dedup, and apply path as the 82 official feats.
  const homebrewFeats: Feat[] = useMemo(
    () =>
      homebrewFeatures.map(f => ({
        id: f.id,
        name: f.name,
        prerequisite: null,
        description: f.description,
        source: 'Homebrew',
        feature: f,
      })),
    [homebrewFeatures],
  );
  // Real homebrew feats authored via app/homebrew/feat-builder.tsx — merged
  // alongside the Feature-Editor workaround above, not replacing it (no
  // migration, existing homebrew feats made the old way keep working).
  const homebrewRealFeats = useHomebrewStore(s => s.feats);
  // Deduped by id with homebrew winning — same homebrewWinsById precedence
  // used everywhere else content merges happen. Previously a plain concat
  // with no dedup at all: a colliding id produced a duplicate React key
  // AND, worse, an internal contradiction — the feat actually applied
  // (allFeats.find, first match) and the prerequisite enforced (prereqById,
  // a Record — last write wins) resolved to OPPOSITE entries by accident of
  // JS array/object semantics (audit finding AICKPICKER-1). Between the two
  // homebrew sources, the real feat-builder's feats win over the older
  // Feature-Editor workaround on collision — the more complete authoring
  // path, and the one added second here.
  // LIVE-RULESET-2 (spec item 1): filtered by the CHARACTER's own
  // entity.rulesetId (always available — this component is never rendered
  // without a real, current entity, see every call site) rather than any
  // app-global/Compendium ruleset state, so a filter set while browsing
  // the Compendium can never leak into this picker or vice versa. Untagged
  // feats (rulesetId undefined — every feat authored before 5.5e, i.e.
  // nearly all of them) stay visible under every ruleset via
  // matchesRuleset's own "untagged = shared" rule; an entity with no
  // rulesetId of its own (every character created before this feature, or
  // one that's never been switched) applies no filter at all, matching
  // today's unfiltered behavior exactly.
  const allFeats = useMemo(
    () =>
      filterFeatsByRuleset(
        homebrewWinsById(globalContentDB.feats ?? ALL_FEATS, homebrewWinsById(homebrewFeats, homebrewRealFeats)),
        entity.rulesetId,
      ),
    [homebrewFeats, homebrewRealFeats, entity.rulesetId],
  );
  // For NonSrdBadge gating — a feat whose winning entry came from either
  // homebrew source is never flagged "Non-SRD" (that's for official content
  // that isn't SRD-safe; homebrew is the user's own work).
  const homebrewFeatIds = useMemo(
    () => new Set([...homebrewFeats.map(f => f.id), ...homebrewRealFeats.map(f => f.id)]),
    [homebrewFeats, homebrewRealFeats],
  );

  // Evaluate each feat's prerequisite against the current entity once.
  const prereqById = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluatePrerequisite>> = {};
    for (const f of allFeats) map[f.id] = evaluatePrerequisite(entity, f.prerequisite);
    return map;
  }, [allFeats, entity]);

  const takenFeatIds = useMemo(
    () => new Set(entity.features.filter(f => f.source.kind === 'feat').map(f => f.source.refId)),
    [entity.features],
  );
  const availableSources = useMemo(
    () =>
      Array.from(new Set(allFeats.map(f => f.source)))
        .sort()
        .map(s => ({ id: s, label: s })),
    [allFeats],
  );
  const sortOptions = useMemo(() => featSortOptions(entity, f => homebrewFeatIds.has(f.id)), [entity, homebrewFeatIds]);
  const filteredFeats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allFeats
      .filter(f => !takenFeatIds.has(f.id))
      .filter(f => f.id !== 'ability_score_improvement_2024') // the Ability Improvements path above is this feat
      .filter(f => q === '' || f.name.toLowerCase().includes(q) || f.description.toLowerCase().includes(q))
      .filter(f => prereqFilter === 'all' || (prereqFilter === 'none' ? !f.prerequisite : !!f.prerequisite))
      .filter(f => officialFilter === 'all' || (officialFilter === 'homebrew') === homebrewFeatIds.has(f.id))
      .filter(f => sourceFilter.size === 0 || sourceFilter.has(f.source))
      .filter(f => requirementFilter.size === 0 || Array.from(requirementFilter).some(r => REQUIREMENT_CHECKS[r](f.prerequisite)))
      .filter(
        f =>
          grantsFilter.size === 0 ||
          Array.from(grantsFilter).some(g =>
            g === 'asi' ? featGrantsAsi(f) : g === 'proficiency' ? featGrantsProficiency(f) : featGrantsActivation(f),
          ),
      )
      .filter(f => eligibilityFilter === 'all' || (prereqById[f.id]?.met ?? true) === (eligibilityFilter === 'eligible'));
    return sortByOption(filtered, sortOptions, sort);
  }, [
    search,
    takenFeatIds,
    allFeats,
    prereqFilter,
    officialFilter,
    sourceFilter,
    homebrewFeatIds,
    requirementFilter,
    grantsFilter,
    eligibilityFilter,
    prereqById,
    sortOptions,
    sort,
  ]);

  return { allFeats, homebrewFeatIds, prereqById, availableSources, sortOptions, filteredFeats };
}
