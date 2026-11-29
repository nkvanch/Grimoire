import { useState, useEffect } from 'react';
import { useBrowseStateStore } from '../../store/browseStateStore';
import { REQUIREMENT_LABELS } from './asiFeatPickerModel';

/** The feat list's search, filters and sort, restored from and saved to the browse-state store under `browseStateKey`. */
export function useFeatBrowseState(browseStateKey: string | undefined) {
  // BROWSE-STATE-1: restore this picker's own search/filters/sort from the
  // context-aware key the caller passed in (undefined key = no restore, a
  // fresh, empty state every time — the pre-existing behavior for any
  // caller not yet updated).
  const savedBrowse = browseStateKey ? useBrowseStateStore.getState().getBrowseState(browseStateKey) : {};
  const savedFilters = savedBrowse.filters ?? {};
  const [search, setSearch] = useState(savedBrowse.search ?? '');
  // CREATION-FILTERS-1: prerequisite is a real field on Feat (free text,
  // but presence/absence is a clean binary) — helps a player quickly find
  // feats they actually qualify to take without reading every card.
  const [prereqFilter, setPrereqFilter] = useState<'all' | 'none' | 'has'>((savedFilters.prereqFilter as 'all' | 'none' | 'has') ?? 'all');
  // Official/Homebrew — real, derived from homebrewFeatIds membership.
  const [officialFilter, setOfficialFilter] = useState<'all' | 'official' | 'homebrew'>(
    (savedFilters.officialFilter as 'all' | 'official' | 'homebrew') ?? 'all',
  );
  // Source/Pack — Feat.source is a REAL per-item field (named sourcebook
  // constants for official feats, e.g. PHB/XGE/TCE; author-chosen or
  // 'Homebrew' for homebrew ones) — a distinct axis from Official/Homebrew,
  // not collapsed into it. Multi-select: OR within this field.
  const [sourceFilter, setSourceFilter] = useState<Set<string>>(new Set((savedFilters.sourceFilter as string[] | undefined) ?? []));
  // FILTER-METADATA-3: requirement-type is derived from the same
  // prerequisite text evaluatePrerequisite() already parses (see
  // featBrowse.ts) — a feat's prerequisite can legitimately match more
  // so this is OR-within-field like every other multi-select here.
  // Grants-ASI/Proficiency/Activation are real, structured Feat/Feature
  // fields, no parsing involved.
  const [requirementFilter, setRequirementFilter] = useState<Set<string>>(
    new Set((savedFilters.requirementFilter as string[] | undefined) ?? []),
  );
  // OR-within-field, matching every other multi-select filter in this app
  // (FilterChipRow.tsx's documented convention) — selecting both ASI and
  // Proficiency shows feats granting EITHER, not only feats granting both.
  const [grantsFilter, setGrantsFilter] = useState<Set<'asi' | 'proficiency' | 'activation'>>(
    new Set((savedFilters.grantsFilter as ('asi' | 'proficiency' | 'activation')[] | undefined) ?? []),
  );
  // Eligibility — real, evaluated against THIS entity via the same
  // evaluatePrerequisite() the "take anyway" override already uses.
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | 'eligible' | 'ineligible'>(
    (savedFilters.eligibilityFilter as 'all' | 'eligible' | 'ineligible') ?? 'all',
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState(savedBrowse.sort ?? 'name_asc');

  useEffect(() => {
    if (!browseStateKey) return;
    useBrowseStateStore.getState().setBrowseState(browseStateKey, {
      search,
      sort,
      filters: {
        prereqFilter,
        officialFilter,
        eligibilityFilter,
        sourceFilter: Array.from(sourceFilter),
        requirementFilter: Array.from(requirementFilter),
        grantsFilter: Array.from(grantsFilter),
      },
    });
  }, [browseStateKey, search, sort, prereqFilter, officialFilter, eligibilityFilter, sourceFilter, requirementFilter, grantsFilter]);

  const activeFilterChips = [
    ...(prereqFilter !== 'all'
      ? [{ key: 'prereq', label: prereqFilter === 'none' ? 'No prerequisite' : 'Has prerequisite', onClear: () => setPrereqFilter('all') }]
      : []),
    ...(officialFilter !== 'all'
      ? [{ key: 'official', label: officialFilter === 'official' ? 'Official' : 'Homebrew', onClear: () => setOfficialFilter('all') }]
      : []),
    ...(eligibilityFilter !== 'all'
      ? [
          {
            key: 'eligibility',
            label: eligibilityFilter === 'eligible' ? 'Eligible' : 'Ineligible',
            onClear: () => setEligibilityFilter('all'),
          },
        ]
      : []),
    ...Array.from(sourceFilter).map(s => ({
      key: `src_${s}`,
      label: s,
      onClear: () =>
        setSourceFilter(prev => {
          const n = new Set(prev);
          n.delete(s);
          return n;
        }),
    })),
    ...Array.from(requirementFilter).map(r => ({
      key: `req_${r}`,
      label: REQUIREMENT_LABELS[r],
      onClear: () =>
        setRequirementFilter(prev => {
          const n = new Set(prev);
          n.delete(r);
          return n;
        }),
    })),
    ...Array.from(grantsFilter).map(g => ({
      key: `grants_${g}`,
      label: `Grants ${g}`,
      onClear: () =>
        setGrantsFilter(prev => {
          const n = new Set(prev);
          n.delete(g);
          return n;
        }),
    })),
  ];
  function clearAllFilters() {
    setEligibilityFilter('all');
    setPrereqFilter('all');
    setOfficialFilter('all');
    setSourceFilter(new Set());
    setRequirementFilter(new Set());
    setGrantsFilter(new Set());
  }

  return {
    search,
    setSearch,
    sort,
    setSort,
    filtersOpen,
    setFiltersOpen,
    prereqFilter,
    setPrereqFilter,
    officialFilter,
    setOfficialFilter,
    sourceFilter,
    setSourceFilter,
    requirementFilter,
    setRequirementFilter,
    grantsFilter,
    setGrantsFilter,
    eligibilityFilter,
    setEligibilityFilter,
    activeFilterChips,
    clearAllFilters,
  };
}

export type FeatBrowseState = ReturnType<typeof useFeatBrowseState>;
