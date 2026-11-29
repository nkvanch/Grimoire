// ============================================================================
// FILE: src/session/cohost.ts
// The co-host of a room the phone hosts (decision 2 of 2026-11-25; the desktop's docs/CONTRACTS.md, "The co-host", "The replica" and
// "The takeover"): who the room picks, the replica it keeps sending them, and the signed announcement of where they can be reached.
// SessionHost owns one; it reaches the room only through CohostRoom.
// ============================================================================
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
import { ed25519 } from '@noble/curves/ed25519';
import { fromBase64, utf8 } from './sealed';
import { projectState } from './state';
import type { Audit } from './hostOps/opHost';
import type { LiveEventBody, LiveState, OpResult, OpStatus, ParticipantId, Replica, ServerMessage } from './types';

/** A ready lapses after 30 s (devices renew it every 10 s); the replica goes at most once a second, with 50 answers a participant. */
export const COHOST_READY_MS = 30_000;
const REPLICA_EVERY_MS = 1_000;
const REPLICA_ANSWERS = 50;

/** Lowercase SHA-256 over the UTF-8 text: what a replica carries instead of a token. */
export const tokenProof = (token: string): string => bytesToHex(sha256(utf8(token)));

/** Where a co-host can be reached if it takes the room over, and the room key it will have. */
export type Reach = { address: string; port: number; roomPublicKey: string };

/** cohost.ready's members: all three (undefined: none, the device cannot take over), or null when they are malformed. A dotted IPv4
 *  address holds no line break, so no signed field can be read two ways. */
export function readReach(body: Record<string, unknown>): Reach | undefined | null {
  const { address, port, roomPublicKey } = body;
  if (address === undefined && port === undefined && roomPublicKey === undefined) return undefined;
  if (typeof address !== 'string' || !/^\d{1,3}(\.\d{1,3}){3}$/.test(address) || address.split('.').some(n => Number(n) > 255)) return null;
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  try {
    if (typeof roomPublicKey !== 'string' || fromBase64(roomPublicKey).length !== 32) return null;
  } catch {
    return null;
  }
  return { address, port, roomPublicKey };
}

/** What the room's Ed25519 key signs: one field a line, the session first. */
export const announcementText = (sessionId: string, pid: ParticipantId, r: Reach): Uint8Array =>
  utf8(`grimoire-cohost-v2\n${sessionId}\n${pid}\n${r.address}\n${r.port}\n${r.roomPublicKey}`);

/** `graceSeconds`: how long a follower waits for the lost host before it goes to the co-host (the host says; 5 to 60, else 5). */
export type Announcement = { participantId: ParticipantId; graceSeconds: number } & Reach;

/** A follower's check of a `cohost` packet against the session it joined and the room key it trusted: the announcement, 'forget' for
 *  one that says there is none, or null for anything it must ignore. */
export function readAnnouncement(msg: Record<string, unknown>, sessionId: string, roomKey: string): Announcement | 'forget' | null {
  if (msg.format !== 1) return null;
  if (msg.participantId === null) return 'forget';
  const reach = readReach(msg);
  const pid = msg.participantId;
  if (!reach || msg.sessionId !== sessionId || typeof pid !== 'string' || pid.length === 0 || /[\r\n]/.test(pid)) return null;
  try {
    const signature = fromBase64(msg.signature as string);
    if (!ed25519.verify(signature, announcementText(sessionId, pid, reach), fromBase64(roomKey))) return null;
  } catch {
    return null;
  }
  const grace = Number.isInteger(msg.graceSeconds) ? Math.min(60, Math.max(5, msg.graceSeconds as number)) : 5;
  return { participantId: pid, graceSeconds: grace, ...reach };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const STATUSES: readonly OpStatus[] = ['applied', 'rejected', 'stale', 'forbidden'];

/** A replica of the contract's shape, or null: one that is not is ignored whole. */
export function readReplica(v: unknown): Replica | null {
  if (!isRecord(v) || !isRecord(v.state) || !isRecord(v.state.participants) || typeof v.state.sessionId !== 'string') return null;
  const textMap = (m: unknown) => isRecord(m) && Object.values(m).every(x => typeof x === 'string');
  if (!textMap(v.tokenProofs) || !textMap(v.deviceIds)) return null;
  if (!Array.isArray(v.entryOrder) || !v.entryOrder.every(x => typeof x === 'string')) return null;
  if (!isRecord(v.nextSeq) || !Object.values(v.nextSeq).every(n => Number.isInteger(n) && (n as number) >= 1)) return null;
  if (!Number.isInteger(v.revision) || (v.revision as number) < 0) return null;
  const answers = (list: unknown) =>
    Array.isArray(list) && list.every(a => isRecord(a) && typeof a.opId === 'string' && STATUSES.includes(a.status as OpStatus));
  if (!isRecord(v.answered) || !Object.values(v.answered).every(answers)) return null;
  return v as unknown as Replica;
}

/**
 * dm.restore's state, cut to what is the DM's own and a player's device that took the room over never had in full: the fights and the
 * effects. Null when the session is another or a record is not of its kind. Never the history, the players' characters or answers, the
 * room's settings or the device keys (security review, 2026-11-26): a DM could otherwise rewrite what is not theirs.
 */
export function readRestore(given: unknown, sessionId: string): Pick<LiveState, 'encounters' | 'effects'> | null {
  if (!isRecord(given) || given.sessionId !== sessionId || !isRecord(given.encounters) || !isRecord(given.effects)) return null;
  const texts = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
  const encounterOk = ([id, e]: [string, unknown]) =>
    isRecord(e) &&
    e.id === id &&
    typeof e.name === 'string' &&
    typeof e.active === 'boolean' &&
    texts(e.turnOrder) &&
    Array.isArray(e.combatants) &&
    e.combatants.every(c => isRecord(c) && typeof c.id === 'string' && typeof c.name === 'string') &&
    (e.currentTurnIndex === null || Number.isInteger(e.currentTurnIndex)) &&
    Number.isInteger(e.round);
  const effectOk = ([id, f]: [string, unknown]) =>
    isRecord(f) &&
    isRecord(f.definition) &&
    f.definition.id === id &&
    Array.isArray(f.definition.components) &&
    isRecord(f.definition.duration) &&
    isRecord(f.applications) &&
    Object.entries(f.applications).every(
      ([appId, a]) =>
        isRecord(a) &&
        a.id === appId &&
        a.effectId === id &&
        typeof a.targetId === 'string' &&
        ['ACTIVE', 'DUE_TO_END', 'ENDED'].includes(a.state as string),
    );
  if (!Object.entries(given.encounters).every(encounterOk) || !Object.entries(given.effects).every(effectOk)) return null;
  return { encounters: given.encounters as LiveState['encounters'], effects: given.effects as LiveState['effects'] };
}

/** What the co-host keeper needs of its room. */
export type CohostRoom = {
  state(): LiveState;
  now(): number;
  /** The participant's connection now: sealed or not, and the packet table its hello announced; null when not connected. */
  link(pid: ParticipantId): { sealed: boolean; reads: Record<string, number> } | null;
  commit(body: LiveEventBody, audit: Audit | null): void;
  send(pid: ParticipantId, msg: ServerMessage): void;
  /** What only the room knows: the tokens, the answers, the next action numbers, the order of entry, the device ids. */
  secrets(): {
    tokens: Record<ParticipantId, string>;
    ledger: Record<ParticipantId, OpResult[]>;
    nextSeq: Record<ParticipantId, number>;
    entryOrder: ParticipantId[];
    deviceIds: Record<ParticipantId, string>;
  };
  hostIsNetwork(): boolean;
  /** How long followers should wait for this host before going to the co-host (not signed: the sealed connection protects it). */
  graceSeconds?: number;
  /** Signs with the room's Ed25519 key (base64); absent when the room cannot seal, and then no one is told where to go. */
  sign?: (message: Uint8Array) => string;
};

const NONE: ServerMessage = { type: 'cohost', format: 1, participantId: null };

export class CohostKeeper {
  private readyAt = new Map<ParticipantId, number>();
  private reach = new Map<ParticipantId, Reach>();
  /** The host's choice of co-host, kept while it is eligible. */
  choice: ParticipantId | null = null;
  private dirty = false;
  private sentAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private announced = JSON.stringify(NONE);
  /** The last co-host this room told its followers about, kept after it is gone: where an old host looks for its room taken over. */
  lastAnnounced: ({ participantId: ParticipantId } & Reach) | null = null;

  constructor(private readonly room: CohostRoom) {}

  /** The room changed (a refusal too): the next replica goes. */
  changed(): void {
    this.dirty = true;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private current(): ParticipantId | null {
    return Object.values(this.room.state().participants).find(p => p.capabilities.includes('cohost'))?.id ?? null;
  }

  /** Can take the room over now: holds a role (DM or player: a device still waiting for one is not let in yet), connected on a sealed
   *  connection, reads replica 1 and cohost 1, said it is ready less than 30 s ago, and is not the host; nobody can while the host's
   *  device is the network. */
  eligible(pid: ParticipantId): boolean {
    const p = this.room.state().participants[pid];
    const link = this.room.link(pid);
    const at = this.readyAt.get(pid);
    return (
      !!p &&
      p.connected &&
      !!link &&
      link.sealed &&
      !p.capabilities.includes('host') &&
      (p.capabilities.includes('dm') || p.capabilities.includes('player')) &&
      (link.reads.replica ?? 0) >= 1 &&
      (link.reads.cohost ?? 0) >= 1 &&
      at !== undefined &&
      this.room.now() - at < COHOST_READY_MS &&
      !this.room.hostIsNetwork()
    );
  }

  /** cohost.ready: 'malformed' when its members are. */
  ready(pid: ParticipantId, body: Record<string, unknown>): 'applied' | 'malformed' {
    const reach = readReach(body);
    if (reach === null) return 'malformed';
    if (reach) this.reach.set(pid, reach);
    else this.reach.delete(pid);
    this.readyAt.set(pid, this.room.now());
    this.timer ??= setInterval(() => this.tick(), REPLICA_EVERY_MS);
    return 'applied';
  }

  unready(pid: ParticipantId): void {
    this.readyAt.delete(pid);
    this.reach.delete(pid);
  }

  /** The first of: the host's choice; the DM when the host is not; the co-host there is now; the earliest by entry. */
  private pick(): ParticipantId | null {
    if (this.choice !== null && !this.eligible(this.choice)) this.choice = null;
    if (this.choice !== null) return this.choice;
    const all = Object.values(this.room.state().participants);
    if (!all.some(p => p.capabilities.includes('host') && p.capabilities.includes('dm'))) {
      const dm = all.find(p => p.capabilities.includes('dm') && this.eligible(p.id));
      if (dm) return dm.id;
    }
    const now = this.current();
    if (now !== null && this.eligible(now)) return now;
    return this.room.secrets().entryOrder.find(pid => this.eligible(pid)) ?? null;
  }

  /** Re-applies the rule (each change one line for the table), and tells the followers when the co-host or its address changed. */
  apply(): void {
    const next = this.pick();
    const had = Object.values(this.room.state().participants).filter(p => p.capabilities.includes('cohost'));
    for (const p of had) {
      if (p.id === next) continue;
      this.room.commit(
        { t: 'participant_upsert', participant: { ...p, capabilities: p.capabilities.filter(c => c !== 'cohost') } },
        next === null ? { kind: 'roles', text: 'No one can take over the room', scope: 'all' } : null,
      );
    }
    const p = next === null ? null : this.room.state().participants[next];
    if (p && !p.capabilities.includes('cohost')) {
      this.room.commit(
        { t: 'participant_upsert', participant: { ...p, capabilities: [...p.capabilities, 'cohost'] } },
        { kind: 'roles', text: `${p.nickname} is the co-host`, scope: 'all' },
      );
      this.sendReplica(p.id); // at once on becoming co-host
    }
    const msg = this.announcement();
    const text = JSON.stringify(msg);
    if (text === this.announced) return;
    this.announced = text;
    const named = msg.type === 'cohost' ? msg.participantId : null;
    const reach = named ? this.reach.get(named) : undefined;
    if (named && reach) this.lastAnnounced = { participantId: named, ...reach };
    for (const pid of Object.keys(this.room.state().participants)) this.announceTo(pid, msg);
  }

  /** Right after a welcome: where the co-host can be reached, or that there is none. */
  welcomed(pid: ParticipantId): void {
    this.announceTo(pid, this.announcement());
  }

  private announceTo(pid: ParticipantId, msg: ServerMessage): void {
    const link = this.room.link(pid);
    if (link?.sealed && (link.reads.cohost ?? 0) >= 1) this.room.send(pid, msg);
  }

  private announcement(): ServerMessage {
    const pid = this.current();
    const reach = pid === null ? undefined : this.reach.get(pid);
    if (pid === null || !reach || !this.room.sign) return NONE;
    const sessionId = this.room.state().sessionId;
    const signature = this.room.sign(announcementText(sessionId, pid, reach));
    const grace = this.room.graceSeconds;
    return { type: 'cohost', format: 1, sessionId, participantId: pid, ...reach, signature, ...(grace ? { graceSeconds: grace } : {}) };
  }

  /** Only what a new host needs: no resume keys (a device whose welcome was lost cannot follow a takeover anyway), no DM's device id
   *  (the co-host could claim to be the DM's device), and the reasons of the co-host's own answers only. */
  private replicaFor(pid: ParticipantId): Replica {
    const state = this.room.state();
    const { tokens, ledger, nextSeq, entryOrder, deviceIds } = this.room.secrets();
    const dms = new Set(
      Object.values(state.participants)
        .filter(p => p.capabilities.includes('dm'))
        .map(p => p.id),
    );
    const viewer = { id: pid, capabilities: state.participants[pid]?.capabilities ?? [] };
    return {
      state: projectState(state, viewer),
      tokenProofs: Object.fromEntries(Object.entries(tokens).map(([id, token]) => [id, tokenProof(token)])),
      deviceIds: Object.fromEntries(Object.entries(deviceIds).filter(([id]) => !dms.has(id))),
      entryOrder: [...entryOrder],
      nextSeq: Object.fromEntries(Object.keys(state.participants).map(id => [id, nextSeq[id] ?? 1])),
      answered: Object.fromEntries(
        Object.entries(ledger).map(([id, results]) => [
          id,
          results
            .slice(-REPLICA_ANSWERS)
            .map(r => ({ opId: r.opId, status: r.status, ...(r.reason && id === pid ? { reason: r.reason } : {}) })),
        ]),
      ),
      revision: state.revision,
    };
  }

  private sendReplica(pid: ParticipantId): void {
    if (!this.room.link(pid)?.sealed) return;
    this.room.send(pid, { type: 'replica', format: 1, replica: this.replicaFor(pid) });
    this.dirty = false;
    this.sentAt = this.room.now();
  }

  /** Each second while anyone has said it is ready: a lapsed ready moves the co-host, and a changed room goes to the co-host. */
  tick(): void {
    for (const [pid, at] of this.readyAt) {
      if (this.room.now() - at >= COHOST_READY_MS) this.unready(pid);
    }
    this.apply();
    const co = this.current();
    if (co !== null && this.dirty && this.room.now() - this.sentAt >= REPLICA_EVERY_MS) this.sendReplica(co);
    if (co === null && this.readyAt.size === 0) this.stop();
  }
}
