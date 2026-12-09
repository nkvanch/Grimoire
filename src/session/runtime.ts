// ============================================================================
// FILE: src/session/runtime.ts
// App-level runtime for the Host / DM / Player session layer. One device is in
// at most one live session at a time; its participation is described by
// capabilities (host / dm / player), never by "who created the room".
// Screens observe `useSessionRuntime` and call the runtime; all rules live in
// host.ts / peer.ts / state.ts.
// ============================================================================
import { create } from 'zustand';
import { SessionHost, DmPolicy, HostPersisted } from './host';
import { SessionPeer, PeerStatus, peerStorageKey, loadStoredIdentity, keptElsewhere, setAsideOtherRoom, StoredIdentity } from './peer';
import { PrepService, SecretVault } from './prep';
import { KeyValueStore } from './kv';
import { ClientTransport, Connection, ServerTransport } from './transport';
import { Capability, CharacterAdapter, ViewState, ParticipantId, PeekResult, Replica } from './types';
import { peekRoom } from './roomPeek';
import { projectState } from './state';
import type { Announcement } from './cohost';
import { RoomKeyChangedError, RoomNotProtectedError, trustRoomKey as trustKey } from './sealed';
import { loadInstalledPacks } from '../db/packRegistryRepo';
import type { ActiveComponents } from './effectBridge';

// ── Store mirrored for React ──────────────────────────────────────────────────

export type RuntimeMode = 'idle' | 'hosting' | 'joined';

export type RuntimeState = {
  mode:         RuntimeMode;
  busy:         boolean;
  error:        string | null;
  address:      string | null;            // Host: where others connect ("ip:port")
  roomCode:     string | null;
  participantId: ParticipantId | null;
  nickname:     string;
  capabilities: Capability[];
  status:       PeerStatus;
  view:         ViewState | null;
  version:      number;                   // bumps on every peer notification
  sealed:       boolean;                  // the joined connection is sealed (protected from listeners and tampering)
  unprotected:  number;                   // hosting: connected devices whose connection is not sealed
  keyChange:    boolean;                  // the room's key changed, or it stopped sealing: the person decides whether to trust it
  /** After a takeover by a player's device (decision 2): the DM is asked before putting back what it hid. */
  restoreOffer: boolean;
  /** Hosting: the co-host took this room over while this device was away; the person can join it there as who they were. */
  takenOver:    { address: string; port: number; nickname: string; roomPublicKey: string } | null;
};

const INITIAL: RuntimeState = {
  mode: 'idle', busy: false, error: null, address: null, roomCode: null, participantId: null,
  nickname: '', capabilities: [], status: 'disconnected', view: null, version: 0, sealed: false, unprotected: 0, keyChange: false,
  restoreOffer: false, takenOver: null,
};

export const useSessionRuntime = create<RuntimeState>(() => INITIAL);

// ── Dependencies (injectable for tests) ───────────────────────────────────────

export type RuntimeDeps = {
  kv:                 KeyValueStore;
  /** Transports the Host listens on for remote participants (LAN in production). */
  remoteServer:       () => ServerTransport;
  /** Loopback used by the Host device's own participant. */
  localLink:          () => { server: ServerTransport; client: ClientTransport };
  /** Client transport for joining a remote Host at host:port. */
  remoteClient:       (host: string, port: number) => ClientTransport;
  /** Wraps the transport other devices join on, so the room seals their connections (src/session/sealed.ts). The Host's own loopback
   *  link is not wrapped. */
  /** `onlyProtected`: a device that does not seal is turned away (the sealed transport's `required` mode); otherwise it is let in plain. */
  sealServer?:        (server: ServerTransport, onlyProtected: boolean) => Promise<ServerTransport>;
  /** Same room, with the sealed handshake first (src/session/sealed.ts). Peeking stays on remoteClient: a peek is public and plain. */
  /** `expectKey`: a room taken over, which must prove the key the old room announced (sealed.ts). */
  sealedClient?:      (host: string, port: number, expectKey?: string) => ClientTransport;
  /** This device's room key (decision 2 of 2026-11-25): it signs the co-host announcement when hosting, and a room this device takes
   *  over has it. Absent (a build that cannot host): the device never offers to take a room over. */
  roomKey?:           () => Promise<{ publicKey: string; sign: (message: Uint8Array) => string }>;
  /** This device's identity for hello (decision 3 of 2026-11-25): its id and long-lived public key. Absent or failing: hello carries neither. */
  deviceIdentity?:    () => Promise<{ deviceId: string; publicKey: string } | null>;
  /** Takes a session prep sealed to this device (decision 3 of 2026-11-25): opens and keeps it. Absent: the device does not read preps. */
  receivePrep?:       (from: ParticipantId, sealed: string) => void;
  /** Opens a DM challenge sealed to this device's key (dmChallenge.ts), so a room linked to its campaign can seat it as DM. Absent: the
   *  device does not read dm_challenge and stays on the host's click. */
  openDmChallenge?:   (box: string) => Promise<{ nonce: string; room: string } | null>;
  /** The local IP other devices should use, or null when offline. `ownNetwork`: this device makes that network (its hotspot). */
  localAddress:       () => Promise<{ host: string; code: string | null; ownNetwork?: boolean } | null>;
  port:               number;
  newId:              () => string;
  /** A participant's token, from a secure random source: the co-host's replica carries SHA-256 proofs of them, which only a token
   *  too long to guess keeps from being checked offline. Absent (tests): made from newId. */
  newToken?:          () => string;
  /** Applies the player's own active effect components to their real character. */
  effectSink?:        (characterId: string, active: ActiveComponents[]) => void;
  /** Calls `cb` (debounced by the implementation) when the character's DM-visible state changes. Returns an unsubscribe. */
  watchCharacter?:    (characterId: string, cb: () => void) => () => void;
};

function combineServers(...servers: ServerTransport[]): ServerTransport {
  return {
    listen: async (onConnection: (c: Connection) => void) => {
      await Promise.all(servers.map(s => s.listen(onConnection)));
    },
    close: () => servers.forEach(s => s.close()),
  };
}

const KEY_DEVICE = 'session.device.participantId';
/** A phone host may only be away for a moment (screen off, app switched), so followers wait longer before going to the co-host. */
const PHONE_HOST_GRACE_SECONDS = 15;
const KEY_HOST_SNAPSHOT = 'session.host.snapshot';
/** Where the hosting device's own connection keeps its token and view: one room at a time. */
/** The id this device took in one room that knew its own id but whose token the device no longer had (joinAsNew). */
const keyDeviceIn = (sessionId: string): string => `${KEY_DEVICE}@${sessionId}`;
const localPeerKey = (participantId: string): string => `session.peer.${participantId}@local`;
/** A device that can take the room over says so this often (the room lets a ready lapse after 30 s). */
const COHOST_RENEW_MS = 10_000;
/** A room taken over that nobody followed looks this often whether the old host answers again (followers arrive within seconds). */
const STEP_DOWN_CHECK_MS = 10_000;
/** After the grace, a follower looks this often whether the co-host has started the room, while it keeps trying the old host. */
const FOLLOW_LOOK_MS = 2_000;
/** How long an old host waits for a co-host alone in its room taken over to come back by itself before offering to join it there. */
const COMEBACK_WAIT_MS = 25_000;

export class SessionRuntime {
  private host: SessionHost | null = null;
  private peer: SessionPeer | null = null;
  private unsubscribe: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private wantConnected = false;
  private blockedRoom: RoomKeyChangedError | null = null;
  private lastEffectSig = '';
  private bridgedCharacter: string | null = null;
  private announced = false;
  private stopWatch: (() => void) | null = null;
  // the co-host and the takeover (decision 2 of 2026-11-25)
  private readyTimer: ReturnType<typeof setInterval> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private foreground = true;
  private lastStatus: PeerStatus = 'disconnected';
  private guestsWere = 0;
  /** The room this device joined; after a takeover, the old room it gives way to when that host is back and nobody followed. */
  private joinedRoom: { host: string; port: number } | null = null;
  /** What the last join was asked with, to join again as someone new when the room refuses this device's id (joinAsNew). */
  private joinOpts: Parameters<SessionRuntime['join']>[0] | null = null;
  private joiningAsNew = false;
  private stepDownTimer: ReturnType<typeof setInterval> | null = null;
  /** What a DM had before a takeover, and whether it goes back by itself, decided only from what this device knows (CONTRACTS.md, "The
   *  takeover", point 5): never from what the new room says about itself, which a room could make up. */
  private restore: { view: ViewState; trusted: boolean; host: ParticipantId | null } | null = null;
  private pendingRestore: ViewState | null = null;

  constructor(private readonly deps: RuntimeDeps) {}

  get kv(): KeyValueStore { return this.deps.kv; }
  get prep(): PrepService { return new PrepService(this.deps.kv); }
  get vault(): SecretVault { return new SecretVault(this.deps.kv); }
  get currentPeer(): SessionPeer | null { return this.peer; }
  get currentHost(): SessionHost | null { return this.host; }

  /** This device's identity for hello, or null when it cannot be read (hello then carries none: an optional member). */
  private async device(): Promise<{ deviceId: string; publicKey: string } | null> {
    return (await this.deps.deviceIdentity?.().catch(() => null)) ?? null;
  }

  /** Stable per-device participant id (a device may hold different capabilities in different sessions). */
  async deviceParticipantId(): Promise<ParticipantId> {
    const existing = await this.deps.kv.get<string>(KEY_DEVICE);
    if (existing) return existing;
    const id = `p_${this.deps.newId()}`;
    await this.deps.kv.set(KEY_DEVICE, id);
    return id;
  }

  /** True when an unfinished Host session snapshot exists on this device. */
  async hasResumableHostSession(): Promise<boolean> {
    const snap = await this.deps.kv.get<HostPersisted>(KEY_HOST_SNAPSHOT);
    return !!snap && !snap.state.ended;
  }

  // ── Hosting ────────────────────────────────────────────────────────────────

  async startHosting(opts: {
    nickname:    string;
    /** Extra capabilities for THIS device on top of host (e.g. ['dm'] for Host + DM). */
    extraCaps?:  Capability[];
    dmPolicy?:   DmPolicy;
    resume?:     boolean;
    characterId?: string | null;
    character?:  CharacterAdapter;
    /** HOST_SESSION_FLOW_SPEC.md's room config extras — both optional, set once here, ignored on
     *  a resume (the restored room keeps whatever it was originally started with). */
    roomName?:        string | null;
    maxParticipants?: number | null;
    /** "Only let in protected devices": a joiner that does not seal its connection is turned away. */
    onlyProtected?:   boolean;
  }): Promise<void> {
    if (this.peer || this.host) await this.leave();
    this.setBusy(true);
    try {
      const participantId = await this.deviceParticipantId();
      const snapshot = opts.resume ? await this.deps.kv.get<HostPersisted>(KEY_HOST_SNAPSHOT) : null;
      // a new room: the token, view and unsent changes kept from an earlier room are not this one's (its token would be refused)
      if (!snapshot) await this.deps.kv.delete(localPeerKey(participantId));
      const addr = await this.deps.localAddress();
      // no address, or this device's own hotspot: losing it loses the network, so no one can take the room over (the co-host)
      const ownNetwork = addr === null || addr.ownNetwork === true;
      const roomKey = await this.deps.roomKey?.();
      const host = new SessionHost({
        sessionId: `sess_${this.deps.newId()}`,
        dmPolicy: opts.dmPolicy ?? 'manual',
        roomName: opts.roomName, maxParticipants: opts.maxParticipants,
        newToken: () => this.newToken(),
        persist: p => { void this.deps.kv.set(KEY_HOST_SNAPSHOT, p); },
        hostIsNetwork: () => ownNetwork,
        cohostGraceSeconds: PHONE_HOST_GRACE_SECONDS,
        ...(roomKey ? { signCohost: roomKey.sign } : {}),
        ...(snapshot ? { restoreFrom: snapshot } : {}),
      });
      const localClient = await this.openRoom(host, opts.onlyProtected === true);
      const token = host.registerLocalHost(participantId, opts.nickname, opts.extraCaps ?? []);
      const device = await this.device();
      const peer = await SessionPeer.create({
        participantId, nickname: opts.nickname, requestedCapabilities: [],
        initialToken: token, transport: localClient, kv: this.deps.kv,
        storageKey: localPeerKey(participantId),
        prep: new PrepService(this.deps.kv), vault: new SecretVault(this.deps.kv),
        newId: p => `${p}_${this.deps.newId()}`, installedPacks: loadInstalledPacks,
        ...(device ? { device } : {}),
        ...(this.deps.receivePrep ? { receivePrep: this.deps.receivePrep } : {}),
        ...(this.deps.openDmChallenge ? { openDmChallenge: this.deps.openDmChallenge } : {}),
        ...(opts.character ? { character: opts.character, characterId: opts.characterId ?? opts.character.characterId } : {}),
      });
      this.host = host;
      this.attach(peer, 'hosting');
      this.wantConnected = false;                // loopback never needs backoff
      await peer.connect();
      useSessionRuntime.setState({
        address: addr ? `${addr.host}:${this.deps.port}` : null,
        roomCode: addr?.code ?? null, nickname: opts.nickname, participantId, error: null,
      });
    } catch (e) {
      await this.leave();
      useSessionRuntime.setState({ error: (e as Error).message });
      throw e;
    } finally {
      this.setBusy(false);
    }
  }

  // ── Joining ────────────────────────────────────────────────────────────────

  /** Room info before committing to a role — opens and closes its own one-shot connection, no
   *  effect on this device's actual connection state (mode/status/view all untouched). */
  peekRoom(host: string, port?: number): Promise<PeekResult> {
    return peekRoom(this.deps.remoteClient(host, port ?? this.deps.port));
  }

  /** Who this device already was, last time it joined host:port — a local KV lookup, no network
   *  involved. See loadStoredIdentity's own doc comment. */
  async findStoredIdentity(host: string, port?: number, sessionId?: string): Promise<StoredIdentity | null> {
    const participantId = await this.participantIdIn(sessionId);
    return loadStoredIdentity(this.deps.kv, participantId, host, port ?? this.deps.port, sessionId);
  }

  /** Who this device is in a room: itself, or the id it took there when the room knew its id and it had lost its token. */
  private async participantIdIn(sessionId?: string): Promise<ParticipantId> {
    return (sessionId !== undefined ? await this.deps.kv.get<string>(keyDeviceIn(sessionId)) : null) ?? (await this.deviceParticipantId());
  }

  /** The room knows this device's id, and this device has no token for it (what it kept was lost): it cannot show who it was, and
   *  asking again would be refused again, so it joins as a new participant and stays that one in this room. */
  private async joinAsNew(peer: SessionPeer): Promise<void> {
    const opts = this.joinOpts;
    if (this.peer !== peer || !opts?.sessionId || this.joiningAsNew) return;
    this.joiningAsNew = true;
    try {
      await this.deps.kv.set(keyDeviceIn(opts.sessionId), `p_${this.deps.newId()}`);
      await this.join(opts);
    } finally {
      this.joiningAsNew = false;
    }
  }

  async join(opts: {
    host:        string;
    port?:       number;
    /** The room's id, from the room check: with it the device is who it was in this room, whatever address the room has now. */
    sessionId?:  string;
    nickname:    string;
    wants:       Capability[];
    character?:  CharacterAdapter;
    characterId?: string | null;
    /** Who this device was in a room taken over (its token there), and the key that room must prove. */
    token?:      string;
    expectKey?:  string;
  }): Promise<void> {
    if (this.peer || this.host) await this.leave();
    this.setBusy(true);
    const port = opts.port ?? this.deps.port;
    this.joinedRoom = { host: opts.host, port };
    this.joinOpts = opts;
    try {
      const participantId = await this.participantIdIn(opts.sessionId);
      // the room's id (not a secret) says which of what this device keeps to look at; the token in it is said only on proof (peer.ts)
      if (opts.sessionId !== undefined) await setAsideOtherRoom(this.deps.kv, participantId, opts.host, port, opts.sessionId);
      const kept = opts.sessionId !== undefined ? await keptElsewhere(this.deps.kv, participantId, opts.host, port, opts.sessionId) : [];
      const device = await this.device();
      const peer = await SessionPeer.create({
        participantId, nickname: opts.nickname, requestedCapabilities: opts.wants,
        transport: this.deps.sealedClient ? this.deps.sealedClient(opts.host, port, opts.expectKey) : this.deps.remoteClient(opts.host, port),
        kv: this.deps.kv, storageKey: peerStorageKey(participantId, opts.host, port),
        canTakeOver: !!this.deps.roomKey, ...(opts.token ? { initialToken: opts.token } : {}), ...(kept.length ? { kept } : {}),
        prep: new PrepService(this.deps.kv), vault: new SecretVault(this.deps.kv),
        newId: p => `${p}_${this.deps.newId()}`, installedPacks: loadInstalledPacks,
        ...(device ? { device } : {}),
        ...(this.deps.receivePrep ? { receivePrep: this.deps.receivePrep } : {}),
        ...(this.deps.openDmChallenge ? { openDmChallenge: this.deps.openDmChallenge } : {}),
        ...(opts.character ? { character: opts.character, characterId: opts.characterId ?? opts.character.characterId } : {}),
      });
      this.attach(peer, 'joined');
      useSessionRuntime.setState({ nickname: opts.nickname, participantId, address: `${opts.host}:${port}`, error: null });
      this.wantConnected = true;
      this.retries = 0;
      if (this.deps.roomKey) this.readyTimer = setInterval(() => void this.sayReady(), COHOST_RENEW_MS);
      await peer.connect();
    } catch (e) {
      this.onConnectError(e);
    } finally {
      this.setBusy(false);
    }
  }

  private scheduleRetry(): void {
    if (!this.wantConnected || !this.peer || this.retryTimer || this.peer.refused) return;   // a refusal is final: its message stays
    if (this.retries >= 40) {   // ~10 minutes of capped (15 s) retries, then wait for a manual Reconnect
      useSessionRuntime.setState({ error: 'Could not reach the Host. Check the address and that you are on the same network, then rejoin.' });
      return;
    }
    const delay = Math.min(1000 * 2 ** this.retries, 15_000);
    this.retries += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      const p = this.peer;
      if (!p || !this.wantConnected || p.status !== 'disconnected') return;
      p.connect().catch(e => this.onConnectError(e));
    }, delay);
  }

  /** Manual reconnect (used by the UI and by the OS bringing the app back to the foreground). */
  async reconnect(): Promise<void> {
    const p = this.peer;
    if (!p || p.status !== 'disconnected') return;
    this.retries = 0;
    this.wantConnected = this.host === null;
    try { await p.connect(); } catch (e) { this.onConnectError(e); }
  }

  /** A room whose key changed (or that stopped sealing) is not retried: the person decides, then trustRoomKey() joins again. */
  private onConnectError(e: unknown): void {
    useSessionRuntime.setState({ error: (e as Error).message });
    if (e instanceof RoomKeyChangedError) {
      this.blockedRoom = e;
      this.wantConnected = false;
      useSessionRuntime.setState({ keyChange: true });
      return;
    }
    if (e instanceof RoomNotProtectedError) { this.wantConnected = false; return; }
    this.scheduleRetry();
  }

  /** The person said to trust what the room now shows. */
  async trustRoomKey(): Promise<void> {
    const blocked = this.blockedRoom;
    if (!blocked) return;
    await trustKey(this.deps.kv, blocked);
    this.blockedRoom = null;
    useSessionRuntime.setState({ keyChange: false, error: null });
    await this.reconnect();
  }

  // ── Teardown ───────────────────────────────────────────────────────────────

  async leave(): Promise<void> {
    this.wantConnected = false;
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    if (this.readyTimer) { clearInterval(this.readyTimer); this.readyTimer = null; }
    if (this.stepDownTimer) { clearInterval(this.stepDownTimer); this.stepDownTimer = null; }
    this.joinedRoom = null;
    this.clearGrace();
    this.restore = null;
    this.pendingRestore = null;
    this.guestsWere = 0;
    this.lastStatus = 'disconnected';
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.bridgedCharacter) this.deps.effectSink?.(this.bridgedCharacter, []);   // leaving ends session effects on the sheet
    this.bridgedCharacter = null;
    this.lastEffectSig = '';
    this.stopWatch?.();
    this.stopWatch = null;
    this.announced = false;
    this.peer?.disconnect();
    await this.peer?.flush();
    this.host?.stop();
    this.peer = null;
    this.host = null;
    useSessionRuntime.setState({ ...INITIAL, nickname: useSessionRuntime.getState().nickname });
  }

  /** Ends and forgets the hosted session (a finished session is not resumable). */
  async endHostedSession(): Promise<void> {
    this.peer?.endSession();
    await this.peer?.flush();
    await this.deps.kv.delete(KEY_HOST_SNAPSHOT);
    await this.leave();
  }

  // ── The co-host and the takeover (decision 2 of 2026-11-25; the desktop's CONTRACTS.md, "The takeover") ──────────────────────

  /** The app came to the front or went to the background (src/store/sessionRuntime.ts). In the background a phone cannot take a room
   *  over, so it says so at once; in front it says it can again, and a host looks whether its room was taken over while it was away. */
  setForeground(active: boolean): void {
    this.foreground = active;
    if (!active) {
      if (this.deps.roomKey && !this.host) this.peer?.cohostUnready();
      return;
    }
    void this.sayReady();
    void this.checkTakenOver();
  }

  /** This device can take the room over, and where it will listen: only in front, connected sealed, holding a role. */
  private async sayReady(): Promise<void> {
    const p = this.peer;
    if (!p || this.host || !this.deps.roomKey || !this.foreground || p.status !== 'connected' || !p.sealed) return;
    if (!p.capabilities.includes('dm') && !p.capabilities.includes('player')) return;
    const [addr, key] = await Promise.all([this.deps.localAddress(), this.deps.roomKey()]);
    p.cohostReady(addr ? { address: addr.host, port: this.deps.port, roomPublicKey: key.publicKey } : null);
  }

  private startGrace(peer: SessionPeer): void {
    const ann = peer.announcement;
    if (this.graceTimer || !ann) return;
    this.graceTimer = setTimeout(() => { this.graceTimer = null; void this.afterGrace(peer); }, ann.graceSeconds * 1000);
  }

  private clearGrace(): void {
    if (this.graceTimer) { clearTimeout(this.graceTimer); this.graceTimer = null; }
  }

  /** The host did not come back within its grace: the co-host starts the room from its copy, everyone else follows it there. */
  private async afterGrace(peer: SessionPeer): Promise<void> {
    const ann = peer.announcement;
    // a room that refused this app is there: nothing to take over
    if (this.peer !== peer || this.host || peer.status === 'connected' || peer.refused || !ann) return;
    if (peer.status === 'connecting') {   // a try at the old host is under way: look again when it is over
      this.graceTimer = setTimeout(() => { this.graceTimer = null; void this.afterGrace(peer); }, 1000);
      return;
    }
    const me = ann.participantId === peer.participantId;
    if (me && !peer.replica) return;   // named co-host without a copy: nothing to start the room from
    if (peer.view && peer.capabilities.includes('dm')) {
      // this device takes the room over, or follows the announced key to a co-host that held DM in its own view before
      const heldDm = peer.view.participants[ann.participantId]?.capabilities.includes('dm') === true;
      this.restore = { view: peer.view, trusted: me || heldDm, host: ann.participantId };
    }
    try {
      if (me) {
        await this.takeOver(peer, peer.replica!);
        return;
      }
      // Follow only a co-host that answers for this session (audit 2026-12-08, 16): a player who alone lost the network was sent to an
      // address where nothing listens and never tried the host again. Until it answers, the tries at the old host go on.
      const there = await this.cohostAnswers(ann, peer.view?.sessionId);
      const status = peer.status as SessionPeer['status']; // read again: it may have changed while waiting
      if (this.peer !== peer || this.host || status === 'connected' || peer.refused) return;
      this.clearGrace(); // a failed try at the old host meanwhile may have started the grace again: one look at a time
      if (there && status !== 'connecting') this.follow(peer, ann);
      else if (there || this.retries < 40)   // tries at the old host given up: stop looking too, until Reconnect
        this.graceTimer = setTimeout(() => { this.graceTimer = null; void this.afterGrace(peer); }, there ? 1000 : FOLLOW_LOOK_MS);
    } catch (e) {
      useSessionRuntime.setState({ error: `Could not take the room over: ${(e as Error).message}` });
    }
  }

  /** Whether the co-host the room announced has started the room for this session (a peek is public and plain). */
  private async cohostAnswers(ann: Announcement, sessionId: string | undefined): Promise<boolean> {
    try {
      const peek = await peekRoom(this.deps.remoteClient(ann.address, ann.port));
      return sessionId !== undefined && peek.sessionId === sessionId && !peek.ended;
    } catch {
      return false;
    }
  }

  private async takeOver(peer: SessionPeer, replica: Replica): Promise<void> {
    const [key, addr] = await Promise.all([this.deps.roomKey!(), this.deps.localAddress()]);
    const host = new SessionHost({
      sessionId: replica.state.sessionId, takeover: replica, dmPolicy: 'manual', newToken: () => this.newToken(),
      persist: p => { void this.deps.kv.set(KEY_HOST_SNAPSHOT, p); },
      hostIsNetwork: () => addr === null || addr.ownNetwork === true,
      cohostGraceSeconds: PHONE_HOST_GRACE_SECONDS, signCohost: key.sign,
    });
    // only protected connections: this device does not know whether the old room let in others, and followers come sealed anyway
    const localClient = await this.openRoom(host, true);
    const token = host.registerLocalHost(peer.participantId, peer.cfg.nickname, peer.capabilities.filter(c => c === 'dm' || c === 'player'));
    this.host = host;
    this.wantConnected = false;
    if (this.readyTimer) { clearInterval(this.readyTimer); this.readyTimer = null; }
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    peer.retarget(localClient, { token, storageKey: localPeerKey(peer.participantId) });
    this.attach(peer, 'hosting');
    useSessionRuntime.setState({ address: addr ? `${addr.host}:${this.deps.port}` : null, roomCode: addr?.code ?? null });
    if (this.joinedRoom) this.stepDownTimer = setInterval(() => void this.checkOldHost(), STEP_DOWN_CHECK_MS);
    await peer.connect();
  }

  /** A room taken over that nobody followed gives way once the old host answers for the same session again: that device was only away.
   *  This device goes back as the participant it was (its token and view there are still kept under the old room's address). What was
   *  changed in this room alone stays behind, except the character, which the sheet reports again on joining. */
  private async checkOldHost(): Promise<void> {
    const host = this.host;
    const peer = this.peer;
    const old = this.joinedRoom;
    if (!host || !peer || !old || host.connectedGuests() > 0) return;
    try {
      // sealed with the key this device keeps for that address: anyone else answering there (the session id is no secret) is refused
      const probe = this.deps.sealedClient?.(old.host, old.port) ?? this.deps.remoteClient(old.host, old.port);
      const peek = await peekRoom(probe);
      if (this.host !== host || host.connectedGuests() > 0 || peek.sessionId !== host.debugState().sessionId || peek.ended) return;
    } catch {
      return; // not answering yet, or not the room this device knew
    }
    const wants = peer.capabilities.filter(c => c === 'dm' || c === 'player');
    const { nickname, character, characterId } = peer.cfg;
    await this.leave();
    await this.deps.kv.delete(KEY_HOST_SNAPSHOT); // after leaving: the room saves itself once more as this device's connection closes
    await this.join({ host: old.host, port: old.port, nickname, wants, ...(character ? { character, characterId: characterId ?? null } : {}) });
  }

  private follow(peer: SessionPeer, ann: Announcement): void {
    if (!this.deps.sealedClient) return;
    peer.retarget(this.deps.sealedClient(ann.address, ann.port, ann.roomPublicKey),
      { storageKey: peerStorageKey(peer.participantId, ann.address, ann.port) });
    this.joinedRoom = { host: ann.address, port: ann.port };
    useSessionRuntime.setState({ address: `${ann.address}:${ann.port}` });
    this.retries = 0;
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    peer.connect().catch(e => this.onConnectError(e));
  }

  /** After a takeover the DM puts back what it had by itself only when this device took the room over, or it reached the co-host by the
   *  announced key and that co-host held DM before; otherwise that device would get all the DM hid, so the person is asked first. */
  private offerRestore(peer: SessionPeer): void {
    const r = this.restore;
    if (!r || peer.status !== 'connected' || peer.view?.sessionId !== r.view.sessionId || !peer.capabilities.includes('dm')) return;
    this.restore = null;
    // the new room's view can only make it ask: a host other than the one expected, or more than one
    const hosts = Object.values(peer.view.participants).filter(p => p.capabilities.includes('host')).map(p => p.id);
    if (r.trusted && hosts.length === 1 && hosts[0] === r.host) {
      peer.restoreRoom(r.view);
    } else {
      this.pendingRestore = r.view;
      useSessionRuntime.setState({ restoreOffer: true });
    }
  }

  /** The DM chose to give the device that took over what it hid. */
  restoreAnyway(): void {
    if (this.pendingRestore && this.peer?.capabilities.includes('dm')) this.peer.restoreRoom(this.pendingRestore);
    this.keepHidden();
  }

  keepHidden(): void {
    this.pendingRestore = null;
    useSessionRuntime.setState({ restoreOffer: false });
  }

  /** Hosting: every guest gone at once may be a takeover; look a little later, once the co-host has had time to start the room. */
  private watchGuests(): void {
    const n = this.host?.connectedGuests() ?? 0;
    if (n === 0 && this.guestsWere > 0 && this.host?.lastCohost()) {
      for (const ms of [10_000, 30_000]) setTimeout(() => void this.checkTakenOver(), ms);
    }
    this.guestsWere = n;
  }

  /** Hosting with no guests: does the co-host this room announced answer for this session? Then the person is offered to join there. A
   *  phone co-host alone there comes back to this room by itself within seconds (checkOldHost), so for one alone this looks once more
   *  later first: offering both at once would split the table. One that does not come back (the desktop app, an older phone app, or one
   *  that cannot reach this room) is offered then. */
  private async checkTakenOver(waited = false): Promise<void> {
    const host = this.host;
    const last = host?.lastCohost();
    if (!host || !last || host.connectedGuests() > 0 || useSessionRuntime.getState().takenOver) return;
    try {
      const peek = await peekRoom(this.deps.remoteClient(last.address, last.port));
      const state = host.debugState();
      if (this.host !== host || peek.sessionId !== state.sessionId || peek.ended) return;
      if (peek.participantCount < 2 && !waited) {
        setTimeout(() => void this.checkTakenOver(true), COMEBACK_WAIT_MS);
        return;
      }
      const nickname = state.participants[last.participantId]?.nickname ?? last.participantId;
      useSessionRuntime.setState({ takenOver: { address: last.address, port: last.port, nickname, roomPublicKey: last.roomPublicKey } });
    } catch { /* not answering: not taken over */ }
  }

  /** The old host joins the room its co-host took over, as the participant it was; a DM then puts back what it had (by itself only when
   *  the co-host held DM in this device's own room). */
  async joinTakenOver(): Promise<void> {
    const host = this.host;
    const peer = this.peer;
    const t = useSessionRuntime.getState().takenOver;
    if (!host || !peer || !t) return;
    const state = host.debugState();
    const me = peer.participantId;
    const token = host.tokenOf(me);
    const nickname = peer.cfg.nickname;
    const cohost = host.lastCohost()?.participantId ?? null;
    await this.leave();
    await this.deps.kv.delete(KEY_HOST_SNAPSHOT); // after leaving: the room saves itself once more as this device's connection closes
    if (state.participants[me]?.capabilities.includes('dm')) {
      // the co-host held DM in this device's own room: it reaches it by the announced key (join's expectKey below)
      const trusted = cohost !== null && state.participants[cohost]?.capabilities.includes('dm') === true;
      this.restore = { view: projectState(state, { id: me, capabilities: ['dm'] }), trusted, host: cohost };
    }
    await this.join({ host: t.address, port: t.port, nickname, wants: [], ...(token ? { token } : {}), expectKey: t.roomPublicKey });
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private newToken(): string {
    return this.deps.newToken ? this.deps.newToken() : `tok_${this.deps.newId()}_${this.deps.newId()}`;
  }

  /** Starts a room's servers: this device's own loopback, and the network others join on (sealed when the app seals). */
  private async openRoom(host: SessionHost, onlyProtected: boolean): Promise<ClientTransport> {
    const local = this.deps.localLink();
    const remote = this.deps.remoteServer();
    await host.start(combineServers(local.server, this.deps.sealServer ? await this.deps.sealServer(remote, onlyProtected) : remote));
    return local.client;
  }

  private attach(peer: SessionPeer, mode: RuntimeMode): void {
    this.peer = peer;
    this.unsubscribe?.();
    const mirror = (): void => {
      useSessionRuntime.setState(s => ({
        mode, capabilities: peer.capabilities, status: peer.status, view: peer.view,
        participantId: peer.participantId, version: s.version + 1, sealed: peer.sealed,
        unprotected: this.host?.unprotectedCount() ?? 0,
        // connected again (or the room taken over): a failure from an earlier try is over, only the room's own message stays
        error: peer.lastError ?? (peer.status === 'connected' ? null : s.error),
      }));
      this.bridgeEffects(peer);
      this.announceCharacter(peer);
      // a room that ended let this device go: there is nothing to reach again or take over
      if (mode === 'joined' && peer.status === 'disconnected' && !peer.view?.ended) { this.scheduleRetry(); this.startGrace(peer); }
      if (mode === 'joined' && peer.status === 'connected') { this.retries = 0; }
      if (mode === 'joined' && peer.lastError === 'authentication failed' && !peer.hasToken) void this.joinAsNew(peer);
      if (peer.status === 'connected' && this.lastStatus !== 'connected') { this.clearGrace(); void this.sayReady(); }
      this.lastStatus = peer.status;
      this.offerRestore(peer);
      if (mode === 'hosting') this.watchGuests();
    };
    this.unsubscribe = peer.subscribe(mirror);
    mirror();
  }

  /** A connected player reports its character once per connection and whenever its DM-visible state changes. */
  private announceCharacter(peer: SessionPeer): void {
    if (peer.status !== 'connected') {
      if (this.announced) { this.announced = false; this.stopWatch?.(); this.stopWatch = null; }
      return;
    }
    const characterId = peer.cfg.character?.characterId;
    if (this.announced || !characterId || !peer.capabilities.includes('player')) return;
    this.announced = true;
    peer.announceCharacter();
    this.stopWatch = this.deps.watchCharacter?.(characterId, () => peer.characterChanged()) ?? null;
  }

  /** Pushes the player's OWN active effect mechanics to their character; secret identity never passes through here. */
  private bridgeEffects(peer: SessionPeer): void {
    const sink = this.deps.effectSink;
    const characterId = peer.cfg.character?.characterId;
    if (!sink || !characterId || !peer.capabilities.includes('player') || !peer.view) return;
    const me = peer.participantId;
    const active: ActiveComponents[] = peer.visibleEffects()
      .filter(v => v.app.targetId === me)
      .map(v => ({ applicationId: v.app.id, components: v.components }));
    const sig = JSON.stringify(active);
    if (sig === this.lastEffectSig) return;
    this.lastEffectSig = sig;
    this.bridgedCharacter = characterId;
    sink(characterId, active);
  }

  private setBusy(busy: boolean): void {
    useSessionRuntime.setState({ busy });
  }
}
