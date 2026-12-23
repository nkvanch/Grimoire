import type { Campaign } from './types';

type PartyMember = NonNullable<Campaign['party']>[number];

/** What a guest's device reports is not trusted: it could go on reporting new characters, or one with a name of any length. */
const MAX_PARTY = 32;   // as many as a room remembers (session/hostLimits.ts)
const MAX_NAME = 80;

/**
 * The remembered party after a Live Session shows `seen`: each character seen replaces its earlier entry, and one that is away
 * stays while there is room. Returns null when nothing changed, so the caller saves only on a real change.
 */
export function rememberParty(party: PartyMember[] | undefined, seen: Omit<PartyMember, 'seenAt'>[], now: number): PartyMember[] | null {
  const next = [...(party ?? [])];
  const here = new Set<string>();
  let changed = false;
  for (const s of seen) {
    if (here.has(s.characterId)) continue;   // two devices report the same character: the first counts, or they would take turns forever
    here.add(s.characterId);
    const name = s.name.slice(0, MAX_NAME);
    const i = next.findIndex(m => m.characterId === s.characterId);
    const old = next[i];
    if (old && old.name === name && old.hp === s.hp && old.maxHp === s.maxHp && old.ac === s.ac) continue;
    const member = { characterId: s.characterId, name, hp: s.hp, maxHp: s.maxHp, ac: s.ac, seenAt: now };
    if (old) next[i] = member; else next.push(member);
    changed = true;
  }
  if (!changed) return null;
  const awayLongest = next.filter(m => !here.has(m.characterId)).sort((a, b) => a.seenAt - b.seenAt);
  const dropped = new Set(awayLongest.slice(0, Math.max(0, next.length - MAX_PARTY)));
  return next.filter(m => !dropped.has(m));
}
