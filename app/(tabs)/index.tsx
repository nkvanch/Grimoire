// app/(tabs)/index.tsx
// Home dashboard: last character, active campaign section, quick actions, dice roller.
import { useLayout } from '../../src/platform/layout';
import { LAN_SESSIONS_AVAILABLE } from '../../src/platform/features';
import { useState, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable } from '../../src/components/AccessibleControls';
import { DiceRollerSheet } from '../../src/components/GlobalDiceRoller';
import { useRouter } from 'expo-router';
import { useCharacterStore } from '../../src/store/characterStore';
import { useCampaignStore } from '../../src/store/campaignStore';
import { useLastCharacterStore } from '../../src/store/lastCharacterStore';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { resolveIdentityLabels } from '../../src/content/identityLabels';
import { Entity } from '../../src/engine/types';
import { Alert } from '../../src/utils/alert';
import { HitDie, Seal } from '../../src/components/Pieces';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';

// ── Active Campaign Card ─────────────────────────────────────────────────────
// Name, quest count, last session note, party size.

function ActiveCampaignCard({ onOpen }: { onOpen: () => void }) {
  const activeCampaign = useCampaignStore(s => s.activeCampaign);

  if (!activeCampaign) return null;

  const activeQuests  = (activeCampaign.quests ?? []).filter(q => q.status === 'active');
  const lastEntry     = activeCampaign.sessionLog?.[0] ?? null;
  const partyCount    = activeCampaign.characterIds.length + (activeCampaign.party ?? []).filter(m => !activeCampaign.characterIds.includes(m.characterId)).length;

  return (
    <Pressable style={styles.campaignCard} onPress={onOpen}>
      <Text style={styles.campaignCardName}>{activeCampaign.name}</Text>

      <View style={styles.campaignMetaRow}>
        {activeQuests.length > 0 && (
          <View style={styles.campaignPill}>
            <Text style={styles.campaignPillTxt}>
              {activeQuests.length} quest{activeQuests.length !== 1 ? 's' : ''} active
            </Text>
          </View>
        )}
        {partyCount > 0 && (
          <View style={styles.campaignPill}>
            <Text style={styles.campaignPillTxt}>
              {partyCount} character{partyCount !== 1 ? 's' : ''}
            </Text>
          </View>
        )}
      </View>

      {lastEntry && (
        <View style={styles.lastSessionBlock}>
          <Text style={styles.lastSessionLabel}>Last session</Text>
          <Text style={styles.lastSessionText} numberOfLines={2}>
            {lastEntry.summary}
          </Text>
        </View>
      )}

      <Text style={styles.campaignOpenHint}>Open the campaign →</Text>
    </Pressable>
  );
}

// ── Last Character Card ───────────────────────────────────────────────────────

function LastCharacterCard({ character, onPress }: { character: Entity; onPress: () => void }) {
  const { identity, resources, derived } = character;
  // Class and species by name (not their ids), from the same merged content the rest of the app reads.
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);
  const homebrewSubclasses = useHomebrewStore(s => s.subclasses);
  const labels = resolveIdentityLabels(character, getMergedContentDB(character.rulesetId), homebrewSubclasses);

  return (
    <Pressable testID="home-last-character" accessibilityLabel="Continue last character" style={styles.lastCharCard} onPress={onPress}>
      <View style={styles.lastCharHeader}>
        <Seal name={identity.name} imageUri={identity.portraitUri} size={60} />
        <View style={styles.lastCharText}>
          <Text style={styles.lastCharName} numberOfLines={2}>{identity.name || 'Unnamed'}</Text>
          <Text style={styles.lastCharSub} numberOfLines={2}>
            Level {identity.level} {labels.race || ''} {labels.class || ''}
          </Text>
        </View>
      </View>

      <View style={styles.lastCharStats}>
        <HitDie value={resources.hp.current} maximum={resources.hp.maximum} size={104} />
        <View style={styles.lastCharNumbers}>
          <Text style={styles.lastCharLine}>of {resources.hp.maximum} hit points</Text>
          <Text style={styles.lastCharLine}><Text style={styles.lastCharValue}>{derived.ac}</Text>  AC</Text>
          <Text style={styles.lastCharLine}><Text style={styles.lastCharValue}>{derived.speed}</Text>  feet of speed</Text>
        </View>
      </View>

      <View style={styles.openBtn}><Text style={styles.openBtnTxt}>Open the sheet</Text></View>
    </Pressable>
  );
}

// ── Home Screen ───────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const { isWide } = useLayout();
  const router     = useRouter();
  const characters = useCharacterStore(s => s.characters);
  const activeCampaign = useCampaignStore(s => s.activeCampaign);
  const loadCampaigns  = useCampaignStore(s => s.loadCampaigns);
  const [diceOpen, setDiceOpen] = useState(false);
  const lastOpenedId = useLastCharacterStore(s => s.lastCharacterId);
  const loadLastCharacter = useLastCharacterStore(s => s.load);

  useEffect(() => { void loadCampaigns(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadLastCharacter(); }, [loadLastCharacter]);

  // Prefer the character the player actually last opened a sheet for; fall
  // back to the most recently updated one (characters[0] — loadAllEntities
  // orders by updatedAt DESC) if nothing's been opened yet this install, or
  // if the tracked id got deleted.
  const lastChar = characters.find(c => c.id === lastOpenedId) ?? characters[0] ?? null;

  const openSheet = useCallback((id: string) => {
    router.push(`/sheet/${id}`);
  }, [router]);

  // Re-audit A09 (item 11) — see the identical comment/logic in
  // characters.tsx's own startCreation for the reasoning; duplicated
  // rather than extracted, matching this codebase's established style for
  // small, stable, two-call-site UI patterns.
  const startCreation = useCallback(() => {
    const draft = useCharacterStore.getState().draft;
    if (draft) {
      Alert.alert(
        'Resume character creation?',
        `You have an unfinished character${draft.identity.name ? ` ("${draft.identity.name}")` : ''}. Continue where you left off, or start a new one?`,
        [
          { text: 'Resume', onPress: () => router.push('/creation/hub') },
          {
            text: 'Start New', style: 'destructive',
            onPress: () => { useCharacterStore.getState().clearDraft(); router.push('/creation/name'); },
          },
        ]
      );
      return;
    }
    router.push('/creation/name');
  }, [router]);

  return (
    <View style={styles.screen} testID="home-screen">
      <View style={styles.topBar}>
        <Text style={styles.appTitle}>Grimoire</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, isWide && styles.contentWide]}>
        <View style={isWide ? styles.wideRow : undefined}>
        <View style={isWide ? styles.wideMain : styles.column}>

        {/* Continue Last Character */}
        <Text style={styles.sectionLabel}>Carry on</Text>
        {lastChar ? (
          <LastCharacterCard character={lastChar} onPress={() => openSheet(lastChar.id)} />
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyCardText}>No characters yet. Create one to get started.</Text>
          </View>
        )}

        {/* Active Campaign */}
        <Text style={styles.sectionLabel}>Campaign</Text>
        {activeCampaign ? (
          <ActiveCampaignCard
            onOpen={() => router.push('/(tabs)/campaigns')}
          />
        ) : (
          <Pressable style={styles.stub} onPress={() => router.push('/(tabs)/campaigns')} accessibilityLabel="No active campaign. Open campaigns">
            <Text style={styles.stubText}>No active campaign</Text>
            <Text style={styles.stubLink}>Open campaigns</Text>
          </Pressable>
        )}

        </View>
        <View style={isWide ? styles.wideSide : styles.column}>

        {/* Quick Actions */}
        <Text style={styles.sectionLabel}>Start something</Text>
        <View style={styles.quickActions}>
          <Pressable testID="home-create-character" accessibilityLabel="Create Character" style={styles.actionBtn} onPress={startCreation}>
            <Text style={styles.actionBtnIcon}>🧙</Text>
            <Text style={styles.actionBtnText}>Create Character</Text>
          </Pressable>

          {activeCampaign ? (
            <Pressable
              style={[styles.actionBtn, styles.actionBtnSecondary]}
              onPress={() => router.push('/(tabs)/campaigns')}
            >
              <Text style={[styles.actionBtnIcon, styles.actionBtnTextSecondary]}>🗺️</Text>
              <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>Open Campaign</Text>
            </Pressable>
          ) : LAN_SESSIONS_AVAILABLE ? (
            <Pressable
              style={[styles.actionBtn, styles.actionBtnSecondary]}
              onPress={() => router.push({ pathname: '/(tabs)/campaigns', params: { action: 'join' } })}
            >
              <Text style={[styles.actionBtnIcon, styles.actionBtnTextSecondary]}>🤝</Text>
              <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>Join Live Session</Text>
            </Pressable>
          ) : null}

          <Pressable testID="home-dice-roller" accessibilityLabel="Dice Roller" style={[styles.actionBtn, styles.actionBtnSecondary]} onPress={() => setDiceOpen(true)}>
            <Text style={[styles.actionBtnIcon, styles.actionBtnTextSecondary]}>🎲</Text>
            <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>Roll Dice</Text>
          </Pressable>
        </View>

        </View>
        </View>
      </ScrollView>

      <DiceRollerSheet open={diceOpen} onClose={() => setDiceOpen(false)} />
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: Colors.bg },
  topBar:  {
    paddingTop:        Spacing.xl + 8,
    paddingBottom:     Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  appTitle: { fontSize: FontSize.hero, color: Colors.textPrimary },

  scroll:   { flex: 1 },
  content:  { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  contentWide: { maxWidth: 1280, width: '100%', alignSelf: 'center' },
  // The sections sit in wrapper views (so the wide layout can put them in columns); the gap that used to come from `content` has to be here.
  column: { gap: Spacing.md },
  wideRow: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  wideMain: { flex: 3, gap: Spacing.md },
  wideSide: { flex: 2, gap: Spacing.md },

  sectionLabel: { fontSize: FontSize.xl, color: Colors.textPrimary, marginTop: Spacing.sm },

  // Last character card
  lastCharCard: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.md },
  lastCharHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  lastCharText:   { flex: 1, minWidth: 0 },
  lastCharName:   { fontSize: FontSize.xxl, color: Colors.textPrimary },
  lastCharSub:    { fontSize: FontSize.md, color: Colors.textSecondary, marginTop: 2 },
  lastCharStats:  { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  lastCharNumbers:{ flex: 1, gap: 2 },
  lastCharLine:   { fontSize: FontSize.md, color: Colors.textSecondary },
  lastCharValue:  { fontSize: FontSize.xl, color: Colors.textPrimary },
  openBtn:        { backgroundColor: Colors.gold, borderRadius: Radius.md, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  openBtnTxt:     { color: Colors.onAccent, fontSize: FontSize.md, fontWeight: FontWeight.bold },

  // Stubs
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius:    Radius.lg,
    borderWidth:     1,
    borderColor:     Colors.surface,
    padding:         Spacing.md,
  },
  emptyCardText: { color: Colors.textSecondary, fontSize: FontSize.md },

  stub:     { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm, paddingVertical: Spacing.sm, minHeight: 44, alignItems: 'center' },
  stubText: { fontSize: FontSize.md, color: Colors.textSecondary },
  stubLink: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.gold },

  // Active campaign card
  campaignCard: {
    backgroundColor: Colors.surface,
    borderRadius:    Radius.lg,
    padding:         Spacing.md,
    gap:             Spacing.sm,
  },
  campaignCardName: { fontSize: FontSize.xl, color: Colors.textPrimary },
  campaignOpenHint: { fontSize: FontSize.xs, color: Colors.textDim, textAlign: 'right' },

  // Meta pills
  campaignMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  campaignPill: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius:    Radius.md,
    borderWidth:     1,
    borderColor:     Colors.surfaceHigh,
    paddingHorizontal: Spacing.sm,
    paddingVertical:   2,
  },
  campaignPillTxt: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },

  // Last session snippet
  lastSessionBlock: {
    backgroundColor: Colors.surfaceHigh,
    borderRadius:    Radius.md,
    padding:         Spacing.sm,
    gap:             2,
  },
  lastSessionLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  lastSessionText:  { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18 },

  // Quick actions
  quickActions: { flexDirection: 'row', gap: Spacing.sm },
  actionBtn: {
    flex: 1, minHeight: 104, backgroundColor: Colors.gold, borderRadius: Radius.lg,
    padding: Spacing.sm, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
  },
  actionBtnSecondary: { backgroundColor: Colors.surface },
  actionBtnIcon: { fontSize: 28, color: Colors.onAccent },
  actionBtnText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.onAccent, textAlign: 'center' },
  actionBtnTextSecondary: { color: Colors.textPrimary },
});
