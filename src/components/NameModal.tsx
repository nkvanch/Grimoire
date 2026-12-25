// src/components/NameModal.tsx
// One name asked for in a pop-up: renaming a character or a folder of pages, naming a new one. A blank name is not saved.
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Pressable, TextInput } from './AccessibleControls';
import { Modal } from './AppModal';
import { PopupCard } from './PopupCard';
import { useEdited, closeAsking } from '../hooks/useDiscardGuard';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../theme';
import { NAME_INPUT } from './nameInput';

const MAX_NAME = 60;

interface Props {
  visible: boolean;
  title: string;
  /** What the box is, for a screen reader. */
  label: string;
  /** What stands in the box to begin with. */
  name: string;
  /** The button's words. */
  save?: string;
  /** Whether the name it began with can be taken as it is; a rename to the same name is nothing to save. */
  asItIs?: boolean;
  onSave: (name: string) => void;
  onClose: () => void;
}

export function NameModal({ visible, title, label, name, save = 'Save', asItIs = false, onSave, onClose }: Props) {
  const [text, setText] = useState(name);
  useEffect(() => {
    if (visible) setText(name);
  }, [visible, name]);
  // Closing with edits asks first (src/hooks/useDiscardGuard.ts); an explicit Discard does not.
  const close = closeAsking(
    useEdited(() => text, visible),
    onClose,
  );
  const trimmed = text.trim();
  const canSave = trimmed.length > 0 && (asItIs || trimmed !== name);
  const submit = () => {
    if (canSave) {
      onSave(trimmed);
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <PopupCard backdrop={styles.backdrop} card={styles.sheet} onClose={close}>
        <Text style={styles.title}>{title}</Text>
        <TextInput
          {...NAME_INPUT}
          testID="name-input"
          accessibilityLabel={label}
          style={styles.input}
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          maxLength={MAX_NAME}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
        />
        <View style={styles.buttons}>
          <Pressable style={styles.cancelBtn} onPress={close} accessibilityRole="button">
            <Text style={styles.cancelTxt}>Cancel</Text>
          </Pressable>
          <Pressable
            testID="name-save"
            style={[styles.saveBtn, !canSave && styles.saveBtnOff]}
            onPress={submit}
            disabled={!canSave}
            accessibilityRole="button"
          >
            <Text style={styles.saveTxt}>{save}</Text>
          </Pressable>
        </View>
      </PopupCard>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: Spacing.md },
  sheet: { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.md },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    backgroundColor: Colors.bg,
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    paddingHorizontal: Spacing.md,
  },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  cancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelTxt: { color: Colors.textPrimary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  saveBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnOff: { opacity: 0.4 },
  saveTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
