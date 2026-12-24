// app/homebrew/feat-builder.tsx
// Homebrew Feat builder — the first REAL feat authoring path (previously
// users could only fake one via the generic Feature Editor tagged
// source:{kind:'feat'}, which AsiFeatPicker.tsx already reshapes into a Feat
// by convention — that workaround stays, this is additive, not a migration).
//
// A Feat is metadata + ONE Feature (leveling.ts's applyFeatToEntity only
// ever applies a single Feature, no resource/extra-feature carrying path),
// plus two optional player-choice blocks (abilityChoice/skillChoice) that
// AsiFeatPicker.tsx already knows how to resolve generically for any Feat.
import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useLocalSearchParams } from 'expo-router';
import { Ability, DraftTrait, Entity, Feat, RulesetId, FEAT_CHOICE_PREFIX } from '../../src/engine/types';
import { ChoiceDefinitionListEditor } from '../../src/components/homebrew/ChoiceDefinitionEditor';
import { validateFeat } from '../../src/engine/homebrewValidator';
import { Alert } from '../../src/utils/alert';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { usePendingSelectionStore } from '../../src/store/pendingSelectionStore';
import { GameRulesetPicker } from '../../src/components/homebrew/GameRulesetPicker';
import { gameIdForRuleset } from '../../src/content/rulesets';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { newDraftTrait, buildTraitFeature, TraitEditorModal } from '../../src/components/homebrew/TraitEditor';
import { toId, disambiguateId, EFFECT_KIND_LABELS as TRAIT_KIND_LABELS } from '../../src/content/traitCompiler';
import { mechanicsLabel } from '../../src/content/featureMechanics';
import { FULL_FEAT_LIBRARY } from '../../src/content/feats/index';
import { simulate } from '../../src/engine/simulate';
import { applyGrant } from '../../src/engine/levelingGrants';
import { buildFeatSummaryRows } from '../../src/components/FeatPreviewModal';
import { HomebrewTestModal, Row } from '../../src/components/homebrew/HomebrewTestModal';
import { useCharacterStore } from '../../src/store/characterStore';
import { makeEmptyEntity, DEFAULT_RULES } from '../../src/engine/defaults';
import { mergeHomebrewDefinition } from '../../src/engine/homebrewRoundTrip';
import { compileFeatFields } from '../../src/content/homebrewCompile';
import { hydrateLosslessChoices, serializeLosslessChoices, LosslessDraftChoice } from '../../src/engine/homebrewNestedSerializers';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { PictureField } from '../../src/components/homebrew/PictureField';
import { picturesOf, withPictures, type RecordPictures } from '../../src/content/recordPictures';
import { NAME_INPUT } from '../../src/components/nameInput';

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const EFFECT_KIND_LABELS: Record<string, string> = {
  none: 'Flavor only', ability_score: 'Ability score bonus', unarmored_defense: 'Unarmored Defense',
  ac_bonus: 'AC bonus', skill_proficiency: 'Skill proficiency', tool_proficiency: 'Tool proficiency',
  advantage_disadvantage: 'Advantage/Disadvantage', sense: 'Grants a sense', movement: 'Grants movement',
  movement_condition: 'Movement conditions', damage_resistance: 'Resistance', damage_immunity: 'Immunity',
  damage_vulnerability: 'Vulnerability',
};

// Module scope — a component defined inside the screen body gets torn down
// and rebuilt every render, which breaks TextInput focus after one keystroke.
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

let skillPickSeq = 0;

export default function FeatBuilderScreen() {
  const goBack   = useSafeGoBack('/(tabs)');
  const saveItem = useHomebrewStore(s => s.saveItem);
  const feats    = useHomebrewStore(s => s.feats);
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const editing  = editId ? feats.find(f => f.id === editId) ?? null : null;
  const draftRulesetId = useCharacterStore(s => s.draft?.rulesetId);
  const [rulesetId, setRulesetId] = useState<RulesetId | undefined>(() => editing ? editing.rulesetId : draftRulesetId);

  const [name,         setName]         = useState('');
  const [pictures, setPictures] = useState<RecordPictures>({});
  const [prerequisite, setPrerequisite] = useState('');
  const [source,       setSource]       = useState('Homebrew');
  const [sourceLink,   setSourceLink]   = useState('');
  const [description,  setDescription]  = useState('');
  const [trait,        setTrait]        = useState<DraftTrait>(() => newDraftTrait('Effect'));
  const [traitOpen,    setTraitOpen]    = useState(false);
  // Re-audit A05: the compiled Feature can't be losslessly reversed into a
  // DraftTrait (see the hydration effect's own comment), so edit mode starts
  // the Trait Editor at a blank placeholder — buildFeat() must NOT compile
  // that placeholder into the saved feature unless the user actually opened
  // and used the Trait Editor. Tracks whether they did; when they didn't
  // (e.g. a rename-only edit), the ORIGINAL feature's effects/actions/
  // resource grants pass through unchanged instead of being silently wiped.
  const [traitTouched, setTraitTouched] = useState(false);

  const [abilityChoiceOn, setAbilityChoiceOn] = useState(false);
  const [abilityOptions,  setAbilityOptions]  = useState<Ability[]>(['str']);
  const [abilityAmount,   setAbilityAmount]   = useState('1');
  const [grantsSaveProf,  setGrantsSaveProf]  = useState(false);

  const [skillPicks, setSkillPicks] = useState<
    { id: string; label: string; mode: 'proficiency' | 'expertise'; from: 'any' | 'proficient' }[]
  >([]);

  const [pendingChoices, setPendingChoices] = useState<LosslessDraftChoice[]>([]);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testRows, setTestRows] = useState<Row[]>([]);

  // Edit mode: hydrate once when the existing feat first resolves.
  useEffect(() => {
    if (!editing) return;
    setName(editing.name);
    setPictures(picturesOf(editing));
    setRulesetId(editing.rulesetId);
    setPrerequisite(editing.prerequisite ?? '');
    setSource(editing.source);
    setSourceLink(editing.origin?.link ?? '');
    setDescription(editing.description);
    // The compiled Feature can't be losslessly reversed back into a DraftTrait
    // (effects are already-compiled Effect objects, not the authoring shape) —
    // edit mode starts the effect as "Flavor only" with the saved description,
    // same accepted limitation subclass-builder.tsx's edit-mode recovery has.
    const summary = mechanicsLabel([editing.feature]);
    setTrait({ ...newDraftTrait('Effect'), description: editing.feature.description, ...(summary !== 'Flavor only' ? { mechanicsSummary: summary } : {}) });
    setTraitTouched(false);
    if (editing.abilityChoice) {
      setAbilityChoiceOn(true);
      setAbilityOptions(editing.abilityChoice.options);
      setAbilityAmount(String(editing.abilityChoice.amount));
      setGrantsSaveProf(!!editing.abilityChoice.grantsSaveProficiency);
    }
    if (editing.skillChoice) {
      setSkillPicks(editing.skillChoice.picks);
    }
    // CHOICE-AUTHORING-1: pendingChoices is already the canonical
    // ChoiceDefinition[] shape (unlike DraftTrait's lossy Feature compile),
    // so reconstructing via definitionToDraftChoice directly is lossless —
    // no separate homebrewDraft blob needed for this field.
    if (editing.pendingChoices) {
      const reconstructed = hydrateLosslessChoices(editing.pendingChoices, FEAT_CHOICE_PREFIX);
      if (reconstructed.length > 0) setPendingChoices(reconstructed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fills the form once per record: a store refresh must not wipe unsaved edits
  }, [editing?.id]);

  function toggleAbilityOption(a: Ability) {
    setAbilityOptions(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);
  }

  function addSkillPick() {
    skillPickSeq += 1;
    setSkillPicks(prev => [...prev, { id: `pick_${skillPickSeq}`, label: 'Choose a skill', mode: 'proficiency', from: 'any' }]);
  }
  function updateSkillPick(id: string, patch: Partial<typeof skillPicks[number]>) {
    setSkillPicks(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p));
  }
  function removeSkillPick(id: string) {
    setSkillPicks(prev => prev.filter(p => p.id !== id));
  }

  function buildFeat(): Feat {
    // HOMEBREW-ID-COLLISION-1: see race-builder.tsx's identical fix.
    const takenFeatIds = new Set([
      ...FULL_FEAT_LIBRARY.map(f => f.id),
      ...feats.filter(f => f.id !== editing?.id).map(f => f.id),
    ]);
    const id = editing?.id ?? disambiguateId(toId(name) || 'homebrew_feat', takenFeatIds);
    // Re-audit A05: if the Trait Editor was never opened/touched this
    // session, the current `trait` state is still the blank placeholder
    // hydration seeded it with (see the hydration effect's own comment on
    // why a lossless reverse-compile isn't possible) — compiling THAT would
    // silently wipe the original feat's real effects/actions/resource
    // grants on a rename-only save. Pass the original feature through
    // verbatim in that case; only recompile from `trait` once the user has
    // actually used the editor.
    // Opening the editor without choosing a new effect kind (still "none") keeps the feat's compiled mechanics too.
    const feature = (editing && (!traitTouched || (trait.effectKind === 'none' && !!trait.mechanicsSummary)))
      ? editing.feature
      : buildTraitFeature(trait, { idPrefix: id, sourceKind: 'feat', sourceRefId: id, level: null }).feature;
    // The fields that follow from the builder's inputs are compiled in content/homebrewCompile.ts (shared with the desktop app).
    const fields = compileFeatFields({
      name, prerequisite, source, sourceLink, description, trait,
      abilityChoice: abilityChoiceOn ? { options: abilityOptions, amount: abilityAmount, grantsSaveProficiency: grantsSaveProf } : null,
      skillPicks, rulesetId,
    }, id, feature);
    return withPictures(pictures, mergeHomebrewDefinition(editing, {
      ...fields,
      pendingChoices: serializeLosslessChoices(editing?.pendingChoices, pendingChoices, FEAT_CHOICE_PREFIX),
    }));
  }

  // Read-only test on a disposable level-1 scratch entity — no save, no
  // real character touched anywhere. Uses applyGrant() directly (not
  // applyFeatToEntity(), whose choice-resolution half has no meaning for a
  // scratch entity with no pending choices) — a bare feature grant is the
  // correct, simpler primitive for "what does this do".
  function runTest() {
    const feat = buildFeat();
    const empty = makeEmptyEntity('homebrew-test');
    const scratch: Entity = { ...empty, identity: { ...empty.identity, level: 1 } };
    const { before, after } = simulate(scratch, e => applyGrant(e, { kind: 'feature', value: feat.feature }, 0), DEFAULT_RULES);
    const rows = buildFeatSummaryRows(before, after);
    // abilityChoice/skillChoice effects are synthesized by AsiFeatPicker's
    // own local featureToApply() only once a player picks a specific
    // ability/skill — there's no single answer to preview generically for
    // an unresolved choice, so disclose the gap rather than guess.
    if (feat.abilityChoice || feat.skillChoice) {
      rows.push({ label: "This feat also lets the player choose an ability/skill — the test above doesn't include that choice's effects." });
    }
    setTestRows(rows);
    setTestOpen(true);
  }

  function handleSave() {
    const feat = buildFeat();
    const { valid, errors, warnings } = validateFeat(feat);
    if (!valid) {
      Alert.alert('Validation Errors', errors.join('\n'));
      return;
    }
    if (warnings.length > 0) {
      Alert.alert('Warnings', warnings.join('\n') + '\n\nSave anyway?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: () => { void doSave(feat); } },
      ]);
      return;
    }
    void doSave(feat);
  }

  async function doSave(feat: Feat) {
    if (saving) return;
    setSaving(true);
    try {
      await saveItem('feat', feat);
      usePendingSelectionStore.getState().setPending('feat_picker', feat.id);
      leave();
      goBack();
    } catch (e) {
      console.error('[feat-builder] save failed:', e);
      Alert.alert('Save failed', e instanceof Error ? e.message : 'Something went wrong. Check the console for details.');
    } finally {
      setSaving(false);
    }
  }

  // Leaving with unsaved edits asks first; the save itself does not (src/hooks/useDiscardGuard.ts).
  const edited = useEdited(() => buildFeat(), editing?.id);
  const leave = useLeaveGuard(edited);

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>{editing ? 'Edit Feat' : 'New Feat'}</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        <PictureField value={pictures} onChange={setPictures} />
        <Field label="Name *">
          <TextInput {...NAME_INPUT} style={styles.input} value={name} onChangeText={setName}
            placeholder="Feat name" placeholderTextColor={Colors.textDim} />
        </Field>

        <Field label="Game / Ruleset">
          <GameRulesetPicker value={rulesetId} onChange={setRulesetId} defaultGameId={gameIdForRuleset(draftRulesetId)} />
        </Field>

        <Field label="Prerequisite (optional)">
          <TextInput style={styles.input} value={prerequisite} onChangeText={setPrerequisite}
            placeholder="e.g. Strength 13 or higher" placeholderTextColor={Colors.textDim} />
        </Field>

        <Field label="Source">
          <TextInput style={styles.input} value={source} onChangeText={setSource}
            placeholder="Homebrew" placeholderTextColor={Colors.textDim} />
        </Field>

        <Field label="Source link (optional)">
          <TextInput style={styles.input} value={sourceLink} onChangeText={setSourceLink} autoCapitalize="none" autoCorrect={false}
            placeholder="Link to the original post or PDF" placeholderTextColor={Colors.textDim} />
        </Field>

        <Field label="Description *">
          <TextInput
            style={[styles.input, styles.textArea]}
            value={description}
            onChangeText={setDescription}
            placeholder="What this feat does, in your own words…"
            placeholderTextColor={Colors.textDim}
            multiline textAlignVertical="top"
          />
        </Field>

        <Field label="Mechanical Effect">
          <Pressable style={styles.effectCard} onPress={() => setTraitOpen(true)}>
            <Text style={styles.effectCardName}>Edit Effect</Text>
            <Text style={styles.effectCardDesc}>{trait.effectKind === 'none' && trait.mechanicsSummary ? trait.mechanicsSummary : (EFFECT_KIND_LABELS[trait.effectKind] ?? TRAIT_KIND_LABELS[trait.effectKind])}</Text>
          </Pressable>
        </Field>

        <Field label="Ability Score Choice (optional)">
          <Pressable style={[styles.toggle, abilityChoiceOn && styles.toggleActive]} onPress={() => setAbilityChoiceOn(v => !v)}>
            <Text style={[styles.toggleTxt, abilityChoiceOn && styles.toggleTxtActive]}>
              This feat lets the player choose an ability to increase
            </Text>
          </Pressable>
          {abilityChoiceOn && (
            <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
              <Text style={styles.subLabel}>Eligible abilities</Text>
              <View style={styles.chipRow}>
                {ABILITIES.map(a => {
                  const active = abilityOptions.includes(a);
                  return (
                    <Pressable key={a} style={[styles.chip, active && styles.chipActive]} onPress={() => toggleAbilityOption(a)}>
                      <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{a.toUpperCase()}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.subLabel}>Amount</Text>
              <TextInput
                style={[styles.input, styles.smallInput]}
                value={abilityAmount}
                onChangeText={setAbilityAmount}
                keyboardType="number-pad"
                placeholderTextColor={Colors.textDim}
              />
              <Pressable style={[styles.toggle, grantsSaveProf && styles.toggleActive]} onPress={() => setGrantsSaveProf(v => !v)}>
                <Text style={[styles.toggleTxt, grantsSaveProf && styles.toggleTxtActive]}>
                  Also grants proficiency in that ability's saving throws (Resilient-style)
                </Text>
              </Pressable>
            </View>
          )}
        </Field>

        <Field label="Skill Choice (optional)">
          {skillPicks.length === 0 ? (
            <Text style={styles.emptyNote}>No skill picks added.</Text>
          ) : (
            skillPicks.map(p => (
              <View key={p.id} style={styles.skillPickRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={p.label}
                  onChangeText={v => updateSkillPick(p.id, { label: v })}
                  placeholder="Choose a skill"
                  placeholderTextColor={Colors.textDim}
                />
                <View style={styles.chipRow}>
                  {(['proficiency', 'expertise'] as const).map(mode => (
                    <Pressable key={mode} style={[styles.chip, p.mode === mode && styles.chipActive]} onPress={() => updateSkillPick(p.id, { mode })}>
                      <Text style={[styles.chipTxt, p.mode === mode && styles.chipTxtActive]}>{mode}</Text>
                    </Pressable>
                  ))}
                  {(['any', 'proficient'] as const).map(from => (
                    <Pressable key={from} style={[styles.chip, p.from === from && styles.chipActive]} onPress={() => updateSkillPick(p.id, { from })}>
                      <Text style={[styles.chipTxt, p.from === from && styles.chipTxtActive]}>{from}</Text>
                    </Pressable>
                  ))}
                  <Pressable style={styles.removeBtn} onPress={() => removeSkillPick(p.id)}>
                    <Text style={styles.removeBtnTxt}>✕</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
          <Pressable style={styles.inlineAddBtn} onPress={addSkillPick}>
            <Text style={styles.inlineAddTxt}>+ Add Skill Pick</Text>
          </Pressable>
        </Field>

        <Field label="Tool / Language / Expertise Choices (optional)">
          <Text style={styles.emptyNote}>
            For a feat that lets the player pick a tool proficiency, a language or an expertise (for example
            "one tool proficiency and one language"). This is a real, resolvable choice, separate from the
            Ability/Skill Choice blocks above.
          </Text>
          <ChoiceDefinitionListEditor choices={pendingChoices} onChange={setPendingChoices} />
        </Field>

      </ScrollView>

      <SafeBottomView>
        <View style={styles.footer}>
          <Pressable style={[styles.testBtn, !name.trim() && styles.btnDisabled]} onPress={runTest} disabled={!name.trim()}>
            <Text style={styles.testBtnTxt}>🧪 Test</Text>
          </Pressable>
          <Pressable style={[styles.saveBtn, (!name.trim() || !description.trim() || saving) && styles.btnDisabled]} onPress={handleSave} disabled={!name.trim() || !description.trim() || saving}>
            <Text style={styles.saveBtnTxt}>{saving ? 'Saving...' : 'Save Feat'}</Text>
          </Pressable>
        </View>
      </SafeBottomView>

      <TraitEditorModal
        trait={traitOpen ? trait : null}
        visible={traitOpen}
        onChange={t => { setTrait(t); setTraitTouched(true); }}
        onDone={() => setTraitOpen(false)}
        onDelete={() => { setTrait(newDraftTrait('Effect')); setTraitTouched(true); setTraitOpen(false); }}
        excludeKinds={['resource_ability', 'spell_grant']}
      />

      <HomebrewTestModal
        visible={testOpen}
        title={`Testing: ${name.trim() || 'New Feat'}`}
        rows={testRows}
        onClose={() => setTestOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: Colors.bg },
  header: {
    backgroundColor: Colors.surfaceHigh, paddingTop: Spacing.xl + 8, paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { marginBottom: 4 },
  backTxt: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title:   { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  scroll:  { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  field:   { gap: Spacing.xs },
  fieldLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, letterSpacing: 1, fontWeight: FontWeight.bold },
  subLabel: { fontSize: FontSize.xs, color: Colors.textDim },
  input: {
    backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.sm, color: Colors.textPrimary, fontSize: FontSize.md,
  },
  smallInput: { width: 80 },
  textArea:  { minHeight: 100 },
  chipRow:   { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, alignItems: 'center' },
  chip:      { backgroundColor: Colors.surface, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 4, borderWidth: 1, borderColor: Colors.surface },
  chipActive:{ borderColor: Colors.gold, backgroundColor: Colors.picked },
  chipTxt:   { fontSize: FontSize.xs, color: Colors.textSecondary },
  chipTxtActive: { color: Colors.pickedInk, fontWeight: FontWeight.bold },
  toggle:    { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: Spacing.sm, borderWidth: 1, borderColor: Colors.surface },
  toggleActive: { borderColor: Colors.gold, backgroundColor: Colors.picked },
  toggleTxt:    { color: Colors.textSecondary, fontSize: FontSize.sm },
  toggleTxtActive: { color: Colors.pickedInk, fontWeight: FontWeight.bold },
  effectCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md,
  },
  effectCardName: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  effectCardDesc: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  emptyNote: { fontSize: FontSize.sm, color: Colors.textDim, fontStyle: 'italic' },
  skillPickRow: { gap: Spacing.xs, marginBottom: Spacing.sm },
  removeBtn: { paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  removeBtnTxt: { color: Colors.red, fontSize: FontSize.sm },
  inlineAddBtn: { alignSelf: 'flex-start', paddingVertical: Spacing.xs },
  inlineAddTxt: { color: Colors.gold, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  footer:    { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.sm, backgroundColor: Colors.surfaceHigh, borderTopWidth: 1, borderTopColor: Colors.border },
  testBtn:   { flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, alignItems: 'center' },
  testBtnTxt:  { textAlign: 'center', color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  saveBtn:   { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  btnDisabled: { opacity: 0.4 },
  saveBtnTxt:  { textAlign: 'center', color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
