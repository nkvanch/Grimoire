// Monsters out of the files other tools save (JSON): Open5e, the 5e SRD API, 5etools, Improved Initiative and Foundry; and out of Grimoire's
// own packs. Those of other tools are written out as the stat block they stand for, and the reader of printed stat blocks does the rest: one set of rules, and the same checks.
// The desktop app runs this file too: nothing newer than ES2016, no lookbehind, no named groups.
import { modifier, proficiencyBonus } from '../../engine/abilityMath';
import { validateFeature, validateMonster } from '../../engine/homebrewValidator';
import { foundryBlock } from './foundryMonsters';
import { ABILITY_NAMES, at, isObject, listOf, rating, signed, speedOf, textOf, type Block, type Entry, type Json } from './toolBlock';
import type { MonsterTemplate } from './types';

const first = (o: Json, ...keys: string[]): unknown => keys.map(k => o[k]).find(v => v !== undefined && v !== null && v !== '');
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "sleight_of_hand" -> "Sleight of Hand". */
const label = (key: string): string =>
  key
    .replace(/[_-]/g, ' ')
    .split(' ')
    .map(w => (w === 'of' ? w : capital(w)))
    .join(' ');

const SIZES: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
const ALIGNMENTS: Record<string, string> = {
  L: 'lawful',
  N: 'neutral',
  C: 'chaotic',
  G: 'good',
  E: 'evil',
  U: 'unaligned',
  A: 'any alignment',
};

// ── the words of 5etools ─────────────────────────────────────────────────────

const ATTACKS: Record<string, string> = { m: 'Melee', r: 'Ranged' };
const TAGS: Record<string, (value: string) => string> = {
  // {@atk mw,rw}: a melee or ranged weapon attack; {@atkr m}: the same in the words of 2024
  atk: v => {
    const kinds = v.split(',').map(k => k.trim());
    return `${[...new Set(kinds.map(k => ATTACKS[k[0]] ?? 'Melee'))].join(' or ')} ${kinds[0][1] === 's' ? 'Spell' : 'Weapon'} Attack:`;
  },
  atkr: v =>
    `${v
      .split(',')
      .map(k => ATTACKS[k.trim()] ?? 'Melee')
      .join(' or ')} Attack Roll:`,
  hit: v => (/^[+-]/.test(v) ? v : `+${v}`),
  h: () => 'Hit: ',
  hom: () => 'Hit or Miss: ',
  dc: v => `DC ${v}`,
  recharge: v => (v && v !== '6' ? `(Recharge ${v}-6)` : '(Recharge 6)'),
  chance: v => `${v} percent`,
  actSave: v => `${ABILITY_NAMES.find(a => a.toLowerCase().startsWith(v)) ?? v} Saving Throw:`,
  actSaveFail: () => 'Failure:',
  actSaveSuccess: () => 'Success:',
  actSaveSuccessOrFail: () => 'Failure or Success:',
  actTrigger: () => 'Trigger:',
  actResponse: () => 'Response:',
};

function untagged(text: string): string {
  for (let before = ''; before !== text;) {
    before = text;
    text = text.replace(/\{@(\w+)(?: ([^{}]*))?\}/g, (_, tag: string, value = '') => {
      const [name, , shown] = (value as string).split('|');
      if (TAGS[tag]) return TAGS[tag](name);
      return shown || (/^(?:dice|damage|scaledice)$/.test(tag) && (value as string).split('|')[1]) || name;
    });
  }
  return text;
}

/** The text of an entry, which can hold lists, parts with names of their own, and tables. */
function words(v: unknown): string {
  if (typeof v === 'string') return untagged(v);
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(words).filter(Boolean).join(' ');
  if (!isObject(v)) return '';
  const name = textOf(v.name);
  const inside = words([v.entries, v.entry, v.items, v.rows].filter(part => part !== undefined));
  return name ? `${untagged(name).replace(/[.:]?$/, '.')} ${inside}` : inside;
}

const EVERY = [
  ['will', 'At will'],
  ['constant', 'Constant'],
  ['ritual', 'Rituals'],
] as const;
function spellcasting(v: unknown): Entry[] {
  return listOf(v)
    .filter(isObject)
    .map(s => {
      const lines = EVERY.filter(([key]) => s[key]).map(([key, said]) => `${said}: ${listOf(s[key]).map(words).join(', ')}`);
      const daily = isObject(s.daily) ? s.daily : {};
      for (const key of Object.keys(daily))
        lines.push(`${parseInt(key, 10)}/day${key.endsWith('e') ? ' each' : ''}: ${listOf(daily[key]).map(words).join(', ')}`);
      const levels = isObject(s.spells) ? s.spells : {};
      for (const key of Object.keys(levels)) {
        const n = Number(key);
        const slots = textOf(at(levels[key], 'slots'));
        const nth = ['Cantrips', '1st', '2nd', '3rd'][n] ?? `${n}th`;
        lines.push(
          `${n ? `${nth} level (${slots || 'no'} slots)` : 'Cantrips (at will)'}: ${listOf(at(levels[key], 'spells')).map(words).join(', ')}`,
        );
      }
      return {
        name: untagged(textOf(s.name) || 'Spellcasting'),
        text: [words(s.headerEntries), ...lines, words(s.footerEntries)].filter(Boolean).join(' '),
      };
    });
}

// ── the parts every tool writes in its own way ───────────────────────────────

/** "3/Day", "Recharge 5-6": how often, where a tool keeps it beside the name. */
function usage(o: Json): string {
  const said = textOf(o.Usage).replace(/^\(|\)$/g, '');
  if (said) return said;
  const limit = first(o, 'usage', 'usage_limits');
  const times = textOf(at(limit, 'times') ?? at(limit, 'param') ?? at(limit, 'min_value'));
  if (!times) return '';
  return /recharge/i.test(textOf(at(limit, 'type'))) ? (times === '6' ? 'Recharge 6' : `Recharge ${times}-6`) : `${times}/Day`;
}

const entriesOf = (v: unknown): Entry[] =>
  listOf(v)
    .filter(isObject)
    .map(o => {
      const name = untagged(textOf(first(o, 'name', 'Name'))).replace(/[.:]$/, '');
      const often = usage(o);
      return {
        name: often && !name.includes('(') ? `${name} (${often})` : name,
        text: words(first(o, 'desc', 'Content', 'entries') ?? ''),
      };
    });

/** A list of damage types or conditions, with groups that hold only against some attacks. */
function kinds(v: unknown): string {
  const plain: string[] = [];
  const groups: string[] = [];
  for (const part of listOf(v)) {
    if (!isObject(part)) plain.push(textOf(part).toLowerCase());
    else if (part.special) groups.push(words(part.special));
    else if (part.name) plain.push(textOf(part.name).toLowerCase());
    else {
      const inner = first(part, 'resist', 'immune', 'vulnerable', 'conditionImmune');
      groups.push([textOf(part.preNote), kinds(inner), textOf(part.note)].filter(Boolean).join(' '));
    }
  }
  return [plain.filter(Boolean).join(', '), ...groups].filter(Boolean).join('; ');
}

function armor(o: Json): string {
  const v = first(o, 'armor_class', 'ac', 'AC');
  const main = Array.isArray(v) ? v[0] : v;
  if (!isObject(main))
    return [textOf(main), first(o, 'armor_desc', 'armor_detail') ? `(${textOf(first(o, 'armor_desc', 'armor_detail'))})` : '']
      .join(' ')
      .trim();
  const value = textOf(first(main, 'value', 'ac', 'Value', 'special'));
  const from =
    listOf(main.from).map(words).join(', ') ||
    textOf(main.Notes).replace(/^\(|\)$/g, '') ||
    (main.type === 'natural' ? 'natural armor' : textOf(main.type));
  return from && from !== 'dex' ? `${value} (${from})` : value;
}

function hitPoints(o: Json): string {
  const v = first(o, 'hit_points', 'hp', 'HP');
  if (!isObject(v)) {
    const dice = textOf(first(o, 'hit_points_roll', 'hit_dice'));
    return dice ? `${textOf(v)} (${dice})` : textOf(v);
  }
  const dice = textOf(first(v, 'formula', 'Notes')).replace(/^\(|\)$/g, '');
  return `${textOf(first(v, 'average', 'Value', 'special'))}${dice ? ` (${dice})` : ''}`;
}

/** Bonuses kept as {con: "+4"}, as [{Name, Modifier}], or both kinds in the one list of the SRD API. */
function bonuses(v: unknown, own?: RegExp): string {
  const pairs = isObject(v)
    ? Object.keys(v).map((key): [string, unknown] => [key, v[key]])
    : listOf(v).map((p): [string, unknown] => [textOf(at(p, 'Name') ?? at(p, 'proficiency', 'name')), at(p, 'Modifier') ?? at(p, 'value')]);
  return pairs
    .filter(([name, value]) => name && textOf(value) && !isNaN(Number(value)) && (!own || own.test(name)))
    .map(([name, value]) => `${label(own ? name.replace(own, '').toLowerCase() : name)} ${signed(Number(value))}`)
    .join(', ');
}

function sensesOf(o: Json): string {
  const v = first(o, 'senses', 'Senses');
  const said = isObject(v)
    ? Object.keys(v)
        .filter(k => k !== 'passive_perception')
        .map(k => `${k} ${textOf(v[k])}`)
    : listOf(v).map(words);
  for (const sense of ['darkvision', 'blindsight', 'tremorsense', 'truesight'])
    if (o[`${sense}_range`]) said.push(`${sense} ${textOf(o[`${sense}_range`])} ft.`);
  const passive = textOf(at(v, 'passive_perception') ?? first(o, 'passive_perception', 'passive'));
  if (passive && !/passive/i.test(said.join())) said.push(`passive Perception ${passive}`);
  return said.join(', ');
}

function headOf(o: Json): string {
  const whole = textOf(o.Type); // Improved Initiative keeps the line as it is printed
  if (whole) return new RegExp(`^(?:${Object.values(SIZES).join('|')})\\b`).test(whole) ? whole : `Medium ${whole}`;
  const size = listOf(isObject(o.size) ? o.size.name : o.size).map(textOf).map(s => SIZES[s] ?? capital(s.toLowerCase())).join(' or ') || 'Medium'; // prettier-ignore
  let type = textOf(isObject(o.type) ? (o.type.name ?? o.type.type) : o.type).toLowerCase();
  if (!type)
    type =
      listOf(at(o.type, 'type', 'choose'))
        .map(textOf)
        .join(' or ') || 'humanoid';
  const swarm = SIZES[textOf(at(o.type, 'swarmSize'))];
  if (swarm) type = `swarm of ${swarm} ${type}s`;
  const tags = [
    textOf(o.subtype),
    ...listOf(at(o.type, 'tags')).map(t => (isObject(t) ? `${textOf(t.prefix)} ${textOf(t.tag)}`.trim() : textOf(t))),
  ].filter(Boolean);
  const codes = listOf(o.alignment);
  const letters = codes.length <= 2 && codes.every(c => ALIGNMENTS[textOf(c)]);
  const alignment = !Array.isArray(o.alignment)
    ? textOf(o.alignment)
    : letters
      ? codes.map(c => ALIGNMENTS[textOf(c)]).join(' ')
      : 'any alignment';
  return `${size} ${type}${tags.length ? ` (${tags.join(', ')})` : ''}, ${alignment || 'unaligned'}`;
}

function blockOf(o: Json): Block {
  const scores = isObject(o.Abilities) ? o.Abilities : isObject(o.ability_scores) ? o.ability_scores : o;
  const guards = isObject(o.resistances_and_immunities) ? o.resistances_and_immunities : o;
  const skill = /^Skill: /;
  const save = /^Saving Throw: /;
  const kept = ABILITY_NAMES.filter(a => o[`${a.toLowerCase()}_save`]).map(a => `${a} ${signed(Number(o[`${a.toLowerCase()}_save`]))}`);
  const languages = first(o, 'languages', 'Languages');
  const cr = first(o, 'challenge_rating', 'cr', 'Challenge');
  // Open5e's second version keeps every kind of action in one list
  const actions = listOf(first(o, 'actions', 'action', 'Actions')).filter(isObject);
  const of = (kind: RegExp) => actions.filter(a => kind.test(textOf(a.action_type)));
  const casting = listOf(o.spellcasting).filter(isObject);
  const casts = (where: string) => spellcasting(casting.filter(s => (textOf(s.displayAs) || 'trait') === where));
  const legend = textOf(o.legendary_desc) || words(o.legendaryHeader);
  return {
    name: textOf(first(o, 'name', 'Name')),
    head: headOf(o),
    ac: armor(o),
    hp: hitPoints(o),
    speed: speedOf(first(o, 'speed', 'Speed')),
    scores: ABILITY_NAMES.map(a => Number(first(scores, a.toLowerCase(), a.slice(0, 3).toLowerCase(), a.slice(0, 3)) ?? 10) || 0),
    lines: [
      ['Saving Throws', kept.join(', ') || bonuses(first(o, 'saving_throws', 'save', 'Saves')) || bonuses(o.proficiencies, save)],
      ['Skills', bonuses(first(o, 'skills', 'skill_bonuses', 'skill', 'Skills')) || bonuses(o.proficiencies, skill)],
      [
        'Damage Vulnerabilities',
        kinds(first(guards, 'damage_vulnerabilities_display', 'damage_vulnerabilities', 'vulnerable', 'DamageVulnerabilities')),
      ],
      ['Damage Resistances', kinds(first(guards, 'damage_resistances_display', 'damage_resistances', 'resist', 'DamageResistances'))],
      ['Damage Immunities', kinds(first(guards, 'damage_immunities_display', 'damage_immunities', 'immune', 'DamageImmunities'))],
      [
        'Condition Immunities',
        kinds(first(guards, 'condition_immunities_display', 'condition_immunities', 'conditionImmune', 'ConditionImmunities')),
      ],
      ['Senses', sensesOf(o)],
      ['Languages', isObject(languages) ? textOf(languages.as_string) : listOf(languages).map(textOf).join(', ')],
    ],
    cr: textOf(isObject(cr) ? cr.cr : typeof cr === 'number' ? rating(cr) : cr),
    sections: [
      ['', [...entriesOf(first(o, 'special_abilities', 'traits', 'trait', 'Traits')), ...casts('trait')]],
      ['Actions', [...entriesOf(actions.filter(a => !/BONUS|REACTION|LEGENDARY|LAIR/.test(textOf(a.action_type)))), ...casts('action')]],
      ['Bonus Actions', [...entriesOf(first(o, 'bonus_actions', 'bonus', 'BonusActions')), ...entriesOf(of(/BONUS/)), ...casts('bonus')]],
      ['Reactions', [...entriesOf(first(o, 'reactions', 'reaction', 'Reactions')), ...entriesOf(of(/REACTION/)), ...casts('reaction')]],
      [
        'Legendary Actions',
        [
          ...(legend ? [{ name: '', text: legend }] : []),
          ...entriesOf(first(o, 'legendary_actions', 'legendary', 'LegendaryActions')),
          ...entriesOf(of(/LEGENDARY/)),
          ...casts('legendary'),
        ],
      ],
    ],
  };
}

/** The stat block as the 5e books print it, the name of every entry marked so that nothing in a text is taken for one. */
function printed(b: Block): string {
  const newer = b.sections.some(([, list]) => list.some(e => /\bAttack Roll:|\bSaving Throw: DC\b/.test(e.text)));
  const [over, under] = b.cr.split('/').map(Number);
  const pb = proficiencyBonus(Math.max(1, over / (under || 1) || 1));
  const line = (text: string) => text.replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
  return [
    line(b.name),
    line(b.head),
    `Armor Class ${line(b.ac)}`,
    `Hit Points ${line(b.hp).replace(/(\d) ?([+-]) ?(\d)/g, '$1 $2 $3')}`,
    `Speed ${line(b.speed)}`,
    'STR DEX CON INT WIS CHA',
    b.scores.map(s => `${s} (${signed(modifier(s))})`).join(' '),
    ...b.lines.filter(([, value]) => value).map(([key, value]) => `${key} ${line(value)}`),
    `Challenge ${b.cr}${newer ? ` (PB +${pb})` : ''}`,
    ...b.sections.flatMap(([heading, list]) =>
      list.length === 0
        ? []
        : [...(heading ? [heading] : []), ...list.map(e => (e.name ? `***${line(e.name)}.*** ${line(e.text)}` : line(e.text)))],
    ),
  ].join('\n');
}

const NEEDED = [
  ['name', 'Name'],
  ['armor_class', 'ac', 'AC'],
  ['hit_points', 'hp', 'HP'],
];
const isMonster = (o: Json): boolean => NEEDED.every(keys => first(o, ...keys) !== undefined);

/** A monster as Grimoire's own files keep one, taken whole; null when it is none, or a broken one. */
function ownRecord(o: Json): MonsterTemplate | null {
  if (!isObject(o.stats) || !Array.isArray(o.features) || !validateMonster(o).valid) return null;
  if (!o.features.every((f, i) => validateFeature(f, `features[${i}]`).valid)) return null;
  const { srd: _srd, provenance: _provenance, ...own } = o; // what marks the official ones
  return { savingThrows: [], skills: {}, senses: [], languages: [], ...own } as unknown as MonsterTemplate;
}

/** The monsters of a file: Grimoire's own as they are, others printed. Null where the text is no JSON. They are looked for wherever the file keeps them. */
export function monstersOfJson(text: string): (string | MonsterTemplate)[] | null {
  if (!/^\s*[[{]/.test(text)) return null;
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }
  const found: (string | MonsterTemplate)[] = [];
  const look = (v: unknown, depth: number): void => {
    if (Array.isArray(v)) v.forEach(part => look(part, depth));
    if (!isObject(v)) return;
    const own = ownRecord(v);
    if (own) return void found.push(own);
    const block = foundryBlock(v) ?? (isMonster(v) ? blockOf(v) : null);
    if (block) found.push(printed(block));
    else if (depth < 5) Object.keys(v).forEach(key => look(v[key], depth + 1));
  };
  // of Grimoire's own file only the monsters: a pack keeps other creatures too, such as a druid's forms
  const own = at(root, 'homebrew');
  if (isObject(own)) listOf(own.monsters).forEach(m => isObject(m) && look(m, 5));
  else look(root, 0);
  return found;
}
