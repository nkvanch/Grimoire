// app/settings.tsx
// App Settings — device/app-level preferences. Game-rule configuration
// (HP mode, level cap, table rules, ability score cap, house rules) lives in
// Campaign Settings instead (app/creation/rules.tsx) — moved there since
// those are campaign concerns, not app-level ones. This screen links to it.
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../src/components/Lists';
import { Pressable } from '../src/components/AccessibleControls';
import { reloadAppAsync } from 'expo';
import { useRouter } from 'expo-router';
import { useSafeGoBack } from '../src/hooks/useSafeGoBack';
import { chooseTheme, themeChoice, type ThemeChoice, Fonts, Colors, Spacing, Radius, FontSize, FontWeight } from '../src/theme';
import { Alert } from '../src/utils/alert';
import { SHEET_THEMES, DEFAULT_SHEET_THEME, type SheetTheme } from '../src/io/characterSheetPdf';
import { savedSheetTheme, SHEET_THEME_KEY } from '../src/io/exportShare';
import { setMeta } from '../src/store/savedData';
import { HelpLinks } from '../src/components/HelpLinks';

const THEMES: { id: ThemeChoice; label: string }[] = [
  { id: 'system', label: 'Same as the phone' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const safeGoBack = useSafeGoBack('/(tabs)');
  // The look of the exported PDF character sheet. Shown at once, saved in the background; a failed save leaves the old choice in force.
  const [sheetTheme, setSheetTheme] = useState<SheetTheme>(DEFAULT_SHEET_THEME);
  useEffect(() => { void savedSheetTheme().then(setSheetTheme); }, []);
  const [theme, setTheme] = useState(themeChoice);
  const pickTheme = (id: ThemeChoice) => {
    if (id === theme) return;
    try { chooseTheme(id); } catch (e) {
      console.error('[settings] could not save the theme:', e);
      Alert.alert('The theme was not saved', 'Try again.');
      return;
    }
    setTheme(id);
    Alert.alert('Restart Grimoire?',
      'The new colours show after a restart. Restarting now closes an open live room and drops a character or homebrew you have not saved yet.',
      [{ text: 'Later', style: 'cancel' }, { text: 'Restart now', onPress: () => { void reloadAppAsync('theme'); } }]);
  };
  const chooseSheetTheme = (id: SheetTheme) => {
    setSheetTheme(id);
    setMeta(SHEET_THEME_KEY, id).catch(e => console.error('[settings] could not save the PDF sheet style:', e));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>

      <View style={styles.headerRow}>
        <Pressable onPress={safeGoBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 60 }} />
      </View>

      <Section title="Help">
        <HelpLinks />
      </Section>

      <Section title="Game Rules">
        <Pressable style={styles.linkRow} onPress={() => router.push('/creation/rules')}>
          <View style={styles.linkText}>
            <Text style={styles.optionLabel}>Campaign Settings</Text>
            <Text style={styles.optionDesc}>
              HP mode, level cap, ability score cap, feats/multiclassing/XP,
              and all house rules live here now.
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </Section>

      <Section title="Colours">
        {THEMES.map(t => (
          <Pressable
            key={t.id}
            testID={`theme-${t.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: theme === t.id }}
            style={styles.linkRow}
            onPress={() => pickTheme(t.id)}
          >
            <Text style={styles.optionLabel}>{t.label}</Text>
            <View style={[styles.radio, theme === t.id && styles.radioOn]} />
          </Pressable>
        ))}
      </Section>

      <Section title="PDF Character Sheet">
        {SHEET_THEMES.map(t => (
          <Pressable
            key={t.id}
            testID={`sheet-theme-${t.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: sheetTheme === t.id }}
            style={styles.linkRow}
            onPress={() => chooseSheetTheme(t.id)}
          >
            <View style={styles.linkText}>
              <Text style={styles.optionLabel}>{t.label}</Text>
              <Text style={styles.optionDesc}>{t.hint}</Text>
            </View>
            <View style={[styles.radio, sheetTheme === t.id && styles.radioOn]} />
          </Pressable>
        ))}
      </Section>

      <Section title="Data">
        <Pressable style={styles.linkRow} onPress={() => router.push('/backup')}>
          <Text style={styles.optionLabel}>Backup &amp; Restore</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </Section>

      <Section title="About">
        <Pressable style={styles.linkRow} onPress={() => router.push('/about')}>
          <Text style={styles.optionLabel}>About &amp; Legal</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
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
    overflow:        'hidden',
  },

  linkRow: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    padding:        Spacing.md,
    gap:            Spacing.md,
  },
  linkText:    { flex: 1 },
  optionLabel: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  optionDesc:  { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2, lineHeight: 16 },
  chevron:     { fontSize: FontSize.lg, color: Colors.textSecondary },
  radio:       { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.textSecondary },
  radioOn:     { borderColor: Colors.gold, backgroundColor: Colors.gold },
});
