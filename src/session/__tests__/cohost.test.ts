// The co-host and its replica on a phone host (decision 2 of 2026-11-25; the desktop's CONTRACTS.md, "The co-host", "The replica" and
// "The takeover"): who the room picks, when it changes, what a replica holds and when it goes, the signed announcement, dm.restore, and
// a room started again from a replica.
import { createHash } from 'crypto';
import { ed25519 } from '@noble/curves/ed25519';
import { InMemoryNetwork } from '../memoryTransport';
import { SessionHost } from '../host';
import { COHOST_READY_MS, readAnnouncement, readReplica } from '../cohost';
import { toBase64 } from '../sealed';
import type { Replica } from '../types';
import { Connection, ServerTransport, encodeFrame } from '../transport';
import { projectState } from '../state';
import { counter } from '../testing/harness';

type Frame = { type: string; format?: number; token?: string; replica?: Record<string, unknown>; [k: string]: unknown };

let host: SessionHost;
beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }));
afterEach(() => {
  host?.stop();
  jest.useRealTimers();
});

async function setup(
  opts: { hostIsDm?: boolean; seed?: Uint8Array; takeover?: Replica; hostId?: string; hostCaps?: ('dm' | 'player')[] } = {},
) {
  const net = new InMemoryNetwork();
  const sealedLabels = new Set<string>();
  let clock = 1_000_000;
  let hotspot = false;
  const inner = net.server();
  // the room sees a connection as sealed, as SealedServerTransport would hand it over
  const sealedView = (c: Connection): Connection => ({
    id: c.id,
    sealed: true,
    send: f => c.send(f),
    onFrame: cb => c.onFrame(cb),
    onClose: cb => c.onClose(cb),
    close: () => c.close(),
  });
  const server: ServerTransport = {
    listen: cb => inner.listen(c => cb(sealedLabels.has((c as unknown as { label: string }).label) ? sealedView(c) : c)),
    close: () => inner.close(),
  };
  host = new SessionHost({
    sessionId: 's1',
    now: () => clock,
    dmPolicy: 'auto-first',
    newToken: counter('tok'),
    hostIsNetwork: () => hotspot,
    ...(opts.seed ? { signCohost: (m: Uint8Array) => toBase64(ed25519.sign(m, opts.seed!)) } : {}),
    ...(opts.takeover ? { takeover: opts.takeover } : {}),
  });
  await host.start(server);
  const hostId = opts.hostId ?? 'host1';
  const hostToken = host.registerLocalHost(hostId, 'Host', opts.hostCaps ?? (opts.hostIsDm ? ['dm'] : []));

  async function join(
    label: string,
    o: { sealed?: boolean; packets?: Record<string, number>; caps?: string[]; token?: string | null; fromSeq?: number } = {},
  ) {
    if (o.sealed !== false) sealedLabels.add(label);
    const conn = await net.client(label).connect();
    const frames: Frame[] = [];
    conn.onFrame(f => frames.push(JSON.parse(f) as Frame));
    conn.send(
      encodeFrame({
        type: 'hello',
        participantId: label,
        token: o.token ?? null,
        nickname: label.toUpperCase(),
        requestedCapabilities: o.caps ?? ['player'],
        characterId: null,
        lastRevision: 0,
        packets: o.packets ?? { replica: 1, cohost: 1 },
        deviceId: `dev-${label}`,
      }),
    );
    await net.settle();
    // numbered from where the room says it stands, as the app does; fromSeq sends again from an earlier number
    let seq = (o.fromSeq ?? (frames.find(f => f.type === 'welcome')?.nextSeq as number | undefined) ?? 1) - 1;
    const op = async (body: Record<string, unknown>) => {
      const opId = `${label}:${++seq}`;
      conn.send(encodeFrame({ type: 'op', op: { opId, seq, body } }));
      await net.settle();
      return (frames.find(f => f.type === 'result' && (f.result as { opId: string }).opId === opId)?.result ?? null) as {
        status: string;
        reason?: string;
      } | null;
    };
    const replicas = () => frames.filter(f => f.type === 'replica');
    return { label, conn, frames, op, replicas, ready: () => op({ kind: 'cohost.ready' }) };
  }

  const state = () => host.debugState();
  const cohost = () => Object.values(state().participants).find(p => p.capabilities.includes('cohost'))?.id ?? null;
  const lines = () =>
    state()
      .audit.filter(a => a.kind === 'roles')
      .map(a => a.text);
  const tick = async (ms: number) => {
    clock += ms;
    host.tickCohost();
    await net.settle();
  };
  const hostConn = await join(hostId, { sealed: false, packets: {}, caps: [], token: hostToken });
  return {
    net,
    join,
    state,
    cohost,
    lines,
    tick,
    hostConn,
    setHotspot: (v: boolean) => (hotspot = v),
    advance: (ms: number) => (clock += ms),
  };
}

it('picks the earliest ready participant by entry, says so to the table, and sends it a replica at once', async () => {
  const t = await setup();
  const a = await t.join('a');
  const b = await t.join('b');
  expect(t.cohost()).toBeNull();
  await b.ready();
  expect(t.cohost()).toBe('b');
  await a.ready();
  expect(t.cohost()).toBe('b'); // the co-host there is now stays while it is eligible
  expect(t.lines()).toEqual(['B is the co-host']);
  expect(b.replicas()).toHaveLength(1);
  expect(a.replicas()).toHaveLength(0);

  const { replica, format } = b.replicas()[0] as { format: number; replica: Record<string, unknown> };
  expect(format).toBe(1);
  expect(replica.state).toEqual(projectState(t.state(), { id: 'b', capabilities: ['player', 'cohost'] }));
  const welcomeToken = (b.frames.find(f => f.type === 'welcome') as { token: string }).token;
  const proofs = replica.tokenProofs as Record<string, string>;
  expect(proofs.b).toBe(createHash('sha256').update(welcomeToken).digest('hex'));
  expect(Object.keys(proofs).sort()).toEqual(['a', 'b', 'host1']);
  expect(Object.values(proofs).every(p => /^[0-9a-f]{64}$/.test(p))).toBe(true);
  expect(JSON.stringify(replica)).not.toContain(welcomeToken);
  expect(replica).toMatchObject({
    deviceIds: { a: 'dev-a', b: 'dev-b' },
    entryOrder: ['host1', 'a', 'b'],
    nextSeq: { b: 2, a: 1 },
    answered: { b: [{ opId: 'b:1', status: 'applied' }] },
  });
});

it('the replica is what the co-host may see, and holds nothing of anyone else', async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  await a.ready();
  const replica = (a.replicas()[0] as unknown as { replica: { state: unknown; revision: number } }).replica;
  expect(replica.state).toEqual(projectState(t.state(), { id: 'a', capabilities: ['player', 'cohost'] }));
  expect(replica.revision).toBe(t.state().revision);
});

it("leaves out the DM's device id and the reasons of other participants' answers", async () => {
  const t = await setup();
  const a = await t.join('a');
  const dm = await t.join('dm', { caps: ['dm'] });
  await a.op({ kind: 'dm.add_session_log', entryId: 'x', logKind: 'custom_note', text: 'not mine to write' });
  await dm.op({ kind: 'dm.add_session_log', entryId: 'x', logKind: 'custom_note', text: 'mine' });
  await dm.op({ kind: 'dm.add_session_log', entryId: 'x', logKind: 'custom_note', text: 'again' });
  await a.ready();
  const replica = (a.replicas()[0] as unknown as { replica: Record<string, Record<string, unknown>> }).replica;
  expect(replica.resumeProofs).toBeUndefined();
  expect(replica.deviceIds).toEqual({ host1: 'dev-host1', a: 'dev-a' });
  expect(replica.answered.a).toEqual([
    { opId: 'a:1', status: 'forbidden', reason: 'requires-capability:dm' },
    { opId: 'a:2', status: 'applied' },
  ]);
  expect(replica.answered.dm).toEqual([
    { opId: 'dm:1', status: 'applied' },
    { opId: 'dm:2', status: 'rejected' },
  ]);
});

it('a refused action that changed nothing still counts as a change for the next replica', async () => {
  const t = await setup();
  const a = await t.join('a');
  await a.ready();
  await t.tick(1_000);
  expect(a.replicas()).toHaveLength(1);
  await a.op({ kind: 'dm.add_session_log', entryId: 'x', logKind: 'custom_note', text: 'refused' });
  await t.tick(1_000);
  expect(a.replicas()).toHaveLength(2);
});

it('only a sealed, ready device with a role that reads replica 1 and cohost 1 can be co-host, never the host, and nobody when the host is the network', async () => {
  const t = await setup();
  const plain = await t.join('plain', { sealed: false });
  const old = await t.join('old', { packets: { prep: 1 } });
  const waiting = await t.join('waiting', { caps: [] });
  const idle = await t.join('idle');
  await plain.ready();
  await old.ready();
  await waiting.ready();
  await t.hostConn.ready();
  expect(t.cohost()).toBeNull();
  expect(plain.replicas()).toHaveLength(0);

  t.setHotspot(true);
  await idle.ready();
  expect(t.cohost()).toBeNull();
  t.setHotspot(false);
  await t.tick(1);
  expect(t.cohost()).toBe('idle');
});

it('a ready lapses after 30 seconds and the next ready device takes over; with none, the table is told', async () => {
  const t = await setup();
  const a = await t.join('a');
  const b = await t.join('b');
  await a.ready();
  await t.tick(20_000);
  await b.ready();
  expect(t.cohost()).toBe('a');
  await t.tick(COHOST_READY_MS - 20_000);
  expect(t.cohost()).toBe('b');
  await b.op({ kind: 'cohost.unready' });
  expect(t.cohost()).toBeNull();
  expect(t.lines()).toEqual(['A is the co-host', 'B is the co-host', 'No one can take over the room']);
});

it('prefers the DM when the host is not the DM, then the host’s choice over everything', async () => {
  const t = await setup();
  const a = await t.join('a');
  const dm = await t.join('dm', { caps: ['dm'] });
  await a.ready();
  await dm.ready();
  expect(t.cohost()).toBe('dm');

  const r = await t.hostConn.op({ kind: 'host.assign_capabilities', participantId: 'a', capabilities: ['player', 'cohost'] });
  expect(r).toMatchObject({ status: 'applied' });
  expect(t.cohost()).toBe('a');
  expect(t.lines().some(l => l.startsWith('A is now'))).toBe(false); // choosing alone changes no role

  // a role change without cohost in the list leaves the choice as it was
  await t.hostConn.op({ kind: 'host.assign_capabilities', participantId: 'a', capabilities: ['player'] });
  expect(t.state().participants.a.capabilities).toEqual(['player', 'cohost']);
  expect(t.lines()).toContain('A is now player');
  expect(t.cohost()).toBe('a');

  // a choice that is no longer eligible is forgotten
  await a.op({ kind: 'cohost.unready' });
  expect(t.cohost()).toBe('dm');
  await a.ready();
  expect(t.cohost()).toBe('dm');
});

it('a hello cannot ask to be co-host', async () => {
  const t = await setup();
  await t.join('a', { caps: ['player', 'cohost'] });
  expect(t.state().participants.a.capabilities).toEqual(['player']);
});

it('sends a changed room at most once a second, and nothing once the device is no longer co-host', async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  const b = await t.join('b');
  await a.ready();
  expect(a.replicas()).toHaveLength(1);
  await t.hostConn.op({ kind: 'dm.add_session_log', entryId: 'l1', logKind: 'custom_note', text: 'The bell tolls' });
  expect(a.replicas()).toHaveLength(1);
  await t.tick(500);
  expect(a.replicas()).toHaveLength(1);
  await t.tick(500);
  expect(a.replicas()).toHaveLength(2);
  await t.tick(1_000);
  expect(a.replicas()).toHaveLength(2); // nothing changed

  await b.ready();
  t.net.disconnect('a');
  await t.net.settle();
  expect(t.cohost()).toBe('b');
  await t.hostConn.op({ kind: 'dm.add_session_log', entryId: 'l2', logKind: 'custom_note', text: 'Again' });
  await t.tick(1_000);
  expect(a.replicas()).toHaveLength(2);
  expect(b.replicas()).toHaveLength(2);
});

it('gives a player co-host no DM powers', async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  await a.ready();
  expect(await a.op({ kind: 'dm.add_session_log', entryId: 'x', logKind: 'custom_note', text: 'mine' })).toMatchObject({
    status: 'forbidden',
  });
});

const announced = (frames: Frame[]) => frames.filter(f => f.type === 'cohost');
const last = <T>(list: T[]): T => list[list.length - 1];
const REACH = { address: '192.168.1.20', port: 7743, roomPublicKey: toBase64(new Uint8Array(32).fill(9)) };

it('tells sealed followers where the co-host can be reached, signed by the room key, and forgets it when the co-host goes', async () => {
  const seed = new Uint8Array(32).fill(5);
  const roomKey = toBase64(ed25519.getPublicKey(seed));
  const t = await setup({ hostIsDm: true, seed });
  const a = await t.join('a');
  const b = await t.join('b');
  const plain = await t.join('plain', { sealed: false });
  const malformed = { status: 'rejected', reason: 'malformed' };
  expect(await a.op({ kind: 'cohost.ready', address: REACH.address })).toMatchObject(malformed);
  expect(await a.op({ kind: 'cohost.ready', ...REACH, address: '192.168.1.20\nx' })).toMatchObject(malformed);
  expect(await a.op({ kind: 'cohost.ready', ...REACH, port: 0 })).toMatchObject(malformed);
  expect(t.cohost()).toBeNull();

  await a.op({ kind: 'cohost.ready', ...REACH });
  const said = last(announced(b.frames));
  expect(readAnnouncement(said, 's1', roomKey)).toEqual({ participantId: 'a', graceSeconds: 5, ...REACH });
  expect(readAnnouncement({ ...said, graceSeconds: 15 }, 's1', roomKey)).toMatchObject({ graceSeconds: 15 }); // not signed
  expect(readAnnouncement({ ...said, graceSeconds: 600 }, 's1', roomKey)).toMatchObject({ graceSeconds: 60 });
  expect(readAnnouncement({ ...said, sessionId: 's2' }, 's2', roomKey)).toBeNull(); // the signature binds the session
  expect(readAnnouncement(said, 's2', roomKey)).toBeNull(); // another session's
  expect(readAnnouncement({ ...said, port: 7744 }, 's1', roomKey)).toBeNull();
  expect(readAnnouncement(said, 's1', toBase64(ed25519.getPublicKey(new Uint8Array(32).fill(6))))).toBeNull();
  expect(announced(plain.frames)).toEqual([]);

  const c = await t.join('c'); // told right after its welcome
  expect(readAnnouncement(last(announced(c.frames)), 's1', roomKey)).toMatchObject({ participantId: 'a' });
  await a.op({ kind: 'cohost.unready' });
  expect(last(announced(b.frames))).toEqual({ type: 'cohost', format: 1, participantId: null });
});

it('a room taken over lets old tokens back in by their proof, answers re-sent actions once, and goes on with the numbering', async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  const b = await t.join('b');
  await a.ready();
  await b.op({ kind: 'cohost.unready' }); // b:1, in the replica
  await t.tick(1_000);
  const replica = readReplica(last(a.replicas()).replica)!;
  expect(replica).not.toBeNull();
  await b.op({ kind: 'cohost.unready' }); // b:2, answered after the last replica
  const tokenOf = (c: { frames: Frame[] }) => c.frames.find(f => f.type === 'welcome')!.token as string;
  const old = { b: tokenOf(b), host1: tokenOf(t.hostConn) };
  host.stop();

  const t2 = await setup({ takeover: replica, hostId: 'a', hostCaps: ['player'] });
  expect(t2.state().participants.a.capabilities).toEqual(['host', 'player']);
  expect(t2.state().sessionId).toBe('s1');
  const b2 = await t2.join('b', { token: old.b, fromSeq: 1 });
  expect(b2.frames[0]).toMatchObject({ type: 'welcome', token: old.b, nextSeq: 2 });
  expect(await b2.op({ kind: 'cohost.unready' })).toMatchObject({ status: 'applied', duplicate: true });
  expect(await b2.op({ kind: 'cohost.unready' })).toMatchObject({ status: 'applied' });
  expect(t2.state().participants.b.capabilities).toEqual(['player']);

  const wrong = await t2.join('host1', { token: 'not-the-token' });
  expect(wrong.frames).toEqual([{ type: 'error', message: 'authentication failed' }]);
  const oldHost = await t2.join('host1', { token: old.host1, caps: [] });
  expect(oldHost.frames[0]).toMatchObject({ type: 'welcome', capabilities: ['dm'] }); // the old host is a participant now
  const late = await t2.join('late'); // joined after the last replica: let in as new
  expect(late.frames[0]).toMatchObject({ type: 'welcome', participantId: 'late' });
});

it('dm.restore: once, only by a DM of the old room, and only the fights and effects', async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  expect(
    await t.hostConn.op({
      kind: 'dm.activate_encounter',
      encounter: { id: 'e1', name: 'Bridge', combatants: [{ id: 'c1', name: 'Troll', hpState: 'healthy', ac: 15 }] },
    }),
  ).toMatchObject({ status: 'applied' });
  expect(await t.hostConn.op({ kind: 'dm.restore', state: t.state() })).toMatchObject({ status: 'rejected', reason: 'not-restorable' });
  await a.ready();
  const replica = readReplica(last(a.replicas()).replica)!;
  const dmView = projectState(t.state(), { id: 'host1', capabilities: ['host', 'dm'] });
  const oldHostToken = t.hostConn.frames.find(f => f.type === 'welcome')!.token as string;
  host.stop();

  const t2 = await setup({ takeover: replica, hostId: 'a', hostCaps: ['player'] });
  const dm = await t2.join('host1', { token: oldHostToken, caps: [] });
  const malformed = { status: 'rejected', reason: 'malformed' };
  const player = await t2.join('p2'); // a player new to the room (the new host's own numbering goes on from the old room's)
  expect(await player.op({ kind: 'dm.restore', state: dmView })).toMatchObject({ status: 'forbidden' });
  expect(await dm.op({ kind: 'dm.restore', state: { ...dmView, sessionId: 'other' } })).toMatchObject(malformed);
  expect(await dm.op({ kind: 'dm.restore', state: { ...dmView, encounters: { e1: { id: 'e2' } } } })).toMatchObject(malformed);
  const before = t2.state();
  const forged = { ...dmView, audit: [], roomName: 'Mine now', ended: true, characters: { a: {} } };
  expect(await dm.op({ kind: 'dm.restore', state: forged })).toMatchObject({ status: 'applied' });
  const after = t2.state();
  expect(after.encounters).toEqual(dmView.encounters);
  expect(after.revision).toBe(before.revision + 1);
  expect({ audit: after.audit.length, roomName: after.roomName, ended: after.ended, characters: after.characters }).toEqual({
    audit: before.audit.length,
    roomName: before.roomName,
    ended: false,
    characters: before.characters,
  });
  expect(await dm.op({ kind: 'dm.restore', state: dmView })).toMatchObject({ status: 'rejected', reason: 'not-restorable' });
});

it("in a room taken over, a participant's first new action may be a few ahead of the replica's numbering, and no more", async () => {
  const t = await setup({ hostIsDm: true });
  const a = await t.join('a');
  const b = await t.join('b');
  const c = await t.join('c');
  await a.ready();
  const replica = readReplica(last(a.replicas()).replica)!;
  const tokenOf = (x: { frames: Frame[] }) => x.frames.find(f => f.type === 'welcome')!.token as string;
  const tokens = { b: tokenOf(b), c: tokenOf(c) };
  host.stop();

  const t2 = await setup({ takeover: replica, hostId: 'a', hostCaps: ['player'] });
  const b2 = await t2.join('b', { token: tokens.b, fromSeq: 4 }); // 1 to 3 were answered by the old room after the last replica
  expect(await b2.op({ kind: 'cohost.unready' })).toMatchObject({ status: 'applied' });
  expect(await b2.op({ kind: 'cohost.unready' })).toMatchObject({ status: 'applied' });
  const c2 = await t2.join('c', { token: tokens.c, fromSeq: 10 }); // too far ahead: held, as any gap
  expect(await c2.op({ kind: 'cohost.unready' })).toBeNull();
});
