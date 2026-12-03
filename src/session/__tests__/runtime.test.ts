import { SessionRuntime, RuntimeDeps, useSessionRuntime } from '../runtime';
import { InMemoryNetwork } from '../memoryTransport';
import { LoopbackNetwork } from '../loopbackTransport';
import { InMemoryKv } from '../kv';
import { RoomKeyChangedError } from '../sealed';
import { SessionPeer } from '../peer';
import { PrepService } from '../prep';
import { SessionHost } from '../host';
import { FakeCharacter } from '../testing/harness';
import { destinationsFor, primaryDestination, capabilityLabel } from '../routing';
import type { ActiveComponents } from '../effectBridge';
import type { Connection } from '../transport';

function deps(net: InMemoryNetwork, kv: InMemoryKv, sink?: RuntimeDeps['effectSink']): RuntimeDeps {
  let n = 0;
  return {
    kv,
    remoteServer: () => net.server(),
    localLink: () => { const l = new LoopbackNetwork(); return { server: l.server(), client: l.client() }; },
    remoteClient: (host, port) => { void host; void port; return net.client('device'); },
    localAddress: () => Promise.resolve({ host: '10.0.0.5', code: 'ABC1234' }),
    port: 7743,
    newId: () => `id${++n}`,
    ...(sink ? { effectSink: sink } : {}),
  };
}

async function tick(net: InMemoryNetwork): Promise<void> {
  for (let i = 0; i < 5; i++) { await net.settle(); await new Promise(r => setTimeout(r, 0)); }
}

describe('routing from capabilities', () => {
  it('opens the single relevant screen and lets multi-role devices choose', () => {
    expect(primaryDestination(['host'])).toBe('host');
    expect(primaryDestination(['dm'])).toBe('dm');
    expect(primaryDestination(['player'])).toBe('player');
    expect(primaryDestination(['host', 'dm'])).toBeNull();
    expect(destinationsFor(['host', 'dm'])).toEqual(['host', 'dm']);
    expect(destinationsFor([])).toEqual([]);
    expect(capabilityLabel(['host', 'dm'])).toBe('Host + DM');
    expect(capabilityLabel([])).toBe('Waiting for a role');
  });

  it('a Host-only device is never routed to the DM screen', () => {
    expect(destinationsFor(['host'])).not.toContain('dm');
  });
});

describe('SessionRuntime', () => {
  beforeEach(() => useSessionRuntime.setState({ mode: 'idle', view: null, capabilities: [], status: 'disconnected', error: null }));

  it('Host only: routes to Host, exposes participants but no DM material', async () => {
    const net = new InMemoryNetwork();
    const rt = new SessionRuntime(deps(net, new InMemoryKv()));
    await rt.startHosting({ nickname: 'Hosty' });
    await tick(net);
    const s = useSessionRuntime.getState();
    expect(s.mode).toBe('hosting');
    expect(s.capabilities).toEqual(['host']);
    expect(s.status).toBe('connected');
    expect(s.address).toBe('10.0.0.5:7743');
    expect(destinationsFor(s.capabilities)).toEqual(['host']);
    expect(s.view!.effects).toEqual({});
    await rt.leave();
    expect(useSessionRuntime.getState().mode).toBe('idle');
  });

  it('Host + DM is an explicit combination and gets both screens', async () => {
    const net = new InMemoryNetwork();
    const rt = new SessionRuntime(deps(net, new InMemoryKv()));
    await rt.startHosting({ nickname: 'Both', extraCaps: ['dm'] });
    await tick(net);
    expect(useSessionRuntime.getState().capabilities.sort()).toEqual(['dm', 'host']);
    expect(destinationsFor(useSessionRuntime.getState().capabilities)).toEqual(['host', 'dm']);
    await rt.leave();
  });

  it('joining as DM without approval yields no DM screen until the Host approves', async () => {
    const net = new InMemoryNetwork();
    const hostKv = new InMemoryKv();
    const host = new SessionHost({ sessionId: 's', dmPolicy: 'manual' });
    await host.start(net.server());
    const rt = new SessionRuntime(deps(net, new InMemoryKv()));
    await rt.join({ host: '10.0.0.5', nickname: 'Tater', wants: ['dm'] });
    await tick(net);
    expect(useSessionRuntime.getState().capabilities).toEqual([]);
    expect(destinationsFor(useSessionRuntime.getState().capabilities)).toEqual([]);
    void hostKv;
    await rt.leave();
  });

  it('a player runtime pushes only its OWN active effect mechanics to the character sheet', async () => {
    const net = new InMemoryNetwork();
    let t = 0;
    const host = new SessionHost({ sessionId: 's', dmPolicy: 'auto-first', now: () => ++t });
    await host.start(net.server());
    const dmKv = new InMemoryKv();
    const dm = await SessionPeer.create({
      participantId: 'dm', nickname: 'DM', requestedCapabilities: ['dm'], transport: net.client('dm'), kv: dmKv,
      prep: new PrepService(dmKv), vault: undefined,
    });
    await dm.connect();
    const sinkCalls: [string, ActiveComponents[]][] = [];
    const character = new FakeCharacter('char_me', 'Me');
    const rt = new SessionRuntime(deps(net, new InMemoryKv(), (id, active) => { sinkCalls.push([id, active]); }));
    await rt.join({ host: '10.0.0.5', nickname: 'Me', wants: ['player'], character, characterId: 'char_me' });
    await tick(net);
    const other = await SessionPeer.create({ participantId: 'other', nickname: 'Other', requestedCapabilities: ['player'], transport: net.client('other'), kv: new InMemoryKv() });
    await other.connect();
    await tick(net);

    const me = useSessionRuntime.getState().participantId!;
    dm.sendRaw({ kind: 'dm.apply_effect', targets: [me], effect: { id: 'fx1', name: null, description: null, source: null, visibility: 'secret', components: [{ stat: 'ac', operation: 'add', value: -1 }], duration: { unit: 'manual' } } });
    dm.sendRaw({ kind: 'dm.apply_effect', targets: ['other'], effect: { id: 'fx2', name: 'Public buff', description: null, source: null, visibility: 'public', components: [{ stat: 'speed', operation: 'add', value: 10 }], duration: { unit: 'manual' } } });
    await tick(net);

    const last = sinkCalls[sinkCalls.length - 1];
    expect(last[0]).toBe('char_me');
    expect(last[1].map(a => a.applicationId)).toEqual([`fx1:${me}`]);       // not the buff on someone else
    expect(last[1][0].components).toEqual([{ stat: 'ac', operation: 'add', value: -1 }]);
    expect(JSON.stringify(sinkCalls)).not.toContain('Public buff');

    dm.sendRaw({ kind: 'dm.end_effect', effectId: 'fx1' });
    await tick(net);
    expect(sinkCalls[sinkCalls.length - 1][1]).toEqual([]);                 // ended effects come off the sheet

    await rt.leave();
    expect(sinkCalls[sinkCalls.length - 1][1]).toEqual([]);
  });

  it('a Host restart resumes the persisted live session with the same participants', async () => {
    const net = new InMemoryNetwork();
    const kv = new InMemoryKv();
    const rt1 = new SessionRuntime(deps(net, kv));
    await rt1.startHosting({ nickname: 'Hosty', extraCaps: ['dm'], dmPolicy: 'auto-first' });
    await tick(net);
    const before = useSessionRuntime.getState().view!.sessionId;
    expect(await rt1.hasResumableHostSession()).toBe(true);
    await rt1.leave();                                                   // app closed
    const rt2 = new SessionRuntime(deps(new InMemoryNetwork(), kv));
    await rt2.startHosting({ nickname: 'Hosty', extraCaps: ['dm'], resume: true });
    await tick(new InMemoryNetwork());
    expect(useSessionRuntime.getState().view!.sessionId).toBe(before);
    expect(useSessionRuntime.getState().capabilities.sort()).toEqual(['dm', 'host']);
    await rt2.endHostedSession();
    expect(await rt2.hasResumableHostSession()).toBe(false);
  });

  it('a new room after an earlier one lets this device in: the earlier room\'s token and view are not kept', async () => {
    // found on a phone (2026-12-02): the second room refused its own device ("authentication failed") and showed the first room
    const net = new InMemoryNetwork();
    const kv = new InMemoryKv();
    const rt = new SessionRuntime(deps(net, kv));
    await rt.startHosting({ nickname: 'First', extraCaps: ['dm'] });
    await tick(net);
    await rt.endHostedSession();
    await rt.startHosting({ nickname: 'Second', extraCaps: ['dm'] });
    await tick(net);
    const s = useSessionRuntime.getState();
    expect(s.error).toBeNull();
    expect(s.status).toBe('connected');
    expect(Object.values(s.view!.participants).map(p => p.nickname)).toEqual(['Second']);
    await rt.leave();                                                    // "Stop hosting (keep session for later)", then a new room
    await rt.startHosting({ nickname: 'Third' });
    await tick(net);
    expect(useSessionRuntime.getState().status).toBe('connected');
    await rt.endHostedSession();
  });
});

describe('SessionRuntime reports the player character', () => {
  it('announces once per connection, again on reconnect, and on character change', async () => {
    const net = new InMemoryNetwork();
    const host = new SessionHost({ sessionId: 's', dmPolicy: 'auto-first' });
    await host.start(net.server());
    const character = new FakeCharacter('char_me', 'Me');
    let watcherCb: (() => void) | null = null;
    let unwatched = 0;
    const d = deps(net, new InMemoryKv());
    d.watchCharacter = (_id, cb) => { watcherCb = cb; return () => { unwatched += 1; }; };
    const rt = new SessionRuntime(d);
    await rt.join({ host: '10.0.0.5', nickname: 'Me', wants: ['player'], character, characterId: 'char_me' });
    await tick(net);
    const me = useSessionRuntime.getState().participantId!;
    expect(host.debugState().characters[me].summary.name).toBe('Me');
    expect(watcherCb).not.toBeNull();

    character.localEdit();                       // hp 19, revision 2
    watcherCb!();
    await tick(net);
    expect(host.debugState().characters[me].revision).toBe(2);

    rt.currentPeer!.disconnect();
    await tick(net);
    expect(unwatched).toBe(1);                   // watcher released while offline
    await rt.reconnect();
    await tick(net);
    expect(watcherCb).not.toBeNull();
    await rt.leave();
  });
});

describe('SessionRuntime and a room whose key changed', () => {
  it('does not keep retrying, offers the choice, and joins once the person trusts the new key', async () => {
    const net = new InMemoryNetwork();
    const kv = new InMemoryKv();
    const host = new SessionRuntime(deps(net, new InMemoryKv()));
    await host.startHosting({ nickname: 'Hosty' });
    await tick(net);

    let attempts = 0;
    const joiner = new SessionRuntime({
      ...deps(net, kv),
      newId: (() => { let k = 0; return () => `joiner${++k}`; })(),   // not the host's ids
      sealedClient: () => ({
        async connect() {
          attempts++;
          if (attempts === 1) throw new RoomKeyChangedError('10.0.0.5:7743', 'bmV3LWtleQ==');
          return net.client('device').connect();
        },
      }),
    });
    await joiner.join({ host: '10.0.0.5', nickname: 'Pat', wants: ['player'] });
    await new Promise(r => setTimeout(r, 1200));   // longer than the first retry delay
    expect(attempts).toBe(1);
    expect(useSessionRuntime.getState().keyChange).toBe(true);
    expect(useSessionRuntime.getState().error).toMatch(/key has changed/);

    await joiner.trustRoomKey();
    await tick(net);
    await tick(net);
    expect(attempts).toBe(2);
    expect(useSessionRuntime.getState().keyChange).toBe(false);
    expect(useSessionRuntime.getState().status).toBe('connected');
    expect(await kv.get('sealed/room/10.0.0.5:7743')).toEqual({ key: 'bmV3LWtleQ==' });
    await joiner.leave();
    await host.leave();
  });
});

describe('a room that ends or stops lets its devices go (2026-12-02)', () => {
  // the joiner's own connection: the screen state is shared by both runtimes here, and the host's leaving clears it
  const peerOf = (rt: SessionRuntime) => (rt as unknown as { peer: SessionPeer | null }).peer;
  async function joined() {
    const net = new InMemoryNetwork();
    const host = new SessionRuntime(deps(net, new InMemoryKv()));
    await host.startHosting({ nickname: 'Hosty' });
    await tick(net);
    let attempts = 0;
    const joiner = new SessionRuntime({
      ...deps(net, new InMemoryKv()),
      newId: (() => { let k = 0; return () => `joiner${++k}`; })(),
      remoteClient: () => ({ connect: () => { attempts++; return net.client('device').connect(); } }),
    });
    await joiner.join({ host: '10.0.0.5', nickname: 'Pat', wants: ['player'] });
    await tick(net);
    return { net, host, joiner, attempts: () => attempts };
  }

  it('ended: the device sees the end, is let go, and does not try to reach the room again', async () => {
    const { net, host, joiner, attempts } = await joined();
    try {
      expect(attempts()).toBe(1);
      await host.endHostedSession();
      await tick(net);
      expect(peerOf(joiner)!.view!.ended).toBe(true);
      expect(peerOf(joiner)!.status).toBe('disconnected');
      await new Promise(r => setTimeout(r, 1200));   // longer than the first retry delay
      expect(attempts()).toBe(1);
    } finally {
      await joiner.leave();
    }
  });

  it('stopped to resume later: the device is let go and keeps trying, so it is back when the room is', async () => {
    const { net, host, joiner, attempts } = await joined();
    try {
      await host.leave();
      await tick(net);
      expect(peerOf(joiner)!.status).not.toBe('connected');
      await new Promise(r => setTimeout(r, 1200));
      expect(attempts()).toBe(2);
    } finally {
      await joiner.leave();
    }
  });
});

describe('a device that is connected again stops showing the failure from before (2026-12-03)', () => {
  // found on a phone: after a co-host took the room over, its hosting screen still read "The room did not answer."
  it('a failed reconnect shows why, and the next one that gets in clears it', async () => {
    const net = new InMemoryNetwork();
    const host = new SessionHost({ sessionId: 's', dmPolicy: 'auto-first' });   // not a runtime: the screen state is the joiner's alone
    await host.start(net.server());
    let fail = false;
    const joiner = new SessionRuntime({
      ...deps(net, new InMemoryKv()),
      newId: (() => { let k = 0; return () => `joiner${++k}`; })(),
      remoteClient: () => ({ connect: () => (fail ? Promise.reject(new Error('No answer from 10.0.0.5:7743.')) : net.client('device').connect()) }),
    });
    try {
      await joiner.join({ host: '10.0.0.5', nickname: 'Pat', wants: ['player'] });
      await tick(net);
      fail = true;
      joiner.currentPeer!.disconnect();
      await joiner.reconnect();
      await tick(net);
      expect(useSessionRuntime.getState().error).toBe('No answer from 10.0.0.5:7743.');
      fail = false;
      await joiner.reconnect();
      await tick(net);
      expect(useSessionRuntime.getState().status).toBe('connected');
      expect(useSessionRuntime.getState().error).toBeNull();
    } finally {
      await joiner.leave();
    }
  });
});

describe('"Only let in protected devices" (PHONE_APP_TODO 1)', () => {
  it('reaches the sealed transport as its required mode; left off, devices that do not seal are let in', async () => {
    for (const onlyProtected of [true, false]) {
      const net = new InMemoryNetwork();
      const asked: boolean[] = [];
      const rt = new SessionRuntime({ ...deps(net, new InMemoryKv()), sealServer: (server, only) => { asked.push(only); return Promise.resolve(server); } });
      await rt.startHosting({ nickname: 'Host', onlyProtected });
      await tick(net);
      expect(asked).toEqual([onlyProtected]);
      await rt.leave();
    }
  });
});

describe('SessionRuntime and a room that does not read a packet this app sends', () => {
  it('shows the refusal and does not retry, but the person can still try again', async () => {
    let attempts = 0;
    const refusing = (): Connection => {
      let frame: (f: string) => void = () => undefined;
      let closed: () => void = () => undefined;
      return {
        id: `refused${attempts}`,
        send: f => {
          if ((JSON.parse(f) as { type: string }).type !== 'hello') return;
          setTimeout(() => {
            frame(JSON.stringify({ type: 'error', code: 'unsupported-packet', packet: 'sealed', message: 'This room only lets in devices whose connection is protected.' }));
            closed();
          }, 0);
        },
        onFrame: cb => (frame = cb),
        onClose: cb => (closed = cb),
        close: () => closed(),
      };
    };
    const joiner = new SessionRuntime({
      ...deps(new InMemoryNetwork(), new InMemoryKv()),
      sealedClient: () => ({ connect: async () => { attempts++; return refusing(); } }),
    });
    await joiner.join({ host: '10.0.0.5', nickname: 'Pat', wants: ['player'] });
    await new Promise(r => setTimeout(r, 1500)); // longer than the first retry delay
    expect(attempts).toBe(1);
    expect(useSessionRuntime.getState().error).toMatch(/only lets in devices whose connection is protected/);

    await joiner.reconnect();
    await new Promise(r => setTimeout(r, 1500));
    expect(attempts).toBe(2);
    await joiner.leave();
  });
});
