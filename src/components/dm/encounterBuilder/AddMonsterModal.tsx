import { useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../Lists';
import { Pressable, TextInput } from '../../AccessibleControls';
import { Modal } from '../../AppModal';
import { useHomebrewStore } from '../../../store/homebrewStore';
import { mergeMonsterIndex } from '../../../content/contentResolution';
import { crLabel } from '../../../content/monsters/monsterBrowse';
import { Colors } from '../../../theme';
import { styles } from './encounterBuilderStyles';

// ── Add-monster picker ───────────────────────────────────────────────────────

export function AddMonsterModal({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (monsterId: string) => void;
}) {
  const homebrewMonsters = useHomebrewStore(s => s.monsters);
  const [search, setSearch] = useState('');
  const allTemplates = useMemo(() => mergeMonsterIndex(homebrewMonsters), [homebrewMonsters]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allTemplates.slice(0, 30);
    return allTemplates.filter(t => t.name.toLowerCase().includes(q) || t.type.toLowerCase().includes(q)).slice(0, 30);
  }, [allTemplates, search]);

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
          <ScrollView style={{ maxHeight: 400 }}>
            {filtered.map(t => (
              <Pressable
                key={t.id}
                style={styles.pickerRow}
                onPress={() => {
                  onPick(t.id);
                  onClose();
                  setSearch('');
                }}
              >
                <Text style={styles.pickerRowName}>{t.name}</Text>
                <Text style={styles.pickerRowMeta}>
                  CR {crLabel(t.cr)} · {t.type}
                </Text>
              </Pressable>
            ))}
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
