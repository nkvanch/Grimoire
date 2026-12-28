// app/homebrew/option-builder.tsx
// Makes or edits an infusion, or an option for a list a class picks from (a maneuver, an invocation, a fighting style). Both are records of
// their own (content/homebrewOptions.ts), offered in the normal pickers beside the official ones.
// Params: `kind` ("infusion" or "option"), `editId` to edit one, `list` (the id of a choice) to start with its list picked.
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { editionLabel } from '../../src/components/EditionBadge';
import { FirstFew } from '../../src/components/FirstFew';
import { TraitEditorModal } from '../../src/components/homebrew/TraitEditor';
import { ScrollView } from '../../src/components/Lists';
import { NAME_INPUT } from '../../src/components/nameInput';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { getProgressionForClass } from '../../src/content/classes/progressions';
import {
  draftOfRecord,
  infusionRecord,
  optionErrors,
  optionLists,
  optionRecord,
  type OwnOptionDraft,
} from '../../src/content/homebrewOptionCompile';
import { INFUSION_RECORD, OPTION_RECORD } from '../../src/content/homebrewOptions';
import { infusions } from '../../src/content/runtimeRules';
import { subclassEntriesForClassMerged } from '../../src/content/subclasses/subclassBrowse';
import { EFFECT_KIND_LABELS, newDraftTrait } from '../../src/content/traitCompiler';
import { newRecordId } from '../../src/engine/genericForm';
import type { RulesetId } from '../../src/engine/types';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '../../src/theme';
import { Alert } from '../../src/utils/alert';

const ITEM_TYPES = ['weapon', 'armor', 'shield', 'armor or shield', 'any item'];

export default function OptionBuilderScreen() {
  const goBack = useSafeGoBack('/(tabs)/homebrew');
  const params = useLocalSearchParams<{ kind?: string; editId?: string; list?: string }>();
  const type = params.kind === 'infusion' ? INFUSION_RECORD : OPTION_RECORD;
  const isInfusion = type === INFUSION_RECORD;
  const generic = useHomebrewStore(s => s.generic);
  const saveItems = useHomebrewStore(s => s.saveItems);
  const classes = useHomebrewStore(s => s.classes);
  const subclasses = useHomebrewStore(s => s.subclasses);
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);
  const editing = params.editId ? generic.find(d => d.type === type && d.id === params.editId) : undefined;

  const lists = useMemo(() => {
    if (isInfusion) return [];
    const named = (r: { id: string; name: string; rulesetId?: RulesetId }) => {
      const own = classes.some(c => c.id === r.id) || subclasses.some(s => s.id === r.id);
      const edition = editionLabel(r, !own);
      return edition ? `${r.name} (${edition})` : r.name;
    };
    return optionLists(
      getMergedContentDB().classes.flatMap(c => [
        { name: named(c), from: getProgressionForClass(c) },
        ...subclassEntriesForClassMerged(c.id, subclasses).map(s => ({ name: named(s), from: s.progression })),
      ]),
    );
  }, [isInfusion, getMergedContentDB, classes, subclasses]);

  const [draft, setDraft] = useState<OwnOptionDraft>(() => {
    if (editing) return draftOfRecord(editing);
    const asked = lists.find(l => params.list && l.ids.includes(params.list));
    return {
      name: '',
      description: '',
      minLevel: '',
      itemType: isInfusion ? 'weapon' : '',
      lists: asked?.ids ?? [],
      trait: newDraftTrait('Effect'),
    };
  });
  const set = (patch: Partial<OwnOptionDraft>) => setDraft(d => ({ ...d, ...patch }));
  const [search, setSearch] = useState('');
  const [effectOpen, setEffectOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const leave = useLeaveGuard(useEdited(() => draft, params.editId));

  const noun = isInfusion ? 'Infusion' : 'Class Option';
  const picked = (ids: string[]) => ids.some(id => draft.lists.includes(id));
  const toggleList = (ids: string[]) =>
    set({ lists: picked(ids) ? draft.lists.filter(id => !ids.includes(id)) : [...draft.lists, ...ids] });
  const wanted = search.trim().toLowerCase();
  const shown = lists.filter(l => picked(l.ids) || l.label.toLowerCase().includes(wanted));

  async function save() {
    if (saving) return;
    const errors = optionErrors(type, draft);
    if (errors.length > 0) {
      Alert.alert('Not saved yet', errors.join('\n'));
      return;
    }
    const taken = new Set([...generic.filter(d => d.type === type).map(d => d.id), ...(isInfusion ? infusions().map(i => i.id) : [])]);
    const id = editing?.id ?? newRecordId(draft.name, taken);
    const made = isInfusion ? infusionRecord(draft, id) : optionRecord(draft, id);
    setSaving(true);
    try {
      // what the record holds besides these fields (from another app or version) stays
      await saveItems([], [editing ? { ...editing, ...made, record: { ...editing.record, ...made.record } } : made]);
      leave();
      goBack();
    } catch (e: unknown) {
      Alert.alert('Not saved', (e as Error)?.message ?? 'Something went wrong. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>{`${editing ? 'Edit' : 'New'} ${noun}`}</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Name *</Text>
          <TextInput
            {...NAME_INPUT}
            testID="option-name"
            style={styles.input}
            value={draft.name}
            onChangeText={name => set({ name })}
            placeholder={isInfusion ? 'Infusion name' : 'Option name'}
            placeholderTextColor={Colors.textDim}
          />
        </View>

        {!isInfusion && (
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Belongs to *</Text>
            <Text style={styles.helperNote}>The lists it is offered in: maneuvers, invocations, fighting styles and others.</Text>
            {lists.length > 8 && (
              <TextInput
                testID="option-list-search"
                style={styles.input}
                value={search}
                onChangeText={setSearch}
                placeholder="Search the lists"
                placeholderTextColor={Colors.textDim}
              />
            )}
            <View style={styles.chipRow}>
              <FirstFew items={shown} always={l => picked(l.ids)}>
                {l => (
                  <Pressable
                    style={[styles.chip, picked(l.ids) && styles.chipActive]}
                    accessibilityState={{ selected: picked(l.ids) }}
                    onPress={() => toggleList(l.ids)}
                  >
                    <Text style={[styles.chipTxt, picked(l.ids) && styles.chipTxtActive]}>{l.label}</Text>
                  </Pressable>
                )}
              </FirstFew>
            </View>
            {shown.length === 0 && <Text style={styles.helperNote}>No list has that name.</Text>}
          </View>
        )}

        {isInfusion && (
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Goes on</Text>
            <View style={styles.chipRow}>
              {ITEM_TYPES.map(t => (
                <Pressable key={t} style={[styles.chip, draft.itemType === t && styles.chipActive]} onPress={() => set({ itemType: t })}>
                  <Text style={[styles.chipTxt, draft.itemType === t && styles.chipTxtActive]}>{t}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              accessibilityLabel="Kind of item"
              style={styles.input}
              value={draft.itemType}
              onChangeText={itemType => set({ itemType })}
              placeholder="In your own words: a ring, boots…"
              placeholderTextColor={Colors.textDim}
            />
          </View>
        )}

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Class level needed</Text>
          <TextInput
            testID="option-level"
            accessibilityLabel="Class level needed"
            style={[styles.input, styles.smallInput]}
            value={draft.minLevel}
            onChangeText={minLevel => set({ minLevel })}
            keyboardType="number-pad"
            placeholder="any"
            placeholderTextColor={Colors.textDim}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Description</Text>
          <TextInput
            testID="option-description"
            style={[styles.input, styles.textArea]}
            value={draft.description}
            onChangeText={description => set({ description })}
            placeholder="What it does, in your own words…"
            placeholderTextColor={Colors.textDim}
            multiline
            textAlignVertical="top"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Effect</Text>
          <Pressable testID="option-effect" style={styles.effectCard} onPress={() => setEffectOpen(true)}>
            <Text style={styles.effectCardName}>Edit Effect</Text>
            <Text style={styles.helperNote}>{EFFECT_KIND_LABELS[draft.trait.effectKind]}</Text>
          </Pressable>
        </View>
      </ScrollView>

      <SafeBottomView>
        <View style={styles.footer}>
          <Pressable
            testID="option-save"
            style={[styles.saveBtn, saving && styles.btnDisabled]}
            onPress={() => void save()}
            disabled={saving}
          >
            <Text style={styles.saveBtnTxt}>{saving ? 'Saving...' : `Save ${noun}`}</Text>
          </Pressable>
        </View>
      </SafeBottomView>

      <TraitEditorModal
        trait={effectOpen ? { ...draft.trait, name: draft.name.trim() || noun, description: draft.description } : null}
        visible={effectOpen}
        onChange={trait => set({ trait, description: trait.description })}
        onDone={() => setEffectOpen(false)}
        onDelete={() => {
          set({ trait: newDraftTrait('Effect') });
          setEffectOpen(false);
        }}
        excludeKinds={['resource_ability', 'spell_grant']}
        onItem={isInfusion}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  header: {
    backgroundColor: Colors.surfaceHigh,
    paddingTop: Spacing.xl + 8,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: { marginBottom: 4 },
  backTxt: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  scroll: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  field: { gap: Spacing.xs },
  fieldLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, letterSpacing: 1, fontWeight: FontWeight.bold },
  helperNote: { fontSize: FontSize.sm, color: Colors.textSecondary },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
  },
  smallInput: { width: 100 },
  textArea: { minHeight: 100 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.surface,
  },
  chipActive: { borderColor: Colors.gold, backgroundColor: Colors.picked },
  chipTxt: { fontSize: FontSize.sm, color: Colors.textSecondary },
  chipTxtActive: { color: Colors.pickedInk, fontWeight: FontWeight.bold },
  effectCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.surface,
    padding: Spacing.md,
  },
  effectCardName: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  footer: {
    flexDirection: 'row',
    padding: Spacing.sm,
    backgroundColor: Colors.surfaceHigh,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  saveBtn: { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  btnDisabled: { opacity: 0.4 },
  saveBtnTxt: { textAlign: 'center', color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
