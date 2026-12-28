// app/homebrew/own-category-edit.tsx
// Design a category of the person's own (what the desktop's category editor does): its id, label, ruleset, whether it is only a
// shape inside other categories, and its fields, each with a kind and that kind's settings. Saved only when the desktop's checks
// pass (engine/genericDesign.ts categorySaveProblems); every member the form does not touch is kept as it was.
// Params: `id` to edit a category, none to make one.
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
import { BUILT_IN_SHAPES, GenericDefinition, SCHEMA_RECORD_TYPE, displayName } from '../../src/engine/genericDefinitions';
import { FIELD_KINDS } from '../../src/engine/genericCategories';
import { PLAIN_KINDS, categorySaveProblems, newCategoryId, withKind } from '../../src/engine/genericDesign';
import { setAt, type Path } from '../../src/engine/genericForm';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { NAME_INPUT } from '../../src/components/nameInput';

const KIND_LABELS: Record<string, string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'Yes / No',
  enum: 'One of some options',
  reference: 'A link to a record',
  reference_list: 'Links to records',
  list: 'A list',
  object: 'A group of fields',
  opaque: 'Raw data',
  expression: 'A formula',
  formula: 'A number or a formula',
  fixed_or_choice: 'Fixed, or the player’s choice',
};

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v : '');
/** A copy of an object without one member, or with it set (an empty value removes it). */
const withMember = (o: Obj, key: string, value: unknown): Obj => {
  const { [key]: _old, ...rest } = o;
  return value === undefined || value === '' ? rest : { ...rest, [key]: value };
};

export default function OwnCategoryEditScreen() {
  const goBack = useSafeGoBack('/homebrew/own-categories');
  const params = useLocalSearchParams<{ id?: string }>();
  const generic = useHomebrewStore(s => s.generic);
  const saveItems = useHomebrewStore(s => s.saveItems);
  const existing = typeof params.id === 'string' ? generic.find(d => d.type === SCHEMA_RECORD_TYPE && d.id === params.id) : undefined;

  const [record, setRecord] = useState<Obj>(() => (existing ? existing.record : { version: 1, fields: [] }));
  const [typedId, setTypedId] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const leave = useLeaveGuard(useEdited(() => [record, typedId], params.id));

  const taken = new Set(generic.filter(d => d.type === SCHEMA_RECORD_TYPE).map(d => d.id));
  const id = existing ? existing.id : (typedId ?? newCategoryId(text(record.label) || 'category', taken));
  const fields = Array.isArray(record.fields) ? record.fields : [];
  const set = (path: Path, value: unknown) => setRecord(r => setAt(r, path, value));
  // what a field can point at: the other categories, and the shapes the desktop ships
  const shapes = [...generic.filter(d => d.type === SCHEMA_RECORD_TYPE && d.id !== id), ...BUILT_IN_SHAPES].map(d => ({
    key: d.id,
    label: d.record.part === true ? `${displayName(d, generic)} (shape)` : displayName(d, generic),
  }));

  async function save() {
    if (saving) return;
    const rulesetId = text(record.rulesetId).trim();
    const body = withMember({ ...record, id }, 'rulesetId', rulesetId || undefined);
    const definition: GenericDefinition = { type: SCHEMA_RECORD_TYPE, id, name: id, ...(rulesetId ? { rulesetId } : {}), record: body };
    const found = categorySaveProblems(definition, generic, !existing);
    setProblems(found);
    if (found.length > 0) return;
    setSaving(true);
    try {
      await saveItems([], [definition]);
      leave();
      goBack();
    } catch (e: unknown) {
      Alert.alert('Not saved', (e as Error)?.message ?? 'Something went wrong. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= fields.length) return;
    const next = [...fields];
    const [f] = next.splice(from, 1);
    next.splice(to, 0, f);
    set(['fields'], next);
  };

  return (
    <View style={styles.screen} testID="own-category-edit-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.headerRow}>
        <Pressable onPress={goBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {existing ? `Edit ${text(record.label) || id}` : 'New Category'}
        </Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.label}>Label</Text>
        <TextInput
          {...NAME_INPUT}
          style={styles.input}
          value={text(record.label)}
          accessibilityLabel="Category label"
          onChangeText={t => setRecord(r => withMember(r, 'label', t))}
        />
        <Text style={styles.label}>Id</Text>
        {existing ? (
          <Text style={styles.value}>{id}</Text>
        ) : (
          <TextInput style={styles.input} value={id} autoCapitalize="none" accessibilityLabel="Category id" onChangeText={setTypedId} />
        )}
        <Text style={styles.dim}>Lowercase letters, digits, _ - and . ; it cannot change once saved.</Text>
        <Text style={styles.label}>Ruleset (optional)</Text>
        <TextInput
          style={styles.input}
          value={text(record.rulesetId)}
          autoCapitalize="none"
          accessibilityLabel="Ruleset"
          placeholder="e.g. dnd5e-2014"
          placeholderTextColor={Colors.textDim}
          onChangeText={t => setRecord(r => withMember(r, 'rulesetId', t))}
        />
        <Chips
          options={[
            { key: 'own', label: 'A category of its own' },
            { key: 'part', label: 'Only a shape inside other categories' },
          ]}
          selected={k => (k === 'part') === (record.part === true)}
          onPick={k => setRecord(r => withMember(r, 'part', k === 'part' ? true : undefined))}
        />

        <Text style={styles.section}>Fields ({fields.length})</Text>
        {fields.map((f, i) => (
          <FieldCard
            key={i}
            index={i}
            field={isObject(f) ? f : {}}
            shapes={shapes}
            onChange={next => set(['fields', i], next)}
            onMove={to => move(i, to)}
            onRemove={() =>
              set(
                ['fields'],
                fields.filter((_, n) => n !== i),
              )
            }
          />
        ))}
        <Pressable
          style={styles.smallBtn}
          testID="own-category-add-field"
          onPress={() => {
            const ids = new Set(fields.filter(isObject).map(f => text(f.id)));
            let n = fields.length + 1;
            while (ids.has(`field_${n}`)) n++;
            set(['fields'], [...fields, { id: `field_${n}`, kind: 'text' }]);
          }}
        >
          <Text style={styles.smallBtnTxt}>+ Add field</Text>
        </Pressable>

        {problems.length > 0 && (
          <View style={styles.warnBox} testID="own-category-problems">
            <Text style={styles.warnTitle}>Not saved yet</Text>
            {problems.map((p, n) => (
              <Text key={n} style={styles.warnTxt}>
                {p}
              </Text>
            ))}
          </View>
        )}
        <Pressable
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          disabled={saving}
          testID="own-category-save"
          onPress={() => void save()}
        >
          <Text style={styles.saveTxt}>Save Category</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

type Shape = { key: string; label: string };

function FieldCard({
  index,
  field,
  shapes,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  field: Obj;
  shapes: Shape[];
  onChange: (f: Obj) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const kind = text(field.kind);
  const c = isObject(field.constraints) ? field.constraints : {};
  const setConstraints = (next: Obj) => onChange(withMember(field, 'constraints', Object.keys(next).length > 0 ? next : undefined));
  return (
    <View style={styles.card} testID={`own-category-field-${index}`}>
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle}>Field {index + 1}</Text>
        <View style={styles.row}>
          <SmallButton label="↑" a11y={`Move field ${index + 1} up`} onPress={() => onMove(index - 1)} />
          <SmallButton label="↓" a11y={`Move field ${index + 1} down`} onPress={() => onMove(index + 1)} />
          <SmallButton label="✕" a11y={`Remove field ${index + 1}`} onPress={onRemove} />
        </View>
      </View>
      <Text style={styles.label}>Id</Text>
      <TextInput
        style={styles.input}
        value={text(field.id)}
        autoCapitalize="none"
        accessibilityLabel={`Field ${index + 1} id`}
        onChangeText={t => onChange({ ...field, id: t })}
      />
      <Text style={styles.label}>Label (optional)</Text>
      <TextInput
        style={styles.input}
        value={text(field.label)}
        accessibilityLabel={`Field ${index + 1} label`}
        onChangeText={t => onChange(withMember(field, 'label', t))}
      />
      <Text style={styles.label}>Kind</Text>
      <Chips
        options={FIELD_KINDS.map(k => ({ key: k, label: KIND_LABELS[k] }))}
        selected={k => k === kind}
        onPick={k => onChange(withKind(field, k))}
      />
      <Chips
        options={[
          { key: 'required', label: 'Required' },
          { key: 'optional', label: 'Optional' },
        ]}
        selected={k => (k === 'optional') === (c.optional === true)}
        onPick={k => setConstraints(withMember(c, 'optional', k === 'optional' ? true : undefined))}
      />
      <KindSettings kind={kind} constraints={c} shapes={shapes} onChange={setConstraints} depth={0} />
    </View>
  );
}

/** The settings of one kind (what FieldKinds.cpp reads from a field's constraints). Used again for a list's plain entries and for a
 *  player choice's value. */
function KindSettings({
  kind,
  constraints: c,
  shapes,
  onChange,
  depth,
}: {
  kind: string;
  constraints: Obj;
  shapes: Shape[];
  onChange: (c: Obj) => void;
  depth: number;
}) {
  const put = (key: string, value: unknown) => onChange(withMember(c, key, value));
  const shapePicker = (key: string, anyLabel: string) => (
    <Chips options={[{ key: '', label: anyLabel }, ...shapes]} selected={k => k === text(c[key])} onPick={k => put(key, k || undefined)} />
  );
  switch (kind) {
    case 'text':
      return <NumberSetting label="Longest text (optional)" value={c.maxLength} onChange={v => put('maxLength', v)} />;
    case 'number':
      return (
        <>
          <Chips
            options={[
              { key: 'whole', label: 'Whole numbers' },
              { key: 'any', label: 'Any number' },
            ]}
            selected={k => (k === 'whole') === (c.integer === true)}
            onPick={k => put('integer', k === 'whole' ? true : undefined)}
          />
          <NumberSetting label="Lowest (optional)" value={c.min} onChange={v => put('min', v)} />
          <NumberSetting label="Highest (optional)" value={c.max} onChange={v => put('max', v)} />
        </>
      );
    case 'enum':
      return (
        <OptionsSetting
          value={Array.isArray(c.options) ? c.options.filter((o): o is string => typeof o === 'string') : []}
          onChange={o => onChange({ ...c, options: o })}
        />
      );
    case 'reference':
    case 'reference_list':
      return (
        <>
          <Text style={styles.label}>Records of</Text>
          {shapePicker('schema', 'Any category')}
        </>
      );
    case 'object':
      return (
        <>
          <Text style={styles.label}>Its fields come from</Text>
          {shapePicker('schema', 'Any fields (not checked)')}
        </>
      );
    case 'list': {
      const ofShape = 'itemSchema' in c;
      const itemKind = text(c.itemKind) || 'text';
      return (
        <>
          <Text style={styles.label}>Each entry is</Text>
          <Chips
            options={[
              { key: 'shape', label: 'A group of fields' },
              { key: 'plain', label: 'A plain value' },
            ]}
            selected={k => (k === 'shape') === ofShape}
            onPick={k => {
              const { itemSchema: _s, itemKind: _k, itemConstraints: _ic, uniqueBy: _u, ...rest } = c;
              onChange(k === 'shape' ? { ...rest, itemSchema: shapes[0]?.key ?? '' } : { ...rest, itemKind: 'text' });
            }}
          />
          {ofShape ? (
            <>
              {shapePicker('itemSchema', 'None yet')}
              <Text style={styles.label}>No two entries share (optional)</Text>
              <TextInput
                style={styles.input}
                value={text(c.uniqueBy)}
                autoCapitalize="none"
                accessibilityLabel="Unique member"
                placeholder="a field of the entries, e.g. id"
                placeholderTextColor={Colors.textDim}
                onChangeText={t => put('uniqueBy', t)}
              />
            </>
          ) : (
            <>
              <Chips
                options={PLAIN_KINDS.map(k => ({ key: k, label: KIND_LABELS[k] }))}
                selected={k => k === itemKind}
                onPick={k => onChange(withMember(withMember(c, 'itemConstraints', undefined), 'itemKind', k))}
              />
              {depth < 2 && (
                <View style={styles.nested}>
                  <KindSettings
                    kind={itemKind}
                    constraints={isObject(c.itemConstraints) ? c.itemConstraints : {}}
                    shapes={shapes}
                    depth={depth + 1}
                    onChange={next => put('itemConstraints', Object.keys(next).length > 0 ? next : undefined)}
                  />
                </View>
              )}
            </>
          )}
          <NumberSetting label="Fewest entries (optional)" value={c.minItems} onChange={v => put('minItems', v)} />
          <NumberSetting label="Most entries (optional)" value={c.maxItems} onChange={v => put('maxItems', v)} />
        </>
      );
    }
    case 'expression':
    case 'formula': {
      const variables = Array.isArray(c.variables) ? c.variables.filter((v): v is string => typeof v === 'string') : null;
      return (
        <>
          <Text style={styles.label}>Names it may use (optional; none listed = any)</Text>
          <TextInput
            {...NAME_INPUT}
            style={styles.input}
            value={variables ? variables.join(', ') : ''}
            autoCapitalize="none"
            accessibilityLabel="Formula names"
            placeholder="e.g. level, con_modifier"
            placeholderTextColor={Colors.textDim}
            onChangeText={t => {
              const names = t
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
              put('variables', names.length > 0 ? names : undefined);
            }}
          />
          <Chips
            options={[
              { key: 'dice', label: 'Dice allowed' },
              { key: 'none', label: 'No dice' },
            ]}
            selected={k => (k === 'none') === (c.allowDice === false)}
            onPick={k => put('allowDice', k === 'none' ? false : undefined)}
          />
          {kind === 'formula' && (
            <>
              <NumberSetting label="Lowest (optional)" value={c.min} onChange={v => put('min', v)} />
              <NumberSetting label="Highest (optional)" value={c.max} onChange={v => put('max', v)} />
            </>
          )}
        </>
      );
    }
    case 'fixed_or_choice': {
      const valueKind = text(c.valueKind) || 'number';
      return (
        <>
          <Text style={styles.label}>Its value is</Text>
          <Chips
            options={PLAIN_KINDS.map(k => ({ key: k, label: KIND_LABELS[k] }))}
            selected={k => k === valueKind}
            onPick={k => onChange(withMember(withMember(c, 'valueConstraints', undefined), 'valueKind', k))}
          />
          {depth < 2 && (
            <View style={styles.nested}>
              <KindSettings
                kind={valueKind}
                constraints={isObject(c.valueConstraints) ? c.valueConstraints : {}}
                shapes={shapes}
                depth={depth + 1}
                onChange={next => put('valueConstraints', Object.keys(next).length > 0 ? next : undefined)}
              />
            </View>
          )}
        </>
      );
    }
    default:
      return null;
  }
}

function NumberSetting({ label, value, onChange }: { label: string; value: unknown; onChange: (v: number | undefined) => void }) {
  const show = (v: unknown) => (typeof v === 'number' ? String(v) : '');
  const [typed, setTyped] = useState(show(value));
  const bad = typed.trim() !== '' && !Number.isFinite(Number(typed.trim()));
  // the value changed under the setting (a field above it moved or removed, its kind changed): show it, unless the text means it
  const meant = typed.trim() === '' ? undefined : bad ? value : Number(typed.trim());
  if (meant !== (typeof value === 'number' ? value : undefined)) setTyped(show(value));
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={typed}
        keyboardType="numeric"
        accessibilityLabel={label}
        onChangeText={t => {
          setTyped(t);
          const n = Number(t.trim());
          if (t.trim() === '') onChange(undefined);
          else if (Number.isFinite(n)) onChange(n);
        }}
      />
      {bad && <Text style={styles.issue}>Not a number: it is not used.</Text>}
    </>
  );
}

function OptionsSetting({ value, onChange }: { value: string[]; onChange: (options: string[]) => void }) {
  const [typed, setTyped] = useState(value.join('\n'));
  const lines = (t: string) =>
    t
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);
  if (lines(typed).join('\n') !== value.join('\n')) setTyped(value.join('\n')); // changed under the setting
  return (
    <>
      <Text style={styles.label}>Options, one per line</Text>
      <TextInput
        style={styles.input}
        value={typed}
        multiline
        accessibilityLabel="Options"
        onChangeText={t => {
          setTyped(t);
          onChange(lines(t));
        }}
      />
    </>
  );
}

function SmallButton({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable style={styles.smallBtn} accessibilityLabel={a11y} onPress={onPress}>
      <Text style={styles.smallBtnTxt}>{label}</Text>
    </Pressable>
  );
}

function Chips({ options, selected, onPick }: { options: Shape[]; selected: (key: string) => boolean; onPick: (key: string) => void }) {
  return (
    <View style={styles.chips}>
      {options.map(o => (
        <Pressable
          key={o.key || 'none'}
          style={[styles.chip, selected(o.key) && styles.chipOn]}
          accessibilityLabel={o.label}
          onPress={() => onPick(o.key)}
        >
          <Text style={[styles.chipTxt, selected(o.key) && styles.chipTxtOn]}>{o.label}</Text>
        </Pressable>
      ))}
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
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xs },
  section: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1, marginTop: Spacing.md },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, marginTop: Spacing.xs },
  value: { fontSize: FontSize.sm, color: Colors.textPrimary },
  dim: { fontSize: FontSize.xs, color: Colors.textDim },
  issue: { fontSize: FontSize.xs, color: Colors.red },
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
  row: { flexDirection: 'row', gap: Spacing.xs },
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
  nested: { borderLeftWidth: 2, borderLeftColor: Colors.border, paddingLeft: Spacing.sm, gap: 4 },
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
  warnBox: {
    backgroundColor: Colors.red + '15',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.red + '55',
    padding: Spacing.md,
    gap: 4,
    marginTop: Spacing.md,
  },
  warnTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.red },
  warnTxt: { fontSize: FontSize.xs, color: Colors.red, lineHeight: 16 },
  saveBtn: {
    backgroundColor: Colors.gold,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  saveTxt: { textAlign: 'center', color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
