// src/components/InfusionPicker.tsx
// Resolves an 'infusion' pending choice — learning N new infusions (grows
// applies through applyInfusionChoiceToEntity (bypasses resolveChoice, same
// reason ASI/feat/subclass do — pool is the 'all' sentinel).
import { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from './Lists';
import { Pressable } from './AccessibleControls';
import { applyInfusionChoiceToEntity } from '../engine/levelingPoolChoices';
import { learnableInfusions } from '../engine/knownInfusions';
import { InfusionText } from './InfusionText';
import { NewOwnOptionButton } from './homebrew/NewOwnOptionButton';
import { useHomebrewStore } from '../store/homebrewStore';
import { Entity, ChoiceState, CampaignRules } from '../engine/types';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../theme';

export function InfusionPicker({
  entity,
  choice,
  rules,
  onResolved,
  onClose,
  beforeCreate,
}: {
  entity:     Entity;
  choice:     ChoiceState;
  rules:      CampaignRules;
  onResolved: (updated: Entity) => void;
  onClose?:   () => void;
  /** Closes the pop-up this is in before the builder opens. */
  beforeCreate?: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const generic = useHomebrewStore(s => s.generic); // a homebrew infusion made meanwhile is offered at once
  // eslint-disable-next-line react-hooks/exhaustive-deps -- learnableInfusions reads what the store registered
  const options = useMemo(() => learnableInfusions(entity), [entity, generic]);

  function toggle(id: string) {
    setSelected(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= choice.definition.count) return prev;
      return [...prev, id];
    });
  }

  function commit() {
    if (selected.length !== choice.definition.count) return;
    onResolved(applyInfusionChoiceToEntity(entity, choice.id, selected, rules));
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Learn Infusions</Text>
        {onClose && (
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>✕</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.sub}>{choice.definition.prompt}</Text>
      <Text style={styles.count}>Selected {selected.length}/{choice.definition.count}</Text>
      <NewOwnOptionButton beforeOpen={beforeCreate} />

      <View style={styles.list}>
        {options.map(i => {
          const isSel = selected.includes(i.id);
          return (
            <Pressable key={i.id} style={[styles.row, isSel && styles.rowSelected]} onPress={() => toggle(i.id)}>
              <InfusionText infusion={i} />
            </Pressable>
          );
        })}
        {options.length === 0 && (
          <Text style={styles.empty}>No new infusions available to learn at your level.</Text>
        )}
      </View>

      <Pressable
        style={[styles.applyBtn, selected.length !== choice.definition.count && styles.applyBtnDisabled]}
        disabled={selected.length !== choice.definition.count}
        onPress={commit}
      >
        <Text style={styles.applyTxt}>Learn {selected.length} Infusion{selected.length !== 1 ? 's' : ''} →</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content:   { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading:   { fontSize: FontSize.xxl, fontWeight: FontWeight.black, color: Colors.textPrimary, marginBottom: Spacing.xs },
  close:     { fontSize: FontSize.xl, color: Colors.textSecondary, paddingLeft: Spacing.md },
  sub:       { fontSize: FontSize.md, color: Colors.textSecondary },
  count:     { fontSize: FontSize.sm, color: Colors.gold, fontWeight: FontWeight.bold, marginBottom: Spacing.md },
  empty:     { fontSize: FontSize.sm, color: Colors.textDim, fontStyle: 'italic', textAlign: 'center', padding: Spacing.lg },

  list: { gap: Spacing.sm, marginBottom: Spacing.lg },
  row: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md,
  },
  rowSelected: { borderColor: Colors.gold, backgroundColor: Colors.gold + '22' },

  applyBtn: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  applyBtnDisabled: { backgroundColor: Colors.goldDim },
  applyTxt: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.bg },
});
