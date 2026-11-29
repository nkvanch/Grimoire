// dm.send_prep (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device identity", point 5): the room relays a
// sealed prep to its target as a "prep" packet and keeps nothing of it.
import { newRig, addDm, addPlayer, Rig } from '../testing/harness';
import { decodeFrame, encodeFrame } from '../transport';
import { MAX_PREP_BOX_CHARS } from '../host';

const BOX = 'U0VBTEVEUFJFUEJPWA==';

async function reader(rig: Rig, pid: string, packets: Record<string, number>) {
  const conn = await rig.net.client(pid).connect();
  const frames: { type: string; format?: number; from?: string; sealed?: string }[] = [];
  conn.onFrame(f => {
    const m = decodeFrame<{ type: string }>(f);
    if (m) frames.push(m);
  });
  conn.send(
    encodeFrame({
      type: 'hello',
      participantId: pid,
      token: null,
      nickname: pid,
      requestedCapabilities: ['player'],
      characterId: null,
      lastRevision: 0,
      packets,
    }),
  );
  await rig.settle();
  return { conn, frames };
}

it('reaches only its target, as a prep packet from the DM, and the room keeps nothing of it', async () => {
  const rig = await newRig();
  const dm = await addDm(rig);
  const bob = await addPlayer(rig, 'bob');
  const carol = await reader(rig, 'carol', { prep: 1 });
  const revision = rig.host.debugState().revision;
  const opId = dm.peer.sendRaw({ kind: 'dm.send_prep', to: 'carol', sealed: BOX });
  await rig.settle();
  expect(dm.peer.resultOf(opId)).toMatchObject({ status: 'applied' });
  expect(carol.frames).toContainEqual({ type: 'prep', format: 1, from: dm.peer.participantId, sealed: BOX });
  expect(rig.host.debugState().revision).toBe(revision);
  expect(JSON.stringify(rig.host.debugState())).not.toContain(BOX);
  expect(rig.net.receivedBy('bob').join('\n')).not.toContain(BOX);
  expect(bob.peer.view).toBeTruthy();
});

it('refuses a player, an unknown target, one not connected, one that does not read preps, and a box past the limit', async () => {
  const rig = await newRig();
  const dm = await addDm(rig);
  const bob = await addPlayer(rig, 'bob');
  const old = await reader(rig, 'old', {});
  const gone = await reader(rig, 'gone', { prep: 1 });
  gone.conn.close();
  await rig.settle();
  const send = async (from: typeof dm, to: string, sealed = BOX) => {
    const id = from.peer.sendRaw({ kind: 'dm.send_prep', to, sealed });
    await rig.settle();
    return from.peer.resultOf(id);
  };
  expect(await send(bob, 'old')).toMatchObject({ status: 'forbidden' });
  expect(await send(dm, 'nobody')).toMatchObject({ status: 'rejected', reason: 'unknown-participant' });
  expect(await send(dm, 'gone')).toMatchObject({ status: 'rejected', reason: 'not-connected' });
  expect(await send(dm, 'old')).toMatchObject({ status: 'rejected', reason: 'prep-not-read' });
  expect(old.frames.some(f => f.type === 'prep')).toBe(false);
  expect(await send(dm, 'bob', 'x'.repeat(MAX_PREP_BOX_CHARS + 1))).toMatchObject({ status: 'rejected', reason: 'malformed' });
});
