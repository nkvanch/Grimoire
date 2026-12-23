// src/components/HelpLinks.tsx
// The website's guides, listed in Settings (and the first one on the last welcome screen): the app had no way to reach them.
import { View, Text, StyleSheet, Linking } from 'react-native';
import { Pressable } from './AccessibleControls';
import { reportFailure } from '../utils/alert';
import { Colors, Spacing, FontSize, FontWeight } from '../theme';

const SITE = 'https://nkvanch.github.io/Grimoire/';

export const HELP_LINKS = [
  { id: 'guide', title: 'How to use the app', desc: 'Five steps to a game night, then every screen explained.', url: `${SITE}guide.html` },
  {
    id: 'new',
    title: 'New to tabletop games',
    desc: 'What the game is, how the dice work, the words you will hear.',
    url: `${SITE}new-to-rpgs.html`,
  },
  {
    id: 'players',
    title: 'I already play D&D',
    desc: 'What Grimoire does differently, and what it leaves to the table.',
    url: `${SITE}players.html`,
  },
  {
    id: 'how',
    title: 'How it works',
    desc: "Follow one character's numbers from the rules to the sheet.",
    url: `${SITE}how-it-works.html`,
  },
] as const;

export function openHelp(url: string): void {
  Linking.openURL(url).catch(reportFailure('open the page'));
}

export function HelpLinks() {
  return (
    <>
      {HELP_LINKS.map(l => (
        <Pressable key={l.id} testID={`help-link-${l.id}`} style={styles.row} onPress={() => openHelp(l.url)} accessibilityRole="link">
          <View style={styles.text}>
            <Text style={styles.title}>{l.title}</Text>
            <Text style={styles.desc}>{l.desc}</Text>
          </View>
          <Text style={styles.chevron}>↗</Text>
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, gap: Spacing.md },
  text: { flex: 1 },
  title: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  desc: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2, lineHeight: 16 },
  chevron: { fontSize: FontSize.lg, color: Colors.textSecondary },
});
