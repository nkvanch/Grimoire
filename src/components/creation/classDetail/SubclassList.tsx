import { ImperativeRouter } from 'expo-router';
import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { HomebrewSubclass } from '../../../engine/types';
import {
  subclassEntriesForClassMerged,
  subclassAdditions,
  SUBCLASS_ADDITION_LABELS,
  subclassSortOptions,
} from '../../../content/subclasses/subclassBrowse';
import { sortByOption } from '../../../content/contentQuery';
import { NonSrdBadge, isNonSrd } from '../../NonSrdBadge';
import { EditionBadge } from '../../EditionBadge';
import { MultiSelectChipRow, FilterSection, OfficialHomebrewChipRow, ActiveFilterChips } from '../../FilterChipRow';
import { SortControl } from '../../SortControl';
import { Colors, Spacing } from '../../../theme';
import { styles } from './classDetailStyles';
import { useSubclassFilters } from './useSubclassFilters';

/** Subclasses — a real dropdown, collapsed by default. Renders nothing when the class has none. */
export function SubclassList({
  classId,
  homebrewSubclasses,
  filters,
  router,
}: {
  classId: string;
  homebrewSubclasses: HomebrewSubclass[];
  filters: ReturnType<typeof useSubclassFilters>;
  router: ImperativeRouter;
}) {
  const {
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
  } = filters;
  const allSubs = subclassEntriesForClassMerged(classId, homebrewSubclasses);
  if (allSubs.length === 0) return null;
  const isHomebrewSub = (sub: (typeof allSubs)[number]) => homebrewSubclasses.some(hs => hs.id === sub.id);
  const availableAdditions = Array.from(new Set(allSubs.flatMap(s => Array.from(subclassAdditions(s.progression))))).map(a => ({
    id: a,
    label: SUBCLASS_ADDITION_LABELS[a],
  }));
  const sortOptions = subclassSortOptions(isHomebrewSub);
  const subs = sortByOption(
    allSubs
      .filter(s => !subclassSearch.trim() || s.name.toLowerCase().includes(subclassSearch.trim().toLowerCase()))
      .filter(s => subclassOfficialFilter === 'all' || (subclassOfficialFilter === 'homebrew') === isHomebrewSub(s))
      .filter(s => subclassAddsFilter.size === 0 || Array.from(subclassAddsFilter).some(a => subclassAdditions(s.progression).has(a))),
    sortOptions,
    subclassSort,
  );
  const activeChips = [
    ...(subclassOfficialFilter !== 'all'
      ? [
          {
            key: 'official',
            label: subclassOfficialFilter === 'official' ? 'Official' : 'Homebrew',
            onClear: () => setSubclassOfficialFilter('all'),
          },
        ]
      : []),
    ...Array.from(subclassAddsFilter).map(a => ({
      key: `adds_${a}`,
      label: SUBCLASS_ADDITION_LABELS[a],
      onClear: () =>
        setSubclassAddsFilter(prev => {
          const n = new Set(prev);
          n.delete(a);
          return n;
        }),
    })),
  ];
  return (
    <>
      <View style={styles.divider} />
      <Pressable style={styles.subclassDropdownHeader} onPress={() => setSubclassesOpen(o => !o)}>
        <Text style={styles.subclassHeading}>SUBCLASSES ({allSubs.length})</Text>
        <Text style={styles.subclassDropdownCaret}>{subclassesOpen ? '▲' : '▼'}</Text>
      </Pressable>
      {subclassesOpen && (
        <View style={{ gap: Spacing.sm }}>
          {allSubs.length > 6 && (
            <View style={styles.subclassSearchRow}>
              <TextInput
                style={[styles.subclassSearch, styles.subclassSearchFlex]}
                placeholder={`Search ${allSubs.length} subclasses…`}
                placeholderTextColor={Colors.textDim}
                value={subclassSearch}
                onChangeText={setSubclassSearch}
              />
            </View>
          )}
          <View style={styles.controlsRow}>
            <Pressable
              style={[styles.subclassFiltersToggle, subclassFiltersOpen && styles.subclassFiltersToggleActive]}
              onPress={() => setSubclassFiltersOpen(o => !o)}
            >
              <Text style={[styles.subclassFiltersToggleTxt, subclassFiltersOpen && styles.subclassFiltersToggleTxtActive]}>Filters</Text>
            </Pressable>
            <SortControl options={sortOptions} value={subclassSort} onChange={setSubclassSort} />
          </View>
          {subclassFiltersOpen && (
            <View>
              <FilterSection label="Official / Homebrew">
                <OfficialHomebrewChipRow value={subclassOfficialFilter} onChange={setSubclassOfficialFilter} />
              </FilterSection>
              <FilterSection label="What It Adds">
                <MultiSelectChipRow options={availableAdditions} values={subclassAddsFilter} onChange={setSubclassAddsFilter} scrollable />
              </FilterSection>
            </View>
          )}
          <ActiveFilterChips
            chips={activeChips}
            onClearAll={() => {
              setSubclassOfficialFilter('all');
              setSubclassAddsFilter(new Set());
            }}
          />
          {subs.length === 0 && <Text style={styles.noResultsTxt}>No subclasses match your search.</Text>}
          {subs.map(sub => (
            <Pressable
              key={sub.id}
              style={styles.subclassCard}
              onPress={() => router.push(`/creation/subclass-detail?classId=${classId}&subclassId=${sub.id}`)}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.subclassNameRow}>
                  <Text style={styles.subclassName}>{sub.name}</Text>
                  {!homebrewSubclasses.some(hs => hs.id === sub.id) && <EditionBadge item={sub.progression} official />}
                  {!homebrewSubclasses.some(hs => hs.id === sub.id) && isNonSrd(sub.progression.srd, sub.progression.rulesetId) && (
                    <NonSrdBadge />
                  )}
                  <View style={styles.subclassLvlBadge}>
                    <Text style={styles.subclassLvlTxt}>Lv {sub.unlockLevel}+</Text>
                  </View>
                </View>
                <Text style={styles.subclassBlurb} numberOfLines={2}>
                  {sub.blurb}
                </Text>
              </View>
              <Text style={styles.subclassArrow}>›</Text>
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}
