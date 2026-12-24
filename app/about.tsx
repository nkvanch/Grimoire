// app/about.tsx
// About & Legal — SRD 5.1 attribution (required by the CC-BY-4.0 license,
// see docs/ROADMAP_1.0.md Phase 1 Step 1.5), plus a short "what is this app"
// note and a link to the source document.
import { View, Text, StyleSheet, Linking } from 'react-native';
import { ScrollView } from '../src/components/Lists';
import { Pressable } from '../src/components/AccessibleControls';
import Constants from 'expo-constants';
import { useSafeGoBack } from '../src/hooks/useSafeGoBack';
import { Fonts, Colors, Spacing, Radius, FontSize, FontWeight } from '../src/theme';

const SRD_URL = 'https://dnd.wizards.com/resources/systems-reference-document';
// app.json is the one place the version is set (the Android build and the public export take it from there).
const VERSION = Constants.expoConfig?.version ?? 'unknown';
const BUILD = Constants.expoConfig?.android?.versionCode;

export default function AboutScreen() {
    const safeGoBack = useSafeGoBack('/(tabs)');

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>

      <View style={styles.headerRow}>
        <Pressable onPress={safeGoBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>About &amp; Legal</Text>
        <View style={{ width: 60 }} />
      </View>

      <Section title="About Grimoire">
        <Text style={styles.body}>
          Grimoire is a table companion app for 5th-edition-compatible tabletop
          roleplaying games, built for personal use at a physical table.
          Character sheets, homebrew content, and campaigns all stay on
          your devices — nothing is collected or sent anywhere.
        </Text>
        <Text style={styles.body} testID="app-version">Version {VERSION}{BUILD ? ` (build ${BUILD})` : ''}</Text>
      </Section>

      <Section title="Content License">
        <Text style={styles.body}>
          This work includes material taken from the System Reference
          Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available
          at{' '}
          <Text style={styles.link} onPress={() => { void Linking.openURL(SRD_URL); }}>
            https://dnd.wizards.com/resources/systems-reference-document
          </Text>
          . The SRD 5.1 is licensed under the Creative Commons Attribution
          4.0 International License, available at{' '}
          <Text
            style={styles.link}
            onPress={() => { void Linking.openURL('https://creativecommons.org/licenses/by/4.0/legalcode'); }}
          >
            https://creativecommons.org/licenses/by/4.0/legalcode
          </Text>
          .
        </Text>
        <Text style={[styles.body, styles.bodySpaced]}>
          This work also includes material taken from the System Reference
          Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC (the 2024
          rules' classes, species, backgrounds, Origin feats and Weapon
          Mastery) and available at{' '}
          <Text style={styles.link} onPress={() => { void Linking.openURL('https://www.dndbeyond.com/srd'); }}>
            https://www.dndbeyond.com/srd
          </Text>
          . The SRD 5.2.1 is licensed under the Creative Commons Attribution
          4.0 International License, available at{' '}
          <Text
            style={styles.link}
            onPress={() => { void Linking.openURL('https://creativecommons.org/licenses/by/4.0/legalcode'); }}
          >
            https://creativecommons.org/licenses/by/4.0/legalcode
          </Text>
          .
        </Text>
        <Text style={[styles.body, styles.bodySpaced]}>
          Grimoire is not affiliated with, endorsed by, or sponsored by
          Wizards of the Coast. Dungeons &amp; Dragons and its logo are
          trademarks of Wizards of the Coast LLC, and their use here is
          purely descriptive.
        </Text>
      </Section>

      <Section title="Fonts and icons">
        <Text style={styles.body}>
          The app uses EB Garamond and Atkinson Hyperlegible Next, with the icons drawn into them. The PDF character sheet uses Cormorant Garamond, EB Garamond, Outfit, JetBrains Mono, Space Grotesk and Inter. Each is
          copyright its own authors and is used under the SIL Open Font License 1.1.
        </Text>
        <Text style={[styles.body, styles.bodySpaced]}>
          The icons are Phosphor Icons, copyright (c) 2020-2021 Phosphor Icons, used under the{' '}
          <Text
            style={styles.link}
            onPress={() => { void Linking.openURL('https://github.com/phosphor-icons/core/blob/main/LICENSE'); }}
          >
            MIT License
          </Text>
          .
        </Text>
      </Section>

      <Section title="Your Content">
        <Text style={styles.body}>
          Some content in Grimoire is original homebrew, not derived from any
          published rulebook. It's provided as-is for your table and is
          clearly your own creative work, not official game content.
        </Text>
      </Section>

    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg },

  headerRow: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    gap:            Spacing.sm,
    paddingTop:     Spacing.xl + 8,
    marginBottom:   Spacing.md,
  },
  back:  { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title: { flexShrink: 1, textAlign: 'center', fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },

  section:      { gap: Spacing.sm },
  sectionTitle: {
    fontSize: FontSize.lg, fontFamily: Fonts.display,
    color: Colors.textPrimary,
  },
  sectionBody: {
    backgroundColor: Colors.surface,
    borderRadius:    Radius.lg,
    borderWidth:     1,
    borderColor:     Colors.surface,
    padding:         Spacing.md,
    gap:             Spacing.sm,
  },

  body: {
    fontSize:  FontSize.sm,
    color:     Colors.textPrimary,
    lineHeight: 20,
  },
  bodySpaced: { marginTop: Spacing.xs },
  link: {
    color: Colors.gold,
    textDecorationLine: 'underline',
  },
});
