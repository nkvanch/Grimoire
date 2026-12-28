// src/components/FilterChipRow.tsx
// Shared single-select filter chip row — the exact visual/behavioral
// pattern that was independently duplicated in app/dm/monsters.tsx,
// app/creation/class.tsx, app/creation/race.tsx, and
// src/components/AsiFeatPicker.tsx before this extraction. One generic
// component instead of four near-identical copies (CREATION-FILTERS-2).
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { ScrollView } from './Lists';
import { Pressable } from './AccessibleControls';
import { Colors, Spacing, Radius, Fonts, FontSize, FontWeight } from '../theme';

export type ChipOption<T extends string> = { id: T; label: string };

/** The opened filters above a list. On a small screen the panel gives way and scrolls, so its last filters and the list under it
 *  both stay reachable; where it fits it looks like a plain box. */
export function FilterPanel({ style, children }: { style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <ScrollView style={[style, { flexGrow: 0 }]} contentContainerStyle={{ gap: StyleSheet.flatten(style).gap }}>
      {children}
    </ScrollView>
  );
}

/** Labeled group inside a filter panel — "grouped sections" per the shared
 *  filter UI spec, instead of a long flat list of unrelated toggles. */
export function FilterSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {children}
    </View>
  );
}

/** The two filters that apply almost everywhere: Official/Homebrew (always
 *  real — see NonSrdBadge/homebrew-store membership) and Ruleset (real
 *  field, sparsely populated — most content has no rulesetId at all,
 *  meaning "available under every ruleset"; only shown when at least 2
 *  distinct ruleset values are actually present, so it never renders a
 *  meaningless single-option row). */
export function OfficialHomebrewChipRow({
  value, onChange,
}: { value: 'all' | 'official' | 'homebrew'; onChange: (v: 'all' | 'official' | 'homebrew') => void }) {
  return (
    <FilterChipRow
      options={[
        { id: 'all' as const, label: 'All' },
        { id: 'official' as const, label: 'Official' },
        { id: 'homebrew' as const, label: 'Homebrew' },
      ]}
      value={value}
      onChange={v => onChange(v ?? 'all')}
    />
  );
}

/** Multi-select variant — selected values combine with OR within this one
 *  field (e.g. Creature Type = Undead OR Fiend), while the field as a whole
 *  still combines with every OTHER active filter via AND. Same visual
 *  language as FilterChipRow; the only behavioral difference is toggling
 *  adds/removes from a Set instead of replacing a single value. */
export function MultiSelectChipRow<T extends string>({
  options, values, onChange, scrollable = false,
}: {
  options:    ChipOption<T>[];
  values:     Set<T>;
  onChange:   (values: Set<T>) => void;
  scrollable?: boolean;
}) {
  if (options.length <= 1) return null;
  function toggle(id: T) {
    const next = new Set(values);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange(next);
  }
  const chips = options.map(opt => (
    <Pressable
      key={opt.id}
      style={[styles.chip, values.has(opt.id) && styles.chipActive]}
      onPress={() => toggle(opt.id)}
    >
      <Text style={[styles.chipTxt, values.has(opt.id) && styles.chipTxtActive]}>{opt.label}</Text>
    </Pressable>
  ));
  return scrollable ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  ) : (
    <View style={styles.row}>{chips}</View>
  );
}

export function FilterChipRow<T extends string>({
  options, value, onChange, scrollable = false,
}: {
  options:    ChipOption<T>[];
  value:      T | null;
  onChange:   (id: T | null) => void;
  /** Wrap in a horizontal ScrollView instead of flex-wrapping — use when
   *  the option count is large/unbounded (e.g. every present monster type)
   *  rather than a small fixed set. */
  scrollable?: boolean;
}) {
  if (options.length <= 1) return null;
  const chips = options.map(opt => (
    <Pressable
      key={opt.id}
      style={[styles.chip, value === opt.id && styles.chipActive]}
      onPress={() => onChange(value === opt.id ? null : opt.id)}
    >
      <Text style={[styles.chipTxt, value === opt.id && styles.chipTxtActive]}>{opt.label}</Text>
    </Pressable>
  ));
  return scrollable ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  ) : (
    <View style={styles.row}>{chips}</View>
  );
}

/** Active-filter chip strip + "Clear all" — the pattern from Monster
 *  Library's filter panel, generalized. Each entry clears itself on tap. */
/** The chips of a filter that holds several values: each takes its own value out of it. */
export const chipsOf = <T extends string>(values: Set<T>, set: (next: Set<T>) => void, key: string, label: (value: T) => string) =>
  Array.from(values).map(v => ({ key: `${key}_${v}`, label: label(v), onClear: () => set(new Set(Array.from(values).filter(o => o !== v))) }));

/** Whether a record has one of the wanted values; nothing wanted means all pass. */
export const hasAnyOf = <T extends string>(wanted: Set<T>, have: readonly T[] | undefined) => wanted.size === 0 || !!have?.some(h => wanted.has(h));

export function ActiveFilterChips({
  chips, onClearAll,
}: {
  chips: { key: string; label: string; onClear: () => void }[];
  onClearAll: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <View style={styles.activeRow}>
      {chips.map(c => (
        <Pressable key={c.key} style={styles.activeChip} onPress={c.onClear}>
          <Text style={styles.activeChipTxt}>{c.label} ×</Text>
        </Pressable>
      ))}
      <Pressable onPress={onClearAll}>
        <Text style={styles.clearAllTxt}>Clear all</Text>
      </Pressable>
    </View>
  );
}

export function ZeroResultsState({
  hasActiveFilters, emptyMessage, onClearFilters,
}: {
  hasActiveFilters: boolean;
  emptyMessage?: string;
  onClearFilters: () => void;
}) {
  return (
    <View style={styles.zeroState}>
      <Text style={styles.zeroTxt}>
        {hasActiveFilters ? 'No results match your filters.' : (emptyMessage ?? 'No results match your search.')}
      </Text>
      {hasActiveFilters && (
        <Pressable style={styles.clearBtn} onPress={onClearFilters}>
          <Text style={styles.clearBtnTxt}>Clear Filters</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: Spacing.sm },
  sectionLabel: {
    fontSize: FontSize.lg, fontFamily: Fonts.display, color: Colors.textPrimary, 
    paddingHorizontal: Spacing.lg, marginBottom: 4,
  },
  row: {
    flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs,
    paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, backgroundColor: Colors.surface,
  },
  chipActive:   { backgroundColor: Colors.picked, borderColor: Colors.gold },
  chipTxt:      { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  chipTxtActive: { color: Colors.pickedInk },

  activeRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs,
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xs,
  },
  activeChip: {
    backgroundColor: Colors.gold + '22', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.gold + '66',
    paddingHorizontal: Spacing.sm, paddingVertical: 2,
  },
  activeChipTxt: { fontSize: FontSize.xs, color: Colors.gold, fontWeight: FontWeight.bold },
  clearAllTxt:   { fontSize: FontSize.xs, color: Colors.textDim, textDecorationLine: 'underline' },

  zeroState: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.lg },
  zeroTxt:   { fontSize: FontSize.sm, color: Colors.textDim, textAlign: 'center' },
  clearBtn: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.gold,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs,
  },
  clearBtnTxt: { color: Colors.gold, fontWeight: FontWeight.bold },
});
