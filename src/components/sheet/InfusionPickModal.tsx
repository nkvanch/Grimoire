// Picks an infusion the character does not know yet: to learn it, or to take it in place of one that is given up.
import { useState } from 'react';
import { Text } from 'react-native';
import { learnableInfusions } from '../../engine/knownInfusions';
import type { Entity } from '../../engine/types';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { InfusionText } from '../InfusionText';
import { PopupCard } from '../PopupCard';
import { addStyles, infuseStyles } from './inventoryStyles';

export function InfusionPickModal({
  title,
  note,
  confirm,
  entity,
  onPick,
  onClose,
}: {
  title: string;
  note?: string;
  confirm: string;
  entity: Entity;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const options = learnableInfusions(entity);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <PopupCard backdrop={addStyles.backdrop} card={addStyles.sheet} onClose={onClose}>
        <Text style={addStyles.title}>{title}</Text>
        {note && <Text style={infuseStyles.capNote}>{note}</Text>}
        {options.map(i => (
          <Pressable
            key={i.id}
            style={[infuseStyles.row, picked === i.id && infuseStyles.rowSelected]}
            onPress={() => setPicked(i.id)}
            accessibilityState={{ selected: picked === i.id }}
          >
            <InfusionText infusion={i} />
          </Pressable>
        ))}
        {options.length === 0 && <Text style={addStyles.empty}>No other infusions at your level.</Text>}
        <Pressable
          style={[addStyles.quickAddBtn, !picked && addStyles.quickAddBtnDisabled]}
          disabled={!picked}
          onPress={() => {
            onPick(picked!);
            onClose();
          }}
        >
          <Text style={addStyles.quickAddBtnTxt}>{confirm}</Text>
        </Pressable>
        <Pressable style={addStyles.cancelBtn} onPress={onClose}>
          <Text style={addStyles.cancelTxt}>Close</Text>
        </Pressable>
      </PopupCard>
    </Modal>
  );
}
