// ============================================================================
// FILE: src/components/live/LiveSheetBar.tsx
// During a live game the player plays from their regular sheet (2026-12-05 design). On the sheet of the character this
// device plays in the room it shows a thin live bar (room, connection, waiting DM requests; tap for the Table screen)
// and pops each DM request up over the sheet. Every other sheet, and every sheet outside a session, is untouched.
// ============================================================================
import { useCallback, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { useSessionRuntime } from '../../session/runtime';
import { getSessionRuntime } from '../../store/sessionRuntime';
import { liveCharacterId } from '../../session/routing';
import { codeFromAddress } from './LiveSessionStatus';
import { RequestCard, RequestAnswer } from './RequestCard';
import { Btn, Muted } from './LiveUi';
import { Alert } from '../../utils/alert';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../theme';

export function LiveSheetBar({ characterId }: { characterId: string }) {
  const router = useRouter();
  const rt = useSessionRuntime();
  const [later, setLater] = useState<string[]>([]);
  // A native pop-up shows over every screen, so pop up only while the sheet is the screen in front (not under the Table screen).
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const me = rt.participantId;
  if (rt.mode === 'idle' || !rt.capabilities.includes('player') || liveCharacterId(rt.view, me) !== characterId) return null;

  const ended = !!rt.view?.ended;
  const offline = rt.status !== 'connected';
  const pending = Object.values(rt.view?.requests ?? {}).filter(r => r.targetId === me && r.status === 'PENDING');
  const shown = ended || !focused ? undefined : pending.find(r => !later.includes(r.id));
  const code = rt.roomCode ?? codeFromAddress(rt.address);
  const state = ended ? 'session ended' : offline ? 'offline' : 'connected';
  const asks = pending.length === 1 ? '1 DM request' : `${pending.length} DM requests`;

  const answer = (id: string, decision: 'accept' | 'modify' | 'reject', opts: RequestAnswer) => {
    try {
      const peer = getSessionRuntime().currentPeer;
      if (!peer) throw new Error('Not in a session.');
      peer.respond(id, decision, opts);
    } catch (e) {
      Alert.alert('Not sent', (e as Error).message);
    }
  };

  return (
    <>
      <Pressable
        style={s.bar}
        onPress={() => router.push('/live/player')}
        testID="live-sheet-bar"
        accessibilityRole="button"
        accessibilityLabel={`Live session, ${state}, ${asks}. Opens the table.`}
      >
        <Text style={[s.live, (offline || ended) && s.liveOff]}>Live</Text>
        {!!code && <Text style={s.code}>{code}</Text>}
        <Text style={[s.state, (offline || ended) && s.stateOff]}>{state}</Text>
        {!ended && pending.length > 0 && <Text style={s.asks}>{asks}</Text>}
        <Text style={s.open}>Table ›</Text>
      </Pressable>

      <Modal visible={!!shown} transparent animationType="fade" onRequestClose={() => shown && setLater(l => [...l, shown.id])}>
        <View style={s.backdrop}>
          {shown && (
            <View style={s.sheet} testID="live-sheet-request">
              <Text style={s.title}>The DM asks</Text>
              <Muted>Nothing changes until you answer.</Muted>
              {offline && <Muted>You are offline. You can answer once you reconnect.</Muted>}
              <RequestCard
                key={shown.id}
                request={shown}
                offline={offline}
                onRespond={(decision, opts) => answer(shown.id, decision, opts)}
              />
              <Btn small kind="ghost" label="Decide later" onPress={() => setLater(l => [...l, shown.id])} testID="live-sheet-later" />
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surfaceHigh,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  live: {
    color: Colors.bg,
    backgroundColor: Colors.green,
    fontWeight: FontWeight.bold,
    fontSize: 11,
    paddingHorizontal: 6,
    borderRadius: Radius.sm,
  },
  liveOff: { backgroundColor: Colors.textDim },
  code: { color: Colors.gold, fontWeight: FontWeight.bold, fontSize: FontSize.sm, letterSpacing: 2 },
  state: { color: Colors.textSecondary, fontSize: FontSize.xs },
  stateOff: { color: Colors.red },
  asks: {
    color: Colors.bg,
    backgroundColor: Colors.gold,
    fontWeight: FontWeight.bold,
    fontSize: FontSize.xs,
    paddingHorizontal: 6,
    borderRadius: Radius.md,
  },
  open: { marginLeft: 'auto', color: Colors.gold, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  backdrop: { flex: 1, justifyContent: 'center', padding: Spacing.md, backgroundColor: '#000000cc' },
  sheet: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.gold,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  title: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
