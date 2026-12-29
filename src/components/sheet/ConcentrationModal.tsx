// src/components/sheet/ConcentrationModal.tsx
// The concentration save a creature owes. The damage code writes it on the creature (oweConcentrationSave), so a page only shows this and
// passes the creature on: the sheet, the DM's page of a character, the encounter and the Table page of a room.
//
// Table first: Failure and Success are the primary actions, for a save made at the table, and settle it at once. "Roll in App" makes the
// same save and shows the number until Done.
import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { PopupCard } from '../PopupCard';
import { Entity, CampaignRules } from '../../engine/types';
import { dueConcentrationSave, rollConcentrationSave, settleConcentrationSave } from '../../engine/concentration';
import { hitPointsAtRisk } from '../../engine/formHitPoints';
import { recomputeDerived } from '../../engine/pipeline';
import { spellName } from '../../content/contentResolution';
import { useScreenInFront } from '../../hooks/useScreenInFront';
import { useHomebrewStore } from '../../store/homebrewStore';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../theme';

interface Props {
  entity:   Entity | undefined;
  rules:    CampaignRules;
  /** The creature after its save. */
  onUpdate: (updated: Entity) => void;
}

export function ConcentrationModal({ entity, rules, onUpdate }: Props) {
  const inFront = useScreenInFront();
  const homebrewSpells = useHomebrewStore(s => s.spells);
  const [rolled, setRolled] = useState<{ passed: boolean; roll: number } | null>(null);
  const due = entity && dueConcentrationSave(entity);
  if (!inFront || !entity || !due) return null;

  const held = spellName(entity.spellcasting!.concentrating!, homebrewSpells, entity.rulesetId);
  const conBonus = entity.derived.savingThrows.con;
  const down = hitPointsAtRisk(entity).current === 0;   // unconscious: no save, the spell ends (SRD, Concentration)

  function settle(passed: boolean) {
    setRolled(null);
    onUpdate(recomputeDerived(settleConcentrationSave(entity!, passed), rules));
  }
  // closed without an answer: the save is passed over
  const close = () => settle(down ? false : rolled?.passed ?? true);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <PopupCard backdrop={styles.backdrop} card={styles.concSheet} onClose={close}>
        <Text style={styles.concTitle}>🧠 Concentration Check</Text>
        <Text style={styles.concSpell}>{entity.identity.name}</Text>
        <Text style={styles.concSpell}>Concentrating on: {held}</Text>
        <Text style={styles.concDc}>
          {down ? 'At 0 hit points concentration ends.' : `DC ${due.dc} Constitution save (${conBonus >= 0 ? '+' : ''}${conBonus})`}
        </Text>

        {down ? null : !rolled ? (
          <>
            {/* Primary — table-first: the save was already made at the table. */}
            <View style={styles.concBtnRow}>
              <Pressable style={[styles.concBtn, styles.concBtnFail]} onPress={() => settle(false)}>
                <Text style={styles.concBtnFailTxt}>✖ Failure</Text>
              </Pressable>
              <Pressable style={[styles.concBtn, styles.concBtnPass]} onPress={() => settle(true)}>
                <Text style={styles.concBtnPassTxt}>✔ Success</Text>
              </Pressable>
            </View>
            {/* Secondary convenience — rolls, then resolves through the same path. */}
            <Pressable style={styles.rollBtn} onPress={() => setRolled(rollConcentrationSave(entity, due.damage))}>
              <Text style={styles.rollBtnTxt}>🎲 Roll in App</Text>
            </Pressable>
          </>
        ) : (
          <View style={[styles.concResult, rolled.passed ? styles.concPass : styles.concFail]}>
            <Text style={styles.concResultLabel}>
              Rolled {rolled.roll}: {rolled.passed ? '✅ Pass, concentration kept' : '❌ Fail, concentration lost'}
            </Text>
          </View>
        )}

        <Pressable style={styles.closeBtnSm} onPress={close}>
          <Text style={styles.closeBtnSmTxt}>Done</Text>
        </Pressable>
      </PopupCard>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop:   { flex: 1, backgroundColor: '#000000bb', justifyContent: 'center', padding: Spacing.lg },
  concSheet: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.blue + '44',
    padding: Spacing.lg, gap: Spacing.sm,
  },
  concTitle:        { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.blue, textAlign: 'center' },
  concSpell:        { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center' },
  concDc:           { fontSize: FontSize.md, color: Colors.textPrimary, textAlign: 'center', fontWeight: FontWeight.bold },
  concBtnRow:       { flexDirection: 'row', gap: Spacing.sm },
  concBtn:          { flex: 1, borderRadius: Radius.md, borderWidth: 1, padding: Spacing.md, alignItems: 'center' },
  concBtnFail:      { backgroundColor: Colors.red   + '22', borderColor: Colors.red   + '66' },
  concBtnFailTxt:   { color: Colors.red,   fontWeight: FontWeight.bold, fontSize: FontSize.md },
  concBtnPass:      { backgroundColor: Colors.green + '22', borderColor: Colors.green + '66' },
  concBtnPassTxt:   { color: Colors.green, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  rollBtn:          { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: Spacing.sm, alignItems: 'center', borderWidth: 1, borderColor: Colors.surface },
  rollBtnTxt:       { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  concResult:       { borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center', gap: Spacing.xs },
  concPass:         { backgroundColor: Colors.green + '22', borderWidth: 1, borderColor: Colors.green + '66' },
  concFail:         { backgroundColor: Colors.red   + '22', borderWidth: 1, borderColor: Colors.red   + '66' },
  concResultLabel:  { fontSize: FontSize.md, color: Colors.textPrimary, textAlign: 'center' },
  closeBtnSm:       { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: Spacing.sm, alignItems: 'center' },
  closeBtnSmTxt:    { color: Colors.textSecondary, fontSize: FontSize.md },
});
