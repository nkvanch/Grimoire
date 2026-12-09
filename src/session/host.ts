// ============================================================================
// FILE: src/session/host.ts
// SessionHost: the authoritative live-session state machine.
//
// The Host owns: the transport, the participant registry (capabilities + tokens),
// the LiveSessionRevision stream, idempotency, and the canonical LiveState.
// It does NOT own and never receives: campaign preparation, DM notes,
// unrevealed encounters, secret-effect identity, prepared templates.
//
// Authorization is enforced here for every op (the per-op checks live with each
// op's handler in hostOps/). Nothing in a message can claim
// a capability; capabilities live only in this registry, keyed by participant
// id and authenticated by a per-participant token.
// ============================================================================
import {
  Capability, ClientMessage, ServerMessage, Op, OpResult, LiveState, LiveEvent, LiveEventBody,
  emptyLiveState, PublicParticipant, ParticipantId, AuditEntry, OpBody, Replica,
} from './types';
import { applyEvent, projectEvent, projectState, Viewer } from './state';
import { Connection, ServerTransport, decodeFrame, encodeFrame } from './transport';
import { isAuthorized, sanitizeRequested, GRANTABLE } from './roles';
import { isObj, str, int } from './hostValidation';
import { Audit, OpHost } from './hostOps/opHost';
import { PACKETS_THIS_APP_READS, MAX_OPS_HELD_AHEAD, readPacketTable } from './packets';
import { encounterOp } from './hostOps/encounter';
import { effectOp } from './hostOps/effects';
import { changeRequestOp } from './hostOps/changeRequests';
import { rewardOp } from './hostOps/rewards';
import { characterOp } from './hostOps/character';
import { campaignOp } from './hostOps/campaign';
import { roomOp } from './hostOps/room';
import { fromBase64 } from './sealed';
import { CohostKeeper, readRestore, tokenProof } from './cohost';
import { HELLO_WAIT_MS, MAX_GUEST_FRAME_CHARS, MAX_KNOWN_PARTICIPANTS, TOO_LARGE, idleParticipant, withoutParticipant } from './hostLimits';

export type DmPolicy = 'manual' | 'auto-first' | 'never';

export type HostPersisted = {
  state:     LiveState;
  tokens:    Record<ParticipantId, string>;
  /** Resume keys of participants that have not yet authenticated with their token (sealed connections only). */
  resumeKeys?: Record<ParticipantId, string>;
  ledger:    Record<ParticipantId, OpResult[]>;
  nextSeq:   Record<ParticipantId, number>;
  /** Who entered, in order (the host first); older snapshots have none and use the participants' order. */
  entryOrder?: ParticipantId[];
  /** A room taken over: the proofs of the old room's tokens not yet seen again, and the DMs who may still restore what they had. */
  tokenProofs?: Record<ParticipantId, string>;
  restorable?: ParticipantId[];
};

export type HostOptions = {
  sessionId:    string;
  /** HOST_SESSION_FLOW_SPEC.md's "room name, optional" — set once at hosting start, immutable
   *  for the room's lifetime. Distinct from any campaign attached later. */
  roomName?:    string | null;
  /** HOST_SESSION_FLOW_SPEC.md's "maximum participants, optional" — null/omitted = uncapped.
   *  Enforced only against a brand-new participant (see onHello) — never against a reconnect,
   *  and never against the Host's own local registerLocalHost. */
  maxParticipants?: number | null;
  now?:         () => number;
  dmPolicy?:    DmPolicy;
  newToken?:    () => string;
  ledgerLimit?: number;
  /** Called after every state change; used for Host-restart persistence. */
  persist?:     (p: HostPersisted) => void;
  restoreFrom?: HostPersisted;
  /** The host's own device makes the network (its hotspot): losing it loses the network, so no one can be co-host. */
  hostIsNetwork?: () => boolean;
  /** Signs with the room's Ed25519 key (base64), for the co-host announcement; absent: no one is told where the co-host is. */
  signCohost?: (message: Uint8Array) => string;
  /** Sent with the announcement: how long followers wait for this host before going to the co-host (a phone that may sleep: 15). */
  cohostGraceSeconds?: number;
  /** Start as the room taken over from this replica (CONTRACTS.md, "The takeover"): its state, numbering and answers; nobody connected,
   *  nobody host or co-host until registerLocalHost; an old token is let in when its SHA-256 matches the replica's proof. */
  takeover?: Replica;
};

/** `reads`: the packet table the participant's hello announced (what it reads above the baseline); none: nothing above it. */
type Entry = { conn: Connection | null; reads?: Record<string, number> };

/** The largest sealed prep the room relays (the desktop's CONTRACTS.md: 3,000,000 characters, so a sealed frame stays under 4 MB). */
export const MAX_PREP_BOX_CHARS = 3_000_000;
/** In a room taken over, how far a participant's first action may be ahead of the replica's numbering (CONTRACTS.md, "The takeover"). */
const TAKEOVER_SKIP = 8;

export class SessionHost {
  private state: LiveState;
  private readonly now: () => number;
  private readonly dmPolicy: DmPolicy;
  private readonly newToken: () => string;
  private readonly ledgerLimit: number;
  private readonly persist?: (p: HostPersisted) => void;

  private tokens: Record<ParticipantId, string> = {};
  private resumeKeys: Record<ParticipantId, string> = {};
  private ledger: Record<ParticipantId, OpResult[]> = {};
  private nextSeq: Record<ParticipantId, number> = {};
  private held: Record<ParticipantId, Map<number, Op>> = {};
  private entries = new Map<ParticipantId, Entry>();
  private bound = new Map<Connection, ParticipantId>();
  /** Connections that have not said hello yet, each with the timer that closes it. */
  private waiting = new Map<Connection, ReturnType<typeof setTimeout>>();
  private server: ServerTransport | null = null;
  private tokenCounter = 0;
  private entryOrder: ParticipantId[] = [];
  private deviceIds: Record<ParticipantId, string> = {};
  private tokenProofs: Record<ParticipantId, string> = {};
  /** In a room taken over: who held DM in the replica, each allowed one dm.restore. */
  private restorable = new Set<ParticipantId>();
  /** In a room taken over: participants whose first new action has not come yet (not kept across a restart of the room). */
  private firstAfterTakeover = new Set<ParticipantId>();
  /** The co-host (decision 2 of 2026-11-25): its rule, its replica and its announcement live in cohost.ts. */
  private readonly cohost: CohostKeeper;
  /** The op handlers in hostOps/ reach this host only through this. */
  private readonly ops: OpHost = {
    state: () => this.state,
    commit: (body, actorId, audit) => this.commit(body, actorId, audit),
    now: () => this.now(),
    sendSnapshot: pid => this.sendSnapshot(pid),
    resyncAll: () => {
      for (const [pid, entry] of this.entries) {
        if (entry.conn) this.sendSnapshot(pid);
      }
    },
  };

  constructor(opts: HostOptions) {
    this.now = opts.now ?? (() => Date.now());
    this.dmPolicy = opts.dmPolicy ?? 'manual';
    this.newToken = opts.newToken ?? (() => `t${++this.tokenCounter}_${Math.random().toString(36).slice(2, 12)}`);
    this.ledgerLimit = opts.ledgerLimit ?? 500;
    this.persist = opts.persist;
    this.cohost = new CohostKeeper({
      state: () => this.state,
      now: () => this.now(),
      link: pid => {
        const e = this.entries.get(pid);
        return e?.conn ? { sealed: e.conn.sealed === true, reads: e.reads ?? {} } : null;
      },
      commit: (body, audit) => { this.commit(body, null, audit); },
      send: (pid, msg) => {
        const c = this.entries.get(pid)?.conn;
        if (c) this.send(c, msg);
      },
      secrets: () => ({ tokens: this.tokens, ledger: this.ledger, nextSeq: this.nextSeq, entryOrder: this.entryOrder, deviceIds: this.deviceIds }),
      hostIsNetwork: opts.hostIsNetwork ?? (() => false),
      ...(opts.signCohost ? { sign: opts.signCohost } : {}),
      ...(opts.cohostGraceSeconds ? { graceSeconds: opts.cohostGraceSeconds } : {}),
    });
    if (opts.restoreFrom) {
      const r = JSON.parse(JSON.stringify(opts.restoreFrom)) as HostPersisted;
      this.state = r.state;
      this.tokens = r.tokens;
      this.resumeKeys = r.resumeKeys ?? {};
      this.ledger = r.ledger;
      this.nextSeq = r.nextSeq;
      this.entryOrder = r.entryOrder ?? Object.keys(r.state.participants);
      this.tokenProofs = r.tokenProofs ?? {};
      this.restorable = new Set(r.restorable ?? []);
      // No connections survive a process restart.
      for (const p of Object.values(this.state.participants)) {
        p.connected = false;
        this.entries.set(p.id, { conn: null });
      }
    } else if (opts.takeover) {
      const r = JSON.parse(JSON.stringify(opts.takeover)) as Replica;
      for (const p of Object.values(r.state.participants)) {
        p.connected = false;
        if (p.capabilities.includes('dm')) this.restorable.add(p.id);
        this.firstAfterTakeover.add(p.id);
        p.capabilities = p.capabilities.filter(c => c !== 'host' && c !== 'cohost');
        this.entries.set(p.id, { conn: null });
      }
      this.state = { ...r.state, revision: r.revision };
      this.tokenProofs = r.tokenProofs;
      this.nextSeq = r.nextSeq;
      // a re-sent action the old room answered is answered again from these, and not applied twice
      this.ledger = Object.fromEntries(Object.entries(r.answered).map(([id, list]) => [id, list.map(a => ({ ...a, revision: r.revision }))]));
      this.entryOrder = r.entryOrder;
      this.deviceIds = r.deviceIds;
    } else {
      this.state = emptyLiveState(opts.sessionId, opts.roomName ?? null, opts.maxParticipants ?? null);
    }
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  async start(server: ServerTransport): Promise<void> {
    this.server = server;
    await server.listen(conn => this.accept(conn));
  }

  stop(): void {
    for (const conn of [...this.waiting.keys()]) this.stopWaiting(conn);
    this.cohost.stop();
    this.server?.close();
    this.server = null;
  }

  /** Registers the Host device's own participant. `host` is only ever granted here. */
  registerLocalHost(id: ParticipantId, nickname: string, extra: Capability[] = []): string {
    const caps: Capability[] = ['host', ...extra.filter(c => GRANTABLE.includes(c))];
    const token = this.tokens[id] ?? this.newToken();
    this.tokens[id] = token;
    delete this.tokenProofs[id];
    this.entries.set(id, this.entries.get(id) ?? { conn: null });
    if (!this.entryOrder.includes(id)) this.entryOrder.unshift(id);
    const existing = this.state.participants[id];
    const participant: PublicParticipant = {
      id, nickname, capabilities: caps, connected: existing?.connected ?? false,
      characterId: existing?.characterId ?? null,
    };
    this.commit({ t: 'participant_upsert', participant }, id,
      { kind: 'participant', text: `${nickname} is hosting`, scope: 'all' });
    return token;
  }

  /** How many connected devices (other than this one) are on a connection that is not sealed. */
  unprotectedCount(): number {
    let n = 0;
    for (const [pid, entry] of this.entries) {
      if (!entry.conn || this.state.participants[pid]?.capabilities.includes('host')) continue;
      if (entry.conn.sealed !== true) n++;
    }
    return n;
  }

  /** Test/diagnostic access to canonical state. Never handed to a UI for a Host-only device. */
  debugState(): LiveState {
    return JSON.parse(JSON.stringify(this.state)) as LiveState;
  }

  toPersisted(): HostPersisted {
    return JSON.parse(JSON.stringify({
      state: this.state, tokens: this.tokens, resumeKeys: this.resumeKeys, ledger: this.ledger, nextSeq: this.nextSeq,
      entryOrder: this.entryOrder, tokenProofs: this.tokenProofs, restorable: [...this.restorable],
    })) as HostPersisted;
  }

  // ── Connections ────────────────────────────────────────────────────────────

  private accept(conn: Connection): void {
    conn.onFrame(frame => this.onFrame(conn, frame));
    conn.onClose(() => this.onClose(conn));
    const timer = setTimeout(() => {
      this.waiting.delete(conn);
      conn.close();
    }, HELLO_WAIT_MS);
    (timer as { unref?: () => void }).unref?.();   // in tests: a waiting connection does not keep the process alive
    this.waiting.set(conn, timer);
  }

  private stopWaiting(conn: Connection): void {
    clearTimeout(this.waiting.get(conn));
    this.waiting.delete(conn);
  }

  private send(conn: Connection, msg: ServerMessage): void {
    conn.send(encodeFrame(msg));
  }

  private onClose(conn: Connection): void {
    this.stopWaiting(conn);
    const pid = this.bound.get(conn);
    this.bound.delete(conn);
    if (!pid) return;
    const entry = this.entries.get(pid);
    if (!entry || entry.conn !== conn) return;      // replaced by a newer connection
    entry.conn = null;
    const p = this.state.participants[pid];
    if (p?.connected) {
      this.commit({ t: 'participant_upsert', participant: { ...p, connected: false } }, pid,
        { kind: 'participant', text: `${p.nickname} disconnected`, scope: 'all' });
    }
    this.cohost.apply();
  }

  private onFrame(conn: Connection, frame: string): void {
    const pid = this.bound.get(conn);
    const joined = pid !== undefined && this.entries.get(pid)?.conn === conn;
    const trusted = joined && !!this.state.participants[pid]?.capabilities.some(c => c === 'dm' || c === 'host');
    const tooLarge = frame.length > MAX_GUEST_FRAME_CHARS && !trusted;
    if (tooLarge && !joined) {
      // not read at all: a stranger's 4 MB is not worth parsing
      this.send(conn, { type: 'error', message: 'message too large' });
      conn.close();
      return;
    }
    const msg = decodeFrame<ClientMessage>(frame);
    if (!isObj(msg) || typeof msg.type !== 'string') {
      this.send(conn, { type: 'error', message: 'malformed message' });
      return;
    }
    if (tooLarge && msg.type !== 'op') {
      this.send(conn, { type: 'error', message: 'message too large' });
      return;
    }
    // Unauthenticated, pre-hello — never registers a participant or grants anything.
    if (msg.type === 'peek') { this.onPeek(conn, msg); return; }
    if (msg.type === 'hello') {
      // one connection is one participant: a second identity on it would stay "connected" after the connection is gone
      if (pid !== undefined && msg.participantId !== pid) this.send(conn, { type: 'error', message: 'this connection has already joined' });
      else this.onHello(conn, msg);
      return;
    }
    if (!pid || !joined) {
      this.send(conn, { type: 'error', message: 'hello required' });
      return;
    }
    if (msg.type === 'resync') {
      this.sendSnapshot(pid);
      return;
    }
    if (msg.type === 'op') {
      // an action over the limit keeps its place in the sequence (so the ones after it are not held for good) and is refused there
      const op: Op = tooLarge && isObj(msg.op) ? { opId: msg.op.opId, seq: msg.op.seq, body: TOO_LARGE } : msg.op;
      this.onOp(pid, conn, op);
      return;
    }
    this.send(conn, { type: 'error', message: 'unknown message type' });
  }

  private onHello(conn: Connection, msg: Extract<ClientMessage, { type: 'hello' }>): void {
    const packets = readPacketTable(msg.packets);
    // the character id is kept and sent to everyone, so it has the length limit every other kept text has
    const characterIdOk = msg.characterId === undefined || msg.characterId === null || str(msg.characterId);
    if (!str(msg.participantId) || !str(msg.nickname) || packets === null || !validDeviceIdentity(msg) || !characterIdOk) {
      this.send(conn, { type: 'error', message: 'malformed hello' });
      return;
    }
    const pid = msg.participantId;
    const known = this.state.participants[pid];
    let token: string;
    // A resume key counts only inside a sealed connection (it is never sent plain), and only 16 to 128 characters long.
    const resumeKey = conn.sealed === true && typeof msg.resumeKey === 'string' && msg.resumeKey.length >= 16 && msg.resumeKey.length <= 128
      ? msg.resumeKey : null;

    if (known) {
      // in a room taken over, an old token is known only by its proof until it is seen again (CONTRACTS.md, "The takeover")
      const byProof = !!msg.token && this.tokens[pid] === undefined && this.tokenProofs[pid] === tokenProof(msg.token);
      if (byProof) { this.tokens[pid] = msg.token as string; delete this.tokenProofs[pid]; }
      const byToken = !!msg.token && msg.token === this.tokens[pid];
      // the app that never received its token (the welcome was lost) is let back in by its key, and given the token again
      const byResumeKey = !byToken && resumeKey !== null && this.resumeKeys[pid] === resumeKey;
      if (!byToken && !byResumeKey) {
        this.send(conn, { type: 'error', message: 'authentication failed' });
        conn.close();
        return;
      }
      if (byToken) delete this.resumeKeys[pid];   // it has its token now: the key opens nothing any more
      token = this.tokens[pid];
      const old = this.entries.get(pid)?.conn;
      if (old && old !== conn) { this.bound.delete(old); old.close(); }
      this.entries.set(pid, { conn, reads: packets ?? {} });
      this.bound.set(conn, pid);
      // A returning participant may change what it asks for. Player is freely grantable; DM follows the
      // policy (never auto-granted over an existing DM); nothing is ever REMOVED by a hello.
      const requested = sanitizeRequested(msg.requestedCapabilities);
      const caps: Capability[] = [...known.capabilities];
      if (requested.includes('player') && !caps.includes('player')) caps.push('player');
      let requestedDm = false;
      if (requested.includes('dm') && !caps.includes('dm')) {
        const dmHeld = Object.values(this.state.participants).some(p => p.capabilities.includes('dm'));
        if (this.dmPolicy === 'auto-first' && !dmHeld) caps.push('dm');
        else if (this.dmPolicy !== 'never') requestedDm = true;
      }
      const upserted: PublicParticipant = {
        ...known, nickname: msg.nickname, connected: true, capabilities: caps,
        characterId: typeof msg.characterId === 'string' ? msg.characterId : known.characterId,
      };
      delete upserted.requestedDm;
      if (requestedDm) upserted.requestedDm = true;
      // Announce reconnect to everyone else first; the joiner gets the fresh view in welcome.
      this.commit({ t: 'participant_upsert', participant: upserted }, pid,
        { kind: 'participant', text: `${msg.nickname} reconnected`, scope: 'all' }, conn);
    } else {
      if (this.state.maxParticipants !== null && this.connectedCount() >= this.state.maxParticipants) {
        this.send(conn, { type: 'error', message: 'This room is full.' });
        conn.close();
        return;
      }
      if (Object.keys(this.state.participants).length >= MAX_KNOWN_PARTICIPANTS && !this.forgetIdle()) {
        this.send(conn, { type: 'error', message: 'This room has let in as many devices as it can hold. Ask the host to open a new room.' });
        conn.close();
        return;
      }
      token = this.newToken();
      this.tokens[pid] = token;
      if (resumeKey !== null) this.resumeKeys[pid] = resumeKey;
      const requested = sanitizeRequested(msg.requestedCapabilities);
      const caps: Capability[] = [];
      let requestedDm = false;
      if (requested.includes('player')) caps.push('player');
      if (requested.includes('dm')) {
        const dmHeld = Object.values(this.state.participants).some(p => p.capabilities.includes('dm'));
        if (this.dmPolicy === 'auto-first' && !dmHeld) caps.push('dm');
        else if (this.dmPolicy !== 'never') requestedDm = true;
      }
      const participant: PublicParticipant = {
        id: pid, nickname: msg.nickname, capabilities: caps, connected: true,
        characterId: typeof msg.characterId === 'string' ? msg.characterId : null,
        ...(requestedDm ? { requestedDm: true } : {}),
      };
      this.entries.set(pid, { conn, reads: packets ?? {} });
      this.bound.set(conn, pid);
      this.entryOrder.push(pid);
      this.commit({ t: 'participant_upsert', participant }, pid,
        { kind: 'participant', text: `${msg.nickname} joined`, scope: 'all' }, conn);
    }
    if (typeof msg.deviceId === 'string') this.deviceIds[pid] = msg.deviceId;
    this.stopWaiting(conn);

    const me = this.state.participants[pid];
    // a device key new to the room: kept for the DM's view, and each connected DM is sent it in a fresh snapshot (CONTRACTS.md, decision 3)
    const key = typeof msg.devicePublicKey === 'string' ? msg.devicePublicKey : null;
    const newKey = key !== null && this.state.devices?.[pid] !== key;
    if (newKey) this.state = { ...this.state, devices: { ...(this.state.devices ?? {}), [pid]: key } };
    // actions that arrived ahead of a missing one on an earlier connection: the app sends again whatever was never answered
    delete this.held[pid];
    this.send(conn, {
      type: 'welcome', participantId: pid, token, capabilities: me.capabilities,
      sessionId: this.state.sessionId, revision: this.state.revision,
      view: projectState(this.state, this.viewerOf(pid)),
      // a peer that reads packet tables is told where this room's numbering of its actions stands, so it goes on from there
      ...(packets ? { packets: PACKETS_THIS_APP_READS, nextSeq: this.nextSeq[pid] ?? 1 } : {}),
    });
    if (newKey) {
      for (const [other, p] of Object.entries(this.state.participants)) {
        if (other !== pid && p.capabilities.includes('dm') && this.entries.get(other)?.conn) this.sendSnapshot(other);
      }
    }
    this.persistNow();
    this.cohost.welcomed(pid);
    this.cohost.apply();
  }

  /** In a full room, forgets a device that only said hello and left (hostLimits.ts). Says whether room was made. */
  private forgetIdle(): boolean {
    const pid = idleParticipant(this.state, this.ledger, this.cohost.choice);
    if (pid === undefined) return false;
    this.state = withoutParticipant(this.state, pid);
    for (const kept of [this.tokens, this.resumeKeys, this.ledger, this.nextSeq, this.held, this.deviceIds, this.tokenProofs]) delete kept[pid];
    this.entries.delete(pid);
    this.entryOrder = this.entryOrder.filter(id => id !== pid);
    this.restorable.delete(pid);
    this.firstAfterTakeover.delete(pid);
    this.ops.resyncAll();   // as after a restore: there is no event for "forgotten", so each device is sent its view again
    return true;
  }

  /** Answers a room-info query without registering a participant — see ClientMessage's 'peek'. */
  private connectedCount(): number {
    return Object.values(this.state.participants).filter(p => p.connected).length;
  }

  private onPeek(conn: Connection, msg: Extract<ClientMessage, { type: 'peek' }>): void {
    const reads = readPacketTable(msg.packets);
    const host = Object.values(this.state.participants).find(p => p.capabilities.includes('host'));
    this.send(conn, {
      type: 'peek_result',
      sessionId: this.state.sessionId,
      hostNickname: host?.nickname ?? null,
      roomName: this.state.roomName,
      campaign: this.state.campaign,
      participantCount: this.connectedCount(),
      maxParticipants: this.state.maxParticipants,
      // 'auto-first' is the only policy where a DM can join without the Host acting — every
      // other policy ('manual', 'never') means SOME participant request needs Host attention,
      // which is what "approval required" means to a prospective joiner.
      dmApprovalRequired: this.dmPolicy !== 'auto-first',
      ended: this.state.ended,
      ...(reads ? { packets: PACKETS_THIS_APP_READS } : {}),   // a peek with a malformed table is answered as an old peek
    });
  }

  private viewerOf(pid: ParticipantId): Viewer {
    return { id: pid, capabilities: this.state.participants[pid]?.capabilities ?? [] };
  }

  private sendSnapshot(pid: ParticipantId): void {
    const conn = this.entries.get(pid)?.conn;
    if (!conn) return;
    this.send(conn, {
      type: 'snapshot', revision: this.state.revision,
      view: projectState(this.state, this.viewerOf(pid)),
    });
  }

  // ── Event commit + broadcast ───────────────────────────────────────────────

  private commit(
    body: LiveEventBody, actorId: ParticipantId | null,
    audit: Audit | null,
    exceptConn?: Connection,
  ): LiveEvent {
    const revision = this.state.revision + 1;
    const at = this.now();
    const auditEntry: AuditEntry | null = audit
      ? { revision, at, actorId, kind: audit.kind, text: audit.text, scope: audit.scope,
          ...(audit.participantIds ? { participantIds: audit.participantIds } : {}),
          ...(audit.refId ? { refId: audit.refId } : {}) }
      : null;
    const ev: LiveEvent = { revision, at, actorId, body, audit: auditEntry };
    this.state = applyEvent(this.state, ev);
    for (const [pid, entry] of this.entries) {
      if (!entry.conn || entry.conn === exceptConn) continue;
      const projected = projectEvent(this.state, ev, this.viewerOf(pid));
      this.send(entry.conn, { type: 'event', revision, event: projected });
    }
    this.persistNow();
    return ev;
  }

  private persistNow(): void {
    this.cohost.changed();
    this.persist?.(this.toPersisted());
  }

  /** The last co-host this room announced, kept after it is gone (an old host looks there for its room taken over). */
  lastCohost(): CohostKeeper['lastAnnounced'] {
    return this.cohost.lastAnnounced;
  }

  /** This device's own token in its room (an old host joins the room taken over with it; the new room knows it by its proof). */
  tokenOf(pid: ParticipantId): string | undefined {
    return this.tokens[pid];
  }

  /** Connected participants other than the host itself. */
  connectedGuests(): number {
    return Object.values(this.state.participants).filter(p => p.connected && !p.capabilities.includes('host')).length;
  }

  /** Whether a participant could be made co-host now (the host screen's "Make co-host"). */
  cohostEligible(pid: ParticipantId): boolean {
    return this.cohost.eligible(pid);
  }

  /** What the room does each second while anyone is ready to take over (tests call it with their own clock). */
  tickCohost(): void {
    this.cohost.tick();
  }

  /** dm.restore (CONTRACTS.md, "The takeover", point 5): in a room taken over, a DM of the old room puts back, once, the fights and
   *  effects a player's device never had in full (readRestore says what and why). A state some view cannot be made from is refused: it
   *  would break the room for everyone, and stay broken in what the room keeps. */
  private restore(pid: ParticipantId, given: unknown, done: (status: OpResult['status'], reason?: string) => OpResult): OpResult {
    if (!this.restorable.has(pid)) return done('rejected', 'not-restorable');
    const parts = readRestore(given, this.state.sessionId);
    if (!parts) return done('rejected', 'malformed');
    const next: LiveState = { ...this.state, ...parts, revision: this.state.revision + 1 };
    try {
      for (const p of [...Object.values(next.participants), { id: '', capabilities: [] as Capability[] }]) projectState(next, { id: p.id, capabilities: p.capabilities });
    } catch {
      return done('rejected', 'malformed');
    }
    this.restorable.delete(pid);
    this.state = next;
    this.persistNow();
    this.ops.resyncAll();   // each sees only its own view
    return done('applied');
  }

  // ── Ops ────────────────────────────────────────────────────────────────────

  private onOp(pid: ParticipantId, conn: Connection, op: Op): void {
    if (!isObj(op) || !str(op.opId) || !int(op.seq) || op.seq < 1 || !isObj(op.body) || typeof op.body.kind !== 'string') {
      this.send(conn, { type: 'result', result: { opId: String((op as Op | undefined)?.opId ?? ''), status: 'rejected', reason: 'malformed-op', revision: this.state.revision } });
      return;
    }
    const ledger = (this.ledger[pid] ??= []);
    const dup = ledger.find(r => r.opId === op.opId);
    if (dup) {
      this.send(conn, { type: 'result', result: { ...dup, duplicate: true } });
      return;
    }
    let expected = this.nextSeq[pid] ?? 1;
    // the replica can be a second behind: the numbers before a participant's first new action were answered by the old room and will
    // not come, so the room goes on from it (by at most 8) instead of holding it for good
    if (this.firstAfterTakeover.delete(pid) && op.seq > expected && op.seq - expected <= TAKEOVER_SKIP) {
      expected = op.seq;
      this.nextSeq[pid] = op.seq;
    }
    if (op.seq < expected) {
      // A different opId reusing a consumed sequence number, or a ledger eviction.
      this.send(conn, { type: 'result', result: { opId: op.opId, status: 'rejected', reason: 'sequence-consumed', revision: this.state.revision } });
      return;
    }
    if (op.seq > expected) {
      // held until the ones before it arrive, but only a few: on one connection frames come in order, so a number far ahead is not a late neighbour
      if (op.seq - expected > MAX_OPS_HELD_AHEAD) {
        this.send(conn, { type: 'result', result: { opId: op.opId, status: 'rejected', reason: 'sequence-gap', revision: this.state.revision } });
        return;
      }
      (this.held[pid] ??= new Map()).set(op.seq, op);      // wait for the gap to fill
      return;
    }
    this.processInOrder(pid, conn, op);
    // Drain anything that was waiting for this sequence number.
    const heldOps = this.held[pid];
    while (heldOps && heldOps.has(this.nextSeq[pid] ?? 1)) {
      const next = heldOps.get(this.nextSeq[pid] ?? 1)!;
      heldOps.delete(next.seq);
      this.processInOrder(pid, conn, next);
    }
  }

  private processInOrder(pid: ParticipantId, conn: Connection, op: Op): void {
    this.nextSeq[pid] = op.seq + 1;
    let result: OpResult;
    try {
      result = this.execute(pid, op);
    } catch (e) {
      result = { opId: op.opId, status: 'rejected', reason: `internal: ${(e as Error).message}`, revision: this.state.revision };
    }
    const ledger = (this.ledger[pid] ??= []);
    ledger.push(result);
    if (ledger.length > this.ledgerLimit) ledger.shift();
    this.persistNow();
    const live = this.entries.get(pid)?.conn;
    this.send(live ?? conn, { type: 'result', result });
    this.cohost.apply();
  }

  /** dm.send_prep (decision 3 of 2026-11-25, the desktop's CONTRACTS.md): the sealed prep goes to its target's connection and the room
   *  keeps nothing of it: no state, no event, no audit line, nothing persisted. */
  private relayPrep(pid: ParticipantId, body: Extract<OpBody, { kind: 'dm.send_prep' }>, done: (status: OpResult['status'], reason?: string) => OpResult): OpResult {
    if (!str(body.to) || typeof body.sealed !== 'string' || body.sealed.length === 0 || body.sealed.length > MAX_PREP_BOX_CHARS) return done('rejected', 'malformed');
    if (!this.state.participants[body.to]) return done('rejected', 'unknown-participant');
    const target = this.entries.get(body.to);
    if (!target?.conn) return done('rejected', 'not-connected');
    if ((target.reads?.prep ?? 0) < 1) return done('rejected', 'prep-not-read');
    this.send(target.conn, { type: 'prep', format: 1, from: pid, sealed: body.sealed });
    return done('applied');
  }

  private execute(pid: ParticipantId, op: Op): OpResult {
    const actor = this.state.participants[pid];
    const body = op.body;
    const done = (status: OpResult['status'], reason?: string): OpResult =>
      ({ opId: op.opId, status, ...(reason ? { reason } : {}), revision: this.state.revision });

    if (!actor) return done('forbidden', 'unknown-participant');
    if (body === TOO_LARGE) return done('rejected', 'too-large');
    if (!isAuthorized(actor.capabilities, body.kind)) return done('forbidden', `requires-capability:${body.kind.split('.')[0]}`);
    if (this.state.ended) return done('rejected', 'session-ended');

    switch (body.kind) {
      case 'dm.activate_encounter':
      case 'dm.end_encounter':
      case 'dm.set_turn_order':
      case 'dm.next_turn':
      case 'dm.previous_turn':
      case 'dm.add_combatant':
      case 'dm.remove_combatant':
      case 'dm.set_combatant_hp':
      case 'dm.set_combatant_exact_hp':
      case 'dm.set_combatant_conditions':
      case 'dm.set_combatant_resources':
      case 'dm.set_combatant_visibility':
        return encounterOp(this.ops, pid, body, done);

      case 'dm.apply_effect':
      case 'dm.mark_due':
      case 'dm.tick_rounds':
      case 'dm.end_effect':
      case 'dm.convert_effect_visibility':
      case 'dm.add_effect_target':
        return effectOp(this.ops, pid, body, done);

      case 'dm.request_change':
      case 'dm.cancel_request':
      case 'player.respond':
        return changeRequestOp(this.ops, pid, actor, body, done);

      case 'dm.grant_reward':
      case 'dm.cancel_reward':
      case 'player.respond_reward':
        return rewardOp(this.ops, pid, actor, body, done);

      case 'player.report_character':
      case 'player.set_persona':
        return characterOp(this.ops, pid, body, done);

      case 'dm.select_campaign':
      case 'dm.unlink_campaign':
      case 'player.suggest_rule':
      case 'dm.resolve_rule_suggestion':
        return campaignOp(this.ops, pid, body, done);

      case 'dm.send_prep':
        return this.relayPrep(pid, body, done);

      // nothing goes into the room's history but a change of co-host
      case 'cohost.ready':
        return this.cohost.ready(pid, body) === 'malformed' ? done('rejected', 'malformed') : done('applied');
      case 'cohost.unready':
        this.cohost.unready(pid);
        return done('applied');

      case 'dm.restore':
        return this.restore(pid, body.state, done);

      case 'host.assign_capabilities': {
        const target = this.state.participants[body.participantId];
        const choosesCohost = Array.isArray(body.capabilities) && (body.capabilities as unknown[]).includes('cohost');
        const wanted = sanitizeRequested(body.capabilities);
        const roles = target?.capabilities.filter(c => GRANTABLE.includes(c)) ?? [];
        // choosing the co-host alone changes no role, so it adds no "is now" line
        const rolesSame = !!target && !target.requestedDm && roles.length === wanted.length && wanted.every(c => roles.includes(c));
        const result = choosesCohost && rolesSame ? done('applied') : roomOp(this.ops, pid, body, done);
        if (choosesCohost && result.status === 'applied') this.cohost.choice = body.participantId;
        return result;
      }

      case 'dm.add_session_log':
      case 'host.end_session':
        return roomOp(this.ops, pid, body, done);

      default:
        return done('rejected', 'unknown-op');
    }
  }
}

/** hello's device identity (decision 3 of 2026-11-25, the desktop's CONTRACTS.md): each optional; when present, deviceId is a text of
 *  1 to 200 characters and devicePublicKey the base64 of a 32-byte key. Anything else is a malformed hello. */
function validDeviceIdentity(msg: { deviceId?: unknown; devicePublicKey?: unknown }): boolean {
  if (msg.deviceId !== undefined && !(typeof msg.deviceId === 'string' && msg.deviceId.length >= 1 && msg.deviceId.length <= 200)) return false;
  if (msg.devicePublicKey === undefined) return true;
  try {
    return typeof msg.devicePublicKey === 'string' && fromBase64(msg.devicePublicKey).length === 32;
  } catch {
    return false;
  }
}
