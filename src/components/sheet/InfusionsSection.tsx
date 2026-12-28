// The infusions the character knows, in one list: what each does, the item it is on, and everything that can be done with it.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { infusionCapacity } from '../../engine/infusionCapacity';
import { infusionLevel } from '../../engine/infusionLevel';
import { infusionLimit, knownInfusions, type KnownInfusion } from '../../engine/knownInfusions';
import type { Entity, Item } from '../../engine/types';
import { Spacing } from '../../theme';
import { Alert } from '../../utils/alert';
import { Pressable } from '../AccessibleControls';
import { InfusionText } from '../InfusionText';
import { InfuseItemModal } from './InfuseItemModal';
import { InfusionPickModal } from './InfusionPickModal';
import { infuseStyles, styles } from './inventoryStyles';

export type InfusionActions = {
  /** `instanceId` is the exact owned copy: two can share an `itemId`. */
  apply: (itemId: string, infusionId: string, damageType: string | undefined, instanceId: string) => void;
  remove: (itemId: string, instanceId?: string) => void;
  swap: (oldId: string, newId: string) => void;
  forget: (id: string) => void;
  learn: (id: string) => void;
};

export function InfusionsSection({ entity, allItems, actions }: { entity: Entity; allItems: Item[]; actions: InfusionActions }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [window, setWindow] = useState<{ kind: 'put' | 'swap'; infusion: KnownInfusion } | { kind: 'learn' } | null>(null);
  const known = knownInfusions(entity);
  const capacity = infusionCapacity(entity);
  if (known.length === 0 && capacity === 0) return null;

  const level = infusionLevel(entity);
  const choosing = entity.choices.some(c => !c.resolved && c.definition.kind === 'infusion');
  const infused = [...entity.inventory.equipped, ...entity.inventory.carried].filter(i => i.infusedWith).length;
  const placeOf = (k: KnownInfusion) => (k.on ? (allItems.find(i => i.id === k.on!.itemId)?.name ?? k.on.itemId) : null);
  const close = () => setWindow(null);

  function forget(k: KnownInfusion) {
    const place = placeOf(k);
    Alert.alert(`Forget ${k.name}?`, place ? `It is on your ${place} now, and comes off it.` : 'You can learn another in its place.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: () => actions.forget(k.id) },
    ]);
  }
  function learn(id: string) {
    const limit = infusionLimit(entity);
    if (known.length < limit) return actions.learn(id);
    Alert.alert('Learn one more?', `Your levels teach ${limit} infusions and you know ${known.length}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Learn anyway', onPress: () => actions.learn(id) },
    ]);
  }
  const button = (label: string, onPress: () => void) => (
    <Pressable style={styles.addBtn} onPress={onPress}>
      <Text style={styles.addBtnTxt}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>{`Infusions (${infused}/${capacity} on items)`}</Text>
        {!choosing && button('+ Learn another', () => setWindow({ kind: 'learn' }))}
      </View>
      {choosing && <Text style={styles.emptyNote}>You have infusions to pick, under Pending Choices on the Features tab.</Text>}
      {known.map(k => {
        const open = openId === k.id;
        const place = placeOf(k);
        return (
          <View key={k.id} style={infuseStyles.row}>
            <Pressable onPress={() => setOpenId(open ? null : k.id)} accessibilityState={{ expanded: open }}>
              <InfusionText infusion={k} place={place ? `on ${place}` : 'on no item'} brief={!open} />
            </Pressable>
            {open && (
              <View style={local.buttons}>
                {k.on
                  ? button('Take off', () => actions.remove(k.on!.itemId, k.on!.id))
                  : k.minLevel <= level && button('Put on an item', () => setWindow({ kind: 'put', infusion: k }))}
                {button('Swap', () => setWindow({ kind: 'swap', infusion: k }))}
                {button('Forget', () => forget(k))}
              </View>
            )}
          </View>
        );
      })}
      {window?.kind === 'put' && (
        <InfuseItemModal infusion={window.infusion} entity={entity} allItems={allItems} onApply={actions.apply} onClose={close} />
      )}
      {window?.kind === 'swap' && (
        <InfusionPickModal
          title={`Swap ${window.infusion.name}`}
          confirm="Swap for this one"
          entity={entity}
          onClose={close}
          onPick={id => actions.swap(window.infusion.id, id)}
          note={`The rules allow one swap each time you gain a level in the class.${window.infusion.on ? ` It comes off your ${placeOf(window.infusion)}.` : ''}`}
        />
      )}
      {window?.kind === 'learn' && (
        <InfusionPickModal title="Learn an Infusion" confirm="Learn it" entity={entity} onPick={learn} onClose={close} />
      )}
    </View>
  );
}

const local = StyleSheet.create({ buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm } });
