// src/engine/pinUpgrade.ts
// Moving a pinned character onto the installed versions, previewed first (MIG-018 step 5; the desktop sheet's "Review…"): the numbers
// on the sheet that change, from the character worked out with the versions it keeps (before) and with the installed ones (after), and
// whether the result is one the checks would refuse. The move itself is one step the person confirms, undone like any other.
import { DERIVED_NUMERIC_KEYS, type AttackBonus, type DerivedStats, type Entity, type Issue } from './types';
import { DERIVED_LABELS } from './derivedStatLabels';
import { effectiveAbilityScores } from './derivedStats';
import { fmtBonus, formatDamage } from './actionCardText';
import { withPinned } from '../content/pinnedOverlay';

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const attackText = (a: AttackBonus) => `${fmtBonus(a.bonus)} to hit, ${formatDamage(a.damageDice, a.damageBonus)} ${a.damageType}`;

/** Each number on the sheet that differs between the two, as "label: before → after", and the attacks that change, appear or go. */
export function upgradeChanges(before: Entity, after: Entity): string[] {
  const rows: string[] = [];
  const change = (label: string, b: unknown, a: unknown) => {
    if (b !== a) rows.push(`${label}: ${b ?? '—'} → ${a ?? '—'}`);
  };
  for (const key of DERIVED_NUMERIC_KEYS) {
    const label = DERIVED_LABELS[key as keyof DerivedStats];
    if (label) change(label, before.derived[key as keyof DerivedStats], after.derived[key as keyof DerivedStats]);
  }
  // each worked out with its own versions: the scores read the items' effects
  const [sb, sa] = [before, after].map(e => withPinned(e, () => effectiveAbilityScores(e)));
  for (const ab of ABILITIES) change(ab.toUpperCase(), sb[ab], sa[ab]);
  for (const ab of ABILITIES)
    change(`${ab.toUpperCase()} save`, fmtBonus(before.derived.savingThrows[ab]), fmtBonus(after.derived.savingThrows[ab]));
  change('Maximum hit points', before.resources.hp.maximum, after.resources.hp.maximum);

  const keyOf = (a: AttackBonus) => a.instanceId ?? a.id;
  const was = new Map(before.derived.attackBonuses.map(a => [keyOf(a), a]));
  for (const a of after.derived.attackBonuses) {
    const b = was.get(keyOf(a));
    was.delete(keyOf(a));
    if (!b) rows.push(`New attack: ${a.name} (${attackText(a)})`);
    else if (attackText(b) !== attackText(a)) rows.push(`${a.name}: ${attackText(b)} → ${attackText(a)}`);
  }
  for (const b of was.values()) rows.push(`Attack removed: ${b.name}`);
  return rows;
}

/** Why the move cannot be confirmed: a check that refuses the result and did not refuse the character before (the desktop's dry run on a
 *  copy). Null when nothing new is refused. */
export function upgradeRefusal(before: readonly Issue[], after: readonly Issue[]): string | null {
  const was = new Set(before.filter(i => i.severity === 'error').map(i => `${i.code}:${i.affectedId ?? ''}`));
  const fresh = after.filter(i => i.severity === 'error' && !was.has(`${i.code}:${i.affectedId ?? ''}`));
  return fresh.length > 0 ? fresh.map(i => i.message).join(' ') : null;
}
