import { useState, useMemo } from 'react';
// The one trait-editor field needing live content-DB/store access — every
// other panel here is pure form state. Only ever reads id/name/level/
// castingTime, so the lightweight Tier-1 index is sufficient — no need to
// fetch full spell records just to search/reference a spell by name.
import { mergeSpellIndex } from '../../../content/contentResolution';
import { useHomebrewStore } from '../../../store/homebrewStore';

/** The spell index and the two search boxes of the "Grants spells" panel. */
export function useSpellGrantSearch() {
  const homebrewSpells = useHomebrewStore(s => s.spells);
  const [cantripSearch, setCantripSearch] = useState('');
  const [leveledSearch, setLeveledSearch] = useState('');
  const allSpells = useMemo(() => mergeSpellIndex(homebrewSpells), [homebrewSpells]);
  return { allSpells, cantripSearch, setCantripSearch, leveledSearch, setLeveledSearch };
}

export type SpellGrantSearch = ReturnType<typeof useSpellGrantSearch>;
