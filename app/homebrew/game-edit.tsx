// app/homebrew/game-edit.tsx
// Build a game of the person's own and its DM side (decision 6 of 2026-11-25; the desktop's plan Task 6b): a record of type "ruleset"
// (the desktop's RulesetDeclaration: name, game, description) with a `dmSide`: what players see of a combatant, a stand-in's fields,
// what session prep holds, and the initiative die and field. Starts from the d20 template; a "What players see" preview shows an example
// combatant as the DM and as a player sees it, live as fields are switched. Saved only when the desktop's checks pass
// (engine/dmSide.ts rulesetProblem); every member the form does not touch is kept as it was. Params: `id` to edit, none to make one.
import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { Alert } from '../../src/utils/alert';
import { GenericDefinition, SCHEMA_RECORD_TYPE, displayName } from '../../src/engine/genericDefinitions';
import { newCategoryId } from '../../src/engine/genericDesign';
import {
  PREP_PARTS,
  RULESET_RECORD_TYPE,
  d20Template,
  dmSideOf,
  maxFieldOf,
  playersView,
  rulesetProblem,
  standInExample,
  type DmSide,
  type FieldVisibility,
  type StandInField,
  type VisibilityLevel,
} from '../../src/engine/dmSide';
import { RULESETS } from '../../src/content/rulesets';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { NAME_INPUT } from '../../src/components/nameInput';

type Obj = Record<string, unknown>;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const PART_LABELS: Record<(typeof PREP_PARTS)[number], string> = {
  preparedFights: 'Prepared fights, with stand-ins',
  quests: 'Quests',
  sessionLog: 'The session log',
  notes: "The DM's notes",
  liveFight: 'The live fight',
};
const LEVEL_LABELS: Record<VisibilityLevel, string> = { shown: 'Shown', hidden: 'Hidden', band: 'As a band' };

/** A stand-in field's id from the name typed for it: lower camel case, unique among the others. */
function fieldIdFrom(name: string, taken: readonly string[]): string {
  const words = name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const base = words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join('') || 'field';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}${n}`;
  return id;
}

export default function GameEditScreen() {
  const goBack = useSafeGoBack('/homebrew/own-categories');
  const params = useLocalSearchParams<{ id?: string }>();
  const generic = useHomebrewStore(s => s.generic);
  const saveItems = useHomebrewStore(s => s.saveItems);
  const existing = typeof params.id === 'string' ? generic.find(d => d.type === RULESET_RECORD_TYPE && d.id === params.id) : undefined;

  const [record, setRecord] = useState<Obj>(() => existing?.record ?? {});
  const [side, setSide] = useState<DmSide>(() => (existing && dmSideOf(existing.record)) || d20Template());
  const [newField, setNewField] = useState('');
  // the check shows once a save is tried, then follows each change
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const leave = useLeaveGuard(useEdited(() => [record, side, newField], params.id));

  const taken = new Set([...Object.keys(RULESETS), ...generic.filter(d => d.type === RULESET_RECORD_TYPE).map(d => d.id)]);
  const id = existing ? existing.id : newCategoryId(text(record.label) || 'my_game', taken);
  const shown = side.hidden.combatant ?? [];
  const levelOf = (field: string): FieldVisibility | undefined => shown.find(v => v.field === field);
  const setCombatant = (list: FieldVisibility[]) => setSide(s => ({ ...s, hidden: { ...s.hidden, combatant: list } }));
  const setLevel = (field: string, level: VisibilityLevel) => {
    const rest = shown.filter(v => v.field !== field);
    if (level === 'shown') return setCombatant(rest);
    const at = shown.findIndex(v => v.field === field);
    const entry: FieldVisibility = level === 'band' ? { field, level, band: levelOf(field)?.band ?? 0.5 } : { field, level };
    setCombatant(at < 0 ? [...rest, entry] : shown.map(v => (v.field === field ? entry : v)));
  };
  const setStandIn = (standIn: StandInField[]) => setSide(s => ({ ...s, standIn }));
  const editField = (i: number, f: StandInField) => setStandIn(side.standIn.map((g, j) => (j === i ? f : g)));
  const removeField = (f: StandInField) => {
    setStandIn(side.standIn.filter(g => g.id !== f.id));
    setCombatant(shown.filter(v => v.field !== f.id));
  };
  const addField = () => {
    const name = newField.trim();
    if (!name) return;
    const fid = fieldIdFrom(
      name,
      side.standIn.map(f => f.id),
    );
    setStandIn([...side.standIn, { id: fid, label: name, kind: 'number', constraints: { default: 0 } }]);
    setNewField('');
  };
  const togglePart = (part: string) =>
    setSide(s => ({ ...s, prepParts: s.prepParts.includes(part) ? s.prepParts.filter(p => p !== part) : [...s.prepParts, part] }));
  const ownCategories = generic.filter(d => d.type === SCHEMA_RECORD_TYPE && d.record.part !== true);
  const numberFields = side.standIn.filter(f => f.kind === 'number');

  const body: Obj = { ...record, id, label: text(record.label).trim(), gameId: text(record.gameId) || id, dmSide: side };
  const live = rulesetProblem(body);
  const example = standInExample(side);
  const seen = playersView(example, 'combatant', side);

  async function save() {
    if (saving) return;
    setTried(true);
    if (live) return;
    setSaving(true);
    try {
      const definition: GenericDefinition = { type: RULESET_RECORD_TYPE, id, name: text(body.label), record: body };
      await saveItems([], [definition]);
      leave();
      goBack();
    } catch (e: unknown) {
      Alert.alert('Not saved', (e as Error)?.message ?? 'Something went wrong. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  }

  const labelOf = (field: string) => side.standIn.find(f => f.id === field)?.label || field;
  // the example's maximum for a banded field ("maxHp") is named after it
  const bandedBy = new Map(shown.filter(v => v.level === 'band').map(v => [maxFieldOf(v.field), v.field]));
  const previewLabel = (k: string) => {
    const of = bandedBy.get(k);
    return of ? `Max ${labelOf(of).toLowerCase()}` : labelOf(k);
  };
  return (
    <View style={styles.screen} testID="game-edit-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.headerRow}>
        <Pressable onPress={goBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {existing ? `Edit ${text(record.label) || id}` : 'New Game'}
        </Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.dim}>
          A game of your own and its DM side: what players see in a fight, what a stand-in is, and what session prep holds. It starts as a
          d20 game; change what you need.
        </Text>
        <Text style={styles.label}>Name</Text>
        <TextInput
          {...NAME_INPUT}
          style={styles.input}
          value={text(record.label)}
          accessibilityLabel="Game name"
          onChangeText={t => setRecord(r => ({ ...r, label: t }))}
        />
        <Text style={styles.dim}>Saved as {id}</Text>
        <Text style={styles.label}>Description (optional)</Text>
        <TextInput
          style={styles.input}
          multiline
          value={text(record.description)}
          accessibilityLabel="Game description"
          onChangeText={t => setRecord(r => ({ ...r, description: t }))}
        />

        <Text style={styles.section}>What players see of a combatant</Text>
        {side.standIn.map(f => {
          const v = levelOf(f.id);
          const level = v?.level ?? 'shown';
          const levels: VisibilityLevel[] = f.kind === 'number' ? ['shown', 'hidden', 'band'] : ['shown', 'hidden'];
          return (
            <View key={f.id} style={styles.card}>
              <Text style={styles.cardTitle}>{f.label || f.id}</Text>
              <View style={styles.chips}>
                {levels.map(l => (
                  <Chip
                    key={l}
                    label={LEVEL_LABELS[l]}
                    a11y={`${f.label || f.id}: ${LEVEL_LABELS[l]}`}
                    on={level === l}
                    onPress={() => setLevel(f.id, l)}
                  />
                ))}
              </View>
              {level === 'band' && (
                <View style={styles.row}>
                  <Text style={styles.dim}>Bloodied at or below</Text>
                  <NumberText
                    value={Math.round((v?.band ?? 0.5) * 100)}
                    a11y={`${f.label || f.id} band percent`}
                    onChange={n =>
                      setCombatant(shown.map(e => (e.field === f.id ? { ...e, band: typeof n === 'number' ? n / 100 : NaN } : e)))
                    }
                  />
                  <Text style={styles.dim}>% of its maximum; down at 0</Text>
                </View>
              )}
            </View>
          );
        })}
        {shown
          .filter(v => !side.standIn.some(f => f.id === v.field))
          .map(v => (
            <Text key={v.field} style={styles.dim}>
              {v.field}: {LEVEL_LABELS[v.level] ?? v.level} (not a stand-in field; kept as it came)
            </Text>
          ))}

        <Text style={styles.section}>A stand-in</Text>
        <Text style={styles.dim}>The fields a prepared fight's stand-in has, each with its starting value.</Text>
        {side.standIn.map((f, i) => (
          <View key={f.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.dim}>{f.id}</Text>
              <Pressable style={styles.smallBtn} accessibilityLabel={`Remove ${f.label || f.id}`} onPress={() => removeField(f)}>
                <Text style={styles.smallBtnTxt}>✕</Text>
              </Pressable>
            </View>
            <TextInput
              {...NAME_INPUT}
              style={styles.input}
              value={f.label ?? ''}
              accessibilityLabel={`Field ${i + 1} name`}
              onChangeText={t => editField(i, { ...f, label: t })}
            />
            <View style={styles.chips}>
              {(['number', 'text'] as const).map(k => (
                <Chip
                  key={k}
                  label={k === 'number' ? 'Number' : 'Text'}
                  a11y={`Field ${i + 1}: ${k === 'number' ? 'Number' : 'Text'}`}
                  on={f.kind === k}
                  onPress={() => {
                    editField(i, { ...f, kind: k, constraints: { default: k === 'number' ? 0 : '' } });
                    if (k === 'text' && levelOf(f.id)?.level === 'band') setLevel(f.id, 'hidden');
                  }}
                />
              ))}
            </View>
            <View style={styles.row}>
              <Text style={styles.dim}>Starts at</Text>
              {f.kind === 'number' ? (
                <NumberText
                  value={f.constraints?.default}
                  a11y={`Field ${i + 1} starting value`}
                  onChange={n => editField(i, { ...f, constraints: { default: n } })}
                />
              ) : (
                <TextInput
                  style={[styles.input, styles.grow]}
                  value={text(f.constraints?.default)}
                  accessibilityLabel={`Field ${i + 1} starting value`}
                  onChangeText={t => editField(i, { ...f, constraints: { default: t } })}
                />
              )}
            </View>
          </View>
        ))}
        <View style={styles.row}>
          <TextInput
            {...NAME_INPUT}
            style={[styles.input, styles.grow]}
            value={newField}
            placeholder="New field, e.g. Morale"
            placeholderTextColor={Colors.textDim}
            accessibilityLabel="New stand-in field name"
            onChangeText={setNewField}
          />
          <Pressable style={styles.smallBtn} testID="game-add-field" onPress={addField}>
            <Text style={styles.smallBtnTxt}>+ Add</Text>
          </Pressable>
        </View>

        <Text style={styles.section}>Initiative</Text>
        <Text style={styles.label}>Die</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          value={side.initiativeDie}
          accessibilityLabel="Initiative die"
          onChangeText={t => setSide(s => ({ ...s, initiativeDie: t.trim() }))}
        />
        <Text style={styles.label}>Plus the stand-in's</Text>
        <View style={styles.chips}>
          {numberFields.map(f => (
            <Chip
              key={f.id}
              label={f.label || f.id}
              a11y={`Initiative adds ${f.label || f.id}`}
              on={side.initiativeField === f.id}
              onPress={() => setSide(s => ({ ...s, initiativeField: f.id }))}
            />
          ))}
        </View>

        <Text style={styles.section}>Session prep holds</Text>
        <View style={styles.chips}>
          {PREP_PARTS.map(p => (
            <Chip
              key={p}
              label={PART_LABELS[p]}
              a11y={`Prep: ${PART_LABELS[p]}`}
              on={side.prepParts.includes(p)}
              onPress={() => togglePart(p)}
            />
          ))}
          {ownCategories.map(c => {
            const part = `category:${c.id}`;
            const name = displayName(c, generic);
            return (
              <Chip key={part} label={name} a11y={`Prep: ${name}`} on={side.prepParts.includes(part)} onPress={() => togglePart(part)} />
            );
          })}
        </View>

        <Text style={styles.section}>What players see</Text>
        <View style={[styles.row, styles.top]}>
          <View style={[styles.card, styles.grow]} testID="game-preview-dm">
            <Text style={styles.cardTitle}>The DM sees</Text>
            {Object.entries(example).map(([k, v]) => (
              <Text key={k} style={styles.value}>
                {previewLabel(k)}: {String(v)}
              </Text>
            ))}
          </View>
          <View style={[styles.card, styles.grow]} testID="game-preview-players">
            <Text style={styles.cardTitle}>Players see</Text>
            {Object.keys(seen).length === 0 && <Text style={styles.dim}>Nothing</Text>}
            {Object.entries(seen).map(([k, v]) => (
              <Text key={k} style={styles.value}>
                {labelOf(k)}: {String(v)}
              </Text>
            ))}
          </View>
        </View>

        {tried && live && <Text style={styles.issue}>{live}</Text>}
        <Pressable style={[styles.saveBtn, saving && { opacity: 0.6 }]} testID="game-save" onPress={() => void save()}>
          <Text style={styles.saveTxt}>{saving ? 'Saving…' : 'Save game'}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Chip({ label, a11y, on, onPress }: { label: string; a11y: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.chip, on && styles.chipOn]} accessibilityLabel={a11y} accessibilityState={{ selected: on }} onPress={onPress}>
      <Text style={[styles.chipTxt, on && styles.chipTxtOn]}>{label}</Text>
    </Pressable>
  );
}

/** A number typed as text: a number while it reads as one, else the text as typed (the check then names it). */
function NumberText({ value, a11y, onChange }: { value: unknown; a11y: string; onChange: (n: number | string) => void }) {
  const [typed, setTyped] = useState(value === undefined ? '' : String(value));
  return (
    <TextInput
      style={[styles.input, styles.number]}
      keyboardType="numbers-and-punctuation"
      value={typed}
      accessibilityLabel={a11y}
      onChangeText={t => {
        setTyped(t);
        const n = Number(t);
        onChange(t.trim() !== '' && Number.isFinite(n) ? n : t);
      }}
    />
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
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xs },
  section: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1, marginTop: Spacing.md },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, marginTop: Spacing.xs },
  value: { fontSize: FontSize.sm, color: Colors.textPrimary },
  dim: { fontSize: FontSize.xs, color: Colors.textDim },
  issue: { fontSize: FontSize.sm, color: Colors.red, marginTop: Spacing.sm },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },
  number: { minWidth: 64 },
  grow: { flex: 1 },
  top: { alignItems: 'flex-start' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.surface,
    padding: Spacing.md,
    gap: 4,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 4 },
  chip: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.surfaceHigh,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  chipOn: { backgroundColor: Colors.picked, borderColor: Colors.gold },
  chipTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  chipTxtOn: { color: Colors.pickedInk },
  smallBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.surfaceHigh,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  smallBtnTxt: { fontSize: FontSize.xs, color: Colors.textPrimary, fontWeight: FontWeight.bold },
  saveBtn: {
    backgroundColor: Colors.gold,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  saveTxt: { textAlign: 'center', color: Colors.bg, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
