// The campaign's DM device, joining side (the desktop's CONTRACTS.md, "The campaign's DM device"): the device opens a challenge sealed to its
// key and answers with the nonce, only over a sealed connection whose room key is the one the challenge names; anything else, nothing said.
import { x25519 } from '@noble/curves/ed25519';
import { SessionPeer } from '../peer';
import { InMemoryKv } from '../kv';
import { sealBox, PREP_LABEL } from '../prepBox';
import { DM_CHALLENGE_LABEL, readDmChallenge } from '../dmChallenge';
import { toBase64 } from '../sealed';
import type { Connection } from '../transport';

const deviceSecret = new Uint8Array(32).fill(9);
const devicePublic = x25519.getPublicKey(deviceSecret);
let n = 0;
const random = (len: number) => new Uint8Array(len).map(() => (n = (n * 37 + 11) % 253));
const ROOM = toBase64(new Uint8Array(32).fill(3));
const NONCE = toBase64(new Uint8Array(32).fill(4));
// from a key pair made for this challenge alone, to the campaign's stored device key
const challenge = (text: unknown, label = DM_CHALLENGE_LABEL, to = devicePublic) =>
  sealBox(typeof text === 'string' ? text : JSON.stringify(text), random(32), to, random, label);

it('opens a challenge sealed to this device with its own label; nothing else opens as one', () => {
  expect(readDmChallenge(challenge({ nonce: NONCE, room: ROOM }), deviceSecret)).toEqual({ nonce: NONCE, room: ROOM });
  expect(readDmChallenge(challenge({ nonce: NONCE, room: ROOM }, PREP_LABEL), deviceSecret)).toBeNull(); // a box for another purpose
  expect(
    readDmChallenge(challenge({ nonce: NONCE, room: ROOM }, DM_CHALLENGE_LABEL, x25519.getPublicKey(random(32))), deviceSecret),
  ).toBeNull();
  expect(readDmChallenge(challenge('not json'), deviceSecret)).toBeNull();
  expect(readDmChallenge(challenge({ nonce: NONCE }), deviceSecret)).toBeNull();
  expect(readDmChallenge('AAAA', deviceSecret)).toBeNull();
});

/** A peer on one fake connection: what it sends, and a way to hand it a frame from the room. */
async function joined(conn: { sealed?: boolean; roomKey?: string }, opener = true) {
  const sent: Record<string, unknown>[] = [];
  let deliver!: (frame: string) => void;
  const connection: Connection = {
    id: 'c1',
    ...conn,
    send: f => sent.push(JSON.parse(f) as Record<string, unknown>),
    onFrame: cb => (deliver = cb),
    onClose: () => undefined,
    close: () => undefined,
  };
  const peer = await SessionPeer.create({
    participantId: 'dm-phone',
    nickname: 'Dee',
    requestedCapabilities: ['dm'],
    transport: { connect: async () => connection },
    kv: new InMemoryKv(),
    device: { deviceId: 'dev-dee', publicKey: toBase64(devicePublic) },
    ...(opener ? { openDmChallenge: async (box: string) => readDmChallenge(box, deviceSecret) } : {}),
  });
  await peer.connect();
  const room = async (msg: unknown) => {
    deliver(JSON.stringify(msg));
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { sent, room };
}
const answers = (sent: Record<string, unknown>[]) => sent.filter(m => m.type === 'dm_answer');

it('says in hello that it reads dm_challenge, and answers one for the room this sealed connection proved', async () => {
  const { sent, room } = await joined({ sealed: true, roomKey: ROOM });
  expect(sent[0]).toMatchObject({ type: 'hello', deviceId: 'dev-dee', packets: expect.objectContaining({ dm_challenge: 1 }) });
  await room({ type: 'dm_challenge', format: 1, box: challenge({ nonce: NONCE, room: ROOM }) });
  expect(answers(sent)).toEqual([{ type: 'dm_answer', format: 1, nonce: NONCE }]);
});

it("says nothing to another room's challenge, on a plain connection, or to anything that is not a challenge it can open", async () => {
  const sealed = await joined({ sealed: true, roomKey: ROOM });
  await sealed.room({ type: 'dm_challenge', format: 1, box: challenge({ nonce: NONCE, room: toBase64(new Uint8Array(32).fill(8)) }) });
  await sealed.room({ type: 'dm_challenge', format: 2, box: challenge({ nonce: NONCE, room: ROOM }) });
  await sealed.room({ type: 'dm_challenge', format: 1, box: challenge({ nonce: NONCE, room: ROOM }, PREP_LABEL) });
  expect(answers(sealed.sent)).toEqual([]);

  const plain = await joined({});
  await plain.room({ type: 'dm_challenge', format: 1, box: challenge({ nonce: NONCE, room: ROOM }) });
  expect(answers(plain.sent)).toEqual([]);

  const noOpener = await joined({ sealed: true, roomKey: ROOM }, false);
  expect((noOpener.sent[0].packets as Record<string, number>).dm_challenge).toBeUndefined();
  await noOpener.room({ type: 'dm_challenge', format: 1, box: challenge({ nonce: NONCE, room: ROOM }) });
  expect(answers(noOpener.sent)).toEqual([]);
});

it("matches the desktop's test vector byte for byte (tests/test_session_sealed.cpp, the DM challenge box for fixed keys and nonces)", () => {
  const bytes = (from: number, to: number) => Uint8Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const device = bytes(1, 32);
  expect(toBase64(x25519.getPublicKey(device))).toBe('B6N8vBQgk8i3VdwbEOhstCY3StFqqFPtC9/AsrhtHHw=');
  const nonce = 'gYKDhIWGh4iJiouMjY6PkJGSk5SVlpeYmZqbnJ2en6A=';
  const room = 'oaKjpKWmp6ipqqusra6vsLGys7S1tre4ubq7vL2+v8A=';
  expect([toBase64(bytes(129, 160)), toBase64(bytes(161, 192))]).toEqual([nonce, room]);
  const box =
    'WGmv9FBUlzLLqu1eXfmzCm2jHLDldCutWtShp2jxpntksQGx0L5ahwS9B4+YlQAfwD6On5Ui8YjdEo2YRtSEZmFiY2RlZmdoaWprbG1ub3BxcnN0dXZ3eEN/P737oj7ptNVOhl5G5zXGmSG6e9GZ322PyUBHZCFXchVMv1M1czKHauXUBrkmgL1YDymRp0yNb9wsFgwCwM5ssesKCL2Bfu7wQzPZN/+eXEe5p6ZSEy4HcjhcrW4y8mmc4vRn59pKxfpdnCFpYKDVKoo1f8ZWwEtLIgmvOg==';
  expect(readDmChallenge(box, device)).toEqual({ nonce, room });
  // sealed here from the same throwaway key, ephemeral key and box nonce, the very same box
  const draws = [bytes(65, 96), bytes(97, 120)];
  const sealed = sealBox(
    `{"nonce":"${nonce}","room":"${room}"}`,
    bytes(33, 64),
    x25519.getPublicKey(device),
    () => draws.shift()!,
    DM_CHALLENGE_LABEL,
  );
  expect(sealed).toBe(box);
});
