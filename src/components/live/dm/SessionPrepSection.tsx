// src/components/live/dm/SessionPrepSection.tsx
// The DM's "Send session prep" in a live room (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device
// identity"): one of this device's campaigns, full or blocked, sealed to a participant's device key (the room's `devices`) and relayed;
// "Update sent session prep" sends every one again, one revision higher. Also unlocks a blocked prep this device holds for the room's
// linked campaign once it is DM here (seated DM).
import { useEffect, useState } from 'react';
import { SessionPeer } from '../../../session/peer';
import { ViewState } from '../../../session/types';
import { Alert } from '../../../utils/alert';
import { useCampaignStore } from '../../../store/campaignStore';
import { useDeviceStore } from '../../../store/deviceStore';
import { keyFingerprint, sendPrep, updateSentPreps, usePrepStore } from '../../../store/sessionPrepStore';
import { Section, Card, Btn, Chip, Row, Muted, Body } from '../LiveUi';

export function SessionPrepSection({ view, peer, offline }: { view: ViewState | null; peer: SessionPeer; offline: boolean }) {
  const deviceId = useDeviceStore(s => s.session?.deviceId ?? null);
  const campaigns = useCampaignStore(s => s.campaigns).filter(c => c.dmDeviceId === deviceId);
  const sent = usePrepStore(s => s.sent);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [view_, setView] = useState<'full' | 'blocked'>('full');
  const linked = view?.campaign?.campaignId ?? null;
  const isDm = !!view && !!peer.participantId && (view.participants[peer.participantId]?.capabilities ?? []).includes('dm');

  // seated DM for the room's linked campaign: a blocked prep for it becomes this device's own (the contract's point 7)
  useEffect(() => {
    if (linked && isDm)
      void usePrepStore
        .getState()
        .unlockSeated(linked)
        .catch(() => undefined);
  }, [linked, isDm]);

  const devices = view?.devices ?? {};
  const targets = Object.keys(devices).filter(pid => pid !== peer.participantId && view?.participants[pid]?.connected);
  const chosen = campaigns.find(c => c.id === campaignId) ?? null;

  async function send(to: string, acceptNewKey = false) {
    if (!chosen) return;
    const why = await sendPrep(peer, to, devices[to], chosen.id, view_, acceptNewKey);
    const name = view?.participants[to]?.nickname ?? to;
    if (why === 'key-changed') {
      Alert.alert(
        'This device has a new key',
        `${name}'s device key is not the one it had before (now ${keyFingerprint(devices[to])}). That happens when the app is installed again, or if the room changed it. Check the fingerprint on ${name}'s Session Preps screen before sending.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Send anyway', style: 'destructive', onPress: () => void send(to, true) },
        ],
      );
    } else if (why) Alert.alert('Not sent', why);
    else Alert.alert('Sent', `The ${view_} session prep for "${chosen.name}" is on its way to ${name}.`);
  }

  async function update() {
    const n = await updateSentPreps(peer, devices);
    Alert.alert(
      'Updated',
      n === 0
        ? 'None of the devices it went to is in the room now.'
        : `Sent again to ${n} device${n === 1 ? '' : 's'}, one revision higher.`,
    );
  }

  return (
    <Section
      title="Session prep"
      hint="Hand a campaign's prep to another device. Full: they can read it. Blocked: kept locked until that device is this campaign's DM."
    >
      {campaigns.length === 0 ? (
        <Muted>No campaign of yours on this device. A prep is made from a campaign you DM in the Campaigns tab.</Muted>
      ) : (
        <>
          <Row wrap>
            {campaigns.map(c => (
              <Chip
                key={c.id}
                label={c.name}
                active={campaignId === c.id}
                onPress={() => setCampaignId(c.id)}
                testID={`prep-campaign-${c.name}`}
              />
            ))}
          </Row>
          <Row wrap>
            <Chip label="Full" active={view_ === 'full'} onPress={() => setView('full')} testID="prep-view-full" />
            <Chip label="Blocked" active={view_ === 'blocked'} onPress={() => setView('blocked')} testID="prep-view-blocked" />
          </Row>
          {view_ === 'blocked' && (
            <Muted>Blocked is kept out of sight by the receiving app; it is not hidden from a determined person on that device.</Muted>
          )}
          {!chosen ? (
            <Muted>Choose a campaign.</Muted>
          ) : targets.length === 0 ? (
            <Muted>No device in the room can receive a prep yet (it needs an app that gives its device key).</Muted>
          ) : (
            targets.map(pid => (
              <Card key={pid}>
                <Row wrap>
                  <Body bold>{view?.participants[pid]?.nickname ?? pid}</Body>
                  <Muted>key {keyFingerprint(devices[pid])}</Muted>
                  <Btn small label={`Send ${view_}`} disabled={offline} onPress={() => void send(pid)} testID={`prep-send-${pid}`} />
                </Row>
              </Card>
            ))
          )}
        </>
      )}
      {sent.length > 0 && (
        <Btn
          small
          kind="ghost"
          label="Update sent session prep"
          disabled={offline}
          onPress={() => void update()}
          testID="prep-update-sent"
        />
      )}
    </Section>
  );
}
