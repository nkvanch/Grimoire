// The unpacking of what a PDF holds packed (zlib, RFC 1950 and 1951). Neither app's engine brings one.

const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCES = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385,
  24577,
];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** The next `bits` bits of the stream, looked up at once: symbol * 16 + how many of the bits it used. */
type Codes = { table: Uint16Array; bits: number };

function codesOf(lengths: ArrayLike<number>): Codes {
  let bits = 1;
  for (let i = 0; i < lengths.length; i++) bits = Math.max(bits, lengths[i]);
  const table = new Uint16Array(1 << bits);
  for (let length = 1, code = 0; length <= bits; length++, code <<= 1) {
    for (let symbol = 0; symbol < lengths.length; symbol++) {
      if (lengths[symbol] !== length) continue;
      let turned = 0; // the stream holds a code from its last bit
      for (let i = 0; i < length; i++) turned |= ((code >> i) & 1) << (length - 1 - i);
      for (let at = turned; at < table.length; at += 1 << length) table[at] = symbol * 16 + length;
      code++;
    }
  }
  return { table, bits };
}

const fixedLengths = Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8));
let fixed: [Codes, Codes] | null = null;

/** What the packed bytes hold, up to `most` bytes of it; `spend` hears of the work that gives no bytes. A damaged or cut stream gives what comes before the damage. */
export function inflate(packed: Uint8Array, most: number, spend: (work: number) => void): Uint8Array {
  let out = new Uint8Array(Math.min(most, Math.max(1024, packed.length * 4)));
  let size = 0;
  let at = 2; // after the two bytes that say "zlib"
  let held = 0;
  let count = 0;

  const room = (more: number) => {
    if (size + more <= out.length) return;
    const larger = new Uint8Array(Math.min(most, Math.max(out.length * 2, size + more)));
    larger.set(out);
    out = larger;
  };
  const take = (n: number): number => {
    while (count < n) {
      held |= packed[at++] << count;
      count += 8;
    }
    const value = held & ((1 << n) - 1);
    held >>>= n;
    count -= n;
    return value;
  };
  const symbol = ({ table, bits }: Codes): number => {
    while (count < bits) {
      held |= packed[at++] << count; // past the end: zeros
      count += 8;
    }
    const entry = table[held & ((1 << bits) - 1)];
    held >>>= entry & 15;
    count -= entry & 15;
    return entry ? entry >> 4 : -1;
  };

  for (let last = 0; !last && at <= packed.length && size < most;) {
    last = take(1);
    const kind = take(2);
    if (kind === 0) {
      at -= count >> 3; // whole bytes that were taken ahead
      held = count = 0;
      const length = packed[at] | (packed[at + 1] << 8);
      const part = packed.subarray(at + 4, at + 4 + Math.min(length, most - size));
      room(part.length);
      out.set(part, size);
      size += part.length;
      at += 4 + length;
      continue;
    }
    if (kind === 3) break;
    let codes: [Codes, Codes];
    if (kind === 1) codes = fixed ??= [codesOf(fixedLengths), codesOf(new Array(30).fill(5))];
    else {
      const literals = take(5) + 257;
      const distances = take(5) + 1;
      const small = new Array(19).fill(0);
      for (let i = 0, n = take(4) + 4; i < n; i++) small[ORDER[i]] = take(3);
      const smallCodes = codesOf(small);
      const lengths: number[] = [];
      while (lengths.length < literals + distances) {
        const s = symbol(smallCodes);
        if (s < 0) return out.subarray(0, size);
        if (s < 16) lengths.push(s);
        else {
          const value = s === 16 ? lengths[lengths.length - 1] : 0;
          for (let n = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7); n > 0; n--) lengths.push(value);
        }
      }
      codes = [codesOf(lengths.slice(0, literals)), codesOf(lengths.slice(literals))];
      spend((codes[0].table.length + codes[1].table.length) / 8); // a few bytes can ask for two tables of 32768
    }
    for (;;) {
      const s = symbol(codes[0]);
      if (s === 256 || size === most) break;
      if (s < 0 || at > packed.length + 4) return out.subarray(0, size);
      if (s < 256) {
        if (size === out.length) room(1);
        out[size++] = s;
        continue;
      }
      const length = Math.min(LENGTHS[s - 257] + take(LENGTH_BITS[s - 257]), most - size);
      const d = symbol(codes[1]);
      const back = d < 0 ? 0 : DISTANCES[d] + take(d < 4 ? 0 : (d >> 1) - 1);
      if (!back || back > size) return out.subarray(0, size);
      room(length);
      for (let i = 0; i < length; i++, size++) out[size] = out[size - back];
    }
  }
  return out.subarray(0, size);
}
