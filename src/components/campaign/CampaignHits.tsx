// src/components/campaign/CampaignHits.tsx
// Places in the open campaign, as rows that open them: where a page is mentioned, and what a search found.
import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import type { CampaignHit, NamedFight } from '../../engine/campaignPages';
import type { CampaignPage, PreparedEncounter } from '../../engine/types';
import { useEncounterStore } from '../../store/encounterStore';
import { Colors, FontSize, FontWeight, Spacing } from '../../theme';
import { Pressable } from '../AccessibleControls';
import { useOpenPage } from './PageText';

export const PAGE_KINDS: { id: CampaignPage['kind']; label: string }[] = [
  { id: 'person', label: 'Person' },
  { id: 'place', label: 'Place' },
  { id: 'thing', label: 'Thing' },
  { id: 'note', label: 'Note' },
];
const kindLabel = (kind: CampaignPage['kind']): string => PAGE_KINDS.find(k => k.id === kind)?.label ?? 'Note';

/** "Person, in Factions" */
export const pageAbout = ({ kind, folder }: Pick<CampaignPage, 'kind' | 'folder'>): string =>
  folder ? `${kindLabel(kind)}, in ${folder}` : kindLabel(kind);

const HIT_LABELS: Record<CampaignHit['kind'], string> = {
  page: 'Page',
  quest: 'Quest',
  log: 'Session log',
  fight: 'Prepared fight',
  about: '',
  notes: '',
};

const asNamed = (e: PreparedEncounter): NamedFight => ({
  id: e.id,
  name: e.name,
  notes: [e.description, e.location, e.dmNotes, e.tacticsNotes, e.victoryNotes].filter(Boolean).join('\n'),
});

/** The campaign's prepared fights, for what is mentioned in them. */
export function useCampaignFights(campaignId: string | undefined): NamedFight[] {
  const fights = useEncounterStore(useShallow(s => s.encounters.filter(e => e.campaignId === campaignId)));
  return useMemo(() => fights.map(asNamed), [fights]);
}

export function CampaignHitRow({ hit }: { hit: CampaignHit }) {
  const router = useRouter();
  const openPage = useOpenPage();
  const open = () => {
    if (hit.kind === 'page') openPage(hit.id);
    else if (hit.kind === 'fight') router.push({ pathname: '/dm/encounter-builder', params: { id: hit.id } });
    else router.navigate('/(tabs)/campaigns'); // quests, the log and the notes are on the campaign's own screen
  };
  return (
    <Pressable style={styles.row} onPress={open}>
      <Text style={styles.title} numberOfLines={2}>
        {hit.title}
      </Text>
      {hit.excerpt ? (
        <Text style={styles.small} numberOfLines={2}>
          {hit.excerpt}
        </Text>
      ) : null}
      {HIT_LABELS[hit.kind] ? <Text style={styles.small}>{HIT_LABELS[hit.kind]}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: Spacing.sm, gap: 2, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  small: { fontSize: FontSize.sm, color: Colors.textDim },
});
