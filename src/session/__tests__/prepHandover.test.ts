// The DM's handover through a room (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, points 2, 4 and 5): a device that gives its
// key in hello is listed in the DM's view (`devices`), the DM seals a prep to that key, the room relays it, and only that device opens it.
import { x25519 } from '@noble/curves/ed25519';
import { newRig, addDm, addPlayer } from '../testing/harness';
import { SessionPeer } from '../peer';
import { InMemoryKv } from '../kv';
import { sealBox, openBox } from '../prepBox';
import { fromBase64, toBase64 } from '../sealed';

const bobSecret = new Uint8Array(32).fill(7);
const BOB_KEY = toBase64(x25519.getPublicKey(bobSecret));
const dmSecret = new Uint8Array(32).fill(5);
let n = 0;
const random = (len: number) => new Uint8Array(len).map(() => (n = (n * 37 + 11) % 253));

it('lists the key for the DM only, and a prep sealed to it reaches that device, which alone opens it', async () => {
  const rig = await newRig();
  const dm = await addDm(rig);
  const alice = await addPlayer(rig, 'alice');
  const got: [string, string][] = [];
  const bob = await SessionPeer.create({
    participantId: 'bob',
    nickname: 'Bob',
    requestedCapabilities: ['player'],
    transport: rig.net.client('bob'),
    kv: new InMemoryKv(),
    device: { deviceId: 'dev-bob', publicKey: BOB_KEY },
    receivePrep: (from, sealed) => got.push([from, sealed]),
  });
  await bob.connect();
  await rig.settle();

  expect(dm.peer.view!.devices).toEqual({ bob: BOB_KEY }); // the DM was sent a fresh snapshot with it
  expect(alice.peer.view!.devices).toBeUndefined();
  expect(bob.view!.devices).toBeUndefined();

  const envelope = JSON.stringify({ format: 'grimoire-session-prep', version: 1, campaignId: 'c1' });
  const box = sealBox(envelope, dmSecret, fromBase64(dm.peer.view!.devices!.bob), random);
  const opId = dm.peer.sendPrep('bob', box);
  await rig.settle();
  expect(dm.peer.resultOf(opId)).toMatchObject({ status: 'applied' });
  expect(got).toEqual([['dm1', box]]);
  expect(openBox(got[0][1], bobSecret)).toEqual({ senderPublic: x25519.getPublicKey(dmSecret), plain: envelope });
  expect(rig.net.receivedBy('alice').join('\n')).not.toContain(box);
});

it('a room with no device keys shows no devices member, so older views are unchanged', async () => {
  const rig = await newRig();
  const dm = await addDm(rig);
  await addPlayer(rig, 'alice');
  expect(dm.peer.view).not.toHaveProperty('devices');
});
