// app/creation/race.tsx
// Race list — tap row to navigate to detail, long-press chevron to expand description.
import { rulesetLabel } from '../../src/content/rulesets';
import { suggestFirst } from '../../src/content/rulesetSuggestion';
import { useCharacterStore as useCreationDraftStore } from '../../src/store/characterStore';
import { View, Text, StyleSheet } from 'react-native';
import { CreationList } from '../../src/components/creation/CreationList';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useFocusEffect } from 'expo-router';
import { globalContentDB } from '../../src/content/classes/library';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { HomebrewBadge, NonSrdBadge, isNonSrd } from '../../src/components/NonSrdBadge';
import { MissingRulesetContentBanner } from '../../src/components/MissingRulesetContentBanner';
import { useOfficialContentVersion } from '../../src/hooks/useOfficialContentVersion';
import { useEditionFilter, EditionFilterSections } from '../../src/components/EditionFilter';
import { EditionBadge } from '../../src/components/EditionBadge';
import { FilterChipRow, MultiSelectChipRow, FilterSection, OfficialHomebrewChipRow, ActiveFilterChips, chipsOf, hasAnyOf } from '../../src/components/FilterChipRow';
import {
  RACE_GIFTS, RACE_SIZE_ORDER, RACE_MOVEMENT_TYPES, hasDarkvision, raceGives, raceMovementTypes, raceSortOptions, raceWithSubraces, type RaceGift,
} from '../../src/content/races/raceBrowse';
import { sortByOption } from '../../src/content/contentQuery';
import { SortControl } from '../../src/components/SortControl';
import type { Ability, Race } from '../../src/engine/types';
import { ABILITY_OPTIONS, abilitiesRaised, featureLines } from '../../src/content/abilityBonuses';
import { useBrowseStateStore } from '../../src/store/browseStateStore';
import { usePendingSelectionStore } from '../../src/store/pendingSelectionStore';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';

const SCREEN_KEY = 'race_picker';

const RACE_DESCRIPTIONS: Record<string, string> = {
  human:      'Humans are the most adaptable and ambitious people among the common races. +1 to all ability scores, one extra language.',
  elf:        'Elves are a magical people of otherworldly grace. DEX +2. Darkvision 60 ft. Advantage on saves vs charm, immune to magical sleep.',
  dwarf:      'Bold and hardy, dwarves are known for skilled warriors and smiths. CON +2. Darkvision 60 ft. Resistance to poison. Speed 25 ft, not reduced by heavy armor.',
  halfling:   "The comforts of home are the goals of most halflings' lives. DEX +2. Lucky — reroll 1s. Brave — advantage vs fear. Speed 25 ft.",
  dragonborn: 'Born of dragons, dragonborn walk proudly through a world. STR +2, CHA +1. Breath weapon based on draconic ancestry. Resistance to that damage type.',
  gnome:      "A gnome's energy and enthusiasm for living shines through. INT +2. Darkvision 60 ft. Advantage on INT/WIS/CHA saves vs magic. Speed 25 ft.",
  half_elf:   'Half-elves combine the best of both human and elf heritage. CHA +2, +1 to two other stats. Darkvision 60 ft. Two extra skill proficiencies.',
  half_orc:   "Half-orcs' orcish blood gives them a resilient nature. STR +2, CON +1. Darkvision 60 ft. Relentless Endurance. Savage Attacks on crits.",
  tiefling:   'Tieflings are derived from humans who made a deal with devils. INT +1, CHA +2. Darkvision 60 ft. Resistance to fire. Hellish Rebuke and Darkness spells.',
};

// COMPENDIUM-1: SIZE_ORDER/hasDarkvision/raceMovementTypes moved to
// src/content/races/raceBrowse.ts (imported above) so the Compendium's
// Race browser shares the exact same derivation, not a second copy.
const SIZE_ORDER = RACE_SIZE_ORDER;
const GIFT_OPTIONS = RACE_GIFTS.map(g => ({ id: g, label: g[0].toUpperCase() + g.slice(1) }));

export default function RaceScreen() {
  const router  = useRouter();
  // BROWSE-STATE-1: restore search/filters/sort saved before navigating away
  // (e.g. into "+ Create new homebrew race") — session-local, see
  // browseStateStore.ts's header comment.
  const saved = useBrowseStateStore.getState().getBrowseState(SCREEN_KEY);
  const setBrowseState = useBrowseStateStore(s => s.setBrowseState);
  const savedFilters = saved.filters ?? {};
  const [search,   setSearch]   = useState(saved.search ?? '');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sizeFilter, setSizeFilter] = useState<string | null>((savedFilters.sizeFilter as string) ?? null);
  const [darkvisionOnly, setDarkvisionOnly] = useState(!!savedFilters.darkvisionOnly);
  const [movementFilter, setMovementFilter] = useState<Set<string>>(new Set((savedFilters.movementFilter as string[]) ?? []));
  const edition = useEditionFilter(savedFilters);   // Game / Version, starting on the character's own rules
  const [officialFilter, setOfficialFilter] = useState<'all' | 'official' | 'homebrew'>((savedFilters.officialFilter as 'all' | 'official' | 'homebrew') ?? 'all');
  const [hasSubracesOnly, setHasSubracesOnly] = useState(!!savedFilters.hasSubracesOnly);
  const [abilityFilter, setAbilityFilter] = useState<Set<Ability>>(new Set((savedFilters.abilityFilter as Ability[]) ?? []));
  const [givesFilter, setGivesFilter] = useState<Set<RaceGift>>(new Set((savedFilters.givesFilter as RaceGift[]) ?? []));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState(saved.sort ?? 'name_asc');
  useEffect(() => {
    setBrowseState(SCREEN_KEY, {
      search, sort,
      filters: { sizeFilter, darkvisionOnly, movementFilter: Array.from(movementFilter), ...edition.toSave, officialFilter, hasSubracesOnly, abilityFilter: Array.from(abilityFilter), givesFilter: Array.from(givesFilter) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sort, sizeFilter, darkvisionOnly, movementFilter, edition.choice, officialFilter, hasSubracesOnly, abilityFilter, givesFilter]);
  const homebrewRaces = useHomebrewStore(s => s.races);
  const homebrewSubraces = useHomebrewStore(s => s.subraces);
  const sortOptions = raceSortOptions(r => homebrewRaces.some(hr => hr.id === r.id));

  // SAVE-AND-ADD-1: if we're returning from "+ Create new" having just
  // saved a homebrew race, go straight to that race's detail screen — the
  // same place tapping it in the list would take the player, so nothing
  // about the "select a race" flow silently forces or skips a choice.
  // useFocusEffect (not a plain useEffect keyed on homebrewRaces) is
  // required here: this screen stays MOUNTED but unfocused while the
  // builder is on top of it in the stack, and Zustand's homebrewStore
  // subscription doesn't care about focus — a plain effect fired the
  // instant the builder's saveItem() resolved (while still backgrounded),
  // racing against the builder's own goBack() and losing almost every
  // time (confirmed via live testing: the consume+navigate call landed,
  // but was immediately clobbered by the builder's back-navigation
  // completing a moment later). useFocusEffect defers this to the moment
  // the screen actually regains focus, after that race is long over.
  useFocusEffect(
    useCallback(() => {
      const newId = usePendingSelectionStore.getState().consumePending(SCREEN_KEY);
      if (newId) router.replace(`/creation/race-detail?id=${newId}`);
    }, [router])
  );

  // CREATION-FILTERS-1: real, present field only (Race.size is a closed
  // union) — sizes actually present in the official list, in standard
  // D&D size order rather than alphabetically.
  const everyRace = [...globalContentDB.races, ...homebrewRaces];
  const availableSizes = SIZE_ORDER.filter(s => everyRace.some(r => r.size === s));
  const availableMovement = RACE_MOVEMENT_TYPES.filter(m => everyRace.some(r => raceMovementTypes(r).includes(m)))
    .map(m => ({ id: m, label: m[0].toUpperCase() + m.slice(1) }));

  useOfficialContentVersion();   // follow pack installs and removals while this list is open
  const suggestedRuleset = useCreationDraftStore.getState().draft?.rulesetId;
  // the same filters for the person's own races as for the books'
  const passes = (r: Race) => {
    if (!r.name.toLowerCase().includes(search.toLowerCase()) || (sizeFilter && r.size !== sizeFilter) || (darkvisionOnly && !hasDarkvision(r))) return false;
    if (movementFilter.size > 0 && !hasAnyOf(movementFilter, raceMovementTypes(r))) return false;
    if (!hasSubracesOnly && abilityFilter.size === 0 && givesFilter.size === 0) return true;
    const parts = raceWithSubraces(r, homebrewSubraces);
    return (!hasSubracesOnly || parts.length > 1) && hasAnyOf(abilityFilter, abilitiesRaised(parts)) && hasAnyOf(givesFilter, raceGives(parts));
  };
  const races = officialFilter === 'homebrew' ? [] : suggestFirst(
    sortByOption(globalContentDB.races.filter(r => edition.matches(r, true) && passes(r)), sortOptions, sort), suggestedRuleset);
  const filteredHomebrewRaces = officialFilter === 'official' ? [] : homebrewRaces.filter(r => edition.matches(r, false) && passes(r));
  const activeFilterChips = [
    ...(sizeFilter ? [{ key: 'size', label: sizeFilter, onClear: () => setSizeFilter(null) }] : []),
    ...(darkvisionOnly ? [{ key: 'dv', label: 'Darkvision', onClear: () => setDarkvisionOnly(false) }] : []),
    ...chipsOf(movementFilter, setMovementFilter, 'mv', m => m),
    ...chipsOf(abilityFilter, setAbilityFilter, 'raises', a => `+${a.toUpperCase()}`),
    ...chipsOf(givesFilter, setGivesFilter, 'gives', g => g),
    ...edition.chips,
    ...(officialFilter !== 'all' ? [{ key: 'official', label: officialFilter === 'official' ? 'Official' : 'Homebrew', onClear: () => setOfficialFilter('all') }] : []),
    ...(hasSubracesOnly ? [{ key: 'has_subraces', label: 'Has Subraces', onClear: () => setHasSubracesOnly(false) }] : []),
  ];
  function clearAllFilters() {
    setSizeFilter(null); setDarkvisionOnly(false); setMovementFilter(new Set());
    edition.clear(); setOfficialFilter('all'); setHasSubracesOnly(false);
    setAbilityFilter(new Set()); setGivesFilter(new Set());
  }

  // SCROLL-HEADER-1: heading/search/filters used to sit in a plain View
  // above the FlatList — a fixed header that never scrolled away, wasting
  // screen space once the player opens Filters. Moved into
  // ListHeaderComponent so it scrolls with the list like everything else.
  const listHeader = (
    <>
      <Text style={styles.heading}>Select Race</Text>
      <MissingRulesetContentBanner ruleset={suggestedRuleset} />
      {suggestedRuleset ? <Text style={{ textAlign: 'center', color: Colors.textDim, fontSize: FontSize.xs, marginTop: -Spacing.sm, marginBottom: Spacing.sm }}>{rulesetLabel(suggestedRuleset)} content is listed first.</Text> : null}
      <View style={styles.divider} />

      <View style={styles.searchRow}>
        <TextInput
          style={[styles.search, styles.searchFlex]}
          placeholder="Search"
          placeholderTextColor={Colors.textDim}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* PERF-SORT-1 (item 3): Filters + Sort share one row, pinned to
          opposite ends, consistent with every other browse screen. */}
      <View style={styles.controlsRow}>
        <Pressable
          style={[styles.filtersToggle, filtersOpen && styles.darkvisionToggleActive]}
          onPress={() => setFiltersOpen(v => !v)}
        >
          <Text style={[styles.darkvisionToggleTxt, filtersOpen && styles.darkvisionToggleTxtActive]}>Filters</Text>
        </Pressable>
        <SortControl options={sortOptions} value={sort} onChange={setSort} />
      </View>

      {filtersOpen && (
        <View style={styles.filterPanel}>
          <FilterSection label="Size">
            <FilterChipRow options={availableSizes.map(sz => ({ id: sz, label: sz }))} value={sizeFilter} onChange={setSizeFilter} />
          </FilterSection>
          <FilterSection label="Movement">
            <MultiSelectChipRow options={availableMovement} values={movementFilter} onChange={setMovementFilter} />
          </FilterSection>
          <FilterSection label="Raises">
            <MultiSelectChipRow options={ABILITY_OPTIONS} values={abilityFilter} onChange={setAbilityFilter} />
          </FilterSection>
          <FilterSection label="Gives">
            <MultiSelectChipRow options={GIFT_OPTIONS} values={givesFilter} onChange={setGivesFilter} />
          </FilterSection>
          <EditionFilterSections edition={edition} official={globalContentDB.races} homebrew={homebrewRaces} />
          <FilterSection label="Official / Homebrew">
            <OfficialHomebrewChipRow value={officialFilter} onChange={setOfficialFilter} />
          </FilterSection>
          <Pressable
            style={[styles.darkvisionToggle, hasSubracesOnly && styles.darkvisionToggleActive, styles.darkvisionToggleInline]}
            onPress={() => setHasSubracesOnly(v => !v)}
          >
            <Text style={[styles.darkvisionToggleTxt, hasSubracesOnly && styles.darkvisionToggleTxtActive]}>
              {hasSubracesOnly ? '✓ ' : ''}Has Subraces / Variants
            </Text>
          </Pressable>
          <Pressable
            style={[styles.darkvisionToggle, darkvisionOnly && styles.darkvisionToggleActive, styles.darkvisionToggleInline]}
            onPress={() => setDarkvisionOnly(v => !v)}
          >
            <Text style={[styles.darkvisionToggleTxt, darkvisionOnly && styles.darkvisionToggleTxtActive]}>
              {darkvisionOnly ? '✓ ' : ''}Darkvision only
            </Text>
          </Pressable>
        </View>
      )}
      <ActiveFilterChips chips={activeFilterChips} onClearAll={clearAllFilters} />
    </>
  );

  const raceRow = (item: Race, homebrew: boolean) => {
    const isOpen = expanded === item.id;
    const desc   = homebrew ? undefined : RACE_DESCRIPTIONS[item.id];
    return (
      <View style={styles.itemWrap}>
        {/* Primary tap → navigate to detail. Chevron tap → expand description. */}
        <Pressable
          style={styles.row}
          onPress={() => router.push(`/creation/race-detail?id=${item.id}`)}
        >
          <Text style={styles.rowName}>{item.name}</Text>
          {/* The edition tells same-named variants apart (the 2014 and the 2024 Human, audit finding RULESET-DUP-1). */}
          {homebrew ? <HomebrewBadge /> : <EditionBadge item={item} official />}
          {!homebrew && isNonSrd(item.srd, item.rulesetId) && <NonSrdBadge />}
          <Pressable
            hitSlop={12}
            onPress={e => { e.stopPropagation(); setExpanded(isOpen ? null : item.id); }}
          >
            <Text style={styles.rowCaret}>{isOpen ? '▲' : '▼'}</Text>
          </Pressable>
          <Text style={styles.rowArrow}>›</Text>
        </Pressable>

        {/* Inline dropdown description */}
        {isOpen && (
          <View style={styles.dropdown}>
            {desc && <Text style={styles.dropdownDesc}>{desc}</Text>}
            <Text style={styles.dropdownFeatures}>
              Features: {featureLines(item).join(', ') || 'None'}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <CreationList header={listHeader} noun="races" official={races} homebrew={filteredHomebrewRaces} builder="/homebrew/race-builder" renderRow={raceRow} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  backBtn:   { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  backBtnText: { fontSize: FontSize.md, color: Colors.gold, fontWeight: FontWeight.bold },
  heading: {
    fontSize: FontSize.xl, fontWeight: FontWeight.black,
    color: Colors.textPrimary, textAlign: 'center',
    paddingTop: Spacing.sm, paddingHorizontal: Spacing.lg, marginBottom: Spacing.md,
  },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.md },
  search: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    fontSize: FontSize.md, color: Colors.textPrimary,
    marginHorizontal: Spacing.lg, marginBottom: Spacing.sm,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.xs, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  searchFlex: { flex: 1, marginHorizontal: 0, marginBottom: 0 },
  filterPanel: { marginBottom: Spacing.xs },

  filtersToggle: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface,
    backgroundColor: Colors.surface, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  darkvisionToggle: {
    alignSelf: 'flex-start', marginHorizontal: Spacing.lg, marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, backgroundColor: Colors.surface,
  },
  darkvisionToggleInline: { marginHorizontal: Spacing.lg },
  darkvisionToggleActive: { backgroundColor: Colors.picked, borderColor: Colors.gold },
  darkvisionToggleTxt:    { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  darkvisionToggleTxtActive: { color: Colors.pickedInk },

  itemWrap: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.md, gap: Spacing.sm,
  },
  rowName:  { fontSize: FontSize.md, color: Colors.textPrimary, flex: 1 },
  rowCaret: { fontSize: FontSize.sm, color: Colors.textDim, paddingHorizontal: 4 },
  rowArrow: { fontSize: FontSize.xl, color: Colors.textDim },

  dropdown: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  dropdownDesc:     { fontSize: FontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.xs, lineHeight: 20 },
  dropdownFeatures: { fontSize: FontSize.sm, color: Colors.textDim },

  rulesetTag: {
    backgroundColor: Colors.textSecondary + '22', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.textSecondary + '66',
    paddingHorizontal: Spacing.sm, paddingVertical: 2,
  },
  rulesetTagTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
});
