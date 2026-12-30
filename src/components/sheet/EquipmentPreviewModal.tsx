// src/components/sheet/EquipmentPreviewModal.tsx
// Preview an equip/unequip before committing it — shows what was taken off,
// every change featureGrantRows.ts knows, and new/removed weapon attacks,
// using the generic simulate() primitive. Third consumer
// of simulate(), after RestPreviewModal and FeatPreviewModal.
import { View, Text, StyleSheet } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { PopupCard } from '../PopupCard';
import { Entity } from '../../engine/types';
import { formatDamage } from '../../engine/actionCardText';
import { buildFeatureGrantRows, type Row } from './featureGrantRows';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../theme';

export function buildEquipmentSummaryRows(before: Entity, after: Entity, nameOf: (itemId: string) => string = id => id): Row[] {
  const rows: Row[] = [];

  // Equipping armor or a shield takes off the one already worn there (inventory.ts): say so.
  const afterIds = new Set(after.inventory.equipped.map(i => i.id));
  const beforeIds = new Set(before.inventory.equipped.map(i => i.id));
  if (after.inventory.equipped.some(i => !beforeIds.has(i.id))) {
    for (const i of before.inventory.equipped) if (!afterIds.has(i.id)) rows.push({ label: `Taken off: ${nameOf(i.itemId)}` });
  }

  rows.push(...buildFeatureGrantRows(before, after));

  // Weapon attack bonuses — by id, since equip/unequip adds/removes an
  // entry wholesale rather than just changing an existing one's value.
  const beforeAtk = new Map(before.derived.attackBonuses.map(a => [a.id, a]));
  const afterAtk  = new Map(after.derived.attackBonuses.map(a => [a.id, a]));
  for (const [id, a] of afterAtk) {
    if (!beforeAtk.has(id)) {
      rows.push({ label: `New attack: ${a.name} (+${a.bonus} to hit, ${formatDamage(a.damageDice, a.damageBonus)} ${a.damageType})` });
    }
  }
  for (const [id, b] of beforeAtk) {
    if (!afterAtk.has(id)) rows.push({ label: `Attack removed: ${b.name}` });
  }

  return rows;
}

interface Props {
  visible:  boolean;
  kind:     'equip' | 'unequip';
  itemName: string;
  before:   Entity | null;
  after:    Entity | null;
  onConfirm: () => void;
  onCancel:  () => void;
  nameOf?:   (itemId: string) => string;
}

export function EquipmentPreviewModal({ visible, kind, itemName, before, after, onConfirm, onCancel, nameOf }: Props) {
  const rows = visible && before && after ? buildEquipmentSummaryRows(before, after, nameOf) : [];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <PopupCard backdrop={styles.backdrop} card={styles.sheet} onClose={onCancel}>
        <Text style={styles.title}>{kind === 'equip' ? 'Equip' : 'Unequip'} {itemName}</Text>

        {rows.length === 0 ? (
          <Text style={styles.emptyTxt}>No mechanical change.</Text>
        ) : (
          <View style={styles.rowsBox}>
            {rows.map((row, i) => (
              <View key={i} style={styles.row}>
                <Text style={styles.rowTxt}>{row.label}</Text>
                {row.note && <Text style={styles.rowNote}>{row.note}</Text>}
              </View>
            ))}
          </View>
        )}

        <View style={styles.actions}>
          <Pressable style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelTxt}>Cancel</Text>
          </Pressable>
          <Pressable style={styles.confirmBtn} onPress={onConfirm}>
            <Text style={styles.confirmTxt}>Confirm</Text>
          </Pressable>
        </View>
      </PopupCard>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: Spacing.md },
  sheet: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius: Radius.lg,
    padding: Spacing.md, gap: Spacing.sm,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  emptyTxt: { fontSize: FontSize.md, color: Colors.textDim, textAlign: 'center', paddingVertical: Spacing.md },

  rowsBox: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.sm, gap: Spacing.xs,
  },
  row: { paddingVertical: 2 },
  rowTxt: { fontSize: FontSize.sm, color: Colors.textPrimary },
  rowNote: { fontSize: FontSize.xs, color: Colors.textDim, marginTop: 1 },

  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, alignItems: 'center',
  },
  cancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  confirmBtn: {
    flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center',
  },
  confirmTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
