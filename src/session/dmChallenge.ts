// src/session/dmChallenge.ts
// The campaign's DM device, joining side (the desktop's CONTRACTS.md, "The campaign's DM device"): a room linked to a campaign sends the
// device the campaign names a box only that device can open, `{"nonce":…,"room":…}` sealed with the label below. The device answers with
// the nonce, and only over a sealed connection whose room key is the "room" named (peer.ts), so a room cannot pass on another room's
// challenge. A phone room links a campaign only through a DM already seated, so it never sends one; this app answers them.
import { openBox } from './prepBox';

export const DM_CHALLENGE_LABEL = 'grimoire-dm-challenge';

/** The challenge in a box, opened with this device's secret, or null for one that does not open or is not a challenge. */
export function readDmChallenge(box: string, deviceSecret: Uint8Array): { nonce: string; room: string } | null {
  const opened = openBox(box, deviceSecret, DM_CHALLENGE_LABEL);
  if (!opened) return null;
  try {
    const text = JSON.parse(opened.plain) as { nonce?: unknown; room?: unknown };
    return typeof text.nonce === 'string' && text.nonce && typeof text.room === 'string' && text.room
      ? { nonce: text.nonce, room: text.room }
      : null;
  } catch {
    return null;
  }
}
