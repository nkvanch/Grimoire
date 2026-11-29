import { useState } from 'react';

// Which pending-choice picker is open (by choice id), shared by the PENDING CHOICES rows that open them and the modals that show them.
export function useChoicePickers() {
  const [asiChoiceOpen, setAsiChoiceOpen] = useState<string | null>(null);
  const [subclassChoiceOpen, setSubclassChoiceOpen] = useState<string | null>(null);
  const [infusionChoiceOpen, setInfusionChoiceOpen] = useState<string | null>(null);
  const [poolChoiceOpen, setPoolChoiceOpen] = useState<string | null>(null);
  const [spellChoiceOpen, setSpellChoiceOpen] = useState<string | null>(null);
  const [expertiseChoiceOpen, setExpertiseChoiceOpen] = useState<string | null>(null);
  const [toolChoiceOpen, setToolChoiceOpen] = useState<string | null>(null);
  const [languageChoiceOpen, setLanguageChoiceOpen] = useState<string | null>(null);
  const [repeatedChoiceError, setRepeatedChoiceError] = useState<string | null>(null);
  return {
    asiChoiceOpen,
    setAsiChoiceOpen,
    subclassChoiceOpen,
    setSubclassChoiceOpen,
    infusionChoiceOpen,
    setInfusionChoiceOpen,
    poolChoiceOpen,
    setPoolChoiceOpen,
    spellChoiceOpen,
    setSpellChoiceOpen,
    expertiseChoiceOpen,
    setExpertiseChoiceOpen,
    toolChoiceOpen,
    setToolChoiceOpen,
    languageChoiceOpen,
    setLanguageChoiceOpen,
    repeatedChoiceError,
    setRepeatedChoiceError,
  };
}

export type ChoicePickers = ReturnType<typeof useChoicePickers>;
