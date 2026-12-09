// Campaign ops: linking and unlinking the campaign, and players' rule suggestions the DM resolves.
import { OpResult, ParticipantId, RuleSuggestion, RuleSuggestionStatus } from '../types';
import { isObj, str } from '../hostValidation';
import { Done, nick, OpHost, OpOf } from './opHost';

export type CampaignHost = Pick<OpHost, 'state' | 'commit'>;

/** How many rule suggestions one player may have waiting for the DM: the room keeps every one of them. */
export const MAX_PENDING_SUGGESTIONS = 20;

export type CampaignOp = OpOf<'dm.select_campaign' | 'dm.unlink_campaign' | 'player.suggest_rule' | 'dm.resolve_rule_suggestion'>;

export function campaignOp(h: CampaignHost, pid: ParticipantId, body: CampaignOp, done: Done): OpResult {
  switch (body.kind) {
    case 'dm.select_campaign': {
      const p = body.policy;
      if (
        !isObj(p) ||
        !str(p.campaignId) ||
        !str(p.name) ||
        !Array.isArray(p.bannedPackIds) ||
        !Array.isArray(p.bannedSubclassIds) ||
        !Array.isArray(p.requiredPacks)
      )
        return done('rejected', 'malformed');
      h.commit({ t: 'campaign_linked', policy: p }, pid, { kind: 'campaign', text: `Campaign "${p.name}" linked`, scope: 'all' });
      return done('applied');
    }

    case 'dm.unlink_campaign': {
      const campaign = h.state().campaign;
      if (!campaign) return done('rejected', 'no-campaign-linked');
      const name = campaign.name;
      h.commit({ t: 'campaign_unlinked' }, pid, { kind: 'campaign', text: `Campaign "${name}" unlinked from this room`, scope: 'all' });
      return done('applied');
    }

    case 'player.suggest_rule': {
      // DM_SCREEN_SPEC.md item 11's "rule suggestions enabled" toggle — ENFORCED (default true:
      // a campaign linked before this field existed, or with no campaign at all, still allows it).
      if (h.state().campaign?.ruleSuggestionsEnabled === false) return done('rejected', 'rule-suggestions-disabled');
      if (!str(body.suggestionId) || !str(body.rule) || !str(body.proposedValue)) return done('rejected', 'malformed');
      if (typeof body.note !== 'string' || body.note.length > 2000) return done('rejected', 'malformed');
      if (h.state().ruleSuggestions[body.suggestionId]) return done('rejected', 'suggestion-exists');
      if (
        Object.values(h.state().ruleSuggestions).filter(s => s.playerId === pid && s.status === 'PENDING').length >= MAX_PENDING_SUGGESTIONS
      )
        return done('rejected', 'too-many-suggestions');
      const suggestion: RuleSuggestion = {
        id: body.suggestionId,
        playerId: pid,
        rule: body.rule,
        proposedValue: body.proposedValue,
        note: body.note,
        status: 'PENDING',
        dmResponse: null,
        createdAtRevision: h.state().revision + 1,
        resolvedAtRevision: null,
      };
      h.commit({ t: 'rule_suggestion_created', suggestion }, pid, {
        kind: 'rule_suggestion',
        text: `${nick(h.state(), pid)} suggested a rule change: "${suggestion.rule}"`,
        scope: 'participants',
        participantIds: [pid],
      });
      return done('applied');
    }

    case 'dm.resolve_rule_suggestion': {
      const sug = h.state().ruleSuggestions[body.suggestionId];
      if (!sug) return done('rejected', 'unknown-suggestion');
      if (sug.status !== 'PENDING') return done('rejected', 'already-resolved');
      if (body.decision !== 'accept' && body.decision !== 'modify' && body.decision !== 'reject') return done('rejected', 'malformed');
      if (body.decision === 'modify' && !str(body.dmResponse)) return done('rejected', 'malformed');
      const status: RuleSuggestionStatus = body.decision === 'accept' ? 'ACCEPTED' : body.decision === 'modify' ? 'MODIFIED' : 'REJECTED';
      const dmResponse = body.decision === 'modify' ? body.dmResponse! : null;
      h.commit({ t: 'rule_suggestion_resolved', suggestionId: sug.id, status, dmResponse }, pid, {
        kind: 'rule_suggestion',
        text: `DM ${body.decision === 'accept' ? 'accepted' : body.decision === 'modify' ? 'modified' : 'rejected'} "${sug.rule}"`,
        scope: 'participants',
        participantIds: [sug.playerId],
      });
      return done('applied');
    }
  }
}
