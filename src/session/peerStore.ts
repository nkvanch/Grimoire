// What a device keeps for a room it joined (its token, its numbering, its view), where it is kept, and how it is found again:
// under the address the room had; or, for a room found again at another address, by the room's session id (audit 2026-12-08, 5).
// A room's id is no secret: anyone can answer with it. So what is found by the id alone is only shown ("reconnect as Mira"); the
// token in it is said only to a room that proves the key the real room proved (KeptElsewhere.roomKey, checked in peer.ts connect()).
import { Capability, Op, ParticipantId, ViewState } from './types';
import { KeyValueStore } from './kv';
import { trustedRoomKey } from './sealed';

export type PeerPersisted = {
  participantId: ParticipantId;
  token: string | null;
  opCounter: number;
  unacked: Op[];
  appliedRequests: string[];
  view: ViewState | null;
  /** The key the room proved on the sealed connection this was last saved over. Absent: a plain connection, or saved before 2026-12-09. */
  roomKey?: string;
};

/** What this device kept for a room under another key than the address it is joining at, and the key that room must prove first. */
export type KeptElsewhere = { key: string; saved: PeerPersisted; roomKey: string };

/** The storage key a join() at host:port persists its identity under — exported so callers can
 *  look up a PRIOR join's identity without connecting (see loadStoredIdentity below) using the
 *  exact same key join() itself will use, rather than a second, driftable copy of this format. */
export function peerStorageKey(participantId: ParticipantId, host: string, port: number): string {
  return `session.peer.${participantId}@${host}:${port}`;
}

/** What this device kept for a room, wherever it is kept: under the address the room had when this device was last in it, or set aside
 *  by setAsideOtherRoom. The newest, when the room has been at more than one address. Never this device's own hosted room (`@local`). */
async function keptForRoom(
  kv: KeyValueStore,
  participantId: ParticipantId,
  sessionId: string,
): Promise<{ key: string; saved: PeerPersisted }[]> {
  const found: { key: string; saved: PeerPersisted; revision: number }[] = [];
  for (const key of await kv.keys(`session.peer.${participantId}@`)) {
    if (key.endsWith('@local')) continue;
    const saved = await kv.get<PeerPersisted>(key);
    if (saved?.participantId !== participantId || saved.view?.sessionId !== sessionId) continue;
    found.push({ key, saved, revision: saved.view.revision });
  }
  return found.sort((a, b) => b.revision - a.revision);
}

/**
 * Before a join at host:port to a room whose id is known (the room check gave it): what is kept there for ANOTHER room is set aside
 * under that room's id. Its token is then not said to this room, and it is not written over: without this a kept room refused every
 * returning player once another room had been at its address. The key trusted at this address goes with it (saves from before the
 * record carried one), so that room can be known again.
 */
export async function setAsideOtherRoom(
  kv: KeyValueStore,
  participantId: ParticipantId,
  host: string,
  port: number,
  sessionId: string,
): Promise<void> {
  const key = peerStorageKey(participantId, host, port);
  const here = await kv.get<PeerPersisted>(key);
  if (!here?.view || here.view.sessionId === sessionId) return;
  const roomKey = here.roomKey ?? (await trustedRoomKey(kv, `${host}:${port}`));
  await kv.set(`session.peer.${participantId}@room:${here.view.sessionId}`, { ...here, ...(roomKey ? { roomKey } : {}) });
  await kv.delete(key);
}

/**
 * What this device kept for the room it is about to join at host:port, when it is not under that address: the room was at another
 * address when this device was last in it (the host came back on another network), or it was set aside. With the key that room
 * proved then: the one saved with it, or, for a save from before that, the key this device trusted at the address it is kept under.
 * Null when nothing is kept, or nothing a room could prove (it was joined plain).
 */
export async function keptElsewhere(
  kv: KeyValueStore,
  participantId: ParticipantId,
  host: string,
  port: number,
  sessionId: string,
): Promise<KeptElsewhere[]> {
  const here = peerStorageKey(participantId, host, port);
  if ((await kv.get<PeerPersisted>(here))?.view?.sessionId === sessionId) return [];
  // every one of them: a room elsewhere that only said this id may have left a record too, and the key picks the real one
  const out: KeptElsewhere[] = [];
  for (const kept of await keptForRoom(kv, participantId, sessionId)) {
    if (kept.key === here) continue;
    const at = kept.key.slice(`session.peer.${participantId}@`.length);
    const roomKey = kept.saved.roomKey ?? (at.startsWith('room:') ? null : await trustedRoomKey(kv, at));
    if (roomKey) out.push({ key: kept.key, saved: kept.saved, roomKey });
  }
  return out;
}

export type StoredIdentity = {
  nickname: string;
  capabilities: Capability[];
  characterId: string | null;
};

/**
 * Reads the last-known identity for a PRIOR join to host:port, without connecting or affecting
 * this device's actual connection state — the Join modal's reconnect-by-token screen
 * (JOIN_SESSION_FLOW_SPEC.md: "Previous participant found... Reconnect"). The room code only
 * tells the app which room; this is what tells it who the device already is there. Returns null
 * if this device never joined that exact address, or has no view yet to recover an identity from
 * (e.g. it joined but disconnected before ever receiving a welcome). With a sessionId (the room check's answer), also null
 * when the saved room is another room that was at the same address before (2026-12-05).
 */
export async function loadStoredIdentity(
  kv: KeyValueStore,
  participantId: ParticipantId,
  host: string,
  port: number,
  sessionId?: string,
): Promise<StoredIdentity | null> {
  let saved = await kv.get<PeerPersisted>(peerStorageKey(participantId, host, port));
  // the same room at another address (the host came back on another network) is still the room this device was in
  if (sessionId !== undefined && saved?.view?.sessionId !== sessionId)
    saved = (await keptForRoom(kv, participantId, sessionId))[0]?.saved ?? null;
  if (!saved || saved.participantId !== participantId || !saved.view) return null;
  if (sessionId !== undefined && saved.view.sessionId !== sessionId) return null;
  const me = saved.view.participants[participantId];
  if (!me) return null;
  return { nickname: me.nickname, capabilities: me.capabilities, characterId: me.characterId };
}
