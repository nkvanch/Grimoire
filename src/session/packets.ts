// Packet formats (the desktop app's docs/CONTRACTS.md, "Packet formats"; core/ruleset/dnd5e/live/Packets.cpp). The packets both apps
// spoke before there were numbers are format 1, the baseline. A `hello` or `peek` may list what its sender reads above the baseline;
// a room answers such a peer with its own table, and in the welcome with the action number it takes next (`nextSeq`).
export type PacketTable = Record<string, number>;

/** What this app reads above the baseline: the sealed transport's packets. It reads `peek_result` format 1 only. */
export const PACKETS_THIS_APP_READS: PacketTable = { secure_hello: 1, secure_welcome: 1, sealed: 1 };

/** Actions a room keeps waiting for an earlier one; one numbered further ahead is refused (`sequence-gap`). */
export const MAX_OPS_HELD_AHEAD = 32;

/** The table a message carries: undefined when it sends none, null when it is not packet types with whole-number formats from 1. */
export function readPacketTable(value: unknown): PacketTable | null | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: PacketTable = {};
  for (const [type, format] of Object.entries(value)) {
    if (!type || type.length > 40) return null;
    if (typeof format !== 'number' || !Number.isInteger(format) || format < 1 || format > 1_000_000) return null;
    out[type] = format;
  }
  return out;
}
