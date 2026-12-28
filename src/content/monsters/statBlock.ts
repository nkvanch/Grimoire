// ============================================================================
// FILE: src/content/monsters/statBlock.ts
// Reads a printed 5e or 5.5e stat block (copied text, a PDF's text, Markdown) into a MonsterTemplate: its numbers, its traits and
// actions, and what the app can act on: attacks, saves, damage, conditions, speeds, defences, limited uses. The official monsters
// of both editions are made with it (scripts/gen-monsters-*.ts), so it is checked against 647 stat blocks.
//
// The desktop app runs this same file in Qt's JavaScript engine (scripts/build-stat-block-reader.mjs), which knows no lookbehind,
// no named groups and nothing newer than ES2016: keep to that here.
// ============================================================================
import { modifier, proficiencyBonus } from '../../engine/abilityMath';
import type { Ability, Effect, Feature, FeatureActivation, ResourceGrant } from '../../engine/types';
import { all, readAction, CONDITION, DAMAGE, SIZE } from './statBlockActions';
import type { MonsterTemplate } from './types';

export type StatBlock = { name: string; lines: string[] };
export type ReadMonster = {
  monster: MonsterTemplate;
  /** What was missing, or does not fit the rest of the block, a sentence each. */
  doubts: string[];
  edition: '5e' | '5.5e';
};

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const ACTION_OF: Record<string, FeatureActivation['actionType'] | null> = {
  Traits: null,
  Actions: 'action',
  'Bonus Actions': 'bonus_action',
  Reactions: 'reaction',
  'Legendary Actions': 'free',
  'Mythic Actions': 'free',
  'Lair Actions': null,
};
const SECTIONS = Object.keys(ACTION_OF);
// by its letters alone: a scan can print "LEG ENDARY ACT IONS"
export const sectionOf = (line: string) =>
  SECTIONS.find(s => s.toLowerCase().replace(' ', '') === line.replace(/[ :.]/g, '').toLowerCase());

export const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const words = (list: string, of: string) => all(new RegExp(`\\b${of}\\b`, 'gi'), list).map(m => m[0].toLowerCase());
/** Splits at the separators that stand outside parentheses. */
const outside = (list: string, separators: string) =>
  list
    .split(new RegExp(`[${separators}] (?![^(]*\\))`))
    .map(s => s.trim())
    .filter(Boolean);

// ── the text's lines ─────────────────────────────────────────────────────────

/** A line's Markdown taken off. The name of a trait stays marked: ***Pack Tactics.*** */
function plainLine(line: string): string {
  const bare = line
    .replace(/^[>\s]+/, '')
    .replace(/^#+\s*/, '')
    .replace(/^[-*•]\s+(?=\*\*)/, '')
    .replace(/\|/g, ' ');
  if (/^[\s:_-]*$/.test(bare)) return ''; // a rule, or the line under a table's head
  const name = /^(?:\*\*\*|\*\*_|_\*\*|\*\*|__)([^*_]+[.:])(?:\*\*\*|_\*\*|\*\*_|\*\*|__)(.*)$/.exec(bare.trim());
  const strip = (t: string) =>
    t
      .replace(/\*+/g, '')
      .replace(/(^|\W)_+(?=\S)/g, '$1')
      .replace(/(\S)_+(?=\W|$)/g, '$1');
  const text = name ? `***${strip(name[1]).replace(/:$/, '.')}*** ${strip(name[2])}` : strip(bare);
  return text.replace(/\s+/g, ' ').trim();
}

/** A heading that shares its line with the first entry under it: "ACTIONS Multiattack. The ...". */
const HEADING = new RegExp(
  `^(${['LEGENDARY ACTIONS', 'BONUS ACTIONS', 'REACTIONS', 'ACTIONS'].map(h => h.replace(/\B/g, ' ?')).join('|')}|(?:Legendary |Bonus )?Actions|Reactions) ([A-Z][^.]*[a-z)]\\. .*)$`,
);

/** The lines of a text, with one kind of dash, quote and space. */
export function printedLines(text: string): string[] {
  return text
    .replace(/\t\r(?!\n)/g, ' ') // how the SRD 5.1 copies out of its PDF
    .replace(/\r\n?/g, '\n')
    .replace(/[\f\u2028\u2029]/g, '\n')
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[\u2010-\u2013\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB00/g, 'ff')
    .replace(/([-—])(?=Challenge\b)/g, '$1 ')
    .split('\n')
    .map(l => plainLine(l).replace(HEADING, '$1\n$2'))
    .join('\n')
    .split('\n')
    .filter(l => l && !/^\d+$/.test(l));
}

/** Printed lines as one text: a word cut at the end of a line is put together again ("dam-", "age"; not "5-", "foot"). */
export const joinLines = (list: string[]): string =>
  list.reduce((t, l) => {
    const end = t.slice(-2); // the ending alone: a text of many pages is joined line by line
    if (/[a-z]-/.test(end) && /^[a-z]/.test(l) && !/^(?:foot|wide|long|high|radius|level|day)\b/.test(l)) return t.slice(0, -1) + l;
    return !t || /\w-/.test(end) ? t + l : `${t} ${l}`;
  }, '');

// ── finding the stat blocks ──────────────────────────────────────────────────

const HEAD = new RegExp(`^(${SIZE})( (?:or|/) ${SIZE})? ([a-zA-Z][^,(]*(?:\\([^)]*\\))?),? ?(.*)$`);
const isArmor = (line: string) => /^(?:Armor Class|AC)\b:? ?\d*/i.test(line);
const title = (line: string) => {
  const name = line.replace(/\*+/g, '').replace(/[.:]$/, '').trim();
  return name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, before: string, c: string) => before + c.toUpperCase())
    : name;
};

/** Every stat block of a text: a name, "Medium humanoid, neutral evil" under it, and an armor class under that. */
export function findStatBlocks(lines: string[]): StatBlock[] {
  const starts = lines.map((_, i) => i).filter(i => HEAD.test(lines[i]) && lines.slice(i + 1, i + 4).some(isArmor));
  return starts.map((start, k) => {
    const next = starts[k + 1],
      body = lines.slice(start, next ? next - 1 : lines.length);
    // The heading of the next monster or of its group ("Harpy", "Black Dragons") stands after the last sentence, or after a list of
    // spells, which has no full stop: there the next monster's name tells it from a spell.
    const before = body[body.length - 2],
      last = body[body.length - 1];
    if (next && /^[A-Z][A-Za-z' -]*$/.test(last) && (/[.)]$/.test(before) || lines[next - 1].includes(last.replace(/s$/, '')))) body.pop();
    return { name: start > 0 ? title(lines[start - 1]) : '', lines: body };
  });
}

// ── the numbers at the top ───────────────────────────────────────────────────

const LABELS: Record<string, string> = {
  'Armor Class': 'ac',
  AC: 'ac',
  'Hit Points': 'hp',
  HP: 'hp',
  Speed: 'speed',
  Initiative: 'initiative',
  'Saving Throws': 'saves',
  Skills: 'skills',
  'Damage Resistance': 'resistances',
  'Damage Vulnerabilities': 'vulnerabilities',
  Vulnerabilities: 'vulnerabilities',
  'Damage Resistances': 'resistances',
  Resistances: 'resistances',
  'Damage Immunities': 'immunities',
  'Condition Immunities': 'conditions',
  Immunities: 'immunities',
  Gear: 'gear',
  Senses: 'senses',
  Languages: 'languages',
  'Proficiency Bonus': 'pb',
  'Challenge Rating': 'cr',
  Challenge: 'cr',
  CR: 'cr',
};
const LABEL = new RegExp(
  `(?:^| )(${Object.keys(LABELS)
    .sort((a, b) => b.length - a.length)
    .join('|')}):?(?= )`,
  'g',
);
const CHALLENGE = /(?:^| )(?:Challenge(?: Rating)?|CR):? ?(?:\d|[½¼⅛]|-|—)/;

/** Where the traits begin: after the challenge rating, which can go on over the end of its line. */
function topEnd(lines: string[]): number {
  const heading = lines.findIndex(l => !!sectionOf(l)),
    cr = lines.findIndex(l => CHALLENGE.test(l));
  if (cr < 0 || (heading >= 0 && heading < cr)) return heading >= 0 ? heading : lines.length;
  let end = cr + 1;
  const open = () => {
    const t = lines.slice(cr, end).join(' ');
    return t.split('(').length > t.split(')').length;
  };
  while (
    end < lines.length &&
    (open() || /^(?:Proficiency Bonus|PB|\([\d,]+ XP)\b|^(?:STR|DEX|CON|INT|WIS|CHA)[ \d()+-]*$/.test(lines[end]))
  )
    end++;
  return end;
}

function topValues(text: string): Record<string, string> {
  const found = all(LABEL, text),
    top: Record<string, string> = {};
  found.forEach((m, i) => {
    const key = LABELS[m[1]];
    if (!(key in top)) top[key] = text.slice(m.index + m[0].length, found[i + 1]?.index ?? text.length).trim();
  });
  const table = /(?:^| )(?:MOD|STR)\b.*$/i.exec(top.speed ?? '');
  if (table) {
    top.abilities = table[0].trim();
    top.speed = top.speed.slice(0, table.index).trim();
  }
  return top;
}

/** "Str 21 +5 +5 Dex ..." or "STR DEX ... CHA 21 (+5) 9 (-1) ...": the score, and the save where it is printed. */
function abilityRow(text: string): { score: number; mod: number | null; save: number | null }[] {
  const number = (t: string | undefined) => (t === undefined ? null : Number(t));
  const row = text.replace(/\b(Str|Dex|Con|Int|Wis|Cha)(\d)/gi, '$1 $2').replace(/([+-]) (\d)/g, '$1$2');
  const each = all(/\b(?:Str|Dex|Con|Int|Wis|Cha)[a-z]* (\d+)(?: \(?([+-]?\d+)\)?)?(?: ([+-]?\d+)(?! ?\())?/gi, row);
  if (each.length === 6) return each.map(m => ({ score: Number(m[1]), mod: number(m[2]), save: number(m[3]) }));
  return all(/(\d+) ?(?:\(([+-]?\d+)\))?/g, row)
    .slice(0, 6)
    .map(m => ({ score: Number(m[1]), mod: number(m[2]), save: null }));
}

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '⅛': 0.125 };
function challenge(text: string): number | null {
  const m = /^(\d+)(?:\/(\d+))?/.exec(text);
  return m ? Number(m[1]) / Number(m[2] ?? 1) : (FRACTIONS[text[0]] ?? null);
}

// ── traits and actions ───────────────────────────────────────────────────────

// A name starts a line, in capitals, and is closed by a full stop: "Legendary Resistance (3/Day, or 4/Day in Lair). If the ...".
const CAPITAL = "(?:[A-Z][\\w'/-]*|\\d[\\w-]*)",
  SMALL = '(?:of|the|and|in|to|or|from|with|a|for|on|by|at|as)';
const NAME = new RegExp(`^((?:\\+\\d )?${CAPITAL}(?:,? (?:${CAPITAL}|${SMALL}))*(?: \\([^)]*\\))?)\\. (.+)$`);
// before an attack also one with small letters: "Short sword. Melee Weapon Attack: ..."
const ATTACK_NAME = /^([A-Z][\w' -]{2,40})\. ((?:Melee|Ranged) .+)$/;
const SENTENCE =
  /^(?:Success|Failure|Hit|Trigger|Response|First|Second|The|If|Each|While|DC|Until|Whenever|When|It|A|An|This|In|On|At)\b(?! \w+ing\.)|^(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?:$| \()/;
// Printed as an entry of its own, and part of the one before: a weakness, the third of three roars, a row of a roll.
const PART =
  /^(?:Running Water|Harmed by Running Water|Stake to the Heart|Sunlight|Sunlight Hypersensitivity|(?:First|Second|Third) Roar|\d-\d)$/;
// A new entry starts where the one before is complete: after its last sentence, or after a list of spells, which has no full stop.
const SPELLS =
  '(?:At [Ww]ill|\\d\\/[Dd]ay(?: [Ee]ach)?|Cantrips? \\([^)]*\\)|\\d(?:st|nd|rd|th)(?:-\\d(?:st|nd|rd|th))? level \\([^)]*\\)|1st-\\dth level \\([^)]*\\))';
const CLOSED = new RegExp(`(?:[.)!?]"?|(?:^| )${SPELLS}: [^.]*)$`);
// What follows such an ending belongs to it, whatever it looks like: "The vampire has the following flaws:", "one of the following breath weapons."
const LIST_FOLLOWS = /\b(?:following|these) (?:additional )?(?:breath weapons|flaws|weaknesses|traits|magical effects)(?: at random)?[.:]$/;
const OWN_LINE = new RegExp(
  ` (?=${SPELLS}: |(?:Forbiddance|Running Water|Harmed by Running Water|Stake to the Heart|Sunlight(?: Hypersensitivity)?|First Roar|Second Roar|Third Roar|[A-Z][a-z]+ Breath|\\d-\\d)\\. )`,
  'g',
);

/** How much of an entry's end is looked at: more than the longest list of spells. A whole book's text can stand after its last monster. */
const ENDING = 1000;

export function entries(section: string[]): { name: string; text: string }[] {
  const marked = section.some(l => l.startsWith('***'));
  const list: { name: string; text: string; open: boolean }[] = [];
  section.forEach((line, i) => {
    const before = list[list.length - 1];
    const mark = /^\*\*\*(.+?)\.?\*\*\*\.? ?(.*)$/.exec(
      line.includes('***', 3) || !line.startsWith('***') ? line : `${line} ${section[i + 1] ?? ''}`,
    );
    if (mark) {
      const own = line.includes('***', 3);
      list.push({ name: mark[1], text: own ? `${mark[1]}. ${mark[2]}` : line.slice(3), open: false });
      return;
    }
    const text = line.replace(/\*\*\*/g, '');
    const m = marked
      ? null
      : (NAME.exec(text) ?? ATTACK_NAME.exec(text) ?? (/\. /.test(text) ? null : NAME.exec(joinLines(section.slice(i, i + 2))))); // a long name goes on over the end of its line
    const end = before ? before.text.slice(-ENDING) : '';
    if (before && !before.open && LIST_FOLLOWS.test(end)) before.open = true;
    if (
      m &&
      !SENTENCE.test(m[1]) &&
      !PART.test(m[1]) &&
      (!before || ((!before.open || (/ breath weapons[.:]/.test(before.text) && !/ Breath$/.test(m[1]))) && CLOSED.test(end)))
    )
      list.push({ name: m[1], text, open: false });
    else if (before) before.text = joinLines([before.text, text]);
    else list.push({ name: '', text, open: false });
  });
  return list.map(({ name, text }) => ({
    name,
    text: text
      .slice(name ? name.length + 2 : 0)
      .replace(OWN_LINE, '\n')
      .replace('Harmed by\nRunning', 'Harmed by Running'),
  }));
}

// ── the monster ──────────────────────────────────────────────────────────────

const effect = (type: Effect['type'], target: string, operation: Effect['operation'], more: Partial<Effect> = {}): Effect => ({
  type,
  target,
  operation,
  value: null,
  condition: null,
  ...more,
});
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
/** The damage types of a line that always count: not "from nonmagical attacks", not "while in dim light". */
const always = (line: string) =>
  outside(line, ';')
    .filter(part => !/nonmagical|\bonly\b|\bwhile\b|\bform\b|damage from|\bor\b/i.test(part))
    .join('; ');

/** A 5e trait that is used like an action: "As a bonus action, ...", or a gaze that "can force the creature to make a DC 12 ... saving throw". */
const traitAction = (text: string): FeatureActivation['actionType'] | null =>
  /^As a bonus action|\bcan use a bonus action to\b/.test(text)
    ? 'bonus_action'
    : /^As an action\b/.test(text)
      ? 'action'
      : /\bcan force [^.]*\bDC \d+/.test(text)
        ? 'free'
        : null;

/** "Unarmed Strike. The vampire makes one unarmed strike.": a legendary action that is one of the monster's own actions does what that one does. */
function usesOther(features: Feature[]): void {
  const base = (f: Feature) => f.name.replace(/ \(.*/, '').replace(/ (?:Attack|Swipe)$/, '');
  for (const f of features) {
    if (
      f.activation?.resourceCost?.resourceId !== 'legendary_actions' ||
      f.abilityEffects?.length ||
      !/\b(?:makes one|makes a|uses)\b/.test(f.description)
    )
      continue;
    const own = features.find(o => o !== f && o.activation && !o.activation.resourceCost && base(o) === base(f));
    if (!own) continue;
    const { range, target, requiresSave } = own.activation!;
    f.activation = { ...f.activation, range, target, requiresSave };
    f.abilityEffects = own.abilityEffects;
  }
}

/** A stat block as a monster of the app. Nothing in a text makes it throw: what could not be read is left at a plain value and told. */
export function readStatBlock({ name, lines }: StatBlock, id: string): ReadMonster {
  const doubts: string[] = [];
  const armor = Math.max(1, lines.findIndex(isArmor)),
    first = topEnd(lines);
  const [, size = 'Medium', orSize, type = 'humanoid', alignment] = HEAD.exec(joinLines(lines.slice(0, armor))) ?? [];
  const printedTop = joinLines(lines.slice(armor, Math.max(first, armor))),
    top = topValues(printedTop);
  const missing = (what: string) => doubts.push(`${what} could not be read.`);

  const edition = top.initiative || /\bPB\b/.test(top.cr ?? '') ? '5.5e' : '5e';
  const cr = challenge(top.cr ?? ''),
    pb = proficiencyBonus(Math.max(1, cr ?? 1));
  if (cr === null) missing('The challenge rating');
  const printedPb = /\bPB \+(\d+)/.exec(top.cr ?? '')?.[1] ?? /^\+(\d+)/.exec(top.pb ?? '')?.[1];
  if (cr !== null && printedPb && Number(printedPb) !== pb)
    doubts.push(`Challenge rating ${cr} goes with a proficiency bonus of +${pb}, the block says +${printedPb}.`);

  const table = abilityRow(top.abilities ?? '');
  // columns read across can leave a score below the other lines
  const row = table.length === 6 ? table : abilityRow(all(/\d+ ?\([+-]?\d+\)/g, printedTop.slice(printedTop.search(/\bSTR\b/))).join(' '));
  if (row.length !== 6) missing('The ability scores');
  const stats = {} as MonsterTemplate['stats'],
    savingThrows: Ability[] = [];
  ABILITIES.forEach((a, i) => {
    const { score, mod, save } = row[i] ?? { score: 10, mod: null, save: null };
    stats[a] = score;
    if (mod !== null && Math.abs(mod) !== Math.abs(modifier(score)))
      doubts.push(`${a.toUpperCase()} ${score} does not go with a modifier of ${mod}.`);
    const printed = new RegExp(`\\b${a}[a-z]* \\+?(-?\\d+)`, 'i').exec(top.saves ?? '')?.[1];
    if (printed !== undefined || save === modifier(score) + pb) savingThrows.push(a);
    // without the signs, because the 5.5e Young White Dragon's Intelligence save is printed without its minus
    else if (save !== null && Math.abs(save) !== Math.abs(modifier(score)))
      doubts.push(`The ${a.toUpperCase()} save ${save} does not go with the rest.`);
    if (printed !== undefined && Number(printed) !== modifier(score) + pb)
      doubts.push(`The ${a.toUpperCase()} save +${printed} is not ${modifier(score)} and the proficiency bonus of ${pb}.`);
  });

  const hp = /^(\d+)(?: ?\((\d+d\d+(?: ?[+-] ?\d+)?)\))?/.exec(top.hp ?? '');
  if (!hp) missing('The hit points');
  const average = Number(hp?.[1] ?? 1),
    dice = (hp?.[2] ?? String(average)).replace(/ /g, ''),
    roll = /^(\d+)d(\d+)([+-]\d+)?$/.exec(dice);
  const expected = roll ? Math.max(1, Math.floor((Number(roll[1]) * (Number(roll[2]) + 1)) / 2) + Number(roll[3] ?? 0)) : average;
  if (average !== expected) doubts.push(`${dice} averages ${expected} hit points, the block says ${average}.`);
  const ac = /^(\d+)(.*)$/.exec(top.ac ?? '');
  if (!ac) missing('The armor class');
  const worn = (ac?.[2] ?? '').trim(),
    source = /^\(([^()]*)\)$/.exec(worn)?.[1] ?? worn.replace(/^, /, '');

  const skills: Record<string, number> = {};
  for (const s of outside(top.skills ?? '', ',')) {
    const m = /^([A-Za-z ]+?):? ([+-]) ?(\d+)/.exec(s);
    if (m) skills[slug(m[1])] = Number(m[2] + m[3]);
    else doubts.push(`The skill "${s}" could not be read.`);
  }

  const features: Feature[] = [],
    resources: ResourceGrant[] = [];
  const add = (label: string, description: string, effects: Effect[] = [], more: Partial<Feature> = {}) => {
    const own = `${id}_${slug(label.replace(/ \(.*/, ''))}`,
      same = features.filter(f => f.id === own || f.id.startsWith(`${own}__`)).length;
    features.push({
      id: same ? `${own}__${same + 1}` : own,
      name: label,
      description,
      source: { kind: 'race', refId: id },
      level: null,
      effects,
      actions: [],
      choices: [],
      passive: !more.activation,
      ...more,
    });
    return features[features.length - 1];
  };

  // a speed in parentheses is one form's only: "30 ft. (40 ft. in bear form, climb 30 ft. in bear form)"
  const moves = all(/(Burrow|Climb|Fly|Swim) (\d+) ?(?:ft|feet)/gi, (top.speed ?? '').replace(/\([^)]*\)/g, '')).map(m =>
    effect('grant_movement', 'movement', 'add', {
      movementType: m[1].toLowerCase() as Effect['movementType'],
      movementRange: Number(m[2]),
    }),
  );
  // one that only flies has no walking speed: "Speed fly 90 ft."
  const walk = /(\d+) ?(?:ft|feet)/.exec((top.speed ?? '').replace(/(?:Burrow|Climb|Fly|Swim) \d+ ?(?:ft|feet)/gi, ''));
  if (!walk && !moves.length) missing('The speed');
  if (orSize) add('Size', `${size}${orSize}.`);
  if (moves.length || /\(/.test(top.speed ?? '')) add('Movement', `Speed ${top.speed.replace(/\.$/, '')}.`, moves);

  const rolled = /^([+-]\d+)(?: \((\d+)\))?/.exec(top.initiative ?? '');
  if (rolled) {
    const bonus = Number(rolled[1]) - modifier(stats.dex),
      above = rolled[2] ? Number(rolled[2]) - 10 - Number(rolled[1]) : 0;
    if (above !== 0 && above !== 5) doubts.push(`Initiative ${rolled[0]} does not add up.`); // the 5.5e rule: Advantage adds 5 to the score
    if (bonus || above)
      add('Initiative', `Initiative ${rolled[0]}${above ? ', which counts Advantage on the roll' : ''}.`, [
        ...(bonus ? [effect('stat_modifier', 'initiative', 'add', { value: bonus })] : []),
        ...(above ? [effect('stat_modifier', 'initiative', 'advantage')] : []),
      ]);
  }

  const immune = [top.immunities, top.conditions].filter(Boolean).join('; ');
  const said = (
    [
      ['Vulnerabilities', top.vulnerabilities],
      ['Resistances', top.resistances],
      ['Immunities', immune],
    ] as const
  ).filter(([, line]) => line);
  if (said.length)
    add('Damage and conditions', said.map(([l, line]) => `${l}: ${line}.`).join(' '), [
      ...words(always(top.vulnerabilities ?? ''), DAMAGE).map(d => effect('grant_resistance', d, 'vulnerability')),
      ...words(always(top.resistances ?? ''), DAMAGE).map(d => effect('grant_resistance', d, 'resistance')),
      ...words(always(top.immunities ?? ''), DAMAGE).map(d => effect('grant_immunity', d, 'immunity')),
      ...words(always(immune), CONDITION)
        .filter(c => c !== 'exhaustion')
        .map(c => effect('condition_immunity', c, 'immunity')), // the app keeps exhaustion as a level, not as a condition
    ]);
  if (top.gear) add('Gear', `${top.gear}.`);

  let legendary = 0;
  for (let i = first, section = 'Traits'; i < lines.length;) {
    if (sectionOf(lines[i])) section = sectionOf(lines[i++])!;
    const end = lines.findIndex((l, k) => k >= i && !!sectionOf(l)),
      printed = entries(lines.slice(i, end < 0 ? lines.length : end));
    i = end < 0 ? lines.length : end;
    const taken = section === 'Legendary Actions';
    if (taken) legendary = legendary || 3;
    for (const { name: label, text } of printed) {
      const actionType = ACTION_OF[section];
      if (!label) {
        const number = /Uses: (\d+)|can take (\d+|\w+) legendary/.exec(text);
        if (taken && number) legendary = Number(number[1] ?? number[2]) || Math.max(1, NUMBER_WORDS.indexOf(number[2]));
        if (!taken && section !== 'Lair Actions') doubts.push(`"${text.slice(0, 60)}" stands under ${section} without a name.`);
        add(section, text);
        continue;
      }
      const type = actionType ?? (edition === '5e' ? traitAction(text) : null);
      const feature = add(label, text, [], type && label.split(' (')[0] !== 'Multiattack' ? readAction(type, text, edition) : {});
      const uses = /\((\d+)\/Day/i.exec(label)?.[1] ?? (/after a (?:Short|Long)/i.test(label) ? 1 : null);
      if (uses)
        resources.push({
          resourceId: feature.id,
          name: label.replace(/ \(.*/, ''),
          maximum: Number(uses),
          recharge: /Short/i.test(label) ? 'short_rest' : 'long_rest',
        });
      const pool = taken ? 'legendary_actions' : uses ? feature.id : null;
      if (feature.activation && pool)
        feature.activation.resourceCost = { resourceId: pool, quantity: taken ? Number(/Costs (\d+)/.exec(label)?.[1] ?? 1) : 1 };
    }
  }
  if (edition === '5e') usesOther(features);
  if (legendary) {
    const intro = features.findIndex(f => f.name === 'Legendary Actions');
    // the pool stands where the block prints it: after what the traits and actions before it use up
    const before = intro < 0 ? resources.length : resources.filter(r => features.findIndex(f => f.id === r.resourceId) < intro).length;
    resources.splice(before, 0, {
      resourceId: 'legendary_actions',
      name: 'Legendary Actions',
      maximum: legendary,
      recharge: 'start_of_turn',
    });
  }
  if (!features.some(f => f.activation)) doubts.push('No action was found.');
  // shortcut: where a chapter goes on after its last monster is only told, not cut; cut it if people keep meeting it
  if (features.length > 40)
    doubts.push(`It ends with text that is not its own: ${features.length} traits and actions were read. Paste this one by itself.`);

  const spoken = (top.languages ?? '').replace(/^(?:None|-+|—)$/, '');
  return {
    monster: {
      id,
      name,
      cr: cr ?? 0,
      size: size.toLowerCase() as MonsterTemplate['size'],
      type: type.trim().toLowerCase(),
      alignment: (alignment || 'unaligned').toLowerCase(),
      stats,
      hp: { dice, average },
      ac: { value: Number(ac?.[1] ?? 10), source },
      speed: Number(walk?.[1] ?? (moves.length ? 0 : 30)),
      savingThrows,
      skills: skills,
      senses: outside(top.senses ?? '', ',;').map(s => (s[0].toLowerCase() + s.slice(1)).replace(/ft\./g, 'ft')),
      languages: spoken
        ? spoken
            .split('; ')
            .reduce<string[]>((list, l) => list.concat(/understands|plus|only|knew|can't speak/i.test(l) ? [l] : l.split(', ')), [])
        : [],
      features,
      ...(legendary ? { legendaryActions: legendary } : {}),
      ...(resources.length ? { resources } : {}),
    },
    doubts,
    edition,
  };
}
