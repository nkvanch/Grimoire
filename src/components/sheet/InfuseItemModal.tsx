// Puts a known infusion on an item the character owns.
import { useState } from 'react';
import { Text } from 'react-native';
import { ScrollView } from '../Lists';
import { infusionCapacity } from '../../engine/infusionCapacity';
import { asksForDamageType, infusionFits } from '../../engine/infusionRules';
import type { KnownInfusion } from '../../engine/knownInfusions';
import { Entity, Item } from '../../engine/types';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { InfusionText } from '../InfusionText';
import { PopupCard } from '../PopupCard';
import { addStyles, infuseStyles } from './inventoryStyles';

const DAMAGE_TYPES = [
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
  'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder',
];

export function InfuseItemModal({ infusion, entity, allItems, onApply, onClose }: {
  infusion: KnownInfusion;
  entity:   Entity;
  allItems: Item[];
  /** `instanceId` is the exact owned copy: two eligible rows can share an `itemId`. */
  onApply:  (itemId: string, infusionId: string, damageType: string | undefined, instanceId: string) => void;
  onClose:  () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [damageType, setDamageType] = useState('fire');
  const { equipped, carried } = entity.inventory;
  const cap = infusionCapacity(entity);
  const infused = [...equipped, ...carried].filter(i => i.infusedWith).length;
  const asks = asksForDamageType(infusion.feature);
  // where each copy is, since two can be of the same kind
  const candidates = [...equipped.map(inst => ({ inst, place: 'equipped' })), ...carried.map(inst => ({ inst, place: 'carried' }))]
    .filter(({ inst }) => !inst.infusedWith)
    .map(c => ({ ...c, key: c.inst.id ?? c.inst.itemId, item: allItems.find(i => i.id === c.inst.itemId) }));
  // what it goes on is said in free words, so an item of another kind is offered too, apart from the ones that fit
  const fitting = candidates.filter(c => infusionFits(infusion.itemType, c.item));
  const others = candidates.filter(c => !fitting.includes(c));
  const row = ({ inst, place, key, item }: (typeof candidates)[number]) => (
    <Pressable key={key} style={[infuseStyles.row, chosen === key && infuseStyles.rowSelected]} onPress={() => setChosen(key)}>
      <Text style={infuseStyles.rowTxt}>{`${item?.name ?? inst.itemId} (${place})`}</Text>
    </Pressable>
  );
  const target = candidates.find(c => c.key === chosen);
  const ready = !!target && infused < cap;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <PopupCard backdrop={addStyles.backdrop} card={addStyles.sheet} onClose={onClose}>
        <Text style={addStyles.title}>Infuse an Item</Text>
        <InfusionText infusion={infusion} />
        <Text style={infuseStyles.capNote}>{infused}/{cap} items infused now</Text>
        {infused >= cap && <Text style={infuseStyles.warn}>That is all you can have at once. Take an infusion off another item first.</Text>}
        {asks && (
          <>
            <Text style={infuseStyles.stepLabel}>Damage type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={addStyles.chipRowContent}>
              {DAMAGE_TYPES.map(dt => (
                <Pressable key={dt} style={[addStyles.chip, damageType === dt && addStyles.chipActive]} onPress={() => setDamageType(dt)}>
                  <Text style={[addStyles.chipTxt, damageType === dt && addStyles.chipTxtActive]}>{dt}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
        <Text style={infuseStyles.stepLabel}>Item</Text>
        {fitting.map(row)}
        {fitting.length === 0 && others.length > 0 && <Text style={addStyles.empty}>{`Nothing you own is the kind it goes on: ${infusion.itemType}.`}</Text>}
        {others.length > 0 && <Text style={infuseStyles.stepLabel}>Other items</Text>}
        {others.map(row)}
        {candidates.length === 0 && <Text style={addStyles.empty}>Every item you own carries an infusion already.</Text>}
        <Pressable
          style={[addStyles.quickAddBtn, !ready && addStyles.quickAddBtnDisabled]}
          disabled={!ready}
          onPress={() => { onApply(target!.inst.itemId, infusion.id, asks ? damageType : undefined, target!.key); onClose(); }}
        >
          <Text style={addStyles.quickAddBtnTxt}>Put it on</Text>
        </Pressable>
        <Pressable style={addStyles.cancelBtn} onPress={onClose}>
          <Text style={addStyles.cancelTxt}>Close</Text>
        </Pressable>
      </PopupCard>
    </Modal>
  );
}
