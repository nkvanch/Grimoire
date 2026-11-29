// Device identity in hello (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device identity", point 2): optional
// deviceId (text, 1 to 200 characters) and devicePublicKey (base64 of a 32-byte X25519 key); either of another kind is a malformed hello.
import { newRig, Rig } from '../testing/harness';
import { decodeFrame, encodeFrame } from '../transport';
import { toBase64 } from '../sealed';

async function helloWith(rig: Rig, pid: string, extra: object): Promise<string[]> {
  const conn = await rig.net.client(pid).connect();
  const types: string[] = [];
  conn.onFrame(f => {
    const m = decodeFrame<{ type: string; message?: string }>(f);
    if (m) types.push(m.type === 'error' ? `error: ${m.message}` : m.type);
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
      ...extra,
    }),
  );
  await rig.settle();
  return types;
}

const KEY = toBase64(new Uint8Array(32).fill(9));

it('a hello with a device id and key, or with neither, is welcomed', async () => {
  const rig = await newRig();
  expect(await helloWith(rig, 'p1', { deviceId: 'device-1', devicePublicKey: KEY })).toContain('welcome');
  expect(await helloWith(rig, 'p2', {})).toContain('welcome');
});

it.each([
  ['a device id that is not text', { deviceId: 5 }],
  ['an empty device id', { deviceId: '' }],
  ['a device id over 200 characters', { deviceId: 'd'.repeat(201) }],
  ['a key that is not base64', { devicePublicKey: 'not base64!' }],
  ['a key of another length', { devicePublicKey: toBase64(new Uint8Array(31)) }],
])('a hello with %s is malformed', async (_what, extra) => {
  const rig = await newRig();
  expect(await helloWith(rig, 'p1', extra)).toContain('error: malformed hello');
});
