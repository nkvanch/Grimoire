import { useState } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { ScrollView } from '../Lists';
import { isFeatureAvailable } from '../../engine/actionCardAvailability';
import { Entity, ActionCard, ActivationOption } from '../../engine/types';
import { Spacing } from '../../theme';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { styles } from './tabActionsStyles';
import { Alert } from '../../utils/alert';

// ── Activation option picker (A-57) ────────────────────────────────────────────
// Shown BEFORE spending, when a card's activation declares multiple discrete
// ways to use it (e.g. Divine Smite's spell-slot tier choice). Picking an
// option is what triggers applyActionCardUse — see handleChooseOption above.

interface ActivationOptionModalProps {
  entity: Entity;
  card:     ActionCard | null;
  onChoose: (option: ActivationOption) => void;
  onClose:  () => void;
  /**
   * Rules-engine HIGH-batch closure (C7): the SAME `bypassIncapacitated`
   * decision the player already made (before this picker opened) —
   * threaded through so an option row isn't disabled a SECOND time by the
   * exact status restriction they already agreed to override. Never
   * bypasses a genuinely missing resource/payment for that option.
   */
  bypassIncapacitated?: boolean;
  /** Overrule (the decision of 2026-11-25): takes an option past the character's limits (`overruleReason`). Without it such options
   *  are not shown. */
  onChooseOverruled?: (option: ActivationOption) => void;
}

export function ActivationOptionModal({ entity, card, onChoose, onClose, bypassIncapacitated, onChooseOverruled }: ActivationOptionModalProps) {
  // options past the limits stay out of sight until asked for, so the list a player picks from is the one the rules allow
  const [showPastLimits, setShowPastLimits] = useState(false);
  if (!card || !card.activation.options || card.activation.options.length === 0) return null;
  const done = (then: () => void) => { setShowPastLimits(false); then(); };
  const within = card.activation.options.filter(o => !o.overruleReason);
  const pastLimits = onChooseOverruled ? card.activation.options.filter(o => o.overruleReason) : [];
  const confirmOverrule = (opt: ActivationOption) => Alert.alert('Overrule: past your limits', `${opt.label}: ${opt.overruleReason} Overrule takes it anyway, and the history says so.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Overrule', onPress: () => done(() => onChooseOverruled?.(opt)) },
  ]);
  const row = (opt: ActivationOption, overruled: boolean) => (
    <Pressable key={opt.id} style={styles.optionRow}
      disabled={!isFeatureAvailable({ activation: { ...card.activation, options: undefined,
        resourceCost: opt.resourceCost ?? card.resourceCost } }, entity, bypassIncapacitated).available}
      onPress={() => (overruled ? confirmOverrule(opt) : done(() => onChoose(opt)))}>
      <Text style={styles.optionLabel}>{opt.label}</Text>
      {opt.description && <Text style={styles.optionDesc}>{opt.description}</Text>}
      {overruled && <Text style={styles.optionDesc}>Past your limits: {opt.overruleReason}</Text>}
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      {/* Sibling backdrop and a plain-View sheet, so the option list can scroll (SCROLL-TOUCH-1). */}
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => done(onClose)} />
        <View style={styles.modalSheet}>
          <Text style={styles.modalName}>{card.name}</Text>
          <Text style={styles.modalL1}>Choose how to use this:</Text>
          {/* A long list (Wild Shape lists every form the level allows) scrolls inside the sheet. */}
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: Spacing.sm }}>
            {within.map(opt => row(opt, false))}
            {pastLimits.length > 0 && !showPastLimits && (
              <Pressable style={styles.optionRow} onPress={() => setShowPastLimits(true)} accessibilityRole="button">
                <Text style={styles.optionDesc}>Show {pastLimits.length} past your limits (Overrule)</Text>
              </Pressable>
            )}
            {showPastLimits && pastLimits.map(opt => row(opt, true))}
          </ScrollView>
          <Pressable style={styles.closeBtn} onPress={() => done(onClose)}>
            <Text style={styles.closeBtnTxt}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
