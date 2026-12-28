// The monsters a DM picks from (the monster library, the picker of a prepared encounter): official and homebrew, starting on the
// edition of the campaign, because the two editions print other numbers under the same names.
import { useMemo } from 'react';
import type { RulesetId } from '../../engine/types';
import { mergeMonsterIndex } from '../../content/contentResolution';
import { editionOptions } from '../../content/editionFilter';
import { useHomebrewStore } from '../../store/homebrewStore';
import { useEditionFilter } from '../EditionFilter';

export function useMonsterList(campaign: { id: string; rulesetId?: RulesetId } | null, savedFilters: Record<string, unknown> = {}) {
  const homebrew = useHomebrewStore(s => s.monsters);
  const all = useMemo(() => mergeMonsterIndex(homebrew), [homebrew]);
  const homebrewIds = useMemo(() => new Set(homebrew.map(m => m.id)), [homebrew]);
  const { versions } = useMemo(
    () =>
      editionOptions(
        all.filter(m => !homebrewIds.has(m.id)),
        homebrew,
        null,
      ),
    [all, homebrew, homebrewIds],
  );
  // rules no monster is installed for (Pathfinder, or 5.5e without its pack) start on every edition, not on an empty list
  const rulesetId = versions.some(v => v.id === campaign?.rulesetId) ? campaign?.rulesetId : undefined;
  const edition = useEditionFilter(savedFilters, campaign && { id: campaign.id, rulesetId });
  const { matches } = edition;
  const monsters = useMemo(() => all.filter(m => matches(m, !homebrewIds.has(m.id))), [all, homebrewIds, matches]);
  return { monsters, homebrewIds, edition, versions };
}
