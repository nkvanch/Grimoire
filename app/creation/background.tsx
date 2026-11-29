// app/creation/background.tsx
// Background list + detail page with personality trait selectors.
import { rulesetLabel } from '../../src/content/rulesets';
import { suggestFirst } from '../../src/content/rulesetSuggestion';
import { useCharacterStore as useCreationDraftStore } from '../../src/store/characterStore';
import { View, Text } from 'react-native';
import { FlatList, ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { globalContentDB } from '../../src/content/classes/library';
import { SkillName } from '../../src/engine/types';
import { backgroundSkillGrants, backgroundSortOptions } from '../../src/content/backgrounds/backgroundBrowse';
import { sortByOption } from '../../src/content/contentQuery';
import { SortControl } from '../../src/components/SortControl';
import { NonSrdBadge, isNonSrd } from '../../src/components/NonSrdBadge';
import { MissingRulesetContentBanner } from '../../src/components/MissingRulesetContentBanner';
import { useOfficialContentVersion } from '../../src/hooks/useOfficialContentVersion';
import { useEditionFilter, EditionFilterSections } from '../../src/components/EditionFilter';
import { EditionBadge } from '../../src/components/EditionBadge';
import {
  MultiSelectChipRow, FilterSection, OfficialHomebrewChipRow,
  ActiveFilterChips, ZeroResultsState
} from '../../src/components/FilterChipRow';
import { Colors, Spacing, FontSize, scrollBottomPadding } from '../../src/theme';
import { useBrowseStateStore } from '../../src/store/browseStateStore';
import { usePendingSelectionStore } from '../../src/store/pendingSelectionStore';
import { BackgroundDetail } from '../../src/components/creation/background/BackgroundDetail';
import { styles } from '../../src/components/creation/background/backgroundStyles';

const SCREEN_KEY = 'background_picker';

// ── List screen ───────────────────────────────────────────────────────────────

export default function BackgroundScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { detail } = useLocalSearchParams<{ detail?: string }>();
  const homebrewBackgrounds = useHomebrewStore(s => s.backgrounds);
  // SAVE-AND-ADD-1: returning from "+ Create new homebrew background" —
  // go straight to that background's own detail view, the same place
  // tapping it in the list would take the player. useFocusEffect (not a
  // plain useEffect on homebrewBackgrounds) — see race.tsx's identical
  // comment for why: a plain effect races against the builder's own
  // goBack() and usually loses, since this screen's homebrewStore
  // subscription updates the instant the builder saves, while still
  // unfocused/backgrounded behind it.
  useFocusEffect(
    useCallback(() => {
      const newId = usePendingSelectionStore.getState().consumePending('background_picker');
      if (newId) router.replace(`/creation/background?detail=${newId}`);
    }, [router])
  );
  const saved = useBrowseStateStore.getState().getBrowseState(SCREEN_KEY);
  const setBrowseState = useBrowseStateStore(s => s.setBrowseState);
  const savedFilters = saved.filters ?? {};
  const [search, setSearch] = useState(saved.search ?? '');
  // Ruleset — real field, sparsely populated (only the paused 5.5e proof
  // slice's Acolyte variant sets it today) — FilterChipRow auto-hides at
  // <=1 option. Equipment/granted-feat filters are NOT offered: Background
  // carries no structured fields for either (classic PHB backgrounds grant
  // neither; only a 2024-style background would, via a mechanism that
  // doesn't exist yet).
  const edition = useEditionFilter(savedFilters);   // Game / Version, starting on the character's own rules
  const [officialFilter, setOfficialFilter] = useState<'all' | 'official' | 'homebrew'>((savedFilters.officialFilter as 'all' | 'official' | 'homebrew') ?? 'all');
  // FILTER-METADATA-2: real, derived from each background's own Feature
  // effects (official) or an equivalent homebrew grant — see
  // backgroundSkillGrants(). Tool Proficiency is real too, now a direct
  // field (Background.toolProficiencies) rather than trapped in BG_DETAIL.
  const [skillFilter, setSkillFilter] = useState<Set<SkillName>>(new Set((savedFilters.skillFilter as SkillName[]) ?? []));
  const [toolFilter, setToolFilter] = useState<Set<string>>(new Set((savedFilters.toolFilter as string[]) ?? []));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState(saved.sort ?? 'name_asc');
  const sortOptions = backgroundSortOptions(b => homebrewBackgrounds.some(hb => hb.id === b.id));
  useEffect(() => {
    setBrowseState(SCREEN_KEY, {
      search, sort,
      filters: { ...edition.toSave, officialFilter, skillFilter: Array.from(skillFilter), toolFilter: Array.from(toolFilter) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sort, edition.choice, officialFilter, skillFilter, toolFilter]);

  useOfficialContentVersion();   // follow pack installs and removals while this list is open

  // If ?detail=id is in the URL, show the detail view inline. This branch comes
  // AFTER all hooks above so hook order stays identical across renders.
  if (detail) return <BackgroundDetail id={detail} />;

  const availableSkills = (Array.from(new Set(globalContentDB.backgrounds.flatMap(backgroundSkillGrants))))
    .sort().map(s => ({ id: s, label: s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) }));
  const availableTools = Array.from(new Set(globalContentDB.backgrounds.flatMap(b => b.toolProficiencies ?? [])))
    .sort().map(t => ({ id: t, label: t }));

  const suggestedRuleset = useCreationDraftStore.getState().draft?.rulesetId;
  const backgrounds = officialFilter === 'homebrew' ? [] : suggestFirst(sortByOption(globalContentDB.backgrounds.filter(b =>
    b.name.toLowerCase().includes(search.toLowerCase()) &&
    edition.matches(b, true) &&
    (skillFilter.size === 0 || Array.from(skillFilter).some(s => backgroundSkillGrants(b).includes(s))) &&
    (toolFilter.size === 0 || Array.from(toolFilter).some(t => (b.toolProficiencies ?? []).includes(t)))
  ), sortOptions, sort), suggestedRuleset);
  const filteredHomebrewBackgrounds = officialFilter === 'official' ? [] : sortByOption(homebrewBackgrounds.filter(b =>
    edition.matches(b, false) &&
    b.name.toLowerCase().includes(search.toLowerCase()) &&
    (skillFilter.size === 0 || Array.from(skillFilter).some(s => backgroundSkillGrants(b).includes(s))) &&
    (toolFilter.size === 0 || Array.from(toolFilter).some(t => (b.toolProficiencies ?? []).includes(t)))
  ), sortOptions, sort);
  const activeFilterChips = [
    ...edition.chips,
    ...(officialFilter !== 'all' ? [{ key: 'official', label: officialFilter === 'official' ? 'Official' : 'Homebrew', onClear: () => setOfficialFilter('all') }] : []),
    ...Array.from(skillFilter).map(s => ({ key: `skill_${s}`, label: s, onClear: () => setSkillFilter(prev => { const n = new Set(prev); n.delete(s); return n; }) })),
    ...Array.from(toolFilter).map(t => ({ key: `tool_${t}`, label: t, onClear: () => setToolFilter(prev => { const n = new Set(prev); n.delete(t); return n; }) })),
  ];
  function clearAllFilters() {
    edition.clear(); setOfficialFilter('all'); setSkillFilter(new Set()); setToolFilter(new Set());
  }
  const noResults = backgrounds.length === 0 && filteredHomebrewBackgrounds.length === 0;

  // SCROLL-HEADER-1: see race.tsx's identical comment — heading/search/
  // filters now scroll away with the list instead of staying pinned above it.
  const listHeader = (
    <>
      <Text style={styles.heading}>Select Background</Text>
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

      <View style={styles.controlsRow}>
        <Pressable
          style={[styles.filtersToggle, filtersOpen && styles.filtersToggleActive]}
          onPress={() => setFiltersOpen(v => !v)}
        >
          <Text style={[styles.filtersToggleTxt, filtersOpen && styles.filtersToggleTxtActive]}>Filters</Text>
        </Pressable>
        <SortControl options={sortOptions} value={sort} onChange={setSort} />
      </View>

      {filtersOpen && (
        <View style={styles.filterPanel}>
          <EditionFilterSections edition={edition} official={globalContentDB.backgrounds} homebrew={homebrewBackgrounds} />
          <FilterSection label="Skill Proficiency">
            <MultiSelectChipRow options={availableSkills} values={skillFilter} onChange={setSkillFilter} scrollable />
          </FilterSection>
          <FilterSection label="Tool Proficiency">
            <MultiSelectChipRow options={availableTools} values={toolFilter} onChange={setToolFilter} scrollable />
          </FilterSection>
          <FilterSection label="Official / Homebrew">
            <OfficialHomebrewChipRow value={officialFilter} onChange={setOfficialFilter} />
          </FilterSection>
        </View>
      )}
      <ActiveFilterChips chips={activeFilterChips} onClearAll={clearAllFilters} />
    </>
  );

  return (
    <View style={styles.container}>
      {noResults ? (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: scrollBottomPadding(insets.bottom) }]}>
          {listHeader}
          <ZeroResultsState
            hasActiveFilters={activeFilterChips.length > 0}
            emptyMessage="No backgrounds match your search."
            onClearFilters={clearAllFilters}
          />
        </ScrollView>
      ) : (
        <FlatList
          data={backgrounds}
          keyExtractor={b => b.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: scrollBottomPadding(insets.bottom) }]}
          renderItem={({ item }) => (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/creation/background?detail=${item.id}`)}
            >
              <Text style={styles.rowName}>{item.name}</Text>
              {/* Distinguishes same-named ruleset variants (e.g. the paused
                  5.5e proof-slice's "Acolyte" alongside the classic one) —
                  audit finding RULESET-DUP-1. */}
              <EditionBadge item={item} official />
              {isNonSrd(item.srd, item.rulesetId) && <NonSrdBadge />}
              <Text style={styles.rowArrow}>›</Text>
            </Pressable>
          )}
          ListFooterComponent={
            <View style={styles.homebrewSection}>
              <View style={styles.homebrewHeader}>
                <Text style={styles.homebrewHeading}>HOMEBREW BACKGROUNDS</Text>
                <Pressable
                  style={styles.createNewBtn}
                  onPress={() => router.push('/homebrew/background-builder')}
                >
                  <Text style={styles.createNewTxt}>+ Create new</Text>
                </Pressable>
              </View>
              {filteredHomebrewBackgrounds.length === 0 ? (
                <Text style={styles.homebrewEmptyText}>No homebrew backgrounds yet.</Text>
              ) : (
                filteredHomebrewBackgrounds.map(item => (
                  <Pressable
                    key={item.id}
                    style={styles.row}
                    onPress={() => router.push(`/creation/background?detail=${item.id}`)}
                  >
                    <Text style={styles.rowName}>{item.name}</Text>
                    <View style={styles.homebrewTag}>
                      <Text style={styles.homebrewTagTxt}>Homebrew</Text>
                    </View>
                    <Text style={styles.rowArrow}>›</Text>
                  </Pressable>
                ))
              )}
            </View>
          }
        />
      )}
    </View>
  );
}
