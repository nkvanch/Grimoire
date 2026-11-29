// ============================================================================
// FILE: src/engine/campaignLock.ts
// A campaign's rules version (contract LIFE-004 step 6; the desktop app's campaignAdmission in core/live/Campaign). It was a lock that
// refused a character of another ruleset; by the person's decision of 2026-11-25 such a character is allowed, shown as being on another
// version, and the DM is told (the live DM screen's "Needs attention", from the ruleset a player's report carries).
// ============================================================================
import { rulesetLabel } from '../content/rulesets';
import type { RulesetId } from './types';

const label = (id: string) => rulesetLabel(id as RulesetId) ?? id;

/** '' when the character is on the campaign's rules version, or either names none (nothing to compare); otherwise what to show. */
export function campaignRulesetNotice(campaign: { rulesetId?: string }, character: { rulesetId?: string }): string {
  const ours = campaign.rulesetId, theirs = character.rulesetId;
  if (!ours || !theirs || theirs === ours) return '';
  return `Another rules version: the campaign plays ${label(ours)}, this character ${label(theirs)}.`;
}
