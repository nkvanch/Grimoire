// src/components/PopupCard.tsx
import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Spacing } from '../theme';
import { Pressable } from './AccessibleControls';
import { ScrollView } from './Lists';

/**
 * The dimmed backdrop and the card of a pop-up. A card taller than its room (a small phone, large text, the keyboard open) scrolls,
 * so its last buttons can always be reached; a card that fits looks like a plain one. The backdrop lies behind the card, not around
 * it, because a touchable parent takes the drags that scroll a list (src/__tests__/modalScrollTouch.test.ts).
 * Leave out onClose for a pop-up that must be answered.
 */
export function PopupCard({
  backdrop,
  card,
  onClose,
  testID,
  children,
}: {
  backdrop: StyleProp<ViewStyle>;
  card: StyleProp<ViewStyle>;
  onClose?: () => void;
  testID?: string;
  children: ReactNode;
}) {
  return (
    <KeyboardAvoidingView style={backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {onClose && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />}
      <View style={[card, styles.card]} testID={testID}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { gap: StyleSheet.flatten(card).gap }]}
          persistentScrollbar
        >
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  card: { flexShrink: 1, maxHeight: '92%' }, // the rest leaves a piece of the backdrop to tap, and the status bar free
  scroll: { flexGrow: 0, marginRight: -Spacing.sm }, // the scroll bar runs in the card's own margin, not over the buttons
  content: { paddingRight: Spacing.sm },
});
