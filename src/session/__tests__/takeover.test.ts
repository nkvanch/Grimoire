// The takeover on phones (decision 2 of 2026-11-25; the desktop's CONTRACTS.md, "The takeover"): three runtimes, the old host (also the
// DM), a player that can take over and a player that follows. The old host's network goes; the co-host starts the room from its copy,
// the follower goes on there with its token, and the old host finds its room taken over, joins it as who it was, and is asked before its
// hidden fights go to a player's device.
import { ed25519 } from '@noble/curves/ed25519';
import { SessionRuntime, RuntimeDeps, useSessionRuntime } from '../runtime';
import { InMemoryNetwork } from '../memoryTransport';
import { LoopbackNetwork } from '../loopbackTransport';
import { InMemoryKv } from '../kv';
import { SealedClientTransport, SealedServerTransport, toBase64 } from '../sealed';
import type { OpBody } from '../types';

beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }));
afterEach(() => jest.useRealTimers());

const OLD = '10.0.0.1';
const ANN = '10.0.0.7';
let random = 1;
const randomBytes = (n: number) => new Uint8Array(n).map(() => (random = (random * 73 + 11) % 251));

/** One device: its own key store and room key; `nets` maps an address to the network a connection to it goes over. */
function device(
  name: string,
  seedByte: number,
  own: { address: string; net: InMemoryNetwork },
  nets: Record<string, InMemoryNetwork>,
  canHost: boolean,
): SessionRuntime {
  const kv = new InMemoryKv();
  const seed = new Uint8Array(32).fill(seedByte);
  let n = 0;
  const deps: RuntimeDeps = {
    kv,
    remoteServer: () => own.net.server(),
    localLink: () => {
      const l = new LoopbackNetwork();
      return { server: l.server(), client: l.client() };
    },
    remoteClient: host => nets[host].client(`${name}-peek`),
    sealServer: (server, onlyProtected) =>
      Promise.resolve(new SealedServerTransport(server, { roomSeed: seed, randomBytes, mode: onlyProtected ? 'required' : 'optional' })),
    sealedClient: (host, port, expectKey) =>
      new SealedClientTransport(nets[host].client(name), {
        kv,
        address: `${host}:${port}`,
        randomBytes,
        ...(expectKey ? { expectKey } : {}),
      }),
    ...(canHost
      ? {
          roomKey: () =>
            Promise.resolve({ publicKey: toBase64(ed25519.getPublicKey(seed)), sign: (m: Uint8Array) => toBase64(ed25519.sign(m, seed)) }),
        }
      : {}),
    localAddress: () => Promise.resolve({ host: own.address, code: name }),
    port: 7743,
    newId: () => `${name}${++n}`,
    newToken: () => `tok-${name}-${++n}-${toBase64(randomBytes(16))}`,
  };
  return new SessionRuntime(deps);
}

/** Waits for `work` while the networks deliver what it waits on (frames move only when pumped). */
async function pumped<T>(work: Promise<T>, ...nets: InMemoryNetwork[]): Promise<T> {
  let done = false;
  void work.finally(() => (done = true));
  for (let i = 0; i < 50 && !done; i++) await flush(...nets);
  return work;
}

async function flush(...nets: InMemoryNetwork[]): Promise<void> {
  for (let i = 0; i < 30; i++) {
    for (const net of nets) await net.settle();
    await Promise.resolve();
  }
}

it('the co-host takes the room over, a follower goes on there, and the old host joins it and is asked before restoring', async () => {
  const oldNet = new InMemoryNetwork();
  const newNet = new InMemoryNetwork();
  const nets = { [OLD]: oldNet, [ANN]: newNet };
  const host = device('dee', 3, { address: OLD, net: oldNet }, nets, true);
  const ann = device('ann', 4, { address: ANN, net: newNet }, nets, true);
  const bob = device('bob', 5, { address: '10.0.0.9', net: new InMemoryNetwork() }, nets, false);

  await host.startHosting({ nickname: 'Dee', extraCaps: ['dm'], dmPolicy: 'auto-first' });
  await pumped(ann.join({ host: OLD, nickname: 'Ann', wants: ['player'] }), oldNet);
  await pumped(bob.join({ host: OLD, nickname: 'Bob', wants: ['player'] }), oldNet);
  await flush(oldNet);
  const annPeer = ann.currentPeer!;
  const bobPeer = bob.currentPeer!;
  expect(annPeer.capabilities).toEqual(['player', 'cohost']);
  expect(annPeer.replica).not.toBeNull();
  expect(bobPeer.announcement).toMatchObject({ participantId: annPeer.participantId, address: ANN, port: 7743, graceSeconds: 15 });
  expect(bobPeer.replica).toBeNull();

  // the DM's hidden fight, and an action of Bob's the co-host's copy has
  host.currentPeer!.sendRaw({
    kind: 'dm.activate_encounter',
    encounter: { id: 'e1', name: 'Bridge', combatants: [{ id: 'c1', name: 'Troll', hpState: 'healthy', ac: 15 }] },
  } as OpBody);
  const bobsOp = bobPeer.sendRaw({ kind: 'cohost.unready' });
  await flush(oldNet);
  jest.advanceTimersByTime(1_000);
  await flush(oldNet);
  const dmFight = host.currentHost!.debugState().encounters.e1;

  // the old host's network goes: nobody reaches it any more
  oldNet.serverListening = false;
  oldNet.disconnect('ann');
  oldNet.disconnect('bob');
  await flush(oldNet);
  expect(annPeer.status).toBe('disconnected');
  for (let i = 0; i < 25; i++) {
    jest.advanceTimersByTime(1_000);
    await flush(oldNet, newNet);
  }

  // Ann's device hosts the same session now; Bob went on there as himself, and his last action was answered again, not applied twice
  expect(ann.currentHost).not.toBeNull();
  expect(annPeer.capabilities.sort()).toEqual(['host', 'player']);
  expect(bobPeer.status).toBe('connected');
  expect(bobPeer.view!.sessionId).toBe(host.currentHost!.debugState().sessionId);
  expect(bobPeer.resultOf(bobsOp)).toMatchObject({ status: 'applied', duplicate: true });

  // the room taken over lets in only protected connections: it cannot know whether the old room let in others
  const plain = await newNet.client('plain').connect();
  const said: string[] = [];
  plain.onFrame(f => said.push(f));
  plain.send(
    JSON.stringify({
      type: 'hello',
      participantId: 'x',
      token: null,
      nickname: 'X',
      requestedCapabilities: ['player'],
      characterId: null,
      lastRevision: 0,
    }),
  );
  await flush(newNet);
  expect(said.join('')).toContain('unsupported-packet');

  // the old host finds it was taken over, joins as the DM it was, and is asked first: Ann is a player
  for (let i = 0; i < 30; i++) {
    jest.advanceTimersByTime(1_000); // a second at a time: the peek's own time limit must not pass before its answer is delivered
    await flush(oldNet, newNet);
  }
  expect(useSessionRuntime.getState().takenOver).toMatchObject({ address: ANN, port: 7743, nickname: 'Ann' });
  await pumped(host.joinTakenOver(), oldNet, newNet);
  for (let i = 0; i < 5; i++) {
    jest.advanceTimersByTime(1_000);
    await flush(oldNet, newNet);
  }
  const deePeer = host.currentPeer!;
  expect(deePeer.status).toBe('connected');
  expect([...deePeer.capabilities].sort()).toEqual(['cohost', 'dm']); // back as the DM, and the new room's co-host: the host is not the DM
  expect(useSessionRuntime.getState().restoreOffer).toBe(true);
  host.restoreAnyway();
  await flush(newNet);
  expect(ann.currentHost!.debugState().encounters.e1).toEqual(dmFight);

  await Promise.all([host.leave(), ann.leave(), bob.leave()]);
});
