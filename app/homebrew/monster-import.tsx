// app/homebrew/monster-import.tsx
// Monsters out of a pasted text or a file: a PDF, another tool's JSON, a Grimoire pack, Markdown or text. They become the person's own monsters, like those made in the builder.
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { FlatList } from '../../src/components/Lists';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { importMonsters, type ImportedMonster } from '../../src/content/monsters/importMonsters';
import { crLabel } from '../../src/content/monsters/monsterBrowse';
import { officialMonsters } from '../../src/content/runtimeRules';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import type { CampaignDocument } from '../../src/io/campaignFiles';
import { pickMonsterFile } from '../../src/io/monsterFile';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { Colors, Fonts, FontSize, FontWeight, Radius, Spacing } from '../../src/theme';
import { reportFailure } from '../../src/utils/alert';

/** A line that tells one monster from another: "Large monstrosity, CR 2, armor class 14, 45 hit points, 5 traits and actions". */
function about({ monster: m }: ImportedMonster): string {
  const size = m.size[0].toUpperCase() + m.size.slice(1);
  const n = m.features.length;
  return `${size} ${m.type}, CR ${crLabel(m.cr)}, armor class ${m.ac.value}, ${m.hp.average} hit points, ${n === 1 ? '1 trait' : `${n} traits and actions`}`;
}

export default function MonsterImportScreen() {
  const goBack = useSafeGoBack('/(tabs)');
  const router = useRouter();
  const own = useHomebrewStore(s => s.monsters);
  const saveItems = useHomebrewStore(s => s.saveItems);
  const [pasted, setPasted] = useState('');
  const [file, setFile] = useState<CampaignDocument | null>(null);
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const stopped = useRef(false);
  useEffect(() => () => void (stopped.current = true), []);

  const text = file?.text ?? pasted;
  const found = useMemo(
    () =>
      importMonsters(
        text,
        [...officialMonsters(), ...own].map(m => m.id),
      ),
    [text, own],
  );
  const coming = found.filter(f => !leftOut.has(f.monster.id));
  const names = useMemo(() => new Set(own.map(m => m.name.toLowerCase())), [own]);
  const leave = useLeaveGuard(text.trim() !== '');

  function toggle(id: string) {
    const next = new Set(leftOut);
    if (!next.delete(id)) next.add(id);
    setLeftOut(next);
  }

  async function openFile() {
    stopped.current = false;
    try {
      const picked = await pickMonsterFile(
        (page, pages) => setReading(`Reading page ${page} of ${pages}…`),
        () => stopped.current,
      );
      if (!picked) return;
      setLeftOut(new Set());
      setFile(picked);
    } catch (e) {
      reportFailure('read that file')(e);
    } finally {
      setReading(null);
    }
  }

  async function add() {
    setSaving(true);
    try {
      const origin = file ? { origin: { name: file.title } } : {};
      await saveItems(coming.map(({ monster }) => ({ type: 'monster' as const, item: { ...monster, ...origin } })));
      leave();
      // one monster opens in the builder, where it can be looked over and changed
      if (coming.length === 1) router.replace(`/homebrew/monster-builder?editId=${coming[0].monster.id}`);
      else goBack();
    } catch (e) {
      reportFailure('add the monsters')(e);
      setSaving(false);
    }
  }

  const header = (
    <View style={styles.top}>
      <Text style={styles.note}>
        Open a file, or copy a monster's whole stat block, from its name to its last action, and paste it here. Several at once are fine.
      </Text>
      <Text style={styles.note}>
        A file can be a PDF, a text or Markdown file, a Grimoire pack (only its monsters are taken), or the JSON of Open5e, 5etools, Foundry
        or Improved Initiative. For a picture or a scanned page, use your phone's own “copy text from picture” first.
      </Text>
      {file ? (
        <View style={styles.fileRow}>
          <Text style={styles.fileName}>{file.title}</Text>
          <Pressable onPress={() => setFile(null)} style={styles.fileBtn}>
            <Text style={styles.fileBtnTxt}>Paste instead</Text>
          </Pressable>
        </View>
      ) : (
        <TextInput
          style={styles.input}
          value={pasted}
          onChangeText={setPasted}
          multiline
          autoCorrect={false}
          accessibilityLabel="Stat block text"
          placeholder={'Mire Stalker\nLarge monstrosity, unaligned\nArmor Class 14 (natural armor)\n…'}
          placeholderTextColor={Colors.textDim}
          testID="monster-text"
        />
      )}
      {reading === null ? (
        <Pressable onPress={() => void openFile()} style={styles.fileBtn} testID="monster-open">
          <Text style={styles.fileBtnTxt}>{file ? 'Open another file' : 'Open a file'}</Text>
        </Pressable>
      ) : (
        <View style={styles.fileRow}>
          <Text style={styles.fileName} accessibilityLiveRegion="polite">
            {reading}
          </Text>
          <Pressable onPress={() => (stopped.current = true)} style={styles.fileBtn} testID="monster-stop">
            <Text style={styles.fileBtnTxt}>Stop</Text>
          </Pressable>
        </View>
      )}
      {text.trim() !== '' && found.length === 0 && (
        <Text style={styles.note} testID="monster-none">
          {/^\s*[[{]/.test(text)
            ? 'This file holds no monster that Grimoire can read. It knows its own packs and the files of Open5e, the 5e SRD API, 5etools, Foundry and Improved Initiative.'
            : 'No stat block found. It needs the monster’s name, the line with its size and type under it (“Large monstrosity, unaligned”), and its armor class.'}
        </Text>
      )}
      {found.length > 1 && (
        <View style={styles.fileRow}>
          <Text style={styles.fileName}>{`${coming.length} of ${found.length} monsters`}</Text>
          <Pressable
            onPress={() => setLeftOut(new Set(coming.length ? found.map(f => f.monster.id) : []))}
            style={styles.fileBtn}
            testID="monster-all"
          >
            <Text style={styles.fileBtnTxt}>{coming.length ? 'Leave all out' : 'Take all'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Import Monsters</Text>
      </View>
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.content}
        data={found}
        keyExtractor={f => f.monster.id}
        ListHeaderComponent={header}
        renderItem={({ item: f }) => {
          const { id, name } = f.monster;
          const taken = !leftOut.has(id);
          return (
            <Pressable style={styles.row} onPress={() => toggle(id)} accessibilityRole="checkbox" accessibilityState={{ checked: taken }}>
              <Text style={[styles.mark, taken && styles.markTaken]}>{taken ? '☑' : '☐'}</Text>
              <View style={styles.words}>
                <Text style={[styles.name, !taken && styles.nameOut]}>{name}</Text>
                <Text style={styles.about}>{about(f)}</Text>
                {names.has(name.toLowerCase()) && (
                  <Text style={styles.about}>You have a monster of this name. This one is added beside it.</Text>
                )}
                {f.doubts.map(d => (
                  <Text key={d} style={styles.doubt}>
                    Check: {d}
                  </Text>
                ))}
              </View>
            </Pressable>
          );
        }}
      />
      <SafeBottomView>
        <View style={styles.footer}>
          <Pressable
            style={[styles.go, (saving || coming.length === 0) && styles.off]}
            onPress={() => void add()}
            disabled={saving || coming.length === 0}
            testID="monster-add"
          >
            <Text style={styles.goTxt}>{coming.length > 1 ? `Add ${coming.length} monsters` : 'Add monster'}</Text>
          </Pressable>
        </View>
      </SafeBottomView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md, paddingTop: Spacing.xl + 8 },
  backBtn: { paddingVertical: Spacing.xs, paddingRight: Spacing.sm },
  backTxt: { fontSize: FontSize.md, color: Colors.textSecondary },
  title: { flex: 1, fontSize: FontSize.xl, fontFamily: Fonts.display, color: Colors.textPrimary },
  scroll: { flex: 1 },
  content: { padding: Spacing.md },
  top: { gap: Spacing.md },
  note: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  input: {
    minHeight: 180,
    maxHeight: 320,
    textAlignVertical: 'top',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
  },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  fileName: { flex: 1, fontSize: FontSize.md, color: Colors.textPrimary },
  fileBtn: { alignSelf: 'flex-start', padding: Spacing.sm, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md },
  fileBtnTxt: { fontSize: FontSize.sm, color: Colors.textPrimary },
  row: { flexDirection: 'row', gap: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  mark: { fontSize: FontSize.lg, color: Colors.textDim },
  markTaken: { color: Colors.gold },
  words: { flex: 1, gap: 2 },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  nameOut: { color: Colors.textDim },
  about: { fontSize: FontSize.sm, color: Colors.textSecondary },
  doubt: { fontSize: FontSize.sm, color: Colors.red },
  footer: { padding: Spacing.md },
  go: { padding: Spacing.md, alignItems: 'center', backgroundColor: Colors.gold, borderRadius: Radius.md },
  goTxt: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.bg },
  off: { opacity: 0.4 },
});
