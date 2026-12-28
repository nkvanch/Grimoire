// app/homebrew/own-record-edit.tsx
// Edit (or make) a record of one of the person's own categories (decision 4 of 2026-11-25, the "edit" pass). The form is built from
// the category's fields; only the members a person edits change, and every member the category does not list is kept as it came.
// A player choice is a fixed value or one of the record's own choices; raw data, and a shape whose category is not on this device,
// are edited as data (JSON).
// Params: `key` ("generic:<category>:<id>") to edit one, or `category` (a category id) to make a new one.
import { useMemo, useState, type ReactNode } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { Alert } from '../../src/utils/alert';
import {
  GenericDefinition,
  SCHEMA_RECORD_TYPE,
  categoryFields,
  categoryLabel,
  categoryOf,
  displayName,
  genericKey,
  type CategoryField,
} from '../../src/engine/genericDefinitions';
import {
  FormIssue,
  Path,
  blankRecord,
  blankValue,
  canEdit,
  checkGenericRecord,
  getAt,
  innerField,
  newRecordId,
  removeAt,
  setAt,
} from '../../src/engine/genericForm';
import { checkMechanics } from '../../src/engine/genericMechanics';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';

/** "skills[0].points": the same paths the checks report. */
const pathText = (path: Path): string => path.reduce<string>((s, p) => (typeof p === 'number' ? `${s}[${p}]` : s ? `${s}.${p}` : p), '');

type Edit = {
  known: readonly GenericDefinition[];
  /** The record being edited: its own `choices` are what a player-choice field can point at. */
  root: Record<string, unknown>;
  issues: readonly FormIssue[];
  set: (path: Path, value: unknown) => void;
  remove: (path: Path) => void;
  /** Why typed text was not taken (not a number, not valid JSON), by path; null clears it. The save is refused while any remain. */
  pending: (path: Path, message: string | null) => void;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export default function OwnRecordEditScreen() {
  const goBack = useSafeGoBack('/homebrew/own-categories');
  const params = useLocalSearchParams<{ key?: string; category?: string }>();
  const generic = useHomebrewStore(s => s.generic);
  const saveItems = useHomebrewStore(s => s.saveItems);

  const existing = typeof params.key === 'string' ? generic.find(d => genericKey(d) === params.key) : undefined;
  const type = existing?.type ?? (typeof params.category === 'string' ? params.category : '');
  const category = categoryOf({ type }, generic);
  const taken = useMemo(() => new Set(generic.filter(d => d.type === type && d !== existing).map(d => d.id)), [generic, type, existing]);

  const [record, setRecord] = useState<Record<string, unknown>>(() =>
    existing ? existing.record : category ? blankRecord(category, '', generic) : {},
  );
  const [typedId, setTypedId] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<Record<string, string>>({});
  const [issues, setIssues] = useState<FormIssue[]>([]);
  const [saving, setSaving] = useState(false);
  const leave = useLeaveGuard(useEdited(() => [record, typedId, pendingText], params.key));

  const name = typeof record.name === 'string' ? record.name : '';
  // a new record's id follows its name until the person types one
  const id = existing ? existing.id : (typedId ?? newRecordId(name || 'record', taken));

  const edit: Edit = {
    known: generic,
    root: record,
    issues,
    set: (path, value) => setRecord(r => setAt(r, path, value)),
    remove: path => setRecord(r => removeAt(r, path)),
    pending: (path, message) =>
      setPendingText(p => {
        const next = { ...p };
        if (message === null) delete next[pathText(path)];
        else next[pathText(path)] = message;
        return next;
      }),
  };

  if (!category || type === SCHEMA_RECORD_TYPE) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false }} />
        <Header title="Edit Record" onBack={goBack} />
        <Text style={styles.note}>
          {type === SCHEMA_RECORD_TYPE
            ? 'A category is designed on its own screen: open it from Your Own Categories.'
            : 'This category’s definition is not on this device, so its records can only be shown here, and edited on the desktop app.'}
        </Text>
      </View>
    );
  }

  async function save() {
    if (saving || !category) return;
    const finalId = id.trim();
    const problems: FormIssue[] = [
      ...(!finalId ? [{ path: 'id', message: 'a record needs an id' }] : []),
      ...(taken.has(finalId) ? [{ path: 'id', message: `"${finalId}" is already used by another record of this category` }] : []),
      ...Object.entries(pendingText).map(([path, message]) => ({ path, message })),
    ];
    const finalRecord = { ...record, id: finalId };
    problems.push(...checkGenericRecord(finalRecord, category, generic), ...checkMechanics(finalRecord, category, generic));
    setIssues(problems);
    if (problems.length > 0) return;
    const rulesetId =
      existing?.rulesetId ?? category.rulesetId ?? (typeof category.record.rulesetId === 'string' ? category.record.rulesetId : undefined);
    const entry: GenericDefinition = {
      type,
      id: finalId,
      name: name.trim() || finalId,
      ...(rulesetId ? { rulesetId } : {}),
      record: finalRecord,
    };
    setSaving(true);
    try {
      await saveItems([], [entry]);
      leave();
      goBack();
    } catch (e: unknown) {
      Alert.alert('Not saved', (e as Error)?.message ?? 'Something went wrong. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  }

  const label = categoryLabel(type, generic);
  return (
    <View style={styles.screen} testID="own-record-edit-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <Header title={existing ? `Edit ${label}` : `New ${label}`} onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.label}>Id</Text>
        {existing ? (
          <Text style={styles.value}>{id}</Text>
        ) : (
          <TextInput style={styles.input} value={id} onChangeText={setTypedId} accessibilityLabel="Record id" autoCapitalize="none" />
        )}
        <IssueLines issues={issues} at="id" />
        {categoryFields(category)
          .filter(f => f.id !== 'id')
          .map(f => (
            <FieldEditor key={f.id} field={f} path={[f.id]} value={record[f.id]} edit={edit} depth={0} />
          ))}
        {issues.length > 0 && (
          <View style={styles.warnBox} testID="own-record-issues">
            <Text style={styles.warnTitle}>Not saved yet</Text>
            {issues.map((i, n) => (
              <Text key={n} style={styles.warnTxt}>
                {i.path}: {i.message}
              </Text>
            ))}
          </View>
        )}
        <Pressable
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          disabled={saving}
          onPress={() => {
            void save();
          }}
          testID="own-record-save"
        >
          <Text style={styles.saveTxt}>Save</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.headerRow}>
      <Pressable onPress={onBack}>
        <Text style={styles.back}>← Back</Text>
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={{ width: 60 }} />
    </View>
  );
}

function IssueLines({ issues, at }: { issues: readonly FormIssue[]; at: string }) {
  const here = issues.filter(i => i.path === at);
  return (
    <>
      {here.map((i, n) => (
        <Text key={n} style={styles.issue}>
          {i.message}
        </Text>
      ))}
    </>
  );
}

function Chips({
  options,
  selected,
  onPick,
}: {
  options: { key: string; label: string }[];
  selected: (key: string) => boolean;
  onPick: (key: string) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(o => (
        <Pressable
          key={o.key}
          style={[styles.chip, selected(o.key) && styles.chipOn]}
          onPress={() => onPick(o.key)}
          accessibilityLabel={o.label}
        >
          <Text style={[styles.chipTxt, selected(o.key) && styles.chipTxtOn]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const NOT_SET = '\u0000not-set';

function NumberInput({ path, value, field, edit }: { path: Path; value: unknown; field: CategoryField; edit: Edit }) {
  const show = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  const [text, setText] = useState(show(value));
  // the value changed under the field (an entry above it removed): show it, unless the text already means it ("1." is 1)
  const t = text.trim();
  const meant = t === '' ? undefined : Number.isFinite(Number(t)) ? Number(t) : field.kind === 'formula' ? text : value;
  if (meant !== value) setText(show(value));
  return (
    <TextInput
      style={styles.input}
      value={text}
      keyboardType={field.kind === 'formula' ? 'default' : 'numeric'}
      accessibilityLabel={field.label}
      onChangeText={t => {
        setText(t);
        const trimmed = t.trim();
        if (trimmed === '') {
          edit.pending(path, null);
          edit.set(path, undefined);
          return;
        }
        if (Number.isFinite(Number(trimmed))) {
          edit.pending(path, null);
          edit.set(path, Number(trimmed));
          return;
        }
        // a formula may be an expression; a number field keeps its last number and says the text is not one
        if (field.kind === 'formula') {
          edit.pending(path, null);
          edit.set(path, t);
          return;
        }
        edit.pending(path, `'${t}' is not a number`);
      }}
    />
  );
}

/** Any value written as JSON: raw data, or a shape whose category is not on this device. Text that is not JSON is not taken. */
function RawEditor({ path, value, field, edit, why }: { path: Path; value: unknown; field: CategoryField; edit: Edit; why: string }) {
  const show = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2));
  const [text, setText] = useState(show(value));
  // the value changed under the field (an entry above it removed): show it, unless the text already means it
  let meant: string | undefined;
  try {
    meant = text.trim() === '' ? undefined : JSON.stringify(JSON.parse(text));
  } catch {
    meant = value === undefined ? undefined : JSON.stringify(value); // text being typed that is not JSON yet
  }
  if (meant !== (value === undefined ? undefined : JSON.stringify(value))) setText(show(value));
  return (
    <>
      <TextInput
        style={[styles.input, styles.code]}
        value={text}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={field.label}
        onChangeText={t => {
          setText(t);
          if (t.trim() === '') {
            edit.pending(path, null);
            edit.set(path, undefined);
            return;
          }
          try {
            const parsed: unknown = JSON.parse(t);
            edit.pending(path, null);
            edit.set(path, parsed);
          } catch {
            edit.pending(path, 'that is not valid JSON');
          }
        }}
      />
      <Text style={styles.dim}>Written as data (JSON): {why}.</Text>
    </>
  );
}

/** A player-choice field (fixed_or_choice): {"fixed": a value of its kind} or {"choiceId": one of the record's own choices}. */
function ChoiceFieldEditor({
  field,
  path,
  value,
  edit,
  depth,
}: {
  field: CategoryField;
  path: Path;
  value: unknown;
  edit: Edit;
  depth: number;
}) {
  const inner = innerField(field);
  const v = isObject(value) ? value : undefined;
  const mode = value === undefined ? NOT_SET : v && 'choiceId' in v ? 'choice' : 'fixed';
  const choices = (Array.isArray(edit.root.choices) ? edit.root.choices : []).filter(isObject).filter(c => typeof c.id === 'string');
  const modes = [
    { key: 'fixed', label: 'A fixed value' },
    { key: 'choice', label: 'The player\u2019s choice' },
  ];
  if (field.optional) modes.push({ key: NOT_SET, label: 'Not set' });
  return (
    <View style={{ gap: Spacing.xs }}>
      <Chips
        options={modes}
        selected={k => k === mode}
        onPick={k =>
          edit.set(
            path,
            k === NOT_SET
              ? undefined
              : k === 'fixed'
                ? { fixed: blankValue(inner, edit.known) }
                : { choiceId: String(choices[0]?.id ?? '') },
          )
        }
      />
      {mode === 'fixed' && (
        <View style={styles.nested}>
          <FieldEditor field={{ ...inner, label: 'Value' }} path={[...path, 'fixed']} value={v?.fixed} edit={edit} depth={depth + 1} />
        </View>
      )}
      {mode === 'choice' &&
        (choices.length > 0 ? (
          <Chips
            options={choices.map(c => ({
              key: String(c.id),
              label: typeof c.prompt === 'string' && c.prompt ? `${String(c.id)}: ${c.prompt}` : String(c.id),
            }))}
            selected={k => k === v?.choiceId}
            onPick={k => edit.set(path, { choiceId: k })}
          />
        ) : (
          <>
            <TextInput
              style={styles.input}
              value={typeof v?.choiceId === 'string' ? v.choiceId : ''}
              autoCapitalize="none"
              accessibilityLabel={`${field.label} choice`}
              placeholder="the id of one of this record's choices"
              placeholderTextColor={Colors.textDim}
              onChangeText={t => edit.set(path, { choiceId: t })}
            />
            <Text style={styles.dim}>This record has no choices yet: add one under its choices.</Text>
          </>
        ))}
    </View>
  );
}

function FieldEditor({ field, path, value, edit, depth }: { field: CategoryField; path: Path; value: unknown; edit: Edit; depth: number }) {
  const at = pathText(path);
  const optional = field.optional ? ' (optional)' : '';
  const shapeOf = (schemaId: unknown) => (typeof schemaId === 'string' ? categoryOf({ type: schemaId }, edit.known) : undefined);
  let body: ReactNode;

  if (field.kind === 'fixed_or_choice' && (value === undefined || isObject(value))) {
    body = <ChoiceFieldEditor field={field} path={path} value={value} edit={edit} depth={depth} />;
  } else if (!canEdit(field, edit.known)) {
    const schema = field.kind === 'object' ? field.constraints.schema : field.kind === 'list' ? field.constraints.itemSchema : undefined;
    const why =
      typeof schema === 'string'
        ? `its shape (${schema}) is not on this device`
        : field.kind === 'opaque'
          ? 'raw data, kept as written'
          : 'kept as written';
    body = <RawEditor path={path} value={value} field={field} edit={edit} why={why} />;
  } else if (field.kind === 'text' || field.kind === 'expression') {
    body = (
      <TextInput
        style={styles.input}
        value={typeof value === 'string' ? value : ''}
        multiline={field.kind === 'text'}
        accessibilityLabel={field.label}
        onChangeText={t => edit.set(path, t === '' && field.optional ? undefined : t)}
      />
    );
  } else if (field.kind === 'number' || field.kind === 'formula') {
    body = <NumberInput path={path} value={value} field={field} edit={edit} />;
  } else if (field.kind === 'boolean' || field.kind === 'enum') {
    const options =
      field.kind === 'boolean'
        ? [
            { key: 'true', label: 'Yes' },
            { key: 'false', label: 'No' },
          ]
        : (Array.isArray(field.constraints.options) ? field.constraints.options : [])
            .filter((o): o is string => typeof o === 'string')
            .map(o => ({ key: o, label: o }));
    if (field.optional) options.push({ key: NOT_SET, label: 'Not set' });
    const current = value === undefined ? NOT_SET : String(value);
    body = (
      <Chips
        options={options}
        selected={k => k === current}
        onPick={k => edit.set(path, k === NOT_SET ? undefined : field.kind === 'boolean' ? k === 'true' : k)}
      />
    );
  } else if (field.kind === 'reference' || field.kind === 'reference_list') {
    const targets = edit.known.filter(d => d.type === field.constraints.schema);
    const many = field.kind === 'reference_list';
    const ids = many ? (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []) : [];
    if (targets.length === 0) {
      body = (
        <TextInput
          style={styles.input}
          value={many ? ids.join(', ') : typeof value === 'string' ? value : ''}
          autoCapitalize="none"
          accessibilityLabel={field.label}
          placeholder={many ? 'ids, separated by commas' : 'id'}
          placeholderTextColor={Colors.textDim}
          onChangeText={t =>
            edit.set(
              path,
              many
                ? t
                    .split(',')
                    .map(s => s.trim())
                    .filter(Boolean)
                : t === '' && field.optional
                  ? undefined
                  : t,
            )
          }
        />
      );
    } else {
      const options = targets.map(d => ({ key: d.id, label: displayName(d, edit.known) }));
      if (!many && field.optional) options.push({ key: NOT_SET, label: 'Not set' });
      body = many ? (
        <Chips
          options={options}
          selected={k => ids.includes(k)}
          onPick={k => edit.set(path, ids.includes(k) ? ids.filter(x => x !== k) : [...ids, k])}
        />
      ) : (
        <Chips options={options} selected={k => k === (value ?? NOT_SET)} onPick={k => edit.set(path, k === NOT_SET ? undefined : k)} />
      );
    }
  } else if (field.kind === 'object') {
    const shape = shapeOf(field.constraints.schema)!;
    body =
      value === undefined ? (
        <Pressable style={styles.smallBtn} onPress={() => edit.set(path, blankValue(field, edit.known))}>
          <Text style={styles.smallBtnTxt}>+ Add {field.label}</Text>
        </Pressable>
      ) : (
        <View style={styles.nested}>
          {categoryFields(shape).map(f => (
            <FieldEditor key={f.id} field={f} path={[...path, f.id]} value={getAt(value, [f.id])} edit={edit} depth={depth + 1} />
          ))}
          {field.optional && (
            <Pressable style={styles.smallBtn} onPress={() => edit.set(path, undefined)}>
              <Text style={styles.smallBtnTxt}>Remove {field.label}</Text>
            </Pressable>
          )}
        </View>
      );
  } else {
    // a list: of entries shaped by a category, or of plain values of one kind
    const entries = Array.isArray(value) ? value : [];
    const shape = shapeOf(field.constraints.itemSchema);
    const item: CategoryField = shape
      ? { id: field.id, label: 'Entry', kind: 'object', optional: false, constraints: { schema: shape.id } }
      : {
          id: field.id,
          label: 'Entry',
          kind: String(field.constraints.itemKind),
          optional: false,
          constraints: (field.constraints.itemConstraints as Record<string, unknown>) ?? {},
        };
    body = (
      <View style={{ gap: Spacing.xs }}>
        {entries.map((e, i) => (
          <View key={i} style={styles.nested}>
            <FieldEditor field={{ ...item, label: `Entry ${i + 1}` }} path={[...path, i]} value={e} edit={edit} depth={depth + 1} />
            <Pressable style={styles.smallBtn} onPress={() => edit.remove([...path, i])}>
              <Text style={styles.smallBtnTxt}>Remove entry {i + 1}</Text>
            </Pressable>
          </View>
        ))}
        <Pressable style={styles.smallBtn} onPress={() => edit.set(path, [...entries, blankValue(item, edit.known)])}>
          <Text style={styles.smallBtnTxt}>+ Add entry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.field} testID={`own-field-${at}`}>
      <Text style={styles.label}>
        {field.label}
        {optional}
      </Text>
      {body}
      <IssueLines issues={edit.issues} at={at} />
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
  note: { fontSize: FontSize.sm, color: Colors.textSecondary, padding: Spacing.lg },
  field: { gap: 4 },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, marginTop: Spacing.xs },
  value: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20 },
  dim: { fontSize: FontSize.xs, color: Colors.textDim },
  issue: { fontSize: FontSize.xs, color: Colors.red },
  code: { fontFamily: 'monospace', fontSize: FontSize.xs },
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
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
