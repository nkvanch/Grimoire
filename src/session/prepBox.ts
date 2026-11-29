// src/session/prepBox.ts
// A session prep sealed from one device to another (decision 3 of 2026-11-25; the desktop's CONTRACTS.md, "Session prep and device
// identity", point 4, built to the same bytes): box = base64(senderPublic[32] || ephemeralPublic[32] || nonce[24] || ciphertext||tag);
// key = BLAKE2b-256(label || X25519(ephemeral, receiver) || X25519(sender, receiver) || senderPublic || ephemeralPublic || receiverPublic);
// XChaCha20-Poly1305 with the label as associated data. The room relays it and cannot read it; it opens only as sealed by the key it
// names, so the receiver knows which device sealed it. The same primitives as the sealed transport (sealed.ts). The label names what
// the box is for, so one sealed for one purpose never opens as another (the DM challenge, dmChallenge.ts, has its own).
import { x25519 } from '@noble/curves/ed25519';
import { blake2b } from '@noble/hashes/blake2b';
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { concat, fromBase64, toBase64, utf8 } from './sealed';

export const PREP_LABEL = 'grimoire-prep-v1';

function boxKey(
  label: string,
  ephemeralShared: Uint8Array,
  senderShared: Uint8Array,
  senderPublic: Uint8Array,
  ephemeralPublic: Uint8Array,
  receiverPublic: Uint8Array,
): Uint8Array {
  if (ephemeralShared.every(b => b === 0) || senderShared.every(b => b === 0)) throw new Error('refused: a shared secret is all zero');
  return blake2b(concat(utf8(label), ephemeralShared, senderShared, senderPublic, ephemeralPublic, receiverPublic), { dkLen: 32 });
}

/** Seals `plain` (the envelope's JSON) from the sending device's long-lived key to the receiver's public key. */
export function sealBox(
  plain: string,
  senderSecret: Uint8Array,
  receiverPublic: Uint8Array,
  randomBytes: (n: number) => Uint8Array,
  label: string = PREP_LABEL,
): string {
  const senderPublic = x25519.getPublicKey(senderSecret);
  const ephemeralSecret = randomBytes(32);
  const ephemeralPublic = x25519.getPublicKey(ephemeralSecret);
  const key = boxKey(
    label,
    x25519.getSharedSecret(ephemeralSecret, receiverPublic),
    x25519.getSharedSecret(senderSecret, receiverPublic),
    senderPublic,
    ephemeralPublic,
    receiverPublic,
  );
  const nonce = randomBytes(24);
  const sealed = xchacha20poly1305(key, nonce, utf8(label)).encrypt(utf8(plain));
  return toBase64(concat(senderPublic, ephemeralPublic, nonce, sealed));
}

/** Opens a box with this device's secret: the plain text and the key that sealed it, or null for anything that does not open. */
export function openBox(
  box: string,
  receiverSecret: Uint8Array,
  label: string = PREP_LABEL,
): { senderPublic: Uint8Array; plain: string } | null {
  try {
    const raw = fromBase64(box);
    if (raw.length < 32 + 32 + 24 + 16) return null;
    const senderPublic = raw.slice(0, 32);
    const ephemeralPublic = raw.slice(32, 64);
    const nonce = raw.slice(64, 88);
    const key = boxKey(
      label,
      x25519.getSharedSecret(receiverSecret, ephemeralPublic),
      x25519.getSharedSecret(receiverSecret, senderPublic),
      senderPublic,
      ephemeralPublic,
      x25519.getPublicKey(receiverSecret),
    );
    const plain = xchacha20poly1305(key, nonce, utf8(label)).decrypt(raw.slice(88));
    return { senderPublic, plain: new TextDecoder('utf-8', { fatal: true }).decode(plain) };
  } catch {
    return null;
  }
}
