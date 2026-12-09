// A room kept for later is the same room wherever its host comes back (audit 2026-12-08, finding 5). What a player's app keeps for a
// room (its token, its numbering, its view) was kept under the host's address alone: on another address, or after another room had
// been at that address, the app said its id without a token and the room answered "authentication failed", forty times.
// A room's id is no secret, so the token follows a room only where the room proves the key it proved before (a sealed connection).
import { SessionRuntime, RuntimeDeps, useSessionRuntime } from '../runtime';
import { InMemoryNetwork } from '../memoryTransport';
import { LoopbackNetwork } from '../loopbackTransport';
import { InMemoryKv } from '../kv';
import { SessionHost } from '../host';
import { SessionPeer, peerStorageKey, loadStoredIdentity } from '../peer';
import { SealedClientTransport, SealedServerTransport } from '../sealed';
import { counter } from '../testing/harness';
import type { Connection, ServerTransport } from '../transport';

const bytes = (fill: number) => (n: number) => new Uint8Array(n).fill(fill);

type Room = { net: InMemoryNetwork; host: SessionHost; heard: { token?: string | null; type: string }[] };

/** A room on its own network. `seed`: the room key it proves (a number); null: a room that does not seal. `heard`: what devices told it. */
async function room(sessionId: string, seed: number | null): Promise<Room> {
  const net = new InMemoryNetwork();
  const host = new SessionHost({ sessionId, dmPolicy: 'manual' });
  const heard: Room['heard'] = [];
  const tap = (conn: Connection): Connection => ({
    id: conn.id,
    sealed: conn.sealed,
    roomKey: conn.roomKey,
    send: f => conn.send(f),
    close: () => conn.close(),
    onClose: cb => conn.onClose(cb),
    onFrame: cb =>
      conn.onFrame(f => {
        heard.push(JSON.parse(f) as Room['heard'][number]);
        cb(f);
      }),
  });
  const inner =
    seed === null ? net.server() : new SealedServerTransport(net.server(), { roomSeed: bytes(seed)(32), randomBytes: bytes(seed + 100) });
  const server: ServerTransport = { listen: on => inner.listen(conn => on(tap(conn))), close: () => inner.close() };
  await host.start(server);
  return { net, host, heard };
}

/** One device's runtime; `at.net` is the network its next connection goes to (the room it finds at whatever address it dials). */
function device(kv: InMemoryKv, at: { net: InMemoryNetwork }): SessionRuntime {
  let n = 0;
  const deps: RuntimeDeps = {
    kv,
    remoteServer: () => at.net.server(),
    localLink: () => {
      const l = new LoopbackNetwork();
      return { server: l.server(), client: l.client() };
    },
    remoteClient: () => at.net.client('device'),
    sealedClient: (host, port, expectKey) =>
      new SealedClientTransport(at.net.client('device'), {
        kv,
        address: `${host}:${port}`,
        randomBytes: bytes(5),
        ...(expectKey ? { expectKey } : {}),
      }),
    localAddress: () => Promise.resolve({ host: '10.0.0.5', code: 'ABC1234' }),
    port: 7743,
    newId: () => `id${++n}`,
  };
  return new SessionRuntime(deps);
}

/** Moves packets until the promise is done (a sealed handshake needs them to move while the join waits), then a little longer. */
async function run(net: InMemoryNetwork, p: Promise<unknown>): Promise<void> {
  let done = false;
  void p.then(
    () => (done = true),
    () => (done = true),
  );
  for (let i = 0; i < 60 && !done; i++) {
    await net.settle();
    await new Promise(r => setTimeout(r, 0));
  }
  for (let i = 0; i < 8; i++) {
    await net.settle();
    await new Promise(r => setTimeout(r, 0));
  }
  await p;
}

const ROOM_A = '10.0.0.5';
const join = (rt: SessionRuntime, r: Room, host: string, sessionId: string) =>
  run(r.net, rt.join({ host, nickname: 'Mira', wants: ['player'], sessionId }));
const names = (host: SessionHost) =>
  Object.values(host.debugState().participants)
    .map(p => `${p.nickname}${p.connected ? '' : ' (away)'}`)
    .sort();
/** In and out twice: a sealed room lets a device that never came back with its token in by its resume key; after the second join
 *  (made with the token) that key opens nothing, and only the token does. */
async function joinedTwice(rt: SessionRuntime, r: Room): Promise<void> {
  for (let i = 0; i < 2; i++) {
    await join(rt, r, ROOM_A, 'room-a');
    await run(r.net, rt.leave());
  }
}
const helloTokens = (r: Room) => r.heard.filter(m => m.type === 'hello').map(m => m.token ?? null);

beforeEach(() =>
  useSessionRuntime.setState({ mode: 'idle', view: null, capabilities: [], status: 'disconnected', error: null, keyChange: false }),
);

it('the same room at another address, proving the same key: the device is who it was there', async () => {
  const a = await room('room-a', 1);
  const rt = device(new InMemoryKv(), { net: a.net });
  await join(rt, a, ROOM_A, 'room-a');
  expect(useSessionRuntime.getState().status).toBe('connected');
  await run(a.net, rt.leave());

  // the host came back on another network: the room code now says 192.168.43.1
  expect(await rt.findStoredIdentity('192.168.43.1', 7743, 'room-a')).toMatchObject({ nickname: 'Mira', capabilities: ['player'] });
  await join(rt, a, '192.168.43.1', 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira']);
  await run(a.net, rt.leave());

  // and from then on it is kept under the address the room has now
  await join(rt, a, '192.168.43.1', 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira']);
  await rt.leave();
});

it('a room elsewhere that only says it is that room (the id is no secret) is never told the token', async () => {
  const a = await room('room-a', 1);
  const impostor = await room('room-a', 2); // the same id, another key
  const at = { net: a.net };
  const rt = device(new InMemoryKv(), at);
  await join(rt, a, ROOM_A, 'room-a');
  const token = helloTokens(a)[0] === null ? a.host.tokenOf(await rt.deviceParticipantId()) : undefined;
  expect(typeof token).toBe('string');
  await run(a.net, rt.leave());
  await join(rt, a, ROOM_A, 'room-a'); // came back with its token once: from here only the token lets it in (no resume key)
  await run(a.net, rt.leave());
  a.heard.length = 0;

  at.net = impostor.net;
  await join(rt, impostor, '192.168.43.1', 'room-a');
  expect(helloTokens(impostor)).toEqual([null]);
  expect(JSON.stringify(impostor.heard)).not.toContain(token);
  await run(impostor.net, rt.leave());

  // the real room, back where it was, still knows the device
  at.net = a.net;
  await join(rt, a, ROOM_A, 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira']);
  expect(helloTokens(a)).toEqual([token]);
  await rt.leave();
});

it('a room that does not seal cannot prove anything: at another address the device joins as someone new, its token unsaid', async () => {
  const a = await room('room-a', null);
  const rt = device(new InMemoryKv(), { net: a.net });
  await join(rt, a, ROOM_A, 'room-a');
  await run(a.net, rt.leave());
  a.heard.length = 0;

  await join(rt, a, '192.168.43.1', 'room-a');
  expect(helloTokens(a)).toEqual([null, null]); // refused under its own id, then let in under a new one
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira', 'Mira (away)']);
  await rt.leave();
});

it('another room at the same address in between does not cost the device its place in the first', async () => {
  const [a, b] = [await room('room-a', 1), await room('room-b', 2)];
  const at = { net: a.net };
  const rt = device(new InMemoryKv(), at);
  await join(rt, a, ROOM_A, 'room-a');
  await run(a.net, rt.leave());

  at.net = b.net; // a one-shot at the same address: another key, so the person is asked first, as before
  await join(rt, b, ROOM_A, 'room-b');
  expect(useSessionRuntime.getState().keyChange).toBe(true);
  await run(b.net, rt.trustRoomKey());
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(helloTokens(b)).toEqual([null]); // the first room's token is not said to this one
  await run(b.net, rt.leave());

  at.net = a.net; // the kept room again
  await join(rt, a, ROOM_A, 'room-a');
  await run(a.net, rt.trustRoomKey());
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira']);
  await run(a.net, rt.leave());

  at.net = b.net; // and it is still who it was in the other one
  await join(rt, b, ROOM_A, 'room-b');
  await run(b.net, rt.trustRoomKey());
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(b.host)).toEqual(['Mira']);
  await rt.leave();
});

it('what was kept before this change (no key kept with it) follows the room by the key this device trusted at the old address', async () => {
  const a = await room('room-a', 1);
  const kv = new InMemoryKv();
  const rt = device(kv, { net: a.net });
  await join(rt, a, ROOM_A, 'room-a');
  await run(a.net, rt.leave());
  const key = peerStorageKey(await rt.deviceParticipantId(), ROOM_A, 7743);
  const { roomKey, ...old } = (await kv.get<Record<string, unknown>>(key))!;
  expect(typeof roomKey).toBe('string');
  await kv.set(key, old);

  await join(rt, a, '192.168.43.1', 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira']);
  await rt.leave();
});

it('a room that knows the device, whose token the device no longer has, lets it in as someone new, and it stays that one', async () => {
  const a = await room('room-a', 1);
  const kv = new InMemoryKv();
  const rt = device(kv, { net: a.net });
  await joinedTwice(rt, a);
  const me = await rt.deviceParticipantId();
  await kv.delete(peerStorageKey(me, ROOM_A, 7743)); // what an older version of the app lost

  await join(rt, a, ROOM_A, 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null });
  expect(names(a.host)).toEqual(['Mira', 'Mira (away)']);
  const asNew = useSessionRuntime.getState().participantId;
  expect(asNew).not.toBe(me);
  await run(a.net, rt.leave());

  expect(await rt.findStoredIdentity(ROOM_A, 7743, 'room-a')).toMatchObject({ nickname: 'Mira' });
  await join(rt, a, ROOM_A, 'room-a');
  expect(useSessionRuntime.getState()).toMatchObject({ status: 'connected', error: null, participantId: asNew });
  expect(Object.keys(a.host.debugState().participants)).toHaveLength(2);
  await rt.leave();
});

it('a wrong token is still refused: only a device with no token at all joins as someone new', async () => {
  const a = await room('room-a', 1);
  const kv = new InMemoryKv();
  const rt = device(kv, { net: a.net });
  await joinedTwice(rt, a);
  const me = await rt.deviceParticipantId();
  const key = peerStorageKey(me, ROOM_A, 7743);
  await kv.set(key, { ...(await kv.get<Record<string, unknown>>(key)), token: 'not-the-token' });

  await join(rt, a, ROOM_A, 'room-a');
  expect(useSessionRuntime.getState().error).toBe('authentication failed');
  expect(Object.keys(a.host.debugState().participants)).toEqual([me]);
  await rt.leave();
});

it('the join screen finds who the device was by the room, not only by the address', async () => {
  const a = await room('room-a', null);
  const kv = new InMemoryKv();
  const peer = await SessionPeer.create({
    participantId: 'p_mira',
    nickname: 'Mira',
    requestedCapabilities: ['player'],
    characterId: 'char_mira',
    transport: a.net.client('mira'),
    kv,
    storageKey: peerStorageKey('p_mira', ROOM_A, 7743),
    newId: counter('m'),
  });
  await peer.connect();
  await a.net.settle();
  peer.disconnect();
  await peer.flush();

  const mira = { nickname: 'Mira', capabilities: ['player'], characterId: 'char_mira' };
  expect(await loadStoredIdentity(kv, 'p_mira', '192.168.43.1', 7743, 'room-a')).toEqual(mira);
  // without the room's id nothing says it is the same room; and another room is another room
  expect(await loadStoredIdentity(kv, 'p_mira', '192.168.43.1', 7743)).toBeNull();
  expect(await loadStoredIdentity(kv, 'p_mira', '192.168.43.1', 7743, 'room-b')).toBeNull();
});
