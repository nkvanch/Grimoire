import { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../Lists';
import { Pressable, TextInput } from '../../AccessibleControls';
import { Modal } from '../../AppModal';
import { FilterChipRow } from '../../FilterChipRow';
import { FirstFew } from '../../FirstFew';
import { editionLabel } from '../../EditionBadge';
import { useMonsterList } from '../useMonsterList';
import { crLabel } from '../../../content/monsters/monsterBrowse';
import type { RulesetId } from '../../../engine/types';
import { Colors } from '../../../theme';
import { styles } from './encounterBuilderStyles';

// ── Add-monster picker ───────────────────────────────────────────────────────

export function AddMonsterModal({
  visible,
  campaign,
  onClose,
  onPick,
}: {
  visible: boolean;
  /** Whose rules the list starts on. */
  campaign: { id: string; rulesetId?: RulesetId } | null;
  onClose: () => void;
  onPick: (monsterId: string) => void;
}) {
  const { monsters, homebrewIds, edition, versions } = useMonsterList(campaign);
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? monsters.filter(t => t.name.toLowerCase().includes(q) || t.type.toLowerCase().includes(q)) : monsters;
  }, [monsters, search]);
  // two rows can have one name while both editions are in the list
  const editionOf = (t: (typeof monsters)[number]) => (edition.choice.version ? undefined : editionLabel(t, !homebrewIds.has(t.id)));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* SCROLL-TOUCH-1: backdrop is a sibling, not an ancestor, of the sheet (see TabInventory AddItemModal) */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={styles.pickerSheet}>
          <Text style={styles.pickerTitle}>Add Monster</Text>
          <TextInput
            style={styles.pickerSearch}
            value={search}
            onChangeText={setSearch}
            placeholder="Search monsters…"
            placeholderTextColor={Colors.textDim}
            autoFocus
          />
          <View style={styles.pickerChips}>
            <FilterChipRow options={versions} value={edition.choice.version} onChange={edition.setVersion} />
          </View>
          <ScrollView style={{ maxHeight: 400 }}>
            <FirstFew key={search} items={filtered}>
              {t => (
                <Pressable
                  style={styles.pickerRow}
                  onPress={() => {
                    onPick(t.id);
                    onClose();
                    setSearch('');
                  }}
                >
                  <Text style={styles.pickerRowName}>{t.name}</Text>
                  <Text style={styles.pickerRowMeta}>{['CR ' + crLabel(t.cr), t.type, editionOf(t)].filter(Boolean).join(' · ')}</Text>
                </Pressable>
              )}
            </FirstFew>
            {filtered.length === 0 && <Text style={styles.pickerEmpty}>No monsters match.</Text>}
          </ScrollView>
          <Pressable style={styles.pickerClose} onPress={onClose}>
            <Text style={styles.pickerCloseTxt}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
