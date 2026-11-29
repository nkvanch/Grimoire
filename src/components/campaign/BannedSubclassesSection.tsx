// src/components/campaign/BannedSubclassesSection.tsx
// The subclasses an offline campaign does not allow (decision 8 of 2026-11-25; the desktop keeps them in its campaign rules as
// `bannedSubclassIds`). A notice, never a refusal, as a banned pack is: a character in the campaign who has one is marked, a picker
// says so before it is taken, and the campaign's session log notes it when taken. A live room's own list is its prep's
// (app/live/prepare.tsx), which lists the subclasses the same way.
import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useHomebrewStore } from '../../store/homebrewStore';
import { subclassEntriesForClassMerged } from '../../content/subclasses/subclassBrowse';
import { Colors } from '../../theme';
import { editionLabel } from '../EditionBadge';
import { TextInput, Pressable } from '../AccessibleControls';
import { styles } from './campaignsStyles';

type Option = { key: string; id: string; label: string };

export function BannedSubclassesSection({
  bannedSubclassIds,
  onUpdate,
}: {
  bannedSubclassIds: string[];
  onUpdate: (ids: string[]) => void;
}) {
  const homebrewSubclasses = useHomebrewStore(s => s.subclasses);
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);
  const [search, setSearch] = useState('');
  const all = useMemo<Option[]>(() => {
    const homebrewIds = new Set<string>(homebrewSubclasses.map(s => s.id));
    const byId = new Map<string, Option>();
    // a class kept for two editions lists its subclasses twice; each subclass id once, its edition in the label (Thief 2014 and 2024)
    for (const c of getMergedContentDB().classes)
      for (const e of subclassEntriesForClassMerged(c.id, homebrewSubclasses)) {
        const edition = editionLabel(e, !homebrewIds.has(e.id));
        if (!byId.has(e.id)) byId.set(e.id, { key: e.id, id: e.id, label: `${e.name} (${c.name}${edition ? `, ${edition}` : ''})` });
      }
    return [...byId.values()];
  }, [getMergedContentDB, homebrewSubclasses]);
  const q = search.trim().toLowerCase();
  // one not on this device any more is still listed, by its id, so it can be allowed again
  const banned = bannedSubclassIds.map(id => all.find(s => s.id === id) ?? { key: id, id, label: id });
  const found = q ? all.filter(s => !bannedSubclassIds.includes(s.id) && s.label.toLowerCase().includes(q)).slice(0, 20) : [];
  const toggle = (id: string) =>
    onUpdate(bannedSubclassIds.includes(id) ? bannedSubclassIds.filter(x => x !== id) : [...bannedSubclassIds, id]);
  const chip = (s: Option, on: boolean) => (
    <Pressable
      key={s.key}
      style={[styles.wizChip, on && styles.wizChipActive]}
      onPress={() => toggle(s.id)}
      accessibilityLabel={on ? `${s.label}: banned, tap to allow` : `${s.label}: tap to ban`}
      testID={`campaign-subclass-${s.id}`}
    >
      <Text style={[styles.wizChipTxt, on && styles.wizChipTxtActive]}>{s.label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>BANNED SUBCLASSES</Text>
      <Text style={styles.emptyNote}>
        A banned subclass can still be taken. A character in this campaign who has one is marked, and the session log notes when one is
        taken.
      </Text>
      {banned.length > 0 && <View style={styles.wizChipRow}>{banned.map(s => chip(s, true))}</View>}
      <TextInput
        style={styles.input}
        value={search}
        onChangeText={setSearch}
        placeholder="Find a subclass to ban…"
        placeholderTextColor={Colors.textDim}
        autoCapitalize="none"
        testID="campaign-subclass-search"
      />
      {found.length > 0 && <View style={styles.wizChipRow}>{found.map(s => chip(s, false))}</View>}
    </View>
  );
}
