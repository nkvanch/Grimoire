// A campaign's rules version (LIFE-004 step 6): by the person's decision of 2026-11-25 a character of another ruleset is allowed and shown,
// never refused.
import { campaignRulesetNotice } from '../campaignLock';

it('says nothing for a character of the campaign ruleset, and names both versions for another', () => {
  expect(campaignRulesetNotice({ rulesetId: 'dnd5e-2014' }, { rulesetId: 'dnd5e-2014' })).toBe('');
  expect(campaignRulesetNotice({ rulesetId: 'dnd5e-2014' }, { rulesetId: 'dnd5e-2024' })).toBe(
    'Another rules version: the campaign plays D&D 5e (2014), this character D&D 5e (2024).',
  );
});

it('a campaign or a character that names no ruleset has nothing to compare; an unknown id is shown as it is', () => {
  expect(campaignRulesetNotice({}, { rulesetId: 'dnd5e-2024' })).toBe('');
  expect(campaignRulesetNotice({ rulesetId: 'dnd5e-2014' }, {})).toBe('');
  expect(campaignRulesetNotice({ rulesetId: 'dnd5e-2014' }, { rulesetId: 'homebrew-x' })).toBe(
    'Another rules version: the campaign plays D&D 5e (2014), this character homebrew-x.',
  );
});
