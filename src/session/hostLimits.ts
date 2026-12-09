// What the room refuses to hold (audit 2026-12-08, finding 4): its limits, and which device a full room may forget.
import { LiveState, OpBody, OpResult, ParticipantId } from './types';

/** The largest message the room reads from a device that is not the host or a DM (a stranger, a player). A character report is a few
 *  thousand characters; only a DM sends more (a prep, an encounter, a restore). With MAX_KNOWN_PARTICIPANTS it keeps what players can
 *  make the room hold under the 4 MB a single frame may carry, so no one message can make the room unsendable. */
export const MAX_GUEST_FRAME_CHARS = 64 * 1024;
/** How many devices a room remembers (connected or not). A known one always comes back. A new one past this takes the place of a
 *  device that only said hello and left (idleParticipant), or is turned away when every known device has played here.
 *  shortcut: a device that played is never forgotten (its id could be claimed by someone else), so 32 scripted devices that each
 *  report a character still fill a room until the host opens a new one; a "remove this device" control for the host would end that. */
export const MAX_KNOWN_PARTICIPANTS = 32;
/** A connection that has not joined (no hello) after this long is closed: an open connection that says nothing holds a socket. */
export const HELLO_WAIT_MS = 10_000;
/** What an action over MAX_GUEST_FRAME_CHARS is cut down to: its id and number stay so it is refused in its turn, its body does not. */
export const TOO_LARGE = { kind: 'too-large' } as unknown as OpBody;

/** The earliest device that is gone and did nothing here: no role but player, no character, no action, named nowhere in the room.
 *  Forgetting it loses nothing, so hellos alone cannot fill a room for good. */
export function idleParticipant(
  state: LiveState,
  ledger: Record<ParticipantId, OpResult[]>,
  cohostChoice: ParticipantId | null,
): ParticipantId | undefined {
  const rest = JSON.stringify({ ...state, participants: null, audit: null, devices: null });
  return Object.keys(state.participants).find(id => {
    const p = state.participants[id];
    const noRole = !p.requestedDm && p.capabilities.every(c => c === 'player') && cohostChoice !== id;
    // a line of the log written for it alone would be shown to whoever said hello with its id next
    const named = rest.includes(JSON.stringify(id)) || state.audit.some(a => a.participantIds?.includes(id));
    return !p.connected && noRole && !ledger[id]?.length && !named;
  });
}

/** The room without one participant (and its device key), one revision on: there is no event for "forgotten". */
export function withoutParticipant(state: LiveState, pid: ParticipantId): LiveState {
  const participants = { ...state.participants };
  delete participants[pid];
  const devices = { ...state.devices };
  delete devices[pid];
  return { ...state, participants, ...(state.devices ? { devices } : {}), revision: state.revision + 1 };
}
