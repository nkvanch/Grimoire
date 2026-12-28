// src/components/FirstFew.tsx
// The first rows of a long list and, when asked, the rest. For a list inside a page that has something after it (the import preview's
// button): a pack can hold 2,000 records. A page that is only a list uses a FlatList instead.
import { Fragment, useState, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Pressable } from './AccessibleControls';
import { Colors, FontSize, FontWeight, Spacing } from '../theme';

const SHOWN = 30;

export function FirstFew<T>({
  items,
  always,
  children,
}: {
  items: readonly T[];
  /** Shown wherever it stands in the list, such as the one that is picked. */
  always?: (item: T) => boolean;
  children: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? items : items.filter((item, i) => i < SHOWN || always?.(item))).map((item, i) => (
        <Fragment key={i}>{children(item)}</Fragment>
      ))}
      {!all && items.length > SHOWN && (
        <Pressable style={styles.more} onPress={() => setAll(true)}>
          <Text style={styles.moreTxt}>{`Show all ${items.length}`}</Text>
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  more: { paddingVertical: Spacing.sm },
  moreTxt: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold },
});
