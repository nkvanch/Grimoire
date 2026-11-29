// src/components/live/TakeoverCard.tsx
// After a room was taken over by its co-host (decision 2 of 2026-11-25; the desktop's CONTRACTS.md, "The takeover"): the DM is asked
// before giving a player's device what it hid, and an old host is offered to join the room where everyone went on. Nothing otherwise.
import { useSessionRuntime } from '../../session/runtime';
import { getSessionRuntime } from '../../store/sessionRuntime';
import { reportFailure } from '../../utils/alert';
import { Card, Btn, Row, Muted, Body } from './LiveUi';

export function TakeoverCard() {
  const restoreOffer = useSessionRuntime(s => s.restoreOffer);
  const takenOver = useSessionRuntime(s => s.takenOver);
  const runtime = getSessionRuntime();
  if (restoreOffer) {
    return (
      <Card tone="warn" testID="takeover-restore">
        <Body bold>A player&apos;s device took the room over</Body>
        <Muted>
          The fights and effects you hid are only on this device now. Restore them and that device holds them too, including what its player
          was not meant to see.
        </Muted>
        <Row wrap>
          <Btn small label="Restore anyway" onPress={() => runtime.restoreAnyway()} testID="takeover-restore-anyway" />
          <Btn small kind="ghost" label="Keep them hidden" onPress={() => runtime.keepHidden()} testID="takeover-keep-hidden" />
        </Row>
      </Card>
    );
  }
  if (takenOver) {
    return (
      <Card tone="warn" testID="takeover-taken">
        <Body bold>{takenOver.nickname} took this room over</Body>
        <Muted>
          While this device was away, everyone went on in the room on {takenOver.nickname}&apos;s device. Join it there as who you were.
        </Muted>
        <Btn
          small
          label="Join the room there"
          onPress={() => void runtime.joinTakenOver().catch(reportFailure('join the room'))}
          testID="takeover-join"
        />
      </Card>
    );
  }
  return null;
}
