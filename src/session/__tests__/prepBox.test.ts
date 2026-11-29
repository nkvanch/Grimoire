// Decision 3 of 2026-11-25 (the desktop's CONTRACTS.md, "Session prep and device identity", point 4): a session prep sealed from one
// device to another. Only the receiver opens it, and it opens only as sealed by the key it names, so the sender is proven.
import { x25519 } from '@noble/curves/ed25519';
import { openBox, sealBox } from '../prepBox';
import { fromBase64, toBase64 } from '../sealed';

const bytes = (fill: number, n = 32) => new Uint8Array(n).fill(fill);
let counter = 0;
const random = (n: number) => new Uint8Array(n).map(() => (counter = (counter * 31 + 7) % 251));
const sender = bytes(1);
const receiver = bytes(2);
const stranger = bytes(3);
const receiverPublic = x25519.getPublicKey(receiver);
const ENVELOPE = JSON.stringify({ format: 'grimoire-session-prep', version: 1, campaignId: 'c1' });

it('opens for its receiver, naming the sending key, and its layout is sender || ephemeral || nonce || ciphertext', () => {
  const box = sealBox(ENVELOPE, sender, receiverPublic, random);
  const raw = fromBase64(box);
  expect(raw.length).toBe(32 + 32 + 24 + new TextEncoder().encode(ENVELOPE).length + 16);
  expect(raw.slice(0, 32)).toEqual(x25519.getPublicKey(sender));
  const opened = openBox(box, receiver);
  expect(opened?.plain).toBe(ENVELOPE);
  expect(opened?.senderPublic).toEqual(x25519.getPublicKey(sender));
});

it('another key, a changed byte, a swapped sender key or text that is not base64 does not open', () => {
  const box = sealBox(ENVELOPE, sender, receiverPublic, random);
  expect(openBox(box, stranger)).toBeNull();
  const changed = fromBase64(box);
  changed[changed.length - 1] ^= 1;
  expect(openBox(toBase64(changed), receiver)).toBeNull();
  const swapped = fromBase64(box);
  swapped.set(x25519.getPublicKey(stranger), 0);
  expect(openBox(toBase64(swapped), receiver)).toBeNull();
  expect(openBox('not base64!', receiver)).toBeNull();
  expect(openBox(toBase64(bytes(0, 40)), receiver)).toBeNull();
});

it('a fresh ephemeral key and nonce each time', () => {
  expect(sealBox(ENVELOPE, sender, receiverPublic, random)).not.toBe(sealBox(ENVELOPE, sender, receiverPublic, random));
});

it("matches the desktop's test vector byte for byte (tests/test_session_prep.cpp)", () => {
  const fixed = (n: number) => (n === 32 ? bytes(3) : bytes(4, 24)); // ephemeral secret 32 x 0x03, then nonce 24 x 0x04
  const box = sealBox('{"format":"grimoire-session-prep"}', bytes(1), x25519.getPublicKey(bytes(2)), fixed);
  expect(box).toBe(
    'pOCSkrZRwni5dyxWn1+puxPZBrRqtoyd+dwrRAn4ogld/t07a9R/b6KO4V2WnVuw6lN3TUiL2vnfHG4BJLPvIgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAogcbGUB9gBZdCXzUwEAGdpb17EXEygspY+SD/v1QPgf/rGAoDq2QY36mx9k6dZyd6R',
  );
  expect(openBox(box, bytes(2))?.plain).toBe('{"format":"grimoire-session-prep"}');
});
