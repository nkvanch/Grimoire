// src/components/GenericImportSection.tsx
// The import preview's part for records of the person's own categories (engine/genericDefinitions.ts): what the package brings,
// what is already here, and a Keep Local / Replace / Import As Copy choice for each one that differs (a copy under a new id, as the
// desktop does it). Nothing is shown when the package has none.
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from './AccessibleControls';
import {
  GenericDefinition,
  GenericImportSort,
  categoryLabel,
  copiedCategoryIds,
  displayName,
  genericKey,
  groupByCategory,
  type GenericResolution,
} from '../engine/genericDefinitions';
import type { ConflictResolution } from '../engine/packageConflicts';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../theme';

export function GenericImportSection({
  sort,
  known,
  note,
  resolutions,
  onResolve,
}: {
  sort: GenericImportSort;
  /** The records already on this device, which can name a category the package does not define. */
  known: readonly GenericDefinition[];
  note?: string;
  resolutions: ReadonlyMap<string, ConflictResolution>;
  onResolve: (key: string, resolution: GenericResolution) => void;
}) {
  if (sort.incoming.length === 0) return null;
  const names = [...sort.incoming, ...known];
  // a record of a category imported as a copy goes with the copy whatever is chosen for it (backlog 2/03): nothing to ask
  const copied = copiedCategoryIds(sort, key => resolutions.get(key));
  const identical = sort.identical.filter(d => !copied.has(d.type)).length;
  return (
    <View style={styles.section} testID="import-preview-generic">
      <Text style={styles.sectionTitle}>YOUR OWN CATEGORIES ({sort.incoming.length})</Text>
      {note && <Text style={styles.note}>{note}</Text>}
      {groupByCategory(sort.incoming, names).map(g => (
        <View key={g.type}>
          <Text style={styles.groupTitle}>{g.label}</Text>
          {g.entries.map(d => (
            <Text key={genericKey(d)} style={styles.body}>
              • {displayName(d, names)}
            </Text>
          ))}
        </View>
      ))}
      {identical > 0 && <Text style={styles.note}>{identical} already on this device, exactly the same: skipped.</Text>}
      {sort.conflicts.map(c => {
        const key = genericKey(c);
        const current = resolutions.get(key) ?? 'keep_local';
        return (
          <View key={key} style={styles.conflictRow}>
            <Text style={styles.conflictTitle}>
              {c.id} <Text style={styles.conflictType}>({categoryLabel(c.type, names)})</Text>
            </Text>
            <Text style={styles.conflictDetail}>
              Local: "{c.localName}" → Incoming: "{c.incomingName}"
            </Text>
            {copied.has(c.type) ? (
              <Text style={styles.note}>Goes with the copy of its category. Yours stays as it is.</Text>
            ) : (
              <View style={styles.btnRow}>
                {(['keep_local', 'replace', 'copy'] as const).map(r => (
                  <Pressable key={r} style={[styles.btn, current === r && styles.btnActive]} onPress={() => onResolve(key, r)}>
                    <Text style={[styles.btnTxt, current === r && styles.btnTxtActive]}>
                      {r === 'keep_local' ? 'Keep Local' : r === 'replace' ? 'Replace' : 'Import As Copy'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  sectionTitle: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1 },
  groupTitle: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, marginTop: Spacing.xs },
  body: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20 },
  note: { fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 16 },
  conflictRow: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm, marginTop: Spacing.sm, gap: 4 },
  conflictTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  conflictType: { color: Colors.textDim, fontWeight: FontWeight.normal },
  conflictDetail: { fontSize: FontSize.xs, color: Colors.textSecondary },
  btnRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: 4, flexWrap: 'wrap' },
  btn: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  btnActive: { backgroundColor: Colors.gold + '22', borderColor: Colors.gold },
  btnTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  btnTxtActive: { color: Colors.gold },
});
