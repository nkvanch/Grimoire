import { StyleSheet, Text, View } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing } from '../theme';
import { Pressable } from './AccessibleControls';

/** What a page shows when it cannot open (no such character, not the DM): the reason, and a way back below the status bar. */
export function PageNotice({ text, onBack }: { text: string; onBack: () => void }) {
  return (
    <View style={styles.screen}>
      <Pressable style={styles.backBtn} onPress={onBack}>
        <Text style={styles.backTxt}>← Back</Text>
      </Pressable>
      <View style={styles.center}>
        <Text style={styles.text}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingTop: Spacing.xl + 8, paddingHorizontal: Spacing.md },
  backBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backTxt: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text: { color: Colors.red, fontSize: FontSize.lg, textAlign: 'center' },
});
