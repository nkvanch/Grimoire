import { StyleSheet, Text } from 'react-native';
import { Colors, Radius, Spacing } from '../../theme';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { PopupCard } from '../PopupCard';
import { styles } from './tabActionsStyles';

export interface ChoiceListOption {
  key: string;
  label: string;
  onPress: () => void;
}

/**
 * A question with as many answers as there are weapons or castings. An alert cannot ask it: Android shows three of its buttons and
 * drops the rest, "Cancel" with them. The caller keeps what is being asked and works the options out at every render, so an answer
 * acts on the character as it is now, not as it was when the list opened.
 */
export function ChoiceListModal({
  title,
  options,
  cancelLabel = 'Cancel',
  onCancel,
}: {
  title: string | null;
  options: ChoiceListOption[];
  cancelLabel?: string;
  onCancel: () => void;
}) {
  return (
    <Modal visible={title !== null} transparent animationType="fade" onRequestClose={onCancel}>
      <PopupCard backdrop={local.backdrop} card={local.card} onClose={onCancel}>
        <Text style={styles.modalName}>{title}</Text>
        {options.map(o => (
          <Pressable key={o.key} testID="choice-option" accessibilityRole="button" style={styles.optionRow} onPress={o.onPress}>
            <Text style={styles.optionLabel}>{o.label}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" style={styles.closeBtn} onPress={onCancel}>
          <Text style={styles.closeBtnTxt}>{cancelLabel}</Text>
        </Pressable>
      </PopupCard>
    </Modal>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000bb', justifyContent: 'center', padding: Spacing.lg },
  card: { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm },
});
