// app/dm/encounter-builder.tsx
// Prepared Encounter editor — planning data only (see PreparedEncounter's
// own doc comment in engine/types.ts). Edits a local draft, explicit Save
// persists via encounterStore, same pattern every homebrew builder already
// uses (race-builder.tsx, class-builder.tsx, etc.) rather than autosaving
// every keystroke.
import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, reportFailure } from '../../src/utils/alert';
import { useEncounterStore, trySavePreparedEncounter } from '../../src/store/encounterStore';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { LEGACY_RULESET_ID } from '../../src/engine/defaults';
import { useCampaignStore } from '../../src/store/campaignStore';
import { mergeMonsterIndex } from '../../src/content/contentResolution';
import {
  PreparedEncounter, PreparedCombatant, EncounterStatus,
  EncounterWaveTriggerKind, EncounterRewardKind,
} from '../../src/engine/types';
import {
  newPreparedCombatant, newEncounterGroup, newEncounterWave, newEnvironmentEntry, newReward,
} from '../../src/engine/preparedEncounter';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { Colors, scrollBottomPadding } from '../../src/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAME_INPUT } from '../../src/components/nameInput';
import { newId } from '../../src/engine/ids';
import { AddMonsterModal } from '../../src/components/dm/encounterBuilder/AddMonsterModal';
import { PreparedCombatantRow } from '../../src/components/dm/encounterBuilder/PreparedCombatantRow';
import { styles } from '../../src/components/dm/encounterBuilder/encounterBuilderStyles';

// ── Section shell ────────────────────────────────────────────────────────────

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function EncounterBuilderScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const safeGoBack = useSafeGoBack('/dm/encounters');
  const { id } = useLocalSearchParams<{ id: string }>();
  const encounters = useEncounterStore(s => s.encounters);
  const setStatus = useEncounterStore(s => s.setEncounterStatus);
  const homebrewMonsters = useHomebrewStore(s => s.monsters);
  const allTemplates = useMemo(() => mergeMonsterIndex(homebrewMonsters), [homebrewMonsters]);

  const source = encounters.find(e => e.id === id);
  const campaign = useCampaignStore(s => s.campaigns.find(c => c.id === source?.campaignId) ?? s.activeCampaign);
  const [draft, setDraft] = useState<PreparedEncounter | null>(source ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saves, setSaves] = useState(0);   // each save is a new start to compare with
  useLeaveGuard(useEdited(() => draft, saves));
  const conditions = useHomebrewStore(s => s.getMergedContentDB)(campaign?.rulesetId ?? LEGACY_RULESET_ID).conditions;

  if (!draft) {
    return (
      <View style={styles.screen}>
        <View style={styles.center}>
          <Text style={styles.errorTxt}>Encounter not found.</Text>
          <Pressable style={styles.backBtn} onPress={safeGoBack}><Text style={styles.backTxt}>← Back</Text></Pressable>
        </View>
      </View>
    );
  }

  function patch(p: Partial<PreparedEncounter>) {
    setDraft(d => d ? { ...d, ...p } : d);
  }

  function patchCombatant(cid: string, p: Partial<PreparedCombatant>) {
    setDraft(d => d ? { ...d, combatants: d.combatants.map(c => c.id === cid ? { ...c, ...p } : c) } : d);
  }

  // Closure 2 (Review/Start save race): the ONE shared save path — both
  // the Save button and Review/Start funnel through this, so there is
  // exactly one persistence implementation and one error-surfacing
  // behavior (not two async blocks that could drift apart, which is
  // exactly how Review/Start ended up navigating without awaiting a
  // successful save in the first place). Delegates the actual validate-
  // then-save decision to trySavePreparedEncounter (encounterStore.ts) —
  // a plain, Jest-testable function independent of this route file —
  // rather than reimplementing that logic here; this wrapper only owns the
  // UI concerns (the `saving` flag and which alert to show). Returns true
  // only when the save GENUINELY resolved — every caller must treat false
  // as "do not proceed," never navigate/confirm on a failed/blocked save.
  async function trySave(): Promise<boolean> {
    if (!draft) return false;
    if (saving) return false; // reentrancy guard — a save is already in flight
    setSaving(true);
    try {
      const result = await trySavePreparedEncounter(draft);
      if (!result.ok) {
        if (result.reason === 'invalid') {
          Alert.alert('Fix HP before saving', 'One or more combatants have Manual/Table-Rolled HP selected with no valid HP entered. Enter a whole number greater than 0, or choose a different HP method.');
        } else {
          Alert.alert('Save failed', "Couldn't save this encounter — check storage and try again. Your edits are still here.");
        }
        return false;
      }
      setSaves(n => n + 1);
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    const ok = await trySave();
    if (ok) Alert.alert('Saved', `"${draft?.name}" saved.`);
  }

  // Closure 2: this used to fire handleSave() and navigate in the same
  // breath, unconditionally — a save that hadn't resolved yet (or had
  // failed) still sent the DM straight to Start, which could go on to
  // read the PREVIOUSLY saved encounter (stale HP/state) rather than the
  // just-edited draft. Now: validate → await the save → only on a
  // genuinely successful save does navigation happen. trySavePreparedEncounter
  // (encounterStore.ts) updates useEncounterStore's own state synchronously
  // before its promise resolves (see saveEncounterDraft's own
  // implementation), so by the time `trySave()` returns true, the store
  // already holds the just-saved version — the live encounter screen reads
  // its own `previewSource` from that same store, so it can never see the
  // stale copy.
  async function handleReviewAndStart() {
    if (!draft || saving) return; // reentrancy guard — ignore a second tap while a save is in flight
    const ok = await trySave();
    if (!ok) return; // trySave already showed the right alert (validation failure or save failure)
    router.push({ pathname: '/dm/encounter', params: { preparedId: draft.id } });
  }

  function addMonster(monsterId: string) {
    setDraft(d => d ? { ...d, combatants: [...d.combatants, newPreparedCombatant(monsterId)] } : d);
  }

  function removeCombatant(cid: string) {
    setDraft(d => d ? { ...d, combatants: d.combatants.filter(c => c.id !== cid) } : d);
  }

  function duplicateCombatant(cid: string) {
    setDraft(d => {
      if (!d) return d;
      const source = d.combatants.find(c => c.id === cid);
      if (!source) return d;
      const copy = { ...source, id: newId('pc') };
      return { ...d, combatants: [...d.combatants, copy] };
    });
  }

  function addGroup() {
    setDraft(d => d ? { ...d, groups: [...d.groups, newEncounterGroup(`Group ${d.groups.length + 1}`)] } : d);
  }
  function renameGroup(gid: string, name: string) {
    setDraft(d => d ? { ...d, groups: d.groups.map(g => g.id === gid ? { ...g, name } : g) } : d);
  }
  function removeGroup(gid: string) {
    setDraft(d => d ? {
      ...d,
      groups: d.groups.filter(g => g.id !== gid),
      combatants: d.combatants.map(c => c.groupId === gid ? { ...c, groupId: undefined } : c),
    } : d);
  }

  function addWave() {
    setDraft(d => d ? { ...d, waves: [...d.waves, newEncounterWave(`Wave ${d.waves.length + 1}`)] } : d);
  }
  function patchWave(wid: string, p: Partial<PreparedEncounter['waves'][number]>) {
    setDraft(d => d ? { ...d, waves: d.waves.map(w => w.id === wid ? { ...w, ...p } : w) } : d);
  }
  function removeWave(wid: string) {
    setDraft(d => d ? {
      ...d,
      waves: d.waves.filter(w => w.id !== wid),
      combatants: d.combatants.map(c => c.waveId === wid ? { ...c, waveId: undefined } : c),
    } : d);
  }

  function addEnvironment() {
    setDraft(d => d ? { ...d, environment: [...d.environment, newEnvironmentEntry('New environmental note')] } : d);
  }
  function patchEnvironment(eid: string, p: Partial<PreparedEncounter['environment'][number]>) {
    setDraft(d => d ? { ...d, environment: d.environment.map(e => e.id === eid ? { ...e, ...p } : e) } : d);
  }
  function removeEnvironment(eid: string) {
    setDraft(d => d ? { ...d, environment: d.environment.filter(e => e.id !== eid) } : d);
  }

  function addReward(kind: EncounterRewardKind) {
    setDraft(d => d ? { ...d, rewards: [...d.rewards, newReward(kind, kind === 'xp' ? 'XP' : kind === 'currency' ? 'Currency' : kind === 'item' ? 'Item' : 'Reward')] } : d);
  }
  function patchReward(rid: string, p: Partial<PreparedEncounter['rewards'][number]>) {
    setDraft(d => d ? { ...d, rewards: d.rewards.map(r => r.id === rid ? { ...r, ...p } : r) } : d);
  }
  function removeReward(rid: string) {
    setDraft(d => d ? { ...d, rewards: d.rewards.filter(r => r.id !== rid) } : d);
  }

  function addTag() {
    const t = tagInput.trim();
    if (!t) return;
    setDraft(d => d && !d.tags.includes(t) ? { ...d, tags: [...d.tags, t] } : d);
    setTagInput('');
  }

  const combatantCount = draft.combatants.reduce((sum, c) => sum + Math.max(1, c.quantity), 0);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable style={styles.backBtnSm} onPress={safeGoBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>{draft.name || 'Untitled Encounter'}</Text>
        <Pressable style={styles.saveBtn} onPress={() => { void handleSave().catch(reportFailure('save the encounter')); }} disabled={saving}>
          <Text style={styles.saveBtnTxt}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPadding(insets.bottom) }]}>
        <Section title="Basics">
          <Text style={styles.fieldLabel}>Name</Text>
          <TextInput {...NAME_INPUT} style={styles.input} value={draft.name} onChangeText={t => patch({ name: t })} placeholder="Encounter name" placeholderTextColor={Colors.textDim} />

          <Text style={styles.fieldLabel}>Description</Text>
          <TextInput style={[styles.input, styles.textArea]} value={draft.description ?? ''} onChangeText={t => patch({ description: t })} placeholder="What's happening here…" placeholderTextColor={Colors.textDim} multiline />

          <Text style={styles.fieldLabel}>Location</Text>
          <TextInput style={styles.input} value={draft.location ?? ''} onChangeText={t => patch({ location: t })} placeholder="North Gate, the Sunken Temple…" placeholderTextColor={Colors.textDim} />

          <Text style={styles.fieldLabel}>DM Notes</Text>
          <TextInput style={[styles.input, styles.textArea]} value={draft.dmNotes ?? ''} onChangeText={t => patch({ dmNotes: t })} placeholder="Private planning notes…" placeholderTextColor={Colors.textDim} multiline />

          <Text style={styles.fieldLabel}>Expected Party</Text>
          <TextInput style={styles.input} value={draft.expectedPartyNote ?? ''} onChangeText={t => patch({ expectedPartyNote: t })} placeholder="e.g. 4 players, level 5" placeholderTextColor={Colors.textDim} />

          <Text style={styles.fieldLabel}>Status</Text>
          <View style={styles.chipRow}>
            {(['draft', 'ready', 'completed', 'archived'] as EncounterStatus[]).map(s => (
              <Pressable key={s} style={[styles.chip, draft.status === s && styles.chipActive]} onPress={() => { patch({ status: s }); void setStatus(draft.id, s); }}>
                <Text style={[styles.chipTxt, draft.status === s && styles.chipTxtActive]}>{s}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Tags</Text>
          <View style={styles.tagInputRow}>
            <TextInput style={[styles.input, { flex: 1 }]} value={tagInput} onChangeText={setTagInput} placeholder="Add a tag…" placeholderTextColor={Colors.textDim} onSubmitEditing={addTag} />
            <Pressable style={styles.tagAddBtn} onPress={addTag}><Text style={styles.tagAddTxt}>Add</Text></Pressable>
          </View>
          <View style={styles.tagRow}>
            {draft.tags.map(t => (
              <Pressable key={t} style={styles.tag} onPress={() => patch({ tags: draft.tags.filter(x => x !== t) })}>
                <Text style={styles.tagTxt}>{t} ✕</Text>
              </Pressable>
            ))}
          </View>
        </Section>

        <Section title={`Combatants (${combatantCount})`} subtitle="Add from the compendium — official or homebrew.">
          {draft.combatants.map(c => {
            const template = allTemplates.find(t => t.id === c.monsterId);
            return (
              <PreparedCombatantRow
                key={c.id}
                combatant={c}
                monsterName={template?.name ?? c.monsterId}
                monsterCr={template?.cr ?? null}
                groups={draft.groups}
                waves={draft.waves}
                conditions={conditions}
                onChange={p => patchCombatant(c.id, p)}
                onRemove={() => removeCombatant(c.id)}
                onDuplicate={() => duplicateCombatant(c.id)}
              />
            );
          })}
          <Pressable style={styles.addBtn} onPress={() => setPickerOpen(true)}>
            <Text style={styles.addBtnTxt}>+ Add Monster</Text>
          </Pressable>
        </Section>

        <Section title="Groups" subtitle="Organize the DM UI — e.g. North Gate, Courtyard. Optional.">
          {draft.groups.map(g => (
            <View key={g.id} style={styles.listRow}>
              <TextInput {...NAME_INPUT} style={[styles.input, { flex: 1 }]} value={g.name} onChangeText={t => renameGroup(g.id, t)} />
              <Pressable style={styles.removeBtn} onPress={() => removeGroup(g.id)}><Text style={styles.removeTxt}>✕</Text></Pressable>
            </View>
          ))}
          <Pressable style={styles.addBtn} onPress={addGroup}><Text style={styles.addBtnTxt}>+ Add Group</Text></Pressable>
        </Section>

        <Section title="Waves / Reinforcements" subtitle="A combatant assigned to a wave stays out of the fight until the DM deploys it.">
          {draft.waves.map(w => (
            <View key={w.id} style={styles.waveCard}>
              <TextInput {...NAME_INPUT} style={styles.input} value={w.name} onChangeText={t => patchWave(w.id, { name: t })} />
              <View style={styles.chipRow}>
                {(['manual', 'round', 'descriptive'] as EncounterWaveTriggerKind[]).map(k => (
                  <Pressable key={k} style={[styles.chip, w.triggerKind === k && styles.chipActive]} onPress={() => patchWave(w.id, { triggerKind: k })}>
                    <Text style={[styles.chipTxt, w.triggerKind === k && styles.chipTxtActive]}>{k}</Text>
                  </Pressable>
                ))}
              </View>
              {w.triggerKind === 'round' && (
                <TextInput style={styles.input} value={w.triggerRound ? String(w.triggerRound) : ''} onChangeText={t => patchWave(w.id, { triggerRound: parseInt(t, 10) || undefined })} keyboardType="number-pad" placeholder="Round number" placeholderTextColor={Colors.textDim} />
              )}
              {w.triggerKind === 'descriptive' && (
                <TextInput style={styles.input} value={w.triggerNote ?? ''} onChangeText={t => patchWave(w.id, { triggerNote: t })} placeholder="e.g. When the alarm bell rings" placeholderTextColor={Colors.textDim} />
              )}
              <Pressable style={styles.removeBtnInline} onPress={() => removeWave(w.id)}><Text style={styles.removeTxt}>Remove Wave</Text></Pressable>
            </View>
          ))}
          <Pressable style={styles.addBtn} onPress={addWave}><Text style={styles.addBtnTxt}>+ Add Wave</Text></Pressable>
        </Section>

        <Section title="Environment" subtitle="Difficult terrain, darkness, hazards — descriptive by default.">
          {draft.environment.map(e => (
            <View key={e.id} style={styles.waveCard}>
              <TextInput style={styles.input} value={e.label} onChangeText={t => patchEnvironment(e.id, { label: t })} />
              <TextInput style={[styles.input, styles.textArea]} value={e.description ?? ''} onChangeText={t => patchEnvironment(e.id, { description: t })} placeholder="Effect, description…" placeholderTextColor={Colors.textDim} multiline />
              <Text style={styles.fieldLabel}>Visibility</Text>
              <View style={styles.chipRow}>
                {(['public', 'secret'] as const).map(v => {
                  const active = (e.visibility ?? 'public') === v;
                  return (
                    <Pressable key={v} style={[styles.chip, active && styles.chipActive]} onPress={() => patchEnvironment(e.id, { visibility: v })}>
                      <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{v === 'public' ? 'Public (players see it)' : 'Secret (DM only)'}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.fieldLabel}>Linked condition (optional mechanical effect)</Text>
              <View style={styles.chipRow}>
                <Pressable style={[styles.chip, !e.conditionId && styles.chipActive]} onPress={() => patchEnvironment(e.id, { conditionId: undefined })}>
                  <Text style={[styles.chipTxt, !e.conditionId && styles.chipTxtActive]}>None (descriptive only)</Text>
                </Pressable>
                {conditions.map(c => (
                  <Pressable key={c.id} style={[styles.chip, e.conditionId === c.id && styles.chipActive]} onPress={() => patchEnvironment(e.id, { conditionId: c.id })}>
                    <Text style={[styles.chipTxt, e.conditionId === c.id && styles.chipTxtActive]}>{c.name}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable style={styles.removeBtnInline} onPress={() => removeEnvironment(e.id)}><Text style={styles.removeTxt}>Remove</Text></Pressable>
            </View>
          ))}
          <Pressable style={styles.addBtn} onPress={addEnvironment}><Text style={styles.addBtnTxt}>+ Add Environment Note</Text></Pressable>
        </Section>

        <Section title="Tactics & Outcomes">
          <Text style={styles.fieldLabel}>Tactics Notes</Text>
          <TextInput style={[styles.input, styles.textArea]} value={draft.tacticsNotes ?? ''} onChangeText={t => patch({ tacticsNotes: t })} placeholder="How the monsters fight…" placeholderTextColor={Colors.textDim} multiline />
          <Text style={styles.fieldLabel}>Victory / Retreat Notes</Text>
          <TextInput style={[styles.input, styles.textArea]} value={draft.victoryNotes ?? ''} onChangeText={t => patch({ victoryNotes: t })} placeholder="What happens if the party wins/loses/retreats…" placeholderTextColor={Colors.textDim} multiline />
        </Section>

        <Section title="Rewards" subtitle="Optional — not every table tracks XP.">
          {draft.rewards.map(r => (
            <View key={r.id} style={styles.listRow}>
              <View style={styles.rewardKindChip}><Text style={styles.rewardKindTxt}>{r.kind}</Text></View>
              <TextInput style={[styles.input, { flex: 1 }]} value={r.label} onChangeText={t => patchReward(r.id, { label: t })} />
              <Pressable style={styles.removeBtn} onPress={() => removeReward(r.id)}><Text style={styles.removeTxt}>✕</Text></Pressable>
            </View>
          ))}
          <View style={styles.chipRow}>
            <Pressable style={styles.addBtnSm} onPress={() => addReward('xp')}><Text style={styles.addBtnTxt}>+ XP</Text></Pressable>
            <Pressable style={styles.addBtnSm} onPress={() => addReward('currency')}><Text style={styles.addBtnTxt}>+ Currency</Text></Pressable>
            <Pressable style={styles.addBtnSm} onPress={() => addReward('item')}><Text style={styles.addBtnTxt}>+ Item</Text></Pressable>
            <Pressable style={styles.addBtnSm} onPress={() => addReward('custom')}><Text style={styles.addBtnTxt}>+ Custom</Text></Pressable>
          </View>
        </Section>

        <Pressable
          style={[styles.startBtn, saving && styles.btnDisabled]}
          onPress={() => { void handleReviewAndStart().catch(reportFailure('save the encounter')); }}
          disabled={saving}
        >
          <Text style={styles.startBtnTxt}>{saving ? 'Saving…' : '▶ Review & Start Encounter'}</Text>
        </Pressable>
      </ScrollView>

      <AddMonsterModal visible={pickerOpen} campaign={campaign} onClose={() => setPickerOpen(false)} onPick={addMonster} />
    </View>
  );
}
