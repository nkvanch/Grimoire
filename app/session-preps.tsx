// app/session-preps.tsx
// Session preps this device received (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device identity"): from a
// DM through a room, or opened from a .grimoire-prep file. A full one is read at once, read-only, as a copy of the DM's prep. A blocked
// one shows only who sent it, locked until this device is that campaign's DM; then it becomes this device's own campaign.
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { ScrollView } from '../src/components/Lists';
import { Pressable } from '../src/components/AccessibleControls';
import { Alert } from '../src/utils/alert';
import { useSafeGoBack } from '../src/hooks/useSafeGoBack';
import { usePrepStore, prepRulesetOf, devicePublicKey, keyFingerprint } from '../src/store/sessionPrepStore';
import { pickPrepFile } from '../src/io/prepFileIO';
import type { KeptPrep } from '../src/session/prepEnvelope';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../src/theme';

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x): x is Obj => typeof x === 'object' && x !== null) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export default function SessionPrepsScreen() {
  const goBack = useSafeGoBack('/(tabs)/campaigns');
  const kept = usePrepStore(s => s.kept);
  const loaded = usePrepStore(s => s.loaded);
  const notice = usePrepStore(s => s.notice);
  const [open, setOpen] = useState<number | null>(null);
  const [myKey, setMyKey] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded) void usePrepStore.getState().load();
  }, [loaded]);
  useEffect(() => {
    void devicePublicKey().then(setMyKey, () => undefined);
  }, []);

  async function openFile() {
    try {
      const textIn = await pickPrepFile();
      if (textIn === null) return;
      const result = await usePrepStore.getState().openFile(textIn);
      if (typeof result === 'object') Alert.alert('Not opened', result.refused);
      else if (result === 'not-newer')
        Alert.alert('Not newer', 'You already have this prep at the same or a higher revision; the file was ignored.');
      else Alert.alert('Opened', 'The session prep is kept on this device. Nothing proves who made a file: open only one you trust.');
    } catch (e: unknown) {
      Alert.alert('Not opened', (e as Error)?.message ?? 'The file could not be read.');
    }
  }

  const confirmRemove = (k: KeptPrep) =>
    Alert.alert(`Remove the prep for "${k.envelope.campaignName}"?`, 'It is removed from this device. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void usePrepStore.getState().remove(k) },
    ]);

  return (
    <View style={styles.screen} testID="session-preps-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.headerRow}>
        <Pressable onPress={goBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Session Preps</Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.dim}>
          A DM's prep for a campaign, sent to this device in a live room or opened from a file. A full one you can read; a blocked one stays
          locked until this device is that campaign's DM.
        </Text>
        {!!myKey && <Text style={styles.dim}>This device's key: {keyFingerprint(myKey)} (a DM sees the same on their Send button)</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <Pressable style={styles.btn} testID="prep-open-file" onPress={() => void openFile()}>
          <Text style={styles.btnTxt}>Open a session prep file…</Text>
        </Pressable>
        {loaded && kept.length === 0 && <Text style={styles.dim}>None yet.</Text>}
        {kept.map((k, i) => {
          const e = k.envelope;
          const locked = e.view === 'blocked' && !k.unlocked;
          const ruleset = prepRulesetOf(e.rulesetId);
          return (
            <View key={`${e.campaignId}:${k.senderKey ?? 'file'}`} style={styles.card} testID={`prep-${e.campaignId}`}>
              <Pressable
                onPress={() => setOpen(open === i ? null : i)}
                disabled={locked}
                accessibilityLabel={`${e.campaignName}, ${open === i ? 'close' : 'open'}`}
              >
                <Text style={styles.name}>{e.campaignName}</Text>
                <Text style={styles.dim}>
                  From {e.from.nickname} · revision {e.revision} ·{' '}
                  {e.view === 'full' ? 'full' : k.unlocked ? 'blocked, now yours' : 'blocked'}
                </Text>
                {k.otherDevice && <Text style={styles.warn}>From another device than the first prep for this campaign.</Text>}
                {k.senderKey === null && <Text style={styles.dim}>Opened from a file: nothing proves who made it.</Text>}
                {e.rulesetRevision !== '1' && ruleset && (
                  <Text style={styles.dim}>
                    Made with revision {e.rulesetRevision} of {ruleset.label}.
                  </Text>
                )}
              </Pressable>
              {locked && (
                <Text style={styles.locked}>A session prep from {e.from.nickname}, locked until this device is this campaign's DM</Text>
              )}
              {!locked && open === i && <PrepContents payload={e.payload} />}
              <Pressable
                style={styles.smallBtn}
                onPress={() => confirmRemove(k)}
                accessibilityLabel={`Remove the prep for ${e.campaignName}`}
              >
                <Text style={styles.smallBtnTxt}>🗑 Remove</Text>
              </Pressable>
            </View>
          );
        })}
        <Text style={styles.dim}>
          Blocked is kept out of sight by the app only. This device holds its own key, and a file is not encrypted, so a determined person
          could read a blocked copy outside the app.
        </Text>
      </ScrollView>
    </View>
  );
}

/** A prep's parts, read-only: notes, quests, the session log, prepared fights and the fight under way. */
function PrepContents({ payload }: { payload: Obj }) {
  const quests = list(payload.quests);
  const log = list(payload.sessionLog);
  const fights = list(payload.preparedFights);
  const live = typeof payload.liveFight === 'object' && payload.liveFight !== null ? (payload.liveFight as Obj) : null;
  const fightLines = (fight: Obj) =>
    list(fight.combatants).map(c => (
      <Text key={text(c.id)} style={styles.line}>
        • {text(c.name)} ({text(c.kind)}) · HP {text(c.hp)}/{text(c.maxHp)} · AC {text(c.ac)} · init {text(c.initBonus)}
        {c.hideHp === true ? ' · HP hidden' : ''}
        {text(c.note) ? ` · ${text(c.note)}` : ''}
      </Text>
    ));
  return (
    <View style={styles.contents}>
      {payload.notes !== undefined && (
        <>
          <Text style={styles.label}>Notes</Text>
          <Text style={styles.line}>{text(payload.notes) || '—'}</Text>
        </>
      )}
      {payload.quests !== undefined && (
        <>
          <Text style={styles.label}>Quests ({quests.length})</Text>
          {quests.map(q => (
            <Text key={text(q.id)} style={styles.line}>
              • {text(q.title)} ({text(q.status)}){text(q.notes) ? `: ${text(q.notes)}` : ''}
            </Text>
          ))}
        </>
      )}
      {payload.sessionLog !== undefined && (
        <>
          <Text style={styles.label}>Session log ({log.length})</Text>
          {log.map(l => (
            <Text key={text(l.id)} style={styles.line}>
              • {typeof l.at === 'number' && l.at > 0 ? `${new Date(l.at * 1000).toLocaleDateString()}: ` : ''}
              {text(l.text)}
            </Text>
          ))}
        </>
      )}
      {payload.preparedFights !== undefined && (
        <>
          <Text style={styles.label}>Prepared fights ({fights.length})</Text>
          {fights.map(f => (
            <View key={text(f.id)}>
              <Text style={styles.fight}>{text(f.name)}</Text>
              {text(f.notes) ? <Text style={styles.line}>{text(f.notes)}</Text> : null}
              {fightLines(typeof f.data === 'object' && f.data !== null ? (f.data as Obj) : {})}
            </View>
          ))}
        </>
      )}
      {live && (
        <>
          <Text style={styles.label}>The fight under way (round {text(live.round)})</Text>
          {fightLines(live)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xl + 8,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  back: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title: { flexShrink: 1, fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
  dim: { fontSize: FontSize.xs, color: Colors.textDim },
  notice: { fontSize: FontSize.sm, color: Colors.gold },
  warn: { fontSize: FontSize.xs, color: Colors.red },
  locked: { fontSize: FontSize.sm, color: Colors.textSecondary, fontStyle: 'italic' },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, marginTop: Spacing.xs },
  line: { fontSize: FontSize.sm, color: Colors.textPrimary },
  fight: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold, marginTop: 4 },
  contents: { gap: 2, marginTop: Spacing.xs },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.surface,
    padding: Spacing.md,
    gap: 4,
  },
  btn: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingVertical: Spacing.sm, alignItems: 'center' },
  btnTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  smallBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.surfaceHigh,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    marginTop: Spacing.xs,
  },
  smallBtnTxt: { fontSize: FontSize.xs, color: Colors.textPrimary, fontWeight: FontWeight.bold },
});
