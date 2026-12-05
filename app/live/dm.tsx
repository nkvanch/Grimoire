// app/live/dm.tsx
// DM LIVE SESSION — the operational cockpit for running a campaign live (DM_SCREEN_SPEC.md).
// Requires the DM capability (assigned by the Host); being the Host is not enough. Prepared
// content stays inert until activated here. Secret effect identity is joined in from the DM's
// local vault and never leaves this device.
//
// Phase 1 (reorganize into tabs, Party Dashboard fast actions, session overview, alerts queue,
// campaign rules quick panel, DM-only notes), Phase 2 (initiative/turn tracking) and Phase 3
// (Quick Override, monster visibility controls, player-to-player visibility / "Public Persona",
// rule suggestions, and Rewards) are all done. Full character data isn't available here either —
// only what a Player's device reports (ReportedCharacter.summary: name/hp/maxHp/ac) — so "DM
// Character View" is scoped to that, not a full sheet mirror; disclosed inline rather than
// silently pretending otherwise.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSessionRuntime } from '../../src/session/runtime';
import { getSessionRuntime } from '../../src/store/sessionRuntime';
import { CampaignPrep, CampaignPrepRules, DEFAULT_PREP_RULES, NoteCategory, PrepEncounter } from '../../src/session/prep';
import { addNote, describeDuration, describeEffectComponent, describeNoteCategory, removeItem } from '../../src/session/prepEdit';
import { describeChanges, describeRewardKind, describeSessionLogKind } from '../../src/session/roles';
import { RewardKind, SessionLogKind } from '../../src/session/types';
import { hiddenCheckFromVitals, hiddenCheckLine, PassiveKind } from '../../src/session/liveAwareness';
import { LiveScreen, Section, Card, Btn, Chip, Field, Row, Badge, Muted, Body, NotCapable, SESSION_ENDED_NOTICE } from '../../src/components/live/LiveUi';
import { RoomCodeCard } from '../../src/components/live/RoomCodeCard';
import { codeFromAddress } from '../../src/components/live/LiveSessionStatus';
import { Alert } from '../../src/utils/alert';
import { QuickOverrideForm } from '../../src/components/live/QuickOverrideForm';
import { ActiveEncounterPanel } from '../../src/components/live/ActiveEncounterPanel';
import { PlayerPreviewPanel } from '../../src/components/live/PlayerPreviewPanel';
import { EffectCard } from '../../src/components/live/EffectCard';
import { PartySection } from '../../src/components/live/dm/PartySection';
import { SessionPrepSection } from '../../src/components/live/dm/SessionPrepSection';
import { TakeoverCard } from '../../src/components/live/TakeoverCard';
import { usePartyPanelState } from '../../src/components/live/dm/usePartyPanelState';
import { campaignRulesetNotice } from '../../src/engine/campaignLock';

type Tab = 'dashboard' | 'encounter' | 'effects' | 'requests' | 'suggestions' | 'rewards' | 'notes';
const REWARD_KINDS: RewardKind[] = ['homebrew_feature', 'resource', 'proficiency', 'reward_tier', 'permanent_modifier', 'campaign_boon'];
const SESSION_LOG_KINDS: SessionLogKind[] = ['major_event', 'encounter_outcome', 'npc_death', 'quest_outcome', 'reward', 'milestone', 'rule_change', 'custom_note'];
const NOTE_CATEGORIES: NoteCategory[] = ['session', 'encounter', 'player', 'monster', 'reminder'];
export default function DmLiveScreen() {
  const router = useRouter();
  const rt = useSessionRuntime();
  const runtime = getSessionRuntime();
  const peer = runtime.currentPeer;
  const [tab, setTab] = useState<Tab>('dashboard');
  const [campaigns, setCampaigns] = useState<{ campaignId: string; name: string; campaignRevision: number }[]>([]);
  const [prep, setPrep] = useState<CampaignPrep | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const [applyingFx, setApplyingFx] = useState<string | null>(null);
  const party = usePartyPanelState();
  const [checkKind, setCheckKind] = useState<PassiveKind>('perception');
  const [checkValue, setCheckValue] = useState('');
  const [noteText, setNoteText] = useState('');
  const [quickOverrideOpen, setQuickOverrideOpen] = useState(false);
  const [modifyingSuggestion, setModifyingSuggestion] = useState<string | null>(null);
  const [modifyText, setModifyText] = useState('');
  const [grantingReward, setGrantingReward] = useState(false);
  const [rewardTarget, setRewardTarget] = useState<string | null>(null);
  const [rewardKind, setRewardKind] = useState<RewardKind>('homebrew_feature');
  const [rewardLabel, setRewardLabel] = useState('');
  const [rewardDescription, setRewardDescription] = useState('');
  const [rewardTierTrack, setRewardTierTrack] = useState('');
  const [addingLogEntry, setAddingLogEntry] = useState(false);
  const [logEntryKind, setLogEntryKind] = useState<SessionLogKind>('major_event');
  const [logEntryText, setLogEntryText] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteCategory>('session');
  const [noteSubject, setNoteSubject] = useState('');
  const [noteFilter, setNoteFilter] = useState<NoteCategory | null>(null);
  const [newCombatVariant, setNewCombatVariant] = useState('');
  const [previewAs, setPreviewAs] = useState<string | null>(null);
  // The prepared encounter the DM most recently activated — threaded into the live panel purely
  // local to this device so its dmNotes/combatant dmNotes (never sent over the wire) can surface
  // during play without any wire change. Only one encounter is assumed active at a time (same
  // assumption the Dashboard's own `activeEncounter` already makes); a reconnect/remount loses
  // this and the bonus notes just stop showing until the DM starts an encounter again — disclosed,
  // not silently papered over.
  const [lastActivatedPrepEncounter, setLastActivatedPrepEncounter] = useState<PrepEncounter | null>(null);

  const linked = rt.view?.campaign?.campaignId ?? null;

  useEffect(() => { void runtime.prep.list().then(setCampaigns); }, [runtime]);
  useEffect(() => {
    if (linked) void runtime.prep.load(linked).then(setPrep);
    else setPrep(null);
  }, [linked, runtime, rt.version]);

  if (!rt.capabilities.includes('dm') || !peer) {
    return (
      <LiveScreen title="DM">
        <NotCapable needs="the DM" />
        <Btn label="Open DM preparation (offline)" kind="ghost" onPress={() => router.push('/live/prepare')} />
      </LiveScreen>
    );
  }

  const view = rt.view;
  const participants = Object.values(view?.participants ?? {});
  const players = participants.filter(p => p.capabilities.includes('player'));
  const nameOf = (id: string) => view?.participants[id]?.nickname ?? id;
  const isHost = rt.capabilities.includes('host');
  const hostParticipant = participants.find(p => p.capabilities.includes('host'));
  const joinedRoomCode = !isHost ? codeFromAddress(rt.address) : null;
  const run = (fn: () => unknown) => {
    try { void Promise.resolve(fn()).catch((e: Error) => Alert.alert('Not sent', e.message)); }
    catch (e) { Alert.alert('Not sent', (e as Error).message); }
  };
  const toggleTarget = (id: string) => setTargets(t => t.includes(id) ? t.filter(x => x !== id) : [...t, id]);
  // DM_SCREEN_SPEC.md item 11's quick panel — edits the offline CampaignPrep then immediately
  // re-links it so the change takes effect live right away, matching "rules likely to change
  // during play" rather than requiring a trip to DM Preparation + a manual re-link.
  const rules = prep?.rules ?? DEFAULT_PREP_RULES;
  const updateRules = (patch: Partial<CampaignPrepRules>) => {
    if (!prep) return;
    void runtime.prep.edit(prep.campaignId, p => ({ ...p, rules: { ...(p.rules ?? DEFAULT_PREP_RULES), ...patch } }))
      .then(next => { setPrep(next); if (linked === next.campaignId) run(() => peer.selectCampaign(next.campaignId)); });
  };
  const offline = rt.status !== 'connected';

  const requests = Object.values(view?.requests ?? {});
  const pendingRequests = requests.filter(r => r.status === 'PENDING');
  const staleRequests = pendingRequests.filter(r => r.staleAgainst !== null);
  const dueEffects = peer.dmEffects().flatMap(e => Object.values(e.effect.applications).filter(a => a.state === 'DUE_TO_END'));
  const disconnectedPlayers = players.filter(p => !p.connected);
  const activeEncounter = Object.values(view?.encounters ?? {}).find(e => e.active) ?? null;
  const ruleSuggestions = Object.values(view?.ruleSuggestions ?? {});
  const pendingSuggestions = ruleSuggestions.filter(s => s.status === 'PENDING');
  const rewards = Object.values(view?.rewards ?? {});
  const pendingRewards = rewards.filter(r => r.status === 'PENDING');
  const zeroHpPlayers = Object.values(view?.characters ?? {}).filter(c => c.summary.hp <= 0);
  // a character on another rules version than the linked campaign: allowed, and the DM is told (the decision of 2026-11-25)
  const otherVersion = Object.values(view?.characters ?? {})
    .map(c => ({ id: c.participantId, name: c.summary.name, notice: campaignRulesetNotice(view?.campaign ?? {}, c) }))
    .filter(c => c.notice);
  // held content the linked campaign does not allow: still usable, and the DM is told (decision 8 of 2026-11-25)
  const notAllowedHere = Object.values(view?.characters ?? {}).filter(c => (c.notAllowed?.length ?? 0) > 0);

  const alertCount = pendingRequests.length + dueEffects.length + disconnectedPlayers.length + pendingSuggestions.length + pendingRewards.length + zeroHpPlayers.length + otherVersion.length + notAllowedHere.length;

  const dmPeer = peer;    // narrowed non-null above; re-bound so nested arrow functions keep that narrowing

  return (
    <LiveScreen title="DM" subtitle={view?.campaign ? `Campaign: ${view.campaign.name}` : 'No campaign linked yet'}>
      <TakeoverCard />
      <Card testID="dm-status">
        <Row wrap>
          <Badge label={rt.status} tone={offline ? 'warn' : 'good'} />
          <Badge label={`revision ${view?.revision ?? 0}`} />
          {view?.ended && <Badge label="session ended" tone="bad" />}
          {alertCount > 0 && <Badge label={`${alertCount} need${alertCount === 1 ? 's' : ''} attention`} tone="warn" />}
          {activeEncounter && <Badge label={`⚔ ${activeEncounter.name}`} tone="good" />}
        </Row>
        {view?.ended && !isHost && <Muted>{SESSION_ENDED_NOTICE}</Muted>}
        {offline && !view?.ended && <Muted>You are disconnected. Your preparation is safe on this device; reconnect to keep playing.</Muted>}
        {offline && rt.mode === 'joined' && !view?.ended && <Btn small label="Reconnect" kind="ghost" onPress={() => { void runtime.reconnect(); }} testID="dm-reconnect" />}
        <Muted>Players: {players.map(p => `${p.nickname}${p.connected ? '' : ' (offline)'}`).join(', ') || 'none yet'}</Muted>
        {!isHost && !!hostParticipant && <Muted>Host: {hostParticipant.nickname}{hostParticipant.connected ? '' : ' (disconnected)'}</Muted>}
        {!!rt.roomCode && <RoomCodeCard code={rt.roomCode} />}
        {!!joinedRoomCode && <Muted>Room: {joinedRoomCode}</Muted>}
        {isHost && <Btn small kind="ghost" label="Open Host view" onPress={() => router.push('/live/host')} testID="dm-open-host" />}
      </Card>

      <Row wrap>
        {(['dashboard', 'encounter', 'effects', 'requests', 'suggestions', 'rewards', 'notes'] as Tab[]).map(t => (
          <Chip key={t} label={t === 'dashboard' ? 'Dashboard' : t[0].toUpperCase() + t.slice(1)} active={tab === t} onPress={() => setTab(t)} testID={`dm-tab-${t}`} />
        ))}
      </Row>

      {tab === 'dashboard' && (
        <>
          {alertCount > 0 && (
            <Section title="Needs attention">
              {pendingRequests.length > 0 && <Muted>• {pendingRequests.length} pending request{pendingRequests.length === 1 ? '' : 's'}{staleRequests.length > 0 ? ` (${staleRequests.length} stale)` : ''}</Muted>}
              {dueEffects.length > 0 && <Muted>• {dueEffects.length} effect{dueEffects.length === 1 ? '' : 's'} due to end</Muted>}
              {disconnectedPlayers.length > 0 && <Muted>• {disconnectedPlayers.map(p => p.nickname).join(', ')} disconnected</Muted>}
              {pendingSuggestions.length > 0 && <Muted>• {pendingSuggestions.length} rule suggestion{pendingSuggestions.length === 1 ? '' : 's'} pending</Muted>}
              {pendingRewards.length > 0 && <Muted>• {pendingRewards.length} reward{pendingRewards.length === 1 ? '' : 's'} awaiting response</Muted>}
              {zeroHpPlayers.length > 0 && <Muted>• {zeroHpPlayers.map(c => c.summary.name).join(', ')} at 0 HP</Muted>}
              {otherVersion.map(c => <Muted key={c.id}>• {c.name}: {c.notice}</Muted>)}
              {notAllowedHere.map(c => <Muted key={`na-${c.participantId}`}>• {c.summary.name}: Not allowed in this campaign: {(c.notAllowed ?? []).map(r => r.name).join(', ')}</Muted>)}
            </Section>
          )}

          <Section title="Quick Override" hint="A one-off exception without rewriting campaign rules — always shows as 'DM Override' to whoever sees it.">
            {quickOverrideOpen ? (
              <QuickOverrideForm players={players} offline={offline} peer={dmPeer} run={run} onDone={() => setQuickOverrideOpen(false)} />
            ) : (
              <Btn small label="+ Quick Override" onPress={() => setQuickOverrideOpen(true)} testID="dm-quick-override-open" />
            )}
          </Section>

          <SessionPrepSection view={view} peer={dmPeer} offline={offline} />

          <Section title="Campaign" hint="Link one of your prepared campaigns to this Host's session. Nothing prepared becomes live by linking.">
            {campaigns.length === 0 && (
              <Card tone="warn"><Body>No prepared campaigns yet.</Body>
                <Btn small label="Open DM preparation" onPress={() => router.push('/live/prepare')} testID="dm-open-prepare" /></Card>
            )}
            {campaigns.map(c => (
              <Card key={c.campaignId} testID={`dm-campaign-${c.name}`}>
                <Row wrap><Body bold>{c.name}</Body>{linked === c.campaignId && <Badge label="linked" tone="good" />}<Muted>prep rev {c.campaignRevision}</Muted></Row>
                <Btn small label={linked === c.campaignId ? 'Re-link (send latest policy)' : 'Use this campaign'} disabled={offline}
                  onPress={() => run(() => peer.selectCampaign(c.campaignId))} testID={`dm-link-${c.name}`} />
              </Card>
            ))}
          </Section>

          {view?.campaign && (
            <Section title="Campaign rules" hint="Quick toggles for what's likely to change mid-session — content bans/ruleset/level cap still live in DM Preparation.">
              <Card>
                <Muted>Ruleset: {view.campaign.rulesetId ?? 'any'}</Muted>
                <Muted>Max level: {view.campaign.maxLevel ?? 'uncapped'}</Muted>
                <Muted>Banned packs: {view.campaign.bannedPackIds.length} · Banned subclasses: {view.campaign.bannedSubclassIds.length} · Required packs: {view.campaign.requiredPacks.length}</Muted>

                <Muted>Default monster visibility for new combatants:</Muted>
                <Row wrap>
                  {(['hidden', 'minimal', 'standard', 'full'] as const).map(p => (
                    <Chip key={p} label={p === 'full' ? 'Full Reveal' : p[0].toUpperCase() + p.slice(1)} active={rules.monsterHpVisibilityDefault === p}
                      onPress={() => updateRules({ monsterHpVisibilityDefault: p })} testID={`dm-rules-monsterviz-${p}`} />
                  ))}
                </Row>

                <Row wrap>
                  <Muted>Rule suggestions:</Muted>
                  <Chip label="Enabled" active={rules.ruleSuggestionsEnabled} onPress={() => updateRules({ ruleSuggestionsEnabled: true })} testID="dm-rules-suggestions-on" />
                  <Chip label="Disabled" active={!rules.ruleSuggestionsEnabled} onPress={() => updateRules({ ruleSuggestionsEnabled: false })} testID="dm-rules-suggestions-off" />
                </Row>

                <Row wrap>
                  <Muted>Permanent DM rewards:</Muted>
                  <Chip label="Needs approval" active={!rules.permanentRewardsAutomatic} onPress={() => updateRules({ permanentRewardsAutomatic: false })} testID="dm-rules-rewards-approval" />
                  <Chip label="Automatic" active={rules.permanentRewardsAutomatic} onPress={() => updateRules({ permanentRewardsAutomatic: true })} testID="dm-rules-rewards-auto" />
                </Row>

                <Row wrap>
                  <Muted>Free Edit (informational only — not enforced here, see the sheet screen):</Muted>
                  <Chip label="Allowed" active={rules.freeEditAllowed} onPress={() => updateRules({ freeEditAllowed: true })} testID="dm-rules-freeedit-on" />
                  <Chip label="Locked" active={!rules.freeEditAllowed} onPress={() => updateRules({ freeEditAllowed: false })} testID="dm-rules-freeedit-off" />
                </Row>

                <Row wrap>
                  <Muted>Homebrew approval (informational only — enforced at pack-install time):</Muted>
                  <Chip label="Required" active={rules.homebrewNeedsApproval} onPress={() => updateRules({ homebrewNeedsApproval: true })} testID="dm-rules-homebrew-required" />
                  <Chip label="Not required" active={!rules.homebrewNeedsApproval} onPress={() => updateRules({ homebrewNeedsApproval: false })} testID="dm-rules-homebrew-free" />
                </Row>

                <Muted>Combat variants (table-resolved reminders, e.g. "Flanking: advantage"):</Muted>
                {rules.combatVariants.map((v, i) => (
                  <Row wrap key={i}>
                    <Body>{v}</Body>
                    <Btn small kind="danger" label="Remove" onPress={() => updateRules({ combatVariants: rules.combatVariants.filter((_, j) => j !== i) })} testID={`dm-rules-variant-remove-${i}`} />
                  </Row>
                ))}
                <Row wrap>
                  <Field label="New variant" value={newCombatVariant} onChangeText={setNewCombatVariant} placeholder="Flanking: advantage" testID="dm-rules-variant-text" />
                  <Btn small label="Add" disabled={!newCombatVariant.trim()} testID="dm-rules-variant-add"
                    onPress={() => { updateRules({ combatVariants: [...rules.combatVariants, newCombatVariant.trim()] }); setNewCombatVariant(''); }} />
                </Row>

                <Row wrap>
                  <Btn small kind="ghost" label="Edit in DM Preparation" onPress={() => router.push('/live/prepare')} testID="dm-edit-policy" />
                  <Btn small kind="danger" label="Disconnect campaign" disabled={offline} testID="dm-unlink-campaign"
                    onPress={() => Alert.alert('Disconnect campaign?', 'The room stays open; only the attached campaign rules are cleared.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Disconnect', style: 'destructive', onPress: () => run(() => peer.unlinkCampaign()) },
                    ])} />
                </Row>
              </Card>
            </Section>
          )}

          <PartySection view={view} peer={dmPeer} requests={requests} rewards={rewards} nameOf={nameOf} offline={offline} run={run} party={party} />

          <Section title="Hidden check" hint="Compare a Stealth total or a DC against the party's passive scores without asking the table. Only you see this.">
            <Row wrap>
              {(['perception', 'investigation', 'insight'] as PassiveKind[]).map(k => (
                <Chip key={k} label={k[0].toUpperCase() + k.slice(1)} active={checkKind === k} onPress={() => setCheckKind(k)} testID={`dm-check-${k}`} />
              ))}
            </Row>
            <Field label="Stealth total or DC" value={checkValue} onChangeText={t => setCheckValue(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" testID="dm-check-value" />
            {(() => {
              const v = parseInt(checkValue, 10);
              if (!Number.isFinite(v)) return null;
              const rows = hiddenCheckFromVitals(Object.values(view?.characters ?? {}), checkKind, v);
              return (
                <>
                  <Body bold>{hiddenCheckLine(rows, checkKind, v)}</Body>
                  {rows.map(r => (
                    <Muted key={r.participantId}>{r.name}: {r.passive === null ? 'not reported' : `${r.passive} (${(r.margin ?? 0) >= 0 ? '+' : ''}${r.margin})`}</Muted>
                  ))}
                </>
              );
            })()}
          </Section>

          <Section title="Preview as Player" hint="Shows exactly what this player's device has right now: their own view of the table, worked out from the same state you see. You cannot act as them from here.">
            <Row wrap>
              {players.map(p => (
                <Chip key={p.id} label={p.nickname} active={previewAs === p.id} onPress={() => setPreviewAs(previewAs === p.id ? null : p.id)} testID={`dm-preview-${p.nickname}`} />
              ))}
            </Row>
            {players.length === 0 && <Muted>No players yet.</Muted>}
            {previewAs && view && (
              <PlayerPreviewPanel view={view} playerId={previewAs} nameOf={nameOf} />
            )}
          </Section>
        </>
      )}

      {tab === 'encounter' && (
        <>
          {prep && (
            <Section title="Prepared encounters" hint="Activate one to make it live. Nothing here is sent until you do.">
              {prep.encounters.map(e => (
                <Card key={e.id} testID={`dm-prepared-encounter-${e.name}`}>
                  <Body bold>⚔ {e.name}</Body>
                  <Muted>{e.combatants.filter(c => !c.hidden).map(c => c.name).join(', ') || 'no visible combatants'}</Muted>
                  {!!e.dmNotes && <Muted>🔒 {e.dmNotes}</Muted>}
                  <Row wrap>
                    <Btn small label="Start encounter" disabled={offline}
                      onPress={() => { setLastActivatedPrepEncounter(e); run(() => peer.activateEncounter(prep.campaignId, e.id)); }} testID={`dm-start-${e.name}`} />
                    <Btn small kind="ghost" label="Edit in DM Preparation" onPress={() => router.push('/live/prepare')} />
                  </Row>
                </Card>
              ))}
              {prep.encounters.length === 0 && <Muted>No prepared encounters yet.</Muted>}
            </Section>
          )}
          <Section title="Active encounter">
            {Object.values(view?.encounters ?? {}).filter(e => e.active).map(e => (
              <ActiveEncounterPanel key={e.id} encounter={e} players={players} nameOf={nameOf} offline={offline} peer={dmPeer} run={run}
                prepEncounter={lastActivatedPrepEncounter} />
            ))}
            {!activeEncounter && <Muted>No active encounter.</Muted>}
          </Section>
        </>
      )}

      {tab === 'effects' && (
        <>
          {prep && prep.effects.length > 0 && (
            <Section title="Prepared effects" hint="Apply one to live targets.">
              {prep.effects.map(f => (
                <Card key={f.id} tone={f.visibility === 'secret' ? 'secret' : 'default'} testID={`dm-prepared-effect-${f.name}`}>
                  <Row wrap><Body bold>✦ {f.name}</Body><Badge label={f.visibility} tone={f.visibility === 'secret' ? 'secret' : 'default'} /></Row>
                  <Muted>{f.components.map(describeEffectComponent).join(', ') || 'no numeric change'} · {describeDuration(f.duration)}</Muted>
                  {applyingFx === f.id ? (
                    <>
                      <Muted>Choose targets:</Muted>
                      <Row wrap>{players.map(p => <Chip key={p.id} label={p.nickname} active={targets.includes(p.id)} onPress={() => toggleTarget(p.id)} testID={`dm-target-${p.nickname}`} />)}</Row>
                      <Row>
                        <Btn small label={`Apply to ${targets.length}`} disabled={targets.length === 0 || offline} testID={`dm-apply-confirm-${f.name}`}
                          onPress={() => { run(() => peer.applyPreparedEffect(prep.campaignId, f.id, targets)); setApplyingFx(null); setTargets([]); }} />
                        <Btn small kind="ghost" label="Cancel" onPress={() => { setApplyingFx(null); setTargets([]); }} />
                      </Row>
                    </>
                  ) : (
                    <Btn small label="Apply…" disabled={offline || players.length === 0} onPress={() => { setApplyingFx(f.id); setTargets([]); }} testID={`dm-apply-${f.name}`} />
                  )}
                </Card>
              ))}
            </Section>
          )}

          <Section title="Public effects">
            {peer.dmEffects().filter(({ effect }) => effect.definition.visibility !== 'secret').map(({ effectId, displayName, effect }) => (
              <EffectCard key={effectId} effectId={effectId} displayName={displayName} secret={null} effect={effect} players={players} nameOf={nameOf} offline={offline} peer={peer} run={run} />
            ))}
          </Section>
          <Section title="Secret effects" hint="DM-only identity — players see only the mechanical consequence.">
            {peer.dmEffects().filter(({ effect }) => effect.definition.visibility === 'secret').map(({ effectId, displayName, secret, effect }) => (
              <EffectCard key={effectId} effectId={effectId} displayName={displayName} secret={secret} effect={effect} players={players} nameOf={nameOf} offline={offline} peer={peer} run={run} />
            ))}
          </Section>
          {peer.dmEffects().some(e => Object.values(e.effect.applications).some(a => a.remaining !== null && a.state === 'ACTIVE')) && (
            <Btn small kind="ghost" label="Pass 1 round" disabled={offline} onPress={() => run(() => peer.tickRounds(1))} testID="dm-tick" />
          )}
        </>
      )}

      {tab === 'requests' && (
        <Section title={`Requests (${pendingRequests.length} pending)`}>
          {requests.length === 0 && <Muted>No requests sent yet.</Muted>}
          {requests.map(r => (
            <Card key={r.id} tone={r.staleAgainst !== null && r.status === 'PENDING' ? 'warn' : 'default'} testID={`dm-request-card-${r.label}`}>
              <Row wrap><Body bold>{r.label}</Body><Badge label={r.status.toLowerCase()} tone={r.status === 'ACCEPTED' || r.status === 'MODIFIED' ? 'good' : r.status === 'PENDING' ? 'warn' : 'bad'} /><Muted>→ {nameOf(r.targetId)}</Muted></Row>
              <Muted>Requested: {describeChanges(r.original)}</Muted>
              {r.playerModified && <Muted>Player changed it to: {describeChanges(r.playerModified)}</Muted>}
              {r.finalApplied && <Muted>Applied: {describeChanges(r.finalApplied)}{r.acknowledgedStale ? ' (character had changed)' : ''}</Muted>}
              {r.staleAgainst !== null && r.status === 'PENDING' && <Muted>The character changed since you sent this; the player has been told.</Muted>}
              {r.status === 'PENDING' && <Btn small kind="danger" label="Cancel request" disabled={offline} onPress={() => run(() => peer.cancelRequest(r.id))} />}
            </Card>
          ))}
        </Section>
      )}

      {tab === 'suggestions' && (
        <Section title={`Rule suggestions (${pendingSuggestions.length} pending)`} hint="Accepting or modifying records the decision for the table — campaign configuration itself is still edited in DM Preparation.">
          {ruleSuggestions.length === 0 && <Muted>No suggestions yet.</Muted>}
          {ruleSuggestions.map(s => {
            const modifying = modifyingSuggestion === s.id;
            return (
              <Card key={s.id} testID={`dm-suggestion-card-${s.rule}`}>
                <Row wrap><Body bold>{s.rule}</Body><Badge label={s.status.toLowerCase()} tone={s.status === 'ACCEPTED' || s.status === 'MODIFIED' ? 'good' : s.status === 'PENDING' ? 'warn' : 'bad'} /><Muted>from {nameOf(s.playerId)}</Muted></Row>
                <Muted>Proposed: {s.proposedValue}</Muted>
                {!!s.note && <Muted>Note: {s.note}</Muted>}
                {s.dmResponse && <Muted>DM's version: {s.dmResponse}</Muted>}
                {s.status === 'PENDING' && (
                  modifying ? (
                    <>
                      <Field label="Your version" value={modifyText} onChangeText={setModifyText} testID={`dm-suggestion-modify-text-${s.rule}`} />
                      <Row>
                        <Btn small label="Send" disabled={!modifyText.trim() || offline} testID={`dm-suggestion-modify-send-${s.rule}`}
                          onPress={() => { run(() => peer.resolveRuleSuggestion(s.id, 'modify', modifyText.trim())); setModifyingSuggestion(null); setModifyText(''); }} />
                        <Btn small kind="ghost" label="Cancel" onPress={() => setModifyingSuggestion(null)} />
                      </Row>
                    </>
                  ) : (
                    <Row wrap>
                      <Btn small label="Accept" disabled={offline} testID={`dm-suggestion-accept-${s.rule}`} onPress={() => run(() => peer.resolveRuleSuggestion(s.id, 'accept'))} />
                      <Btn small kind="ghost" label="Modify" disabled={offline} testID={`dm-suggestion-modify-${s.rule}`} onPress={() => { setModifyingSuggestion(s.id); setModifyText(s.proposedValue); }} />
                      <Btn small kind="danger" label="Reject" disabled={offline} testID={`dm-suggestion-reject-${s.rule}`} onPress={() => run(() => peer.resolveRuleSuggestion(s.id, 'reject'))} />
                    </Row>
                  )
                )}
              </Card>
            );
          })}
        </Section>
      )}

      {tab === 'rewards' && (
        <Section title={`Rewards (${pendingRewards.length} pending)`} hint="Always goes through the Player's own accept/modify/reject — a reward never applies itself. Granting another tier in the same track automatically supersedes the previous one once accepted.">
          {grantingReward ? (
            <Card testID="dm-reward-editor">
              <Muted>Target</Muted>
              <Row wrap>
                {players.map(p => <Chip key={p.id} label={p.nickname} active={rewardTarget === p.id} onPress={() => setRewardTarget(p.id)} testID={`dm-reward-target-${p.nickname}`} />)}
              </Row>
              <Muted>Kind</Muted>
              <Row wrap>
                {REWARD_KINDS.map(k => <Chip key={k} label={describeRewardKind(k)} active={rewardKind === k} onPress={() => setRewardKind(k)} testID={`dm-reward-kind-${k}`} />)}
              </Row>
              <Field label="Label" value={rewardLabel} onChangeText={setRewardLabel} placeholder="Ember Sight" testID="dm-reward-label" />
              <Field label="Description (optional)" value={rewardDescription} onChangeText={setRewardDescription} multiline testID="dm-reward-description" />
              {rewardKind === 'reward_tier' && (
                <Field label="Tier track" value={rewardTierTrack} onChangeText={setRewardTierTrack} placeholder="Forge-Blessing"
                  testID="dm-reward-tier-track" />
              )}
              <Row wrap>
                <Btn small label="Grant" disabled={!rewardTarget || !rewardLabel.trim() || offline} testID="dm-reward-send"
                  onPress={() => {
                    run(() => dmPeer.grantReward(rewardTarget!, rewardKind, rewardLabel.trim(), {
                      ...(rewardDescription.trim() ? { description: rewardDescription.trim() } : {}),
                      ...(rewardKind === 'reward_tier' && rewardTierTrack.trim() ? { tierTrack: rewardTierTrack.trim() } : {}),
                    }));
                    setGrantingReward(false); setRewardTarget(null); setRewardLabel(''); setRewardDescription(''); setRewardTierTrack('');
                  }} />
                <Btn small kind="ghost" label="Cancel" onPress={() => setGrantingReward(false)} />
              </Row>
            </Card>
          ) : (
            <Btn small label="+ Grant a reward" onPress={() => setGrantingReward(true)} testID="dm-reward-open" />
          )}
          {rewards.length === 0 && <Muted>No rewards granted yet.</Muted>}
          {rewards.map(r => (
            <Card key={r.id} testID={`dm-reward-card-${r.label}`}>
              <Row wrap>
                <Body bold>{r.label}</Body>
                <Badge label={r.status.toLowerCase()} tone={r.status === 'ACCEPTED' || r.status === 'MODIFIED' ? 'good' : r.status === 'PENDING' ? 'warn' : r.status === 'SUPERSEDED' ? 'default' : 'bad'} />
                <Muted>for {nameOf(r.targetId)}</Muted>
              </Row>
              <Muted>{describeRewardKind(r.kind)}{r.tierTrack ? ` · track: ${r.tierTrack}` : ''}</Muted>
              {!!r.description && <Muted>{r.description}</Muted>}
              {!!r.playerNote && <Muted>Player's note: {r.playerNote}</Muted>}
              {r.status === 'SUPERSEDED' && r.supersededBy && <Muted>Replaced by: {rewards.find(x => x.id === r.supersededBy)?.label ?? r.supersededBy}</Muted>}
              {r.status === 'PENDING' && (
                <Btn small kind="danger" label="Withdraw" disabled={offline} testID={`dm-reward-cancel-${r.label}`} onPress={() => run(() => dmPeer.cancelReward(r.id))} />
              )}
            </Card>
          ))}
        </Section>
      )}

      {tab === 'notes' && (
        <Section title="DM-only notes" hint="Never sent to the Host or any player. Shared with DM Preparation (offline).">
          {!prep && <Muted>Link a campaign first — notes live with its preparation.</Muted>}
          {prep && (
            <Row wrap>
              <Chip label="All" active={noteFilter === null} onPress={() => setNoteFilter(null)} testID="dm-note-filter-all" />
              {NOTE_CATEGORIES.map(c => <Chip key={c} label={describeNoteCategory(c)} active={noteFilter === c} onPress={() => setNoteFilter(c)} testID={`dm-note-filter-${c}`} />)}
            </Row>
          )}
          {prep && prep.notes.filter(n => noteFilter === null || (n.category ?? 'session') === noteFilter).map(n => (
            <Card key={n.id}>
              <Row wrap>
                <Badge label={describeNoteCategory(n.category)} />
                {!!n.subject && <Muted>{n.subject}</Muted>}
              </Row>
              <Body>{n.text}</Body>
              <Btn small kind="danger" label="Remove" onPress={() => { void runtime.prep.edit(prep.campaignId, x => removeItem(x, 'notes', n.id)).then(setPrep); }} />
            </Card>
          ))}
          {prep && prep.notes.length === 0 && <Muted>No notes yet.</Muted>}
          {prep && (
            <>
              <Muted>New note:</Muted>
              <Row wrap>
                {NOTE_CATEGORIES.map(c => <Chip key={c} label={describeNoteCategory(c)} active={noteCategory === c} onPress={() => setNoteCategory(c)} testID={`dm-note-category-${c}`} />)}
              </Row>
              {(noteCategory === 'player' || noteCategory === 'monster') && (
                <Field label={noteCategory === 'player' ? 'Player/character name' : 'Monster/NPC name'} value={noteSubject} onChangeText={setNoteSubject} testID="dm-note-subject" />
              )}
              <Field label="Note" value={noteText} onChangeText={setNoteText} multiline placeholder="Reminder, NPC detail, anything…" testID="dm-note-text" />
              <Btn small label="Add note" disabled={!noteText.trim()} testID="dm-note-add"
                onPress={() => {
                  void runtime.prep.edit(prep.campaignId, x => addNote(x, {
                    id: `note_${Date.now().toString(36)}`, text: noteText.trim(), category: noteCategory,
                    ...(noteSubject.trim() ? { subject: noteSubject.trim() } : {}),
                  })).then(setPrep);
                  setNoteText(''); setNoteSubject('');
                }} />
            </>
          )}
        </Section>
      )}

      <Section title="Session log" hint="Narrative campaign history, curated by you — never auto-added for a roll or HP change. Visible to every Player too.">
        {addingLogEntry ? (
          <Card testID="dm-log-editor">
            <Row wrap>
              {SESSION_LOG_KINDS.map(k => <Chip key={k} label={describeSessionLogKind(k)} active={logEntryKind === k} onPress={() => setLogEntryKind(k)} testID={`dm-log-kind-${k}`} />)}
            </Row>
            <Field label="What happened" value={logEntryText} onChangeText={setLogEntryText} multiline placeholder="Baron Verrick fell in the throne room." testID="dm-log-text" />
            <Row wrap>
              <Btn small label="Add to Session Log" disabled={!logEntryText.trim() || offline} testID="dm-log-send"
                onPress={() => { run(() => dmPeer.addSessionLog(logEntryKind, logEntryText.trim())); setAddingLogEntry(false); setLogEntryText(''); }} />
              <Btn small kind="ghost" label="Cancel" onPress={() => setAddingLogEntry(false)} />
            </Row>
          </Card>
        ) : (
          <Btn small label="+ Add to Session Log" onPress={() => setAddingLogEntry(true)} testID="dm-log-open" />
        )}
        {(view?.sessionLog ?? []).length === 0 && <Muted>Nothing logged yet.</Muted>}
        {[...(view?.sessionLog ?? [])].reverse().slice(0, 12).map(e => (
          <Muted key={e.id}>{describeSessionLogKind(e.kind)}: {e.text}</Muted>
        ))}
      </Section>

      <Section title="Activity log" hint="Automatic technical history — every resolved request, suggestion, reward and rule change. Separate from the narrative Session log above.">
        {(view?.audit ?? []).slice(-12).reverse().map((a, i) => <Muted key={`${a.revision}-${i}`}>#{a.revision} {a.text}</Muted>)}
      </Section>
    </LiveScreen>
  );
}
