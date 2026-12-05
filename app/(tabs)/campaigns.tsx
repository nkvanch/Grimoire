// ============================================================================
// FILE: app/(tabs)/campaigns.tsx
// Campaigns tab — create, open and manage offline campaigns; join a Live Session.
//
// State machine:
//   NO CAMPAIGN  → [Create Campaign], [Open Existing Campaign] or [Join Live Session]
//   DM ACTIVE    → campaign overview (notes/quests/log/party) + Host Live Table
//   PLAYER ACTIVE → read-only overview of a campaign this device joined in the past
// ============================================================================
import { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { useCampaignStore }  from '../../src/store/campaignStore';
import { useDeviceStore }   from '../../src/store/deviceStore';
import { JoinModal as LiveJoinModal } from '../../src/components/live/LiveSessionStart';
import { styles } from '../../src/components/campaign/campaignsStyles';
import { CreateModal } from '../../src/components/campaign/CreateModal';
import { PlayerActiveView } from '../../src/components/campaign/PlayerActiveView';
import { OpenCampaignModal } from '../../src/components/campaign/OpenCampaignModal';
import { NoCampaignView } from '../../src/components/campaign/NoCampaignView';
import { DmActiveView } from '../../src/components/campaign/DmActiveView';
import { Pressable } from '../../src/components/AccessibleControls';
import { Colors, FontSize, FontWeight } from '../../src/theme';

// ── Campaigns Screen ──────────────────────────────────────────────────────────

export default function CampaignsScreen() {
  const activeCampaign = useCampaignStore(s => s.activeCampaign);
  const isDm           = useCampaignStore(s => s.isDm);
  const loadCampaigns  = useCampaignStore(s => s.loadCampaigns);
  const session        = useDeviceStore(s => s.session);
  const setNickname    = useDeviceStore(s => s.setNickname);
  const { action }     = useLocalSearchParams<{ action?: string }>();
  const router         = useRouter();

  const [createOpen,       setCreateOpen]       = useState(false);
  const [openExistingOpen, setOpenExistingOpen] = useState(false);
  const [joinLiveOpen,     setJoinLiveOpen]     = useState(false);
  const [nickname,         setLocalNick]        = useState(session?.nickname ?? '');

  const actionHandled = useRef(false);
  useEffect(() => {
    if (action === 'join' && !actionHandled.current) {
      actionHandled.current = true;
      setJoinLiveOpen(true);
    }
  }, [action]);

  useEffect(() => { void loadCampaigns(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (session?.nickname !== undefined) setLocalNick(session.nickname);
  }, [session?.nickname]);

  const handleNicknameChange = useCallback((n: string) => {
    setLocalNick(n);
    void setNickname(n);
  }, [setNickname]);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={styles.title}>Campaigns</Text>
        {/* session preps a DM sent this device, or opened from a file (decision 3 of 2026-11-25) */}
        <Pressable testID="campaigns-session-preps" accessibilityLabel="Session preps" onPress={() => router.push('/session-preps')}>
          <Text style={{ color: Colors.gold, fontWeight: FontWeight.bold, fontSize: FontSize.sm }}>📨 Session preps</Text>
        </Pressable>
      </View>

      {activeCampaign ? (
        isDm ? <DmActiveView /> : <PlayerActiveView />
      ) : (
        <NoCampaignView
          nickname={nickname}
          onNicknameChange={handleNicknameChange}
          onCreate={() => setCreateOpen(true)}
          onOpenExisting={() => setOpenExistingOpen(true)}
          onJoinLive={() => setJoinLiveOpen(true)}
        />
      )}

      <CreateModal visible={createOpen} onClose={() => setCreateOpen(false)} />
      <OpenCampaignModal visible={openExistingOpen} onClose={() => setOpenExistingOpen(false)} />
      <LiveJoinModal visible={joinLiveOpen} onClose={() => setJoinLiveOpen(false)} nickname={nickname} onJoined={() => router.push('/live?open=1')} />
    </View>
  );
}
