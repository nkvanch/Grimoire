// Packet tables, where the room's numbering stands, and the 32-action window (the desktop app's docs/CONTRACTS.md, "Packet formats" and
// "Operations and a connection that fails"; PHONE_APP_TODO 1). A peer that sends no table is answered exactly as before.
import { newRig, addPlayer, Rig } from '../testing/harness';
import { decodeFrame, encodeFrame, Connection } from '../transport';
import { readPacketTable, PACKETS_THIS_APP_READS } from '../packets';

type Frame = {
  type: string;
  message?: string;
  packets?: Record<string, number>;
  nextSeq?: number;
  result?: { opId: string; status: string; reason?: string };
};

async function rawClient(rig: Rig, label: string): Promise<{ conn: Connection; frames: Frame[]; send: (m: object) => Promise<void> }> {
  const conn = await rig.net.client(label).connect();
  const frames: Frame[] = [];
  conn.onFrame(f => {
    const m = decodeFrame<Frame>(f);
    if (m) frames.push(m);
  });
  return {
    conn,
    frames,
    send: async m => {
      conn.send(encodeFrame(m));
      await rig.settle();
    },
  };
}
const hello = (pid: string, extra: object = {}) => ({
  type: 'hello',
  participantId: pid,
  token: null,
  nickname: pid,
  requestedCapabilities: ['player'],
  characterId: null,
  lastRevision: 0,
  ...extra,
});
const op = (pid: string, seq: number) => ({
  type: 'op',
  op: { opId: `${pid}:${seq}`, seq, body: { kind: 'player.set_persona', persona: { name: `p${seq}` } } },
});

it('a packet table is packet types with whole-number formats from 1', () => {
  expect(readPacketTable(undefined)).toBeUndefined();
  expect(readPacketTable({})).toEqual({});
  expect(readPacketTable({ sealed: 1, peek_result: 2 })).toEqual({ sealed: 1, peek_result: 2 });
  for (const bad of [[], 'x', { sealed: 0 }, { sealed: 1.5 }, { sealed: '1' }, { ['x'.repeat(41)]: 1 }])
    expect(readPacketTable(bad)).toBeNull();
});

it("a hello without a table gets the welcome it always got; with one, the room's table and its next number", async () => {
  const rig = await newRig();
  const plain = await rawClient(rig, 'p1');
  await plain.send(hello('p1'));
  const w1 = plain.frames.find(f => f.type === 'welcome')!;
  expect(w1.packets).toBeUndefined();
  expect(w1.nextSeq).toBeUndefined();

  const modern = await rawClient(rig, 'p2');
  await modern.send(hello('p2', { packets: PACKETS_THIS_APP_READS }));
  expect(modern.frames.find(f => f.type === 'welcome')).toMatchObject({ packets: PACKETS_THIS_APP_READS, nextSeq: 1 });

  const bad = await rawClient(rig, 'p3');
  await bad.send(hello('p3', { packets: { sealed: 0 } }));
  expect(bad.frames).toContainEqual(expect.objectContaining({ type: 'error', message: 'malformed hello' }));
});

it('an action more than 32 ahead is refused (sequence-gap); what was held is dropped at the next hello', async () => {
  const rig = await newRig();
  const c = await rawClient(rig, 'p1');
  await c.send(hello('p1', { packets: {} }));
  await c.send(op('p1', 34)); // 33 ahead of the expected 1
  expect(c.frames.find(f => f.type === 'result')?.result).toMatchObject({ opId: 'p1:34', status: 'rejected', reason: 'sequence-gap' });
  await c.send(op('p1', 3)); // held, waiting for 1 and 2
  await c.send(hello('p1', { packets: {} })); // a new hello drops it
  await c.send(op('p1', 1));
  await c.send(op('p1', 2));
  const answered = c.frames.filter(f => f.type === 'result').map(f => f.result!.opId);
  expect(answered).not.toContain('p1:3'); // not applied from the hold: the app sends it again itself
  expect(c.frames.filter(f => f.type === 'welcome').pop()!.nextSeq).toBe(1);
});

it("the app goes on from the room's number when its own ran ahead: its pending actions are numbered again from there", async () => {
  const rig = await newRig();
  const alice = await addPlayer(rig, 'alice');
  alice.peer.disconnect();
  await rig.settle();
  const roomNext = rig.host.debugState().participants.alice
    ? (rig.host as unknown as { nextSeq: Record<string, number> }).nextSeq.alice
    : 1;
  // built while the connection was down
  const persona = (name: string) => ({ enabled: true, name, hp: 1, maxHp: 1, ac: 10 });
  alice.peer.setPersona(persona('One'));
  alice.peer.setPersona(persona('Two'));
  expect(alice.peer.pendingOps.map(o => o.seq)).toEqual([roomNext, roomNext + 1]);
  // an app whose kept number ran ahead of the room (an action built offline and lost with its last run): its pending ones are numbered 5 on
  const internals = alice.peer as unknown as { unacked: { seq: number; opId: string }[]; opCounter: number };
  internals.unacked = internals.unacked.map(o => ({ ...o, seq: o.seq + 5, opId: `alice:${o.seq + 5}` }));
  internals.opCounter = roomNext + 6;
  const sentAs = internals.unacked.map(o => o.opId);
  await alice.peer.connect();
  await rig.settle();
  expect(alice.peer.pendingOps).toEqual([]); // the room did not wait for the missing numbers
  for (const id of sentAs) expect(alice.peer.resultOf(id)?.status).toBe('applied'); // looked up by the id it was first given
  expect(rig.host.debugState().characters.alice?.persona?.name).toBe('Two'); // applied in order
});
