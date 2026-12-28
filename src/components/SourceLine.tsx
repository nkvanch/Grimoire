// src/components/SourceLine.tsx
// Where a homebrew record comes from and, when its creator gave one, the page with the whole of it. Nothing for a record without a
// source. On every page where a record is read (src/__tests__/recordSource.test.tsx). The address is shown in full: a pack can come
// from anyone, so the person sees where the link leads.
import { Linking, StyleSheet, Text } from 'react-native';
import { Pressable } from './AccessibleControls';
import { reportFailure } from '../utils/alert';
import { sourceOf } from '../content/homebrewLibrary';
import { Colors, FontSize, Spacing } from '../theme';

export function SourceLine({ item }: { item: unknown }) {
  const source = sourceOf(item);
  if (!source) return null;
  const { name, link } = source;
  if (!link) return <Text style={[styles.text, styles.line]}>Source: {name}</Text>;
  return (
    <Pressable
      style={styles.line}
      accessibilityRole="link"
      accessibilityLabel={`Source: ${name}. Open its page.`}
      onPress={() => {
        Linking.openURL(link).catch(reportFailure('open the page'));
      }}
    >
      <Text style={styles.text}>
        Source: {name} <Text style={styles.link}>{link}</Text>
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { paddingVertical: Spacing.sm },
  text: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  link: { color: Colors.gold, textDecorationLine: 'underline' },
});
