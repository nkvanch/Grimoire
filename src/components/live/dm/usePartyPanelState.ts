import { useState } from 'react';

export type FastAction = { participantId: string; kind: 'hp_damage' | 'hp_heal' | 'temp_hp' | 'max_hp' };

// Held by the DM screen, not by PartySection, so an open form or a typed amount survives switching tabs.
export function usePartyPanelState() {
  const [expandedChar, setExpandedChar] = useState<string | null>(null);
  const [fastAction, setFastAction] = useState<FastAction | null>(null);
  const [fastAmount, setFastAmount] = useState('');
  const [fastType, setFastType] = useState('');
  const [addingCondition, setAddingCondition] = useState<string | null>(null);
  return {
    expandedChar,
    setExpandedChar,
    fastAction,
    setFastAction,
    fastAmount,
    setFastAmount,
    fastType,
    setFastType,
    addingCondition,
    setAddingCondition,
  };
}

export type PartyPanelState = ReturnType<typeof usePartyPanelState>;
