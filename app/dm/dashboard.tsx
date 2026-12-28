// app/dm/dashboard.tsx
// DM party overview dashboard. Only accessible when isDm === true.
import { identityLabelsFor } from '../../src/store/identityLabelsFor';
import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { Modal } from '../../src/components/AppModal';
import { PageNotice } from '../../src/components/PageNotice';
import { PopupCard } from '../../src/components/PopupCard';
import { useRouter } from 'expo-router';
import { useCampaignStore } from '../../src/store/campaignStore';
import { Alert } from '../../src/utils/alert';
import { useCharacterStore } from '../../src/store/characterStore';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { spellName } from '../../src/content/contentResolution';
import { findBeastForm } from '../../src/content/runtimeRules';
import { conditionName } from '../../src/content/conditions/lookup';
import { hitPointsAtRisk } from '../../src/engine/formHitPoints';
import { Entity } from '../../src/engine/types';
import { dmFullStatVisibility } from '../../src/engine/houseRules';
import { defenseSummary } from '../../src/engine/defenses';
import { HiddenCheckPanel } from '../../src/components/dm/HiddenCheckPanel';
import { activeSession, startSession, endSession } from '../../src/engine/sessionLog';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { Fonts, Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { campaignRulesetNotice } from '../../src/engine/campaignLock';
import { campaignNotAllowed, useInstalledPacks } from '../../src/store/campaignPackPolicy';
import { prepFileFor, usePrepStore } from '../../src/store/sessionPrepStore';
import { sharePrepFile } from '../../src/io/prepFileIO';

// ── Party Character Card ──────────────────────────────────────────────────────

function PartyCard({ entity, onPress, onPlay, lockIssue, notAllowed }: { entity: Entity; onPress: () => void; onPlay: () => void; lockIssue?: string; notAllowed?: string }) {
  const { identity, resources, derived, conditions, spellcasting, wildShapeState, conditionMonitor } = entity;

  // While Wild Shaped, the HP bar shown to the DM should reflect the BEAST's
  // pool (what's actually at risk right now), not the player's real HP
  // underneath — same "beast HP is the live pool" rule QuickPanel/handleDamage
  // already apply everywhere else damage is dealt to a transformed character.
  const { current: hpCurrent, maximum: hpMax } = hitPointsAtRisk(entity);
  const hpPct   = hpMax > 0 ? hpCurrent / hpMax : 0;
  const hpColor = hpPct > 0.5 ? Colors.green : hpPct > 0.25 ? Colors.gold : Colors.red;

  const homebrewSpells = useHomebrewStore(s => s.spells);
  const concentrating = spellcasting?.concentrating ? spellName(spellcasting.concentrating, homebrewSpells, entity.rulesetId) : null;
  // Every limited-use pool the character has, not a sample: the point of the card is that the DM does not miss one.
  const keyResources  = resources.custom.filter(r => r.maximum > 0 && r.maximum <= 12);
  const defenses = defenseSummary(entity);
  const hasDefenses = defenses.resistances.length + defenses.immunities.length + defenses.vulnerabilities.length + defenses.conditionImmunities.length > 0 || defenses.critsNegated;
  // Running effects (a Rage, a mark placed on this character) the DM should not forget are on.
  const activeEffects = [
    ...Object.entries(conditionMonitor.flags).filter(([k, v]) => v === true && k !== 'concentrating').map(([k]) => k.replace(/_active$/, '').replace(/_/g, ' ')),
    ...(entity.trackedEffects ?? []).map(x => `${x.name}${x.targetName ? ` on ${x.targetName}` : ''}`),
    ...(entity.receivedAuras ?? []).map(a => a.label),
  ];
  const spellTiers = spellcasting
    ? (Object.keys(spellcasting.slots) as (keyof typeof spellcasting.slots)[])
        .filter(t => spellcasting.slots[t].total > 0)
        .map(t => ({ tier: t, ...spellcasting.slots[t] }))
    : [];
  const pactSlot = spellcasting?.pactSlots
    ? Object.values(spellcasting.pactSlots).find(s => s.total > 0)
    : undefined;

  // Death state — deathSaves is real persisted data now, so the DM
  // dashboard can show it at a glance without needing to open the character.
  const isDead   = resources.deathSaves.failures >= 3;
  const isStable = resources.hp.current === 0 && resources.deathSaves.stable;
  const isDying  = resources.hp.current === 0 && !isStable && !isDead;

  return (
    <Pressable style={[styles.partyCard, isDead && styles.partyCardDead]} onPress={onPress}>
      {/* Name row */}
      <View style={styles.cardTop}>
        <View>
          <Text style={styles.cardName}>{identity.name || 'Unnamed'}</Text>
          <Text style={styles.cardSub}>
            Lv {identity.level} {identityLabelsFor(entity).class} · {identityLabelsFor(entity).race}
          </Text>
          {/* already in the party, and not of the ruleset the campaign is locked to (LIFE-004) */}
          {!!lockIssue && <Text style={styles.cardSub}>⚠️ {lockIssue}</Text>}
          {!!notAllowed && <Text style={styles.cardSub}>⚠️ Not allowed here: {notAllowed}</Text>}
        </View>
        <View style={styles.cardBadges}>
          {isDead && (
            <View style={[styles.badge, styles.deathBadge]}>
              <Text style={styles.deathBadgeTxt}>💀 Dead</Text>
            </View>
          )}
          {isDying && (
            <View style={[styles.badge, styles.dyingBadge]}>
              <Text style={styles.dyingBadgeTxt}>
                ⚠ DYING {resources.deathSaves.successes}✓/{resources.deathSaves.failures}✗
              </Text>
            </View>
          )}
          {isStable && (
            <View style={[styles.badge, styles.stableBadge]}>
              <Text style={styles.stableBadgeTxt}>♥ Stable</Text>
            </View>
          )}
          {/* AC, movement, and passive stats — what a DM could reasonably
              observe at a glance. Shown regardless of the visibility rule. */}
          <View style={styles.badge}>
            <Text style={styles.badgeLbl}>AC</Text>
            <Text style={styles.badgeVal}>{derived.ac}</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeLbl}>Spd</Text>
            <Text style={styles.badgeVal}>{derived.speed}</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeLbl}>PP</Text>
            <Text style={styles.badgeVal}>{derived.passivePerception}</Text>
          </View>
          {derived.passiveInsight !== undefined && (
            <View style={styles.badge}>
              <Text style={styles.badgeLbl}>Ins</Text>
              <Text style={styles.badgeVal}>{derived.passiveInsight}</Text>
            </View>
          )}
          {derived.passiveInvestigation !== undefined && (
            <View style={styles.badge}>
              <Text style={styles.badgeLbl}>PI</Text>
              <Text style={styles.badgeVal}>{derived.passiveInvestigation}</Text>
            </View>
          )}
          {wildShapeState?.active && (
            <View style={[styles.badge, styles.wildShapeBadge]}>
              <Text style={styles.wildShapeBadgeTxt}>🐾 {findBeastForm(wildShapeState.formId)?.name ?? 'Another form'}</Text>
            </View>
          )}
        </View>
      </View>

      {/* HP bar — always visible, same reasoning as AC/movement/passives above.
          Shows the beast's HP pool while Wild Shaped, real HP otherwise. */}
      <View style={styles.hpRow}>
        <View style={styles.hpBarOuter}>
          <View style={[styles.hpBarFill, {
            width: `${Math.round(Math.max(0, Math.min(1, hpPct)) * 100)}%` as any,
            backgroundColor: hpColor,
          }]} />
        </View>
        <Text style={styles.hpTxt}>{hpCurrent}/{hpMax}{resources.hp.temp > 0 ? ` +${resources.hp.temp} temp` : ''}</Text>
      </View>

      {/* What the DM needs to run encounters, always shown (since 2026-10-10); the dmFullStatVisibility house rule
          gates the full stat blocks in the character view, not this card. */}
      {(
        <>
          {/* Conditions + Concentration + Exhaustion */}
          <View style={styles.condRow}>
            {conditionMonitor.exhaustion > 0 && (
              <View style={[styles.condPill, styles.exhaustionPill]}>
                <Text style={styles.condTxt}>😩 Exhaustion {conditionMonitor.exhaustion}</Text>
              </View>
            )}
            {conditions.map(c => (
              <View key={c.id} style={styles.condPill}>
                <Text style={styles.condTxt}>{conditionName(c.id, entity.rulesetId)}</Text>
              </View>
            ))}
            {concentrating && (
              <View style={[styles.condPill, styles.concPill]}>
                <Text style={styles.condTxt}>⟳ {concentrating}</Text>
              </View>
            )}
            {conditions.length === 0 && !concentrating && conditionMonitor.exhaustion === 0 && (
              <Text style={styles.noCondTxt}>No conditions</Text>
            )}
          </View>

          {hasDefenses && (
            <View style={styles.condRow} accessibilityLabel="Defenses">
              {defenses.resistances.length > 0 && <View style={styles.condPill}><Text style={styles.condTxt}>Resists {defenses.resistances.join(', ')}</Text></View>}
              {defenses.immunities.length > 0 && <View style={styles.condPill}><Text style={styles.condTxt}>Immune {defenses.immunities.join(', ')}</Text></View>}
              {defenses.vulnerabilities.length > 0 && <View style={[styles.condPill, styles.exhaustionPill]}><Text style={styles.condTxt}>Vulnerable {defenses.vulnerabilities.join(', ')}</Text></View>}
              {defenses.conditionImmunities.length > 0 && <View style={styles.condPill}><Text style={styles.condTxt}>Cannot be {defenses.conditionImmunities.join(', ')}</Text></View>}
              {defenses.critsNegated && <View style={styles.condPill}><Text style={styles.condTxt}>Crits are normal hits</Text></View>}
            </View>
          )}
          {activeEffects.length > 0 && (
            <View style={styles.condRow} accessibilityLabel="Running effects">
              {activeEffects.map((x, i) => <View key={`${x}_${i}`} style={[styles.condPill, styles.concPill]}><Text style={styles.condTxt}>{x}</Text></View>)}
            </View>
          )}

          {/* Spell slots — compact per-tier pips, same visual language as the
              resource pips below. Only tiers the entity actually has (total
              > 0) are shown; pact slots (Warlock etc.) get their own row
              since they recover independently on a short rest. */}
          {spellTiers.length > 0 && (
            <View style={styles.resourcePips}>
              {spellTiers.map(s => (
                <View key={s.tier} style={styles.pipGroup}>
                  <Text style={styles.pipLabel}>L{s.tier}</Text>
                  <View style={styles.pips}>
                    {/* Same fill convention as the resource pips below: filled
                        = still available (i < remaining), empty = spent. */}
                    {Array.from({ length: s.total }).map((_, i) => (
                      <View key={i} style={[styles.pip, i >= s.total - s.used && styles.pipEmpty]} />
                    ))}
                  </View>
                </View>
              ))}
              {pactSlot && (
                <View style={styles.pipGroup}>
                  <Text style={styles.pipLabel}>Pact</Text>
                  <View style={styles.pips}>
                    {Array.from({ length: pactSlot.total }).map((_, i) => (
                      <View key={i} style={[styles.pip, i >= pactSlot.total - pactSlot.used && styles.pipEmpty]} />
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Resource pips */}
          {keyResources.length > 0 && (
            <View style={styles.resourcePips}>
              {keyResources.map(r => (
                <View key={r.id} style={styles.pipGroup}>
                  <Text style={styles.pipLabel}>{r.name}</Text>
                  <View style={styles.pips}>
                    {Array.from({ length: r.maximum }).map((_, i) => (
                      <View key={i} style={[styles.pip, i >= r.current && styles.pipEmpty]} />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {/* DM-CLAIM-PC-1: a DM can already open any party character's real
          player sheet (app/sheet/[id].tsx) directly — it has no isDm gate,
          and isDm itself is derived from the active campaign, never from
          which screen is open, so tapping this never affects DM status or
          tools. What was actually missing was any DISCOVERABLE way to do
          it — tapping the card itself always opened the DM-tools view
          (app/dm/character/[id].tsx). This is a separate, explicit
          affordance for "optionally control this PC," matching the
          required "keep DM role and character control as separate
          concepts" (never make the DM count as a normal player). */}
      <Pressable style={styles.playBtn} onPress={onPlay}>
        <Text style={styles.playBtnTxt}>▶ Play as {identity.name || 'this character'}</Text>
      </Pressable>
    </Pressable>
  );
}

// ── DM Dashboard ──────────────────────────────────────────────────────────────

export default function DmDashboard() {
  const router         = useRouter();
  const safeGoBack     = useSafeGoBack('/(tabs)');
  const isDm           = useCampaignStore(s => s.isDm);
  const activeCampaign = useCampaignStore(s => s.activeCampaign);
  const updateCampaign = useCampaignStore(s => s.updateCampaign);
  const installedPacks = useInstalledPacks(s => s.packs);
  const lastExport = usePrepStore(s => s.lastExport);
  const characters     = useCharacterStore(s => s.characters);
  const rules          = useCharacterStore(s => s.rules);
  const showFull       = dmFullStatVisibility(rules);
  const [endSessionOpen, setEndSessionOpen] = useState(false);
  const [endSummary, setEndSummary] = useState('');

  const session = activeCampaign ? activeSession(activeCampaign) : null;

  function handleStartSession() {
    if (!activeCampaign) return;
    void updateCampaign(activeCampaign.id, c => startSession(c));
  }
  function handleEndSession() {
    if (!activeCampaign) return;
    void updateCampaign(activeCampaign.id, c => endSession(c, endSummary));
    setEndSummary('');
    setEndSessionOpen(false);
  }

  // Guard: only DMs see this screen
  if (!isDm) {
    return <PageNotice text="DM access only." onBack={safeGoBack} />;
  }

  const partyChars = activeCampaign
    ? characters.filter(c => activeCampaign.characterIds.includes(c.id))
    : characters; // fallback: show all characters

  function handleStartEncounter() {
    if (partyChars.length === 0) {
      Alert.alert('No characters', 'Add characters to the campaign first.');
      return;
    }
    router.push('/dm/encounter');
  }


  /** Writes the campaign's prep to a file, full or blocked; "Update export" writes it again one revision higher. */
  async function writePrep(view: 'full' | 'blocked') {
    if (!activeCampaign) return;
    try {
      const file = await prepFileFor(activeCampaign.id, view);
      if ('refused' in file) { Alert.alert('Not exported', file.refused); return; }
      await sharePrepFile(file.text, file.filename);
    } catch (e: unknown) {
      Alert.alert('Not exported', (e as Error)?.message ?? 'Something went wrong.');
    }
  }
  function exportPrep() {
    Alert.alert(
      'Export session prep',
      'Full: whoever opens the file can read it. Blocked: the app keeps it locked until that device is this campaign\'s DM. The file is not encrypted either way.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Blocked', onPress: () => void writePrep('blocked') },
        { text: 'Full', onPress: () => void writePrep('full') },
      ],
    );
  }
  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={safeGoBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>DM Dashboard</Text>
        {activeCampaign && (
          <Text style={styles.campaignName}>{activeCampaign.name}</Text>
        )}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Session lifecycle (item 14) — start/end a real-world play
            session. Builds on the existing Campaigns-tab session log
            rather than a separate concept — see engine/sessionLog.ts. */}
        {activeCampaign && (
          <View style={styles.sessionCard}>
            {session ? (
              <>
                <Text style={styles.sessionActiveTxt}>🟢 Session in progress</Text>
                <Text style={styles.sessionSub}>
                  Started {new Date(session.startedAt!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {session.attendedCharacterIds ? ` · ${session.attendedCharacterIds.length} in party` : ''}
                </Text>
                <Pressable style={styles.sessionEndBtn} onPress={() => setEndSessionOpen(true)}>
                  <Text style={styles.sessionEndBtnTxt}>⏹ End Session</Text>
                </Pressable>
              </>
            ) : (
              <Pressable style={styles.sessionStartBtn} onPress={handleStartSession}>
                <Text style={styles.sessionStartBtnTxt}>▶ Start Session</Text>
              </Pressable>
            )}
          </View>
        )}

        <Modal visible={endSessionOpen} transparent animationType="fade" onRequestClose={() => setEndSessionOpen(false)}>
          <PopupCard backdrop={styles.sessionModalBackdrop} card={styles.sessionModalSheet}>
            <Text style={styles.sessionModalTitle}>End Session</Text>
            <TextInput
              style={styles.sessionModalInput}
              value={endSummary}
              onChangeText={setEndSummary}
              placeholder="What happened this session? (optional)"
              placeholderTextColor={Colors.textDim}
              multiline
              textAlignVertical="top"
              autoFocus
            />
            <View style={styles.sessionModalBtns}>
              <Pressable style={styles.sessionModalCancel} onPress={() => setEndSessionOpen(false)}>
                <Text style={styles.sessionModalCancelTxt}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.sessionModalConfirm} onPress={handleEndSession}>
                <Text style={styles.sessionModalConfirmTxt}>End Session</Text>
              </Pressable>
            </View>
          </PopupCard>
        </Modal>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={styles.sectionLabel}>Party ({partyChars.length})</Text>
          {!showFull && (
            <Text style={styles.restrictedNote}>Full stat blocks off — see Campaign Settings</Text>
          )}
        </View>

        {partyChars.length > 0 && <HiddenCheckPanel party={partyChars} />}

        {partyChars.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTxt}>
              No characters in this campaign.
            </Text>
          </View>
        ) : (
          partyChars.map(c => (
            <PartyCard
              key={c.id}
              entity={c}
              lockIssue={campaignRulesetNotice(activeCampaign!, c)}
              notAllowed={campaignNotAllowed(c, installedPacks).find(n => n.campaignId === activeCampaign!.id)?.rows.map(r => r.name).join(', ')}
              onPress={() => router.push(`/dm/character/${c.id}`)}
              onPlay={() => router.push(`/sheet/${c.id}`)}
            />
          ))
        )}

        <Pressable style={styles.encounterBtn} onPress={handleStartEncounter}>
          <Text style={styles.encounterBtnTxt}>⚔️ Start Encounter</Text>
        </Pressable>
        <Pressable style={[styles.encounterBtn, styles.libraryBtn]} onPress={() => router.push('/dm/encounters')}>
          <Text style={[styles.encounterBtnTxt, styles.libraryBtnTxt]}>📋 Encounter Library</Text>
        </Pressable>
        <Pressable style={[styles.encounterBtn, styles.libraryBtn]} onPress={() => router.push('/dm/monsters')}>
          <Text style={[styles.encounterBtnTxt, styles.libraryBtnTxt]}>🐉 Monster Library</Text>
        </Pressable>
        {/* the campaign's prep as a .grimoire-prep file for another device (decision 3 of 2026-11-25) */}
        <Pressable style={[styles.encounterBtn, styles.libraryBtn]} testID="dm-export-prep" onPress={() => exportPrep()}>
          <Text style={[styles.encounterBtnTxt, styles.libraryBtnTxt]}>📤 Export session prep</Text>
        </Pressable>
        {lastExport?.campaignId === activeCampaign?.id && (
          <Pressable style={[styles.encounterBtn, styles.libraryBtn]} testID="dm-update-export" onPress={() => void writePrep(lastExport!.view)}>
            <Text style={[styles.encounterBtnTxt, styles.libraryBtnTxt]}>🔁 Update export ({lastExport!.view})</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },

  header: {
    backgroundColor: Colors.surfaceHigh,
    paddingTop: Spacing.xl + 8, paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn:      { alignSelf: 'flex-start', marginBottom: 4 },
  backTxt:      { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title:        { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  campaignName: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },

  scroll:       { flex: 1 },
  content:      { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  sectionLabel: { fontSize: FontSize.lg, fontFamily: Fonts.display, color: Colors.textPrimary, },
  restrictedNote: { fontSize: FontSize.xs, color: Colors.textDim, fontStyle: 'italic' },

  sessionCard: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.surfaceHigh,
    padding: Spacing.md, alignItems: 'center', gap: 4,
  },
  sessionActiveTxt: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.green },
  sessionSub:        { fontSize: FontSize.xs, color: Colors.textDim },
  sessionStartBtn: {
    backgroundColor: Colors.green + '22', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.green + '66',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm,
  },
  sessionStartBtnTxt: { fontSize: FontSize.md, color: Colors.green, fontWeight: FontWeight.bold },
  sessionEndBtn: {
    backgroundColor: Colors.red + '22', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.red + '66',
    paddingHorizontal: Spacing.md, paddingVertical: 6, marginTop: 4,
  },
  sessionEndBtnTxt: { fontSize: FontSize.sm, color: Colors.red, fontWeight: FontWeight.bold },

  sessionModalBackdrop: { flex: 1, backgroundColor: '#000000cc', justifyContent: 'center', padding: Spacing.md },
  sessionModalSheet: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg,
    padding: Spacing.md, gap: Spacing.sm,
  },
  sessionModalTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  sessionModalInput: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.sm, color: Colors.textPrimary, minHeight: 90,
  },
  sessionModalBtns: { flexDirection: 'row', gap: Spacing.sm },
  sessionModalCancel: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, alignItems: 'center',
  },
  sessionModalCancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold },
  sessionModalConfirm: { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  sessionModalConfirmTxt: { color: Colors.bg, fontWeight: FontWeight.bold },

  partyCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.surface,
    padding: Spacing.md, gap: Spacing.sm,
  },
  partyCardDead: {
    borderColor: Colors.red + '88',
    backgroundColor: Colors.red + '0c',
  },
  cardTop:   { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, justifyContent: 'space-between', alignItems: 'flex-start' },   // the numbers go under a long name
  cardName:  { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  cardSub:   { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  cardBadges:{ flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap', justifyContent: 'flex-end' },
  badge: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm, paddingVertical: 2, alignItems: 'center',
  },
  badgeLbl: { fontSize: FontSize.xs, color: Colors.textDim },
  badgeVal: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  deathBadge:    { backgroundColor: Colors.red + '33', borderWidth: 1, borderColor: Colors.red },
  deathBadgeTxt: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.red },
  dyingBadge:    { backgroundColor: Colors.red + '22', borderWidth: 1, borderColor: Colors.red + '77' },
  dyingBadgeTxt: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.red },
  stableBadge:    { backgroundColor: Colors.green + '22', borderWidth: 1, borderColor: Colors.green + '77' },
  stableBadgeTxt: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.green },
  wildShapeBadge:    { backgroundColor: Colors.green + '22', borderWidth: 1, borderColor: Colors.green + '77' },
  wildShapeBadgeTxt: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.green, textTransform: 'capitalize' },

  hpRow:     { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  hpBarOuter:{ flex: 1, height: 6, backgroundColor: Colors.border, borderRadius: Radius.md, overflow: 'hidden' },
  hpBarFill: { height: '100%', borderRadius: Radius.md },
  hpTxt:     { fontSize: FontSize.sm, color: Colors.textSecondary, width: 70, textAlign: 'right' },

  playBtn: {
    marginTop: Spacing.sm, alignSelf: 'flex-start',
    backgroundColor: Colors.gold + '22', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.gold + '66',
    paddingHorizontal: Spacing.sm, paddingVertical: 4,
  },
  playBtnTxt: { fontSize: FontSize.xs, color: Colors.gold, fontWeight: FontWeight.bold },

  condRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  condPill: {
    backgroundColor: Colors.purple + '33', borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: 2,
    borderWidth: 1, borderColor: Colors.purple + '66',
  },
  concPill:   { backgroundColor: Colors.blue + '33', borderColor: Colors.blue + '66' },
  exhaustionPill: { backgroundColor: Colors.gold + '22', borderColor: Colors.gold + '66' },
  condTxt:    { fontSize: FontSize.xs, color: Colors.textPrimary, textTransform: 'capitalize' },
  noCondTxt:  { fontSize: FontSize.xs, color: Colors.textDim, fontStyle: 'italic' },

  resourcePips:{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  pipGroup:    { gap: 2 },
  pipLabel:    { fontSize: FontSize.xs, color: Colors.textDim },
  pips:        { flexDirection: 'row', gap: 3 },
  pip:         { width: 8, height: 8, borderRadius: Radius.full, backgroundColor: Colors.gold },
  pipEmpty:    { backgroundColor: Colors.border },

  emptyCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.surface, padding: Spacing.lg,
    alignItems: 'center',
  },
  emptyTxt: { color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },

  encounterBtn: {
    backgroundColor: Colors.red, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center',
    marginTop: Spacing.md,
  },
  encounterBtnTxt: { textAlign: 'center', color: Colors.onAccent, fontWeight: FontWeight.bold, fontSize: FontSize.lg },
  libraryBtn: { backgroundColor: Colors.surfaceHigh, borderWidth: 1, borderColor: Colors.gold },
  libraryBtnTxt: { color: Colors.textPrimary },   // onAccent is for the filled button: on this one it could not be read
});
