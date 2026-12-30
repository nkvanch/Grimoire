// src/components/FeatPreviewModal.tsx
// Preview a feat before committing it (AsiFeatPicker.tsx's commitFeat) —
// shows what will actually change (effective ability scores, derived
// stats, new skill/save proficiencies, max HP) using the generic
// simulate() primitive. A feat's ability-score bonus is injected as a
// stat_modifier Effect (see AsiFeatPicker.tsx's featureToApply()), not
// written to entity.stats directly, so the row-builder diffs EFFECTIVE
// stats (applyStatModifiers + collectAllEffects), the same computation
// AsiFeatPicker.tsx already does for its own display.
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from './AccessibleControls';
import { Modal } from './AppModal';
import { PopupCard } from './PopupCard';
import { Entity, Feat, Ability, SkillName, DerivedStats, DERIVED_NUMERIC_KEYS } from '../engine/types';
import { applyStatModifiers, collectAllEffects, proficientSaves } from '../engine/pipeline';
import { diffEffectSets } from '../engine/effectDiff';
import { saveBonusRows } from './sheet/featureGrantRows';
import { DERIVED_LABELS } from './sheet/derivedStatLabels';
import { skillName } from '../content/vocabulary';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../theme';

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export type Row = { label: string; note?: string };

export function buildFeatSummaryRows(before: Entity, after: Entity): Row[] {
  const rows: Row[] = [];

  const beforeEff = applyStatModifiers(before.stats, collectAllEffects(before));
  const afterEff  = applyStatModifiers(after.stats,  collectAllEffects(after));
  for (const ab of ABILITIES) {
    if (beforeEff[ab] !== afterEff[ab]) {
      rows.push({ label: `${ab.toUpperCase()}: ${beforeEff[ab]} → ${afterEff[ab]}` });
    }
  }

  for (const key of DERIVED_NUMERIC_KEYS) {
    const k = key as keyof DerivedStats;
    const label = DERIVED_LABELS[k];
    if (!label) continue; // proficiencyBonus never changes from a feat — no label, skip
    const b = before.derived[k];
    const a = after.derived[k];
    if (b !== a) rows.push({ label: `${label}: ${b ?? '—'} → ${a ?? '—'}` });
  }

  for (const skill of Object.keys(after.skills.skills) as SkillName[]) {
    const b = before.skills.skills[skill] ?? { trained: false, expertise: false }; // a pack's skill: untrained before (decision 5)
    const a = after.skills.skills[skill];
    if (!b.trained && a.trained) rows.push({ label: `${skillName(skill)}: proficient` });
    else if (!b.expertise && a.expertise) rows.push({ label: `${skillName(skill)}: expertise` });
  }

  const savesBefore = proficientSaves(before), savesAfter = proficientSaves(after);
  for (const ab of ABILITIES) {
    if (!savesBefore.includes(ab) && savesAfter.includes(ab)) {
      rows.push({ label: `${ab.toUpperCase()} saving throws: proficient` });
    }
  }
  rows.push(...saveBonusRows(before, after));

  if (before.resources.hp.maximum !== after.resources.hp.maximum) {
    rows.push({ label: `Max HP: ${before.resources.hp.maximum} → ${after.resources.hp.maximum}` });
  }

  // Resistances, immunities, senses, movement, advantage, gear/language proficiencies (see engine/effectDiff.ts).
  for (const label of diffEffectSets(before, after).gained) rows.push({ label });

  return rows;
}

interface Props {
  visible: boolean;
  before:  Entity | null;
  after:   Entity | null;
  feat:    Feat | null;
  onConfirm: () => void;
  onCancel:  () => void;
}

export function FeatPreviewModal({ visible, before, after, feat, onConfirm, onCancel }: Props) {
  const rows = visible && before && after ? buildFeatSummaryRows(before, after) : [];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <PopupCard backdrop={styles.backdrop} card={styles.sheet} onClose={onCancel}>
        <Text style={styles.title}>Taking {feat?.name}</Text>

        {rows.length === 0 ? (
          <Text style={styles.emptyTxt}>
            This feat's effects aren't automatically tracked — see its description above.
          </Text>
        ) : (
          <View style={styles.rowsBox}>
            {rows.map((row, i) => (
              <View key={i} style={styles.row}>
                <Text style={styles.rowTxt}>{row.label}</Text>
                {row.note && <Text style={styles.rowNote}>{row.note}</Text>}
              </View>
            ))}
          </View>
        )}

        <View style={styles.actions}>
          <Pressable style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelTxt}>Cancel</Text>
          </Pressable>
          <Pressable style={styles.confirmBtn} onPress={onConfirm}>
            <Text style={styles.confirmTxt}>Confirm</Text>
          </Pressable>
        </View>
      </PopupCard>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: Spacing.md },
  sheet: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.lg,
    padding: Spacing.md, gap: Spacing.sm,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  emptyTxt: { fontSize: FontSize.md, color: Colors.textDim, textAlign: 'center', paddingVertical: Spacing.md },

  rowsBox: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.sm, gap: Spacing.xs,
  },
  row: { paddingVertical: 2 },
  rowTxt: { fontSize: FontSize.sm, color: Colors.textPrimary },
  rowNote: { fontSize: FontSize.xs, color: Colors.textDim, marginTop: 1 },

  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, alignItems: 'center',
  },
  cancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  confirmBtn: {
    flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center',
  },
  confirmTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
