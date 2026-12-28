// src/components/creation/CreationList.tsx
// The list of a creation page (race, class, background): the official entries, then the person's own under their heading with
// "Import a pack…" and "+ Create new"; both come back to this page. Only the rows on screen are drawn: a pack can bring 2,000.
import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../AccessibleControls';
import { SectionList } from '../Lists';
import { Colors, FontSize, FontWeight, Radius, Spacing, scrollBottomPadding } from '../../theme';

export function CreationList<T extends { id: string }>({
  header,
  noun,
  official,
  homebrew,
  builder,
  renderRow,
}: {
  header: ReactElement;
  /** What is listed, as the headings name it: "races". */
  noun: string;
  official: T[];
  homebrew: T[];
  /** The page "+ Create new" opens. */
  builder: Href;
  renderRow: (item: T, isHomebrew: boolean) => ReactElement;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <SectionList
      sections={[
        { key: 'official', data: official },
        { key: 'homebrew', data: homebrew },
      ]}
      keyExtractor={item => item.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={[styles.list, { paddingBottom: scrollBottomPadding(insets.bottom) }]}
      ListHeaderComponent={header}
      renderItem={({ item, section }) => renderRow(item, section.key === 'homebrew')}
      renderSectionHeader={({ section }) =>
        section.key === 'official' ? null : (
          <View style={styles.homebrewHeader}>
            <Text style={styles.homebrewHeading}>Homebrew {noun}</Text>
            <Pressable style={styles.createNewBtn} onPress={() => router.push('/homebrew/import-package')}>
              <Text style={styles.createNewTxt}>Import a pack…</Text>
            </Pressable>
            <Pressable style={styles.createNewBtn} onPress={() => router.push(builder)}>
              <Text style={styles.createNewTxt}>+ Create new</Text>
            </Pressable>
          </View>
        )
      }
      ListFooterComponent={homebrew.length === 0 ? <Text style={styles.emptyTxt}>No homebrew {noun} yet.</Text> : null}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: Spacing.lg },
  homebrewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  homebrewHeading: { flexGrow: 1, fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, letterSpacing: 2 },
  createNewBtn: {
    backgroundColor: Colors.gold + '22',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.gold + '66',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  createNewTxt: { fontSize: FontSize.xs, color: Colors.gold, fontWeight: FontWeight.bold },
  emptyTxt: { fontSize: FontSize.sm, color: Colors.textDim, fontStyle: 'italic', paddingVertical: Spacing.sm },
});
