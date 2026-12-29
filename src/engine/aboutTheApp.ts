// Words only a note about this program uses ("no engine hook", "not modeled", "this app has no..."). A rules text is for the player, so none
// may stand in one (packs/__tests__/textsAreRules.test.ts), and a copy an older character holds is replaced by today's (olderCharacter.ts).
const NOTE = new RegExp(
  [
    String.raw`\b(?:engine|codebase|this app|the app|spell library|content pack|resource pool|formula slot|schema|stat_modifier|grant_\w+|known_spells|cast_spell)\b`,
    String.raw`\b(?:modell?ed|disclosed|hard-?coded|placeholder|simplified (?:to|here)|(?:description|flavor|reference)[- ]only|for reference only)\b`,
    String.raw`\b(?:not|isn't|aren't|is|are) (?:wired|automated|enforced|auto-\w+|tracked by)\b`,
    String.raw`\bapplied mechanically\b|\btracked (?:here|as a)\b|\benforced by\b`,
    String.raw`\bno [\w/' -]{0,60}\b(?:hook|mechanism|mechanic|automation|automated effect)\b`,
    String.raw`\b(?:on this card|this card only)\b|\bgranted for real\b|\bas a reminder to\b|\bdie to attach\b|\bmanually\b`,
  ].join('|'),
  'i',
);

export const speaksOfTheApp = (text: string): boolean => NOTE.test(text) || /\bRAW\b/.test(text);
