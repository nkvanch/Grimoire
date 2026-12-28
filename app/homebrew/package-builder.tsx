// app/homebrew/package-builder.tsx
// Package Builder — reached from Compendium → Packages → Create Package (also
// from the Homebrew library's Select mode and from an installed package's
// Export). Two steps on one screen:
//
//   1. Select Content  — repeated selection across every Homebrew type; the
//                        picker stays open, and the selection survives search
//                        and filter changes.
//   2. Review          — name / version / description, what YOU selected, what
//                        is INCLUDED AUTOMATICALLY because it is required, the
//                        counts, warnings, and only then the export actions.
//
// Nothing is written or shared until an export button in step 2 is pressed.
// Dependencies are derived from the explicit selection every render
// (engine/packageBuilder.ts), so removing a selected entry also drops anything
// no other selected entry still requires.
//
// This is package ASSEMBLY, not Homebrew creation: entries are made on the
// Homebrew tab and merely picked here.
import { useMemo, useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, BackHandler } from 'react-native';
import { FlatList, ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { FirstFew } from '../../src/components/FirstFew';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { makeHomebrewLookup } from '../../src/store/homebrewLookup';
import { usePackageBuilderStore } from '../../src/store/packageBuilderStore';
import {
  computePackagePlan, buildPackagePayload, reviewWarnings, externalizedReferences, groupByType, isSelected, refKey,
  PACKAGE_TYPE_LABELS,
} from '../../src/engine/packageBuilder';
import { LibraryEntry, LIBRARY_CATEGORIES, PackOwnershipIndex, buildLibraryEntries, filterLibraryEntries } from '../../src/content/homebrewLibrary';
import { isOfficialRef } from '../../src/content/officialRefs';
import { exportPackage } from '../../src/io/packageIO';
import type { ExportAction } from '../../src/io/exportShare';
import type { PackageMeta } from '../../src/engine/backup';
import { Alert } from '../../src/utils/alert';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { NAME_INPUT } from '../../src/components/nameInput';
import { categoryLabel, displayName, genericKey, planGenericExport, type GenericDefinition } from '../../src/engine/genericDefinitions';

const NO_OWNERSHIP: PackOwnershipIndex = new Map();

export default function PackageBuilderScreen() {
  const goBack = useSafeGoBack('/(tabs)/compendium');
  const races       = useHomebrewStore(s => s.races);
  const subraces    = useHomebrewStore(s => s.subraces);
  const classes     = useHomebrewStore(s => s.classes);
  const subclasses  = useHomebrewStore(s => s.subclasses);
  const spells      = useHomebrewStore(s => s.spells);
  const backgrounds = useHomebrewStore(s => s.backgrounds);
  const features    = useHomebrewStore(s => s.features);
  const items       = useHomebrewStore(s => s.items);
  const feats       = useHomebrewStore(s => s.feats);
  const monsters    = useHomebrewStore(s => s.monsters);
  const conditions  = useHomebrewStore(s => s.conditions);
  const spellLists  = useHomebrewStore(s => s.spellLists);
  const generic     = useHomebrewStore(s => s.generic);
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);

  const { explicit, explicitGeneric, step, name, version, author, description, search, category } = usePackageBuilderStore();
  const { toggle, remove, toggleGeneric, setStep, setField, setCategory, reset } = usePackageBuilderStore.getState();
  const [exporting, setExporting] = useState(false);

  const homebrew = useMemo(
    () => ({ races, subraces, classes, subclasses, spells, backgrounds, features, items, feats, monsters, conditions, spellLists }),
    [races, subraces, classes, subclasses, spells, backgrounds, features, items, feats, monsters, conditions, spellLists],
  );
  const lookup = useMemo(() => makeHomebrewLookup(homebrew), [homebrew]);

  const needsParents = subraces.length > 0 || subclasses.length > 0;
  const parents = useMemo(() => {
    if (!needsParents) return { races: [], classes: [] };
    const db = getMergedContentDB();
    return { races: db.races, classes: db.classes };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsParents, getMergedContentDB, races, classes]);
  const entries = useMemo(() => buildLibraryEntries(homebrew, parents.races, parents.classes), [homebrew, parents]);
  const visible = useMemo(
    () => filterLibraryEntries(entries, { search, category, ruleset: null, source: 'all', packOwnership: NO_OWNERSHIP })
      .sort((a, b) => a.item.name.localeCompare(b.item.name)),
    [entries, search, category],
  );
  const categoryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) m.set(e.type, (m.get(e.type) ?? 0) + 1);
    return m;
  }, [entries]);

  const plan = useMemo(() => computePackagePlan(explicit, lookup), [explicit, lookup]);
  const dependencyKeys = useMemo(() => new Set(plan.dependencies.map(refKey)), [plan]);
  // records of the person's own categories: picked by key, with the category definitions they need added automatically
  const genericPlan = useMemo(() => planGenericExport(explicitGeneric, generic), [explicitGeneric, generic]);
  const selectedCount = plan.counts.selected + genericPlan.selected.length;
  const dependencyCount = plan.counts.dependencies + genericPlan.dependencies.length;
  const visibleGeneric = useMemo(() => {
    const q = search.trim().toLowerCase();
    const named = generic.map(d => ({ d, name: displayName(d, generic) }));
    return category === 'all' ? named.filter(x => !q || x.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).map(x => x.d) : [];
  }, [generic, search, category]);
  const warnings = useMemo(() => [
    ...reviewWarnings(plan, isOfficialRef),
    ...(genericPlan.missing.length > 0
      ? [{ kind: 'missing_selected' as const, message: `${genericPlan.missing.length} selected record${genericPlan.missing.length === 1 ? '' : 's'} of your own categories no longer exist here. They will not be exported.` }]
      : []),
  ], [plan, genericPlan]);
  const external = useMemo(() => externalizedReferences(plan, isOfficialRef), [plan]);

  // Hardware Back steps from Review back to Select instead of leaving the screen.
  useEffect(() => {
    if (step !== 'review') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setStep('select'); return true; });
    return () => sub.remove();
  }, [step, setStep]);

  const onBack = useCallback(() => {
    if (step === 'review') setStep('select');
    else goBack();
  }, [step, setStep, goBack]);

  async function handleExport(action: ExportAction) {
    if (!name.trim() || selectedCount === 0 || exporting) return;
    setExporting(true);
    try {
      const { homebrew: payload, contents } = buildPackagePayload(plan, lookup);
      const meta: PackageMeta = {
        name: name.trim(),
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        packageVersion: version.trim() || undefined,
      };
      const own: GenericDefinition[] = [...genericPlan.dependencies.map(({ requiredBy: _r, ...d }) => d), ...genericPlan.selected];
      await exportPackage(payload, contents, meta, null, action, undefined, own);
      reset();
      goBack();
    } catch (e: unknown) {
      Alert.alert('Export failed', (e as Error)?.message ?? 'Something went wrong.');
    } finally {
      setExporting(false);
    }
  }

  // ── Step 1: Select Content ────────────────────────────────────────────────
  if (step === 'select') {
    return (
      <View style={s.screen} testID="package-builder-screen">
        <View style={s.headerRow}>
          <Pressable onPress={onBack} testID="package-builder-back"><Text style={s.back}>← Back</Text></Pressable>
          <Text style={s.title}>Select Content</Text>
          <View style={{ width: 60 }} />
        </View>
        <Text style={s.selectedCount} testID="package-builder-selected-count">Selected {selectedCount}</Text>
        {dependencyCount > 0 && (
          <Text style={s.depHint}>+ {dependencyCount} required, added automatically</Text>
        )}

        <View style={s.controls}>
          <TextInput
            testID="package-builder-search"
            style={s.search}
            value={search}
            onChangeText={v => setField('search', v)}
            placeholder="Search your homebrew…"
            placeholderTextColor={Colors.textDim}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
            {LIBRARY_CATEGORIES.map(cat => {
              const count = cat.id === 'all' ? entries.length : (categoryCounts.get(cat.id) ?? 0);
              if (cat.id !== 'all' && count === 0) return null;
              const active = category === cat.id;
              return (
                <Pressable key={cat.id} testID={`package-builder-type-${cat.id}`} style={[s.chip, active && s.chipActive]} onPress={() => setCategory(cat.id)}>
                  <Text style={[s.chipTxt, active && s.chipTxtActive]}>{cat.label} ({count})</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          style={{ flex: 1 }}
          contentContainerStyle={s.list}
          data={visible}
          extraData={explicit}
          keyExtractor={e => `${e.type}:${e.item.id}`}
          initialNumToRender={14}
          windowSize={9}
          ListHeaderComponent={visibleGeneric.length > 0 ? (
            <View style={{ gap: Spacing.xs }} testID="package-builder-own">
              <Text style={s.section}>Your own categories</Text>
              {visibleGeneric.map(d => {
                const key = genericKey(d);
                const picked = explicitGeneric.includes(key);
                const auto = !picked && genericPlan.dependencies.some(x => genericKey(x) === key);
                return (
                  <Pressable key={key} style={[s.row, picked && s.rowPicked]} testID={`package-select-row-${key}`} onPress={() => toggleGeneric(key)}>
                    <View style={[s.checkbox, picked && s.checkboxChecked]}>{picked && <Text style={s.checkMark}>✓</Text>}</View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.rowName} numberOfLines={2}>{displayName(d, generic)}</Text>
                      <View style={s.badgeRow}>
                        <View style={s.typeBadge}><Text style={s.typeBadgeTxt}>{categoryLabel(d.type, generic)}</Text></View>
                        {auto && <Text style={s.autoBadge}>🔗 included automatically</Text>}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          ListEmptyComponent={
            entries.length === 0 && generic.length > 0 ? null : visible.length === 0 && visibleGeneric.length > 0 ? null : (
              <Text style={s.empty}>
                {entries.length === 0 ? 'No Homebrew content yet. Create some on the Homebrew tab, then come back to package it.' : 'No homebrew matches your search or filter.'}
              </Text>
            )
          }
          renderItem={({ item: e }: { item: LibraryEntry }) => {
            const ref = { type: e.type, id: e.item.id };
            const picked = isSelected(explicit, ref);
            const auto = !picked && dependencyKeys.has(refKey(ref));
            return (
              <Pressable style={[s.row, picked && s.rowPicked]} testID={`package-select-row-${refKey(ref)}`} onPress={() => toggle(ref)}>
                <View style={[s.checkbox, picked && s.checkboxChecked]}>{picked && <Text style={s.checkMark}>✓</Text>}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.rowName} numberOfLines={2}>{e.item.name}{e.parentName ? ` (${e.parentName})` : ''}</Text>
                  <View style={s.badgeRow}>
                    <View style={s.typeBadge}><Text style={s.typeBadgeTxt}>{PACKAGE_TYPE_LABELS[e.type][0]}</Text></View>
                    {auto && <Text style={s.autoBadge}>🔗 included automatically</Text>}
                  </View>
                </View>
              </Pressable>
            );
          }}
        />

        <View style={s.footer}>
          <Pressable style={[s.footerBtn, selectedCount === 0 && s.disabled]} disabled={selectedCount === 0} testID="package-builder-review" onPress={() => setStep('review')}>
            <Text style={s.footerBtnTxt}>Review Package ({selectedCount})</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ── Step 2: Review ────────────────────────────────────────────────────────
  const selectedGroups = groupByType(plan.selected);
  const dependencyGroups = groupByType(plan.dependencies);
  const canExport = !!name.trim() && selectedCount > 0 && !exporting;

  return (
    <View style={s.screen} testID="package-builder-review-screen">
      <View style={s.headerRow}>
        <Pressable onPress={onBack} testID="package-builder-back"><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.title}>Review Package</Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={s.reviewContent}>
        <Text style={s.label}>Package name *</Text>
        <TextInput {...NAME_INPUT} testID="package-builder-name" style={s.input} value={name} onChangeText={v => setField('name', v)} placeholder="e.g. My Lunar Collection" placeholderTextColor={Colors.textDim} />
        <View style={s.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Author (optional)</Text>
            <TextInput style={s.input} value={author} onChangeText={v => setField('author', v)} placeholderTextColor={Colors.textDim} />
          </View>
          <View style={{ width: 90 }}>
            <Text style={s.label}>Version</Text>
            <TextInput style={s.input} value={version} onChangeText={v => setField('version', v)} placeholderTextColor={Colors.textDim} />
          </View>
        </View>
        <Text style={s.label}>Description (optional)</Text>
        <TextInput style={[s.input, s.inputMulti]} value={description} onChangeText={v => setField('description', v)} multiline placeholderTextColor={Colors.textDim} />

        <View style={s.counts} testID="package-review-counts">
          <View style={s.countCell}><Text style={s.countNum} testID="package-count-selected">{selectedCount}</Text><Text style={s.countLbl}>Selected by you</Text></View>
          <View style={s.countCell}><Text style={s.countNum} testID="package-count-dependencies">{dependencyCount}</Text><Text style={s.countLbl}>Required dependencies</Text></View>
          <View style={s.countCell}><Text style={s.countNum} testID="package-count-total">{selectedCount + dependencyCount}</Text><Text style={s.countLbl}>Total exported</Text></View>
        </View>

        <Text style={s.section}>Selected by you ({selectedCount})</Text>
        {selectedGroups.map(g => (
          <View key={g.type} style={s.group}>
            <Text style={s.groupTitle}>{PACKAGE_TYPE_LABELS[g.type][g.entries.length === 1 ? 0 : 1]}</Text>
            <FirstFew items={g.entries}>{e => (
              <View style={s.entryRow}>
                <Text style={s.entryName}>✓ {e.name}</Text>
                <Pressable hitSlop={8} testID={`package-remove-${refKey(e)}`} accessibilityLabel={`Remove ${e.name}`} onPress={() => remove({ type: e.type, id: e.id })}>
                  <Text style={s.removeTxt}>✕</Text>
                </Pressable>
              </View>
            )}</FirstFew>
          </View>
        ))}
        {genericPlan.selected.length > 0 && (
          <View style={s.group} testID="package-review-own">
            <Text style={s.groupTitle}>Your own categories</Text>
            {genericPlan.selected.map(d => (
              <View key={genericKey(d)} style={s.entryRow}>
                <Text style={s.entryName}>✓ {displayName(d, generic)} ({categoryLabel(d.type, generic)})</Text>
                <Pressable hitSlop={8} testID={`package-remove-${genericKey(d)}`} accessibilityLabel={`Remove ${displayName(d, generic)}`} onPress={() => toggleGeneric(genericKey(d))}>
                  <Text style={s.removeTxt}>✕</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
        <Pressable style={s.addBtn} testID="package-builder-add" onPress={() => setStep('select')}>
          <Text style={s.addBtnTxt}>+ Add Content</Text>
        </Pressable>

        {dependencyCount > 0 && (
          <>
            <Text style={s.section}>Included automatically ({dependencyCount})</Text>
            <Text style={s.note}>Required for the selected content to work. They can't be removed without removing what needs them.</Text>
            {dependencyGroups.map(g => (
              <View key={g.type} style={s.group}>
                <Text style={s.groupTitle}>{PACKAGE_TYPE_LABELS[g.type][g.entries.length === 1 ? 0 : 1]}</Text>
                <FirstFew items={g.entries}>{e => (
                  <View style={s.entryCol}>
                    <Text style={s.entryName}>🔗 {e.name}</Text>
                    {e.requiredBy.length > 0 && <Text style={s.requiredBy}>required by {e.requiredBy.join(', ')}</Text>}
                  </View>
                )}</FirstFew>
              </View>
            ))}
            {genericPlan.dependencies.length > 0 && (
              <View style={s.group}>
                <Text style={s.groupTitle}>Categories</Text>
                {genericPlan.dependencies.map(d => (
                  <View key={genericKey(d)} style={s.entryCol}>
                    <Text style={s.entryName}>🔗 {displayName(d, generic)}</Text>
                    <Text style={s.requiredBy}>required by {d.requiredBy.join(', ')}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {external.length > 0 && (
          <Text style={s.note}>Not bundled, because it is official content every install already has: {external.map(x => `${x.type} "${x.id}"`).join(', ')}.</Text>
        )}
        {warnings.length > 0 && (
          <View style={s.warnBox}>
            <Text style={s.warnTitle}>Warnings</Text>
            {warnings.map((w, i) => <Text key={i} style={s.warnTxt}>⚠️ {w.message}</Text>)}
          </View>
        )}

        <View style={s.btnRow}>
          <Pressable style={[s.saveBtn, !canExport && s.disabled]} disabled={!canExport} testID="package-export-save" onPress={() => { void handleExport('save'); }}>
            <Text style={s.saveBtnTxt}>Export Package: Save File</Text>
          </Pressable>
          <Pressable style={[s.shareBtn, !canExport && s.disabled]} disabled={!canExport} testID="package-export-share" onPress={() => { void handleExport('share'); }}>
            {exporting ? <ActivityIndicator color={Colors.bg} /> : <Text style={s.shareBtnTxt}>Export Package: Share</Text>}
          </Pressable>
        </View>
        {!name.trim() && <Text style={s.note}>Give the package a name to export it.</Text>}
      </ScrollView>
    </View>
  );
}

// The Review Package button is the footer's only child, so extra bottom padding
// lifts it. 18dp (asked for 15-20) — one constant to tweak.
const REVIEW_BUTTON_LIFT = 18;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, paddingTop: Spacing.xl + 8, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
  back: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title: { flexShrink: 1, textAlign: 'center', fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  selectedCount: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.gold, paddingHorizontal: Spacing.lg },
  depHint: { fontSize: FontSize.xs, color: Colors.textSecondary, paddingHorizontal: Spacing.lg },
  controls: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.xs },
  search: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: 8, fontSize: FontSize.md, color: Colors.textPrimary },
  chipRow: { gap: Spacing.xs, paddingVertical: 2 },
  chip: { backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  chipActive: { backgroundColor: Colors.picked, borderColor: Colors.gold },
  chipTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  chipTxtActive: { color: Colors.pickedInk },
  list: { padding: Spacing.lg, gap: Spacing.xs },
  empty: { color: Colors.textDim, fontStyle: 'italic', fontSize: FontSize.sm, textAlign: 'center', paddingVertical: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.sm },
  rowPicked: { borderColor: Colors.gold, backgroundColor: Colors.gold + '10' },
  checkbox: { width: 24, height: 24, borderRadius: 5, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  checkMark: { fontSize: 14, color: Colors.bg, fontWeight: FontWeight.bold },
  rowName: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.bold },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  typeBadge: { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  typeBadgeTxt: { fontSize: FontSize.xs, color: Colors.textDim },
  autoBadge: { fontSize: FontSize.xs, color: Colors.textSecondary },
  footer: { padding: Spacing.lg, paddingBottom: Spacing.lg + REVIEW_BUTTON_LIFT, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.bg },
  footerBtn: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  footerBtnTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  disabled: { opacity: 0.4 },

  reviewContent: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xs },
  label: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold, marginTop: Spacing.sm },
  input: { backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: Spacing.sm, color: Colors.textPrimary, fontSize: FontSize.md },
  inputMulti: { minHeight: 60, textAlignVertical: 'top' },
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  counts: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.md },
  countCell: { flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, paddingVertical: Spacing.sm, alignItems: 'center' },
  countNum: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.gold },
  countLbl: { fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center' },
  section: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1, marginTop: Spacing.md },
  group: { backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.sm, gap: 4, marginTop: Spacing.xs },
  groupTitle: { fontSize: FontSize.xs, color: Colors.textDim, fontWeight: FontWeight.bold },
  entryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  entryCol: { gap: 1 },
  entryName: { fontSize: FontSize.sm, color: Colors.textPrimary },
  requiredBy: { fontSize: FontSize.xs, color: Colors.textDim },
  removeTxt: { fontSize: FontSize.md, color: Colors.red, paddingHorizontal: Spacing.xs },
  addBtn: { alignSelf: 'flex-start', backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.gold + '66', paddingHorizontal: Spacing.sm, paddingVertical: 6, marginTop: Spacing.xs },
  addBtnTxt: { fontSize: FontSize.xs, color: Colors.gold, fontWeight: FontWeight.bold },
  note: { fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 16 },
  warnBox: { backgroundColor: Colors.red + '15', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.red + '55', padding: Spacing.sm, gap: 4, marginTop: Spacing.sm },
  warnTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.red },
  warnTxt: { fontSize: FontSize.xs, color: Colors.red, lineHeight: 16 },
  btnRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  saveBtn: { flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.gold + '66', paddingVertical: Spacing.md, alignItems: 'center' },
  saveBtnTxt: { textAlign: 'center', color: Colors.gold, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  shareBtn: { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  shareBtnTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
});
