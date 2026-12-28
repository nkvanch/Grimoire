// What an infusion says wherever it is listed or picked: its level, the kind of item it goes on, its text, and whether the app counts it.
import { StyleSheet, Text } from 'react-native';
import type { Infusion } from '../content/infusions';
import { Colors, FontSize, FontWeight, Spacing } from '../theme';

export function InfusionText({
  infusion,
  place,
  brief,
}: {
  infusion: Pick<Infusion, 'name' | 'description' | 'minLevel' | 'itemType' | 'feature' | 'homebrew'>;
  /** Where it is now ("on Light Hammer"). */
  place?: string;
  /** Without the text, for a row that opens on a tap. */
  brief?: boolean;
}) {
  const facts = [infusion.minLevel > 0 && `Level ${infusion.minLevel}`, infusion.itemType, infusion.homebrew && 'homebrew', place]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <Text style={styles.name}>{infusion.name}</Text>
      {facts !== '' && <Text style={styles.facts}>{facts}</Text>}
      {!brief && <Text style={styles.text}>{infusion.description || 'Its content pack is not installed.'}</Text>}
      {!brief && !infusion.feature && <Text style={styles.facts}>The app does not count this one, play it from its text.</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  facts: { fontSize: FontSize.xs, color: Colors.textDim, marginTop: 2 },
  text: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.xs, lineHeight: 18 },
});
