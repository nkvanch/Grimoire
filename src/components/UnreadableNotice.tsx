// src/components/UnreadableNotice.tsx
import { StyleSheet, Text } from 'react-native';
import { Colors, FontSize, Spacing } from '../theme';

/** Above a list whose saved things could not all be opened: without it they are just absent, and an empty list reads as "none yet". */
export function UnreadableNotice({ unreadable, what }: { unreadable: number | 'all'; what: 'character' | 'campaign' | 'prepared fight' }) {
  if (unreadable === 0) return null;
  return (
    <Text style={styles.txt} accessibilityRole="alert">
      {unreadable === 'all'
        ? `⚠️ Your ${what}s could not be read. They are still saved on this device: close the app and open it again.`
        : unreadable === 1
          ? `⚠️ 1 ${what} could not be opened. It is still saved on this device.`
          : `⚠️ ${unreadable} ${what}s could not be opened. They are still saved on this device.`}
    </Text>
  );
}

const styles = StyleSheet.create({
  txt: { color: Colors.red, fontSize: FontSize.sm, textAlign: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
});
