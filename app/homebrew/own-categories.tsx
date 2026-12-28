// app/homebrew/own-categories.tsx
// Records of the person's own categories (decision 4 of 2026-11-25): the categories defined on the desktop app and the records
// made in them, brought here in a package or a backup. Grouped by category; a record opens to show its fields under the labels its
// category gives them, and every member the category does not list, kept as it came. `focus` ("generic:<category>:<id>") opens one.
import { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from '../../src/utils/alert';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import {
  GenericDefinition,
  SCHEMA_RECORD_TYPE,
  categoryFields,
  categoryOf,
  describeValue,
  displayName,
  genericKey,
  genericRowType,
  groupByCategory,
} from '../../src/engine/genericDefinitions';
import { RULESET_RECORD_TYPE, dmSideOf } from '../../src/engine/dmSide';
import { opensInBuilder } from '../../src/content/homebrewOptionCompile';
import { INFUSION_RECORD } from '../../src/content/homebrewOptions';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';

export default function OwnCategoriesScreen() {
  const goBack = useSafeGoBack('/(tabs)/compendium');
  const router = useRouter();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const generic = useHomebrewStore(s => s.generic);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupByCategory(q ? generic.filter(d => d.name.toLowerCase().includes(q)) : generic, generic);
  }, [generic, search]);
  const focused = typeof focus === 'string' ? generic.find(d => genericKey(d) === focus) : undefined;

  return (
    <View style={styles.screen} testID="own-categories-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.headerRow}>
        <Pressable onPress={goBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Your Own Categories</Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>
          Categories and games of your own, made here or on the desktop app, and the records in them. Editing a record changes only what you
          edit: every member its category does not list is kept as it came.
        </Text>
        <View style={styles.actions}>
          <Pressable style={styles.smallBtn} testID="own-new-category" onPress={() => router.push('/homebrew/own-category-edit')}>
            <Text style={styles.smallBtnTxt}>+ New category</Text>
          </Pressable>
          <Pressable style={styles.smallBtn} testID="own-new-game" onPress={() => router.push('/homebrew/game-edit')}>
            <Text style={styles.smallBtnTxt}>+ New game</Text>
          </Pressable>
        </View>
        {focused && <RecordCard record={focused} known={generic} open onToggle={() => undefined} />}
        {generic.length === 0 ? (
          <Text style={styles.empty}>Nothing yet. Make a category, or import a package made on the desktop app that has some.</Text>
        ) : (
          <TextInput
            testID="own-categories-search"
            accessibilityLabel="Search your own categories"
            style={styles.search}
            placeholder="Search by name"
            placeholderTextColor={Colors.textDim}
            value={search}
            onChangeText={setSearch}
          />
        )}
        {groups.map(g => (
          <View key={g.type} style={styles.group}>
            <View style={styles.groupRow}>
              <Text style={styles.groupTitle}>
                {g.label} ({g.entries.length})
              </Text>
              {categoryOf({ type: g.type }, generic) && (
                <Pressable
                  style={styles.smallBtn}
                  testID={`own-new-${g.type}`}
                  onPress={() => router.push({ pathname: '/homebrew/own-record-edit', params: { category: g.type } })}
                >
                  <Text style={styles.smallBtnTxt}>+ New</Text>
                </Pressable>
              )}
            </View>
            {g.entries.map(d => {
              const key = genericKey(d);
              return (
                <RecordCard
                  key={key}
                  record={d}
                  known={generic}
                  open={expanded === key}
                  onToggle={() => setExpanded(expanded === key ? null : key)}
                />
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function RecordCard({
  record,
  known,
  open,
  onToggle,
}: {
  record: GenericDefinition;
  known: readonly GenericDefinition[];
  open: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const deleteItem = useHomebrewStore(s => s.deleteItem);
  const key = genericKey(record);
  const title = displayName(record, known);
  const isCategory = record.type === SCHEMA_RECORD_TYPE;
  const isGame = record.type === RULESET_RECORD_TYPE;
  const editable = isCategory || isGame || !!categoryOf(record, known);
  const inCategory = isCategory ? known.filter(d => d.type === record.id).length : 0;
  const confirmDelete = () =>
    Alert.alert(
      `Delete "${title}"?`,
      `It is removed from this device. This can't be undone.${
        inCategory > 0 ? ` Its ${inCategory} record${inCategory === 1 ? '' : 's'} stay, shown without their labels.` : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteItem(genericRowType(record.type), record.id);
          },
        },
      ],
    );
  return (
    <View style={styles.card} testID={`own-record-${key}`}>
      <Pressable onPress={onToggle} accessibilityLabel={`${title}, ${open ? 'close' : 'open'}`}>
        <Text style={styles.name}>{title}</Text>
      </Pressable>
      {open && <RecordDetail record={record} known={known} />}
      {open && (
        <View style={styles.actions}>
          {editable && (
            <Pressable
              style={styles.smallBtn}
              testID={`own-edit-${key}`}
              onPress={() =>
                router.push(
                  isCategory
                    ? { pathname: '/homebrew/own-category-edit', params: { id: record.id } }
                    : isGame
                      ? { pathname: '/homebrew/game-edit', params: { id: record.id } }
                      : opensInBuilder(record)
                        ? {
                            pathname: '/homebrew/option-builder',
                            params: { kind: record.type === INFUSION_RECORD ? 'infusion' : 'option', editId: record.id },
                          }
                        : { pathname: '/homebrew/own-record-edit', params: { key } },
                )
              }
            >
              <Text style={styles.smallBtnTxt}>✏️ Edit</Text>
            </Pressable>
          )}
          {isCategory && record.record.part !== true && (
            <Pressable
              style={styles.smallBtn}
              testID={`own-new-record-${record.id}`}
              onPress={() => router.push({ pathname: '/homebrew/own-record-edit', params: { category: record.id } })}
            >
              <Text style={styles.smallBtnTxt}>+ New record</Text>
            </Pressable>
          )}
          <Pressable style={styles.smallBtn} testID={`own-delete-${key}`} onPress={confirmDelete}>
            <Text style={styles.smallBtnTxt}>🗑 Delete</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function RecordDetail({ record, known }: { record: GenericDefinition; known: readonly GenericDefinition[] }) {
  const meta = `${record.id}${record.rulesetId ? ` · Ruleset ${record.rulesetId}` : ''}`;
  if (record.type === SCHEMA_RECORD_TYPE) {
    const fields = categoryFields(record);
    return (
      <View style={styles.detail}>
        <Text style={styles.dim}>{meta}</Text>
        <Text style={styles.label}>Fields</Text>
        {fields.length === 0 && <Text style={styles.value}>—</Text>}
        {fields.map(f => (
          <Text key={f.id} style={styles.value}>
            • {f.label}{' '}
            <Text style={styles.dim}>
              ({f.kind}
              {f.optional ? ', optional' : ''})
            </Text>
          </Text>
        ))}
      </View>
    );
  }
  if (record.type === RULESET_RECORD_TYPE) {
    // a game of the person's own (decision 6): what its DM side hides, not its raw members
    const side = dmSideOf(record.record);
    const label = (field: string) => side?.standIn.find(f => f.id === field)?.label || field;
    const at = (level: string) =>
      (side?.hidden.combatant ?? [])
        .filter(v => v.level === level)
        .map(v => label(v.field))
        .join(', ') || 'nothing';
    const description = typeof record.record.description === 'string' ? record.record.description : '';
    return (
      <View style={styles.detail}>
        <Text style={styles.dim}>{meta}</Text>
        {!!description && <Text style={styles.value}>{description}</Text>}
        {side ? (
          <>
            <Text style={styles.value}>Players don't see: {at('hidden')}</Text>
            <Text style={styles.value}>Shown as a band: {at('band')}</Text>
          </>
        ) : (
          <Text style={styles.dim}>No DM side declared.</Text>
        )}
      </View>
    );
  }
  const category = categoryOf(record, known);
  const fields = categoryFields(category);
  const listed = new Set(['id', ...fields.map(f => f.id)]);
  const others = Object.entries(record.record).filter(([k]) => !listed.has(k) && !(k === 'name' && !category));
  return (
    <View style={styles.detail}>
      <Text style={styles.dim}>{meta}</Text>
      {!category && <Text style={styles.dim}>This category's definition is not on this device, so its fields have no labels here.</Text>}
      {fields.map(f => (
        <View key={f.id}>
          <Text style={styles.label}>{f.label}</Text>
          <Text style={styles.value}>{describeValue(record.record[f.id])}</Text>
        </View>
      ))}
      {others.length > 0 && (
        <>
          <Text style={styles.label}>{category ? 'Also kept' : 'Members'}</Text>
          {others.map(([k, v]) => (
            <Text key={k} style={styles.value}>
              {k}: {describeValue(v, '  ')}
            </Text>
          ))}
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
  title: { flexShrink: 1, textAlign: 'center', fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  note: { fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 16 },
  empty: { fontSize: FontSize.sm, color: Colors.textSecondary },
  search: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },
  group: { gap: Spacing.xs },
  groupRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.xs },
  smallBtn: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.surfaceHigh,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  smallBtnTxt: { fontSize: FontSize.xs, color: Colors.textPrimary, fontWeight: FontWeight.bold },
  groupTitle: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.surface,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  detail: { gap: 4, marginTop: Spacing.xs },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textDim, marginTop: Spacing.xs },
  value: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20 },
  dim: { fontSize: FontSize.xs, color: Colors.textDim },
});
