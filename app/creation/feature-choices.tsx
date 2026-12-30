// app/creation/feature-choices.tsx
// The creation hub's "Feature Picks" step: the picks a class, subclass or species asks for (Fighting Style, Hunter's Prey, Metamagic,
// infusions), one at a time with the same pickers the sheet uses, then back to the hub. Opened again when they are made, it lists them
// with their texts, and each can be changed.
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable } from '../../src/components/AccessibleControls';
import { useRouter } from 'expo-router';
import { useCharacterStore } from '../../src/store/characterStore';
import { FeaturePoolPicker } from '../../src/components/FeaturePoolPicker';
import { InfusionPicker } from '../../src/components/InfusionPicker';
import { isFeaturePick, pickableFeatureChoices } from '../../src/content/creationProgress';
import { pickTexts } from '../../src/content/creationPicks';
import { reopenPick } from '../../src/engine/levelingPoolChoices';
import type { Entity } from '../../src/engine/types';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';

export default function FeatureChoicesScreen() {
  const router   = useRouter();
  const draft    = useCharacterStore(s => s.draft);
  const setDraft = useCharacterStore(s => s.setDraft);
  const rules    = useCharacterStore(s => s.rules);

  const pending = draft ? pickableFeatureChoices(draft) : [];   // a pick with too few options left is left for the sheet
  const made    = draft?.choices.filter(c => isFeaturePick(c) && c.resolved && c.selections.length > 0) ?? [];
  // opened with everything picked: it stays on the list; opened to pick, it returns to the hub after the last one
  const [openedDone] = useState(() => pending.length === 0 && made.length > 0);
  // the pick being changed, and the character without it; the character itself keeps the old pick until the new one is made
  const [changing, setChanging] = useState<{ id: string; without: Entity } | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; why: string } | null>(null);

  const nothingToShow = pending.length === 0 && !openedDone;
  useEffect(() => {
    if (!draft) router.replace('/creation/name');
    else if (nothingToShow) router.dismissTo('/creation/hub');
  }, [draft, nothingToShow, router]);

  if (!draft || nothingToShow) return null;

  const entity = changing?.without ?? draft;
  const choice = changing ? entity.choices.find(c => c.id === changing.id) : pending[0];

  function change(id: string) {
    try {
      setChanging({ id, without: reopenPick(draft!, id, rules) });
      setRefusal(null);
    } catch (e) {
      setRefusal({ id, why: e instanceof Error ? e.message : 'This pick cannot be changed.' });
    }
  }

  const Picker = choice?.definition.kind === 'infusion' ? InfusionPicker : FeaturePoolPicker;
  return (
    <View style={styles.container}>
      {choice ? (
        <>
          {!changing && (
            <Text style={styles.progress}>{pending.length === 1 ? 'Last feature pick' : `${pending.length} feature picks left`}</Text>
          )}
          <Picker
            key={choice.id}
            entity={entity}
            choice={choice}
            rules={rules}
            onResolved={updated => { setDraft(updated); setChanging(null); }}
            onClose={() => (changing ? setChanging(null) : router.dismissTo('/creation/hub'))}
          />
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          <Text style={styles.heading}>Feature Picks</Text>
          {made.map(c => (
            <View key={c.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.prompt}>{c.definition.prompt}</Text>
                <Pressable style={styles.changeBtn} onPress={() => change(c.id)}>
                  <Text style={styles.changeTxt}>Change</Text>
                </Pressable>
              </View>
              {refusal?.id === c.id && <Text style={styles.refusal}>{refusal.why}</Text>}
              {pickTexts(draft, c).map(p => (
                <View key={p.name}>
                  <Text style={styles.name}>{p.name}</Text>
                  {p.description !== '' && <Text style={styles.text}>{p.description}</Text>}
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
      <Pressable style={styles.backBtn} onPress={() => router.dismissTo('/creation/hub')}>
        <Text style={styles.backBtnText}>Back to the hub</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg, padding: Spacing.lg },
  progress: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textSecondary, marginBottom: Spacing.sm, letterSpacing: 1 },
  list: { gap: Spacing.md, paddingBottom: Spacing.lg },
  heading: { fontSize: FontSize.xl, fontWeight: FontWeight.black, color: Colors.textPrimary },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  prompt: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary },
  changeBtn: { borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.gold, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md },
  changeTxt: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold },
  refusal: { fontSize: FontSize.sm, color: Colors.red, fontWeight: FontWeight.bold },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  text: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2, lineHeight: 18 },
  backBtn: { marginTop: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, paddingVertical: Spacing.md, alignItems: 'center' },
  backBtnText: { fontSize: FontSize.md, color: Colors.textSecondary },
});
