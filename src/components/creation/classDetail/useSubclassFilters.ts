import { useState } from 'react';
import { SubclassAddition } from '../../../content/subclasses/subclassBrowse';

/** Search, filter and sort state for the class detail screen's subclass list. */
export function useSubclassFilters() {
  // Subclass list — collapsed by default, its own dropdown control (inside
  // this class's own detail screen, not the outer class-selection list).
  const [subclassesOpen, setSubclassesOpen] = useState(false);
  // CREATION-FILTERS-1: dev/personal builds show every subclass (not just
  // the SRD-tagged one) — some classes have 10+ once every sourcebook's
  // options are included, with no way to narrow the list before this.
  const [subclassSearch, setSubclassSearch] = useState('');
  // SHARED-QUERY-1: Parent Class/Game/Ruleset/Unlock Level are deliberately
  // NOT filter controls here — this screen is already scoped to one
  // specific class (context determines Parent Class), and the campaign/
  // character context already determines Ruleset. Unlock level stays a
  // per-row badge (real info) but not a filter axis — matches the revised
  // Subclass filter spec (Source/Pack, Official/Homebrew, "What it adds"
  // only).
  const [subclassOfficialFilter, setSubclassOfficialFilter] = useState<'all' | 'official' | 'homebrew'>('all');
  const [subclassAddsFilter, setSubclassAddsFilter] = useState<Set<SubclassAddition>>(new Set());
  const [subclassFiltersOpen, setSubclassFiltersOpen] = useState(false);
  const [subclassSort, setSubclassSort] = useState('name_asc');
  return {
    subclassesOpen,
    setSubclassesOpen,
    subclassSearch,
    setSubclassSearch,
    subclassOfficialFilter,
    setSubclassOfficialFilter,
    subclassAddsFilter,
    setSubclassAddsFilter,
    subclassFiltersOpen,
    setSubclassFiltersOpen,
    subclassSort,
    setSubclassSort,
  };
}
