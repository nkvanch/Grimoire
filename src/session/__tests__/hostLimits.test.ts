// What the room refuses to hold (audit 2026-12-08, finding 4). Any device on the Wi-Fi can open a connection and say hello, so
// everything a stranger or a player can make the room keep, send on or wait for has a limit: one oversized hello used to be kept,
// sent to everyone, and close every device's connection for good.
import { newRig, addPlayer, addDm, Rig } from '../testing/harness';
import { applyEvent } from '../state';
import { emptyLiveState, LiveEvent } from '../types';
import { MAX_AUDIT_LINES } from '../state';
import { MAX_GUEST_FRAME_CHARS, MAX_KNOWN_PARTICIPANTS, HELLO_WAIT_MS, idleParticipant } from '../hostLimits';
import { SealedServerTransport, FIRST_FRAME_WAIT_MS } from '../sealed';
import { InMemoryNetwork } from '../memoryTransport';
import { Connection } from '../transport';

const hello = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'hello',
    participantId: id,
    token: null,
    nickname: id,
    requestedCapabilities: ['player'],
    characterId: null,
    lastRevision: 0,
    ...extra,
  });
const op = (id: string, seq: number, body: Record<string, unknown>) =>
  JSON.stringify({ type: 'op', op: { opId: `${id}:${seq}`, seq, body } });

const report = (id: string, seq: number) =>
  op(id, seq, { kind: 'player.report_character', characterId: 'c1', revision: 1, summary: { name: id, hp: 5, maxHp: 9, ac: 12 } });

/** A device that speaks the protocol by hand: what it was sent, as parsed messages. */
async function raw(rig: Rig, label: string) {
  const conn = await rig.net.client(label).connect();
  const got = () =>
    rig.net
      .receivedBy(label)
      .map(f => JSON.parse(f) as { type: string; message?: string; result?: { opId: string; status: string; reason?: string } });
  const say = async (frame: string) => {
    conn.send(frame);
    await rig.settle();
  };
  return { conn, got, say, last: () => got()[got().length - 1] };
}

describe('hello', () => {
  it('refuses a character id longer than 200 characters, and registers no one', async () => {
    const rig = await newRig();
    const mallory = await raw(rig, 'mallory');
    await mallory.say(hello('mallory', { characterId: 'x'.repeat(201) }));
    expect(mallory.last()).toMatchObject({ type: 'error', message: 'malformed hello' });
    expect(rig.host.debugState().participants.mallory).toBeUndefined();
  });

  it('still takes a character id of 200 characters, none, or null', async () => {
    const rig = await newRig();
    for (const [id, characterId] of [
      ['a', 'x'.repeat(200)],
      ['b', null],
      ['c', undefined],
    ] as const) {
      const dev = await raw(rig, id);
      await dev.say(hello(id, characterId === undefined ? {} : { characterId }));
      expect(dev.got().some(m => m.type === 'welcome')).toBe(true);
    }
  });

  it('refuses a second hello for another identity on the same connection: no ghost is left "connected"', async () => {
    const rig = await newRig({ maxParticipants: 3 }); // the host, and room for two more
    const mallory = await raw(rig, 'mallory');
    await mallory.say(hello('m1'));
    await mallory.say(hello('m2'));
    await mallory.say(hello('m3'));
    expect(mallory.last()).toMatchObject({ type: 'error' });
    expect(Object.keys(rig.host.debugState().participants).sort()).toEqual(['host1', 'm1']);

    mallory.conn.close();
    await rig.settle();
    expect(rig.host.debugState().participants.m1.connected).toBe(false);
    // the room is not "full" of ghosts: two newcomers still fit
    const [alice, bob] = [await addPlayer(rig, 'alice'), await addPlayer(rig, 'bob')];
    expect([alice.peer.status, bob.peer.status]).toEqual(['connected', 'connected']);
  });

  it(`knows at most ${MAX_KNOWN_PARTICIPANTS} devices; one it already knows still comes back`, async () => {
    const rig = await newRig();
    let token = '';
    for (let i = 1; i < MAX_KNOWN_PARTICIPANTS; i++) {
      const dev = await raw(rig, `d${i}`);
      await dev.say(hello(`d${i}`));
      if (i === 1) token = (dev.got().find(m => m.type === 'welcome') as unknown as { token: string }).token;
      // each has a character in the room: a device that played here is never forgotten
      await dev.say(report(`d${i}`, 1));
      dev.conn.close();
      await rig.settle();
    }
    expect(Object.keys(rig.host.debugState().participants)).toHaveLength(MAX_KNOWN_PARTICIPANTS);

    const late = await raw(rig, 'late');
    await late.say(hello('late'));
    expect(late.last()).toMatchObject({
      type: 'error',
      message: 'This room has let in as many devices as it can hold. Ask the host to open a new room.',
    });
    expect(rig.host.debugState().participants.late).toBeUndefined();

    const back = await raw(rig, 'd1-again');
    await back.say(hello('d1', { token }));
    expect(back.got().some(m => m.type === 'welcome')).toBe(true);
  });

  it('a full room forgets a device that only said hello and left, so hellos alone cannot fill a room for good', async () => {
    const rig = await newRig();
    const alice = await addPlayer(rig, 'alice'); // connected: never forgotten
    const first = await raw(rig, 'g1');
    await first.say(hello('g1'));
    const firstToken = (first.got().find(m => m.type === 'welcome') as unknown as { token: string }).token;
    first.conn.close();
    await rig.settle();
    for (let i = 2; i <= MAX_KNOWN_PARTICIPANTS - 2; i++) {
      const ghost = await raw(rig, `g${i}`);
      await ghost.say(hello(`g${i}`));
      ghost.conn.close();
      await rig.settle();
    }
    expect(Object.keys(rig.host.debugState().participants)).toHaveLength(MAX_KNOWN_PARTICIPANTS);

    const late = await raw(rig, 'late');
    await late.say(hello('late'));
    expect(late.got().some(m => m.type === 'welcome')).toBe(true);
    const known = Object.keys(rig.host.debugState().participants);
    expect(known).toHaveLength(MAX_KNOWN_PARTICIPANTS);
    expect(known).toEqual(expect.arrayContaining(['host1', 'alice', 'late', 'g2']));
    expect(known).not.toContain('g1'); // the earliest of them
    expect(Object.keys(alice.peer.view!.participants)).not.toContain('g1');
    expect(alice.peer.status).toBe('connected');

    // its token opens nothing any more: it comes back as someone new (and the next idle one makes room)
    const again = await raw(rig, 'g1-again');
    await again.say(hello('g1', { token: firstToken }));
    const welcome = again.got().find(m => m.type === 'welcome') as unknown as { token: string };
    expect(welcome.token).not.toBe(firstToken);
    expect(Object.keys(rig.host.debugState().participants)).not.toContain('g2');
  });

  it(`a frame over ${MAX_GUEST_FRAME_CHARS} characters before hello ends the connection`, async () => {
    const rig = await newRig();
    const mallory = await raw(rig, 'mallory');
    await mallory.say(hello('mallory', { nickname: 'm', junk: 'x'.repeat(MAX_GUEST_FRAME_CHARS) }));
    expect(mallory.last()).toMatchObject({ type: 'error', message: 'message too large' });
    expect(rig.net.isConnected('mallory')).toBe(false);
    expect(rig.host.debugState().participants.mallory).toBeUndefined();
  });
});

describe('a connection that does not join', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it(`is closed after ${HELLO_WAIT_MS / 1000} seconds without a hello; one that joined stays`, async () => {
    const rig = await newRig();
    await raw(rig, 'idle');
    const peeker = await raw(rig, 'peeker');
    await peeker.say(JSON.stringify({ type: 'peek' })); // answered, but a peek is not a hello
    const alice = await addPlayer(rig, 'alice');

    jest.advanceTimersByTime(HELLO_WAIT_MS - 1);
    await rig.settle();
    expect([rig.net.isConnected('idle'), rig.net.isConnected('peeker')]).toEqual([true, true]);

    jest.advanceTimersByTime(1);
    await rig.settle();
    expect([rig.net.isConnected('idle'), rig.net.isConnected('peeker')]).toEqual([false, false]);
    expect(alice.peer.status).toBe('connected');
  });

  it('a connection that never sends its first frame is closed by the sealed server too (the room never sees it)', async () => {
    const net = new InMemoryNetwork();
    const seen: Connection[] = [];
    const server = new SealedServerTransport(net.server(), {
      roomSeed: new Uint8Array(32).fill(7),
      randomBytes: n => new Uint8Array(n).fill(9),
    });
    await server.listen(c => seen.push(c));
    await net.client('silent').connect();

    jest.advanceTimersByTime(FIRST_FRAME_WAIT_MS - 1);
    await net.settle();
    expect(net.isConnected('silent')).toBe(true);
    jest.advanceTimersByTime(1);
    await net.settle();
    expect(net.isConnected('silent')).toBe(false);
    expect(seen).toHaveLength(0);
  });
});

describe('what a player can make the room keep', () => {
  it('an action over the size limit is refused in its turn, nothing of it is kept, and the next action works', async () => {
    const rig = await newRig();
    const eve = await raw(rig, 'eve');
    await eve.say(hello('eve'));
    const summary = { name: 'Eve', hp: 5, maxHp: 9, ac: 12 };
    await eve.say(
      op('eve', 1, { kind: 'player.report_character', characterId: 'c1', revision: 1, summary, junk: 'x'.repeat(MAX_GUEST_FRAME_CHARS) }),
    );
    expect(eve.last()).toMatchObject({ type: 'result', result: { opId: 'eve:1', status: 'rejected', reason: 'too-large' } });
    expect(rig.host.debugState().characters.eve).toBeUndefined();

    await eve.say(op('eve', 2, { kind: 'player.report_character', characterId: 'c1', revision: 1, summary }));
    expect(eve.last()).toMatchObject({ type: 'result', result: { opId: 'eve:2', status: 'applied' } });
    expect(rig.host.debugState().characters.eve.summary.name).toBe('Eve');
  });

  it("a DM's large action is not held to the guests' limit (a session prep is far larger)", async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const alice = await raw(rig, 'alice');
    await alice.say(hello('alice', { packets: { prep: 1 } }));
    const sealed = 'p'.repeat(MAX_GUEST_FRAME_CHARS * 2);
    const sent = dm.peer.sendRaw({ kind: 'dm.send_prep', to: 'alice', sealed });
    await rig.settle();
    expect(dm.peer.resultOf(sent)).toMatchObject({ status: 'applied' });
    expect(alice.got().some(m => m.type === 'prep')).toBe(true);
  });

  it('a character report with more than 64 conditions or resources is refused', async () => {
    const rig = await newRig();
    const eve = await raw(rig, 'eve');
    await eve.say(hello('eve'));
    const vitals = {
      tempHp: 0,
      speed: 30,
      exhaustion: 0,
      conditions: [] as string[],
      concentration: null,
      deathSaves: { successes: 0, failures: 0, stable: false },
      resources: [] as unknown[],
      spellSlots: null,
    };
    const report = (seq: number, v: unknown) =>
      op('eve', seq, {
        kind: 'player.report_character',
        characterId: 'c1',
        revision: seq,
        summary: { name: 'Eve', hp: 5, maxHp: 9, ac: 12 },
        vitals: v,
      });
    await eve.say(report(1, { ...vitals, conditions: Array.from({ length: 65 }, (_, i) => `c${i}`) }));
    expect(eve.last().result).toMatchObject({ status: 'rejected', reason: 'malformed' });
    await eve.say(
      report(2, { ...vitals, resources: Array.from({ length: 65 }, (_, i) => ({ id: `r${i}`, name: 'R', current: 1, maximum: 1 })) }),
    );
    expect(eve.last().result).toMatchObject({ status: 'rejected', reason: 'malformed' });
    await eve.say(report(3, { ...vitals, conditions: ['x'.repeat(201)] }));
    expect(eve.last().result).toMatchObject({ status: 'rejected', reason: 'malformed' });
    await eve.say(report(4, { ...vitals, conditions: Array.from({ length: 64 }, (_, i) => `c${i}`) }));
    expect(eve.last().result).toMatchObject({ status: 'applied' });
  });

  it('a player has at most 20 rule suggestions waiting; one resolved makes room for another', async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const eve = await raw(rig, 'eve');
    await eve.say(hello('eve'));
    const suggest = (n: number) =>
      op('eve', n, { kind: 'player.suggest_rule', suggestionId: `s${n}`, rule: 'Flanking', proposedValue: 'on', note: '' });
    for (let n = 1; n <= 20; n++) await eve.say(suggest(n));
    expect(eve.last().result).toMatchObject({ opId: 'eve:20', status: 'applied' });
    await eve.say(suggest(21));
    expect(eve.last().result).toMatchObject({ opId: 'eve:21', status: 'rejected', reason: 'too-many-suggestions' });

    const resolved = dm.peer.sendRaw({ kind: 'dm.resolve_rule_suggestion', suggestionId: 's1', decision: 'reject' });
    await rig.settle();
    expect(dm.peer.resultOf(resolved)).toMatchObject({ status: 'applied' });
    await eve.say(suggest(22));
    expect(eve.last().result).toMatchObject({ opId: 'eve:22', status: 'applied' });
  });
});

describe('which device a full room may forget', () => {
  const gone = (id: string) => ({ id, nickname: id, capabilities: ['player' as const], connected: false, characterId: null });
  const state = { ...emptyLiveState('s'), participants: { a: gone('a'), b: gone('b') } };

  it('the earliest one that is gone and did nothing', () => {
    expect(idleParticipant(state, {}, null)).toBe('a');
    expect(idleParticipant(state, { a: [{ opId: 'a:1', status: 'applied', revision: 1 }] }, null)).toBe('b');
    expect(idleParticipant(state, {}, 'a')).toBe('b');
  });

  it('never one a private line of the log was written for: whoever took its id next would be shown that line', () => {
    const line = {
      revision: 1,
      at: 1,
      actorId: null,
      kind: 'request',
      text: 'for a only',
      scope: 'participants' as const,
      participantIds: ['a'],
    };
    expect(idleParticipant({ ...state, audit: [line] }, {}, null)).toBe('b');
  });
});

describe("the room's log", () => {
  it(`keeps the last ${MAX_AUDIT_LINES} lines`, () => {
    let state = emptyLiveState('s');
    for (let revision = 1; revision <= MAX_AUDIT_LINES + 100; revision++) {
      const ev: LiveEvent = {
        revision,
        at: revision,
        actorId: null,
        body: { t: 'participant_upsert', participant: { id: 'p', nickname: 'P', capabilities: [], connected: true, characterId: null } },
        audit: { revision, at: revision, actorId: null, kind: 'participant', text: `line ${revision}`, scope: 'all' },
      };
      state = applyEvent(state, ev);
    }
    expect(state.audit).toHaveLength(MAX_AUDIT_LINES);
    expect(state.audit[state.audit.length - 1].text).toBe(`line ${MAX_AUDIT_LINES + 100}`);
    expect(state.audit[0].text).toBe('line 101');
  });
});
