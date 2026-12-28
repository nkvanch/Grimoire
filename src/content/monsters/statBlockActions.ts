// ============================================================================
// FILE: src/content/monsters/statBlockActions.ts
// What the app can act on in the printed text of an action: who it is used on, the save, the damage and the conditions. Reads both
// ways of printing: "Melee Weapon Attack: +4 to hit ... Hit: 5 (1d6 + 2) slashing damage" (5e) and "Melee Attack Roll: +4, reach 5
// ft. Hit: 5 (1d6 + 2) Slashing damage" (5.5e). Only what always happens is taken; the text tells the rest.
// The desktop app runs this file too: see the note in statBlock.ts.
// ============================================================================
import type { Ability, AbilityEffect, FeatureActivation } from '../../engine/types';

export const SIZE = '(?:Tiny|Small|Medium|Large|Huge|Gargantuan)';
export const DAMAGE = '(?:Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)';
export const CONDITION =
  '(?:Blinded|Charmed|Deafened|Exhaustion|Frightened|Grappled|Incapacitated|Invisible|Paralyzed|Petrified|Poisoned|Prone|Restrained|Stunned|Unconscious)';
const SAVE = '(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)';

export type ActionRead = { activation: FeatureActivation; abilityEffects: AbilityEffect[] };
type Duration = Extract<AbilityEffect, { type: 'apply_condition' }>['duration'];

/** Every match of a pattern with the g flag. */
export function all(pattern: RegExp, text: string): RegExpExecArray[] {
  const found: RegExpExecArray[] = [];
  const own = new RegExp(pattern.source, pattern.flags);
  for (let m = own.exec(text); m; m = own.exec(text)) found.push(m);
  return found;
}
const sentences = (text: string) => text.replace(/([.!?]) (?=[A-Z])/g, '$1\u0000').split('\u0000');
const lower = (list: string, of: string) => all(new RegExp(`\\b${of}\\b`, 'g'), list).map(m => m[0].toLowerCase());

// ── 5.5e ─────────────────────────────────────────────────────────────────────

const RESULT = new RegExp(
  `(\\bor |—or )?(an extra )?(\\d+)(?: \\((\\d+d\\d+(?: [+-] \\d+)?)\\))? (${DAMAGE}) damage(?!(?: plus [^.,]*)? (?:at the (?:start|end) of|if ))`,
  'g',
);
const GIVES = new RegExp(`\\bha(?:s|ve) the ((?:${CONDITION}(?:, and |, | and )?)+) conditions?((?:(?! ha(?:s|ve) the )[^.])*)`, 'g');
// The sentences that say what always happens. "If the target is a Large or smaller creature" does for most targets; what a swallow, a
// curse or a grapple brings with it does for as long as that lasts.
const ALWAYS = new RegExp(
  `^(?:\\d|The target\\b|It otherwise takes|If the target is an? (?:creature|${SIZE} or smaller creature), |Until the (?:grapple|curse) ends, the target has` +
    '|(?:A swallowed creature|An engulfed target)\\b|While (?:swallowed|in the \\w+|the \\w+ is attached), )',
);

/** The damage and conditions of a hit or a failed save. */
function results(text: string, half: boolean): AbilityEffect[] {
  const found: AbilityEffect[] = [];
  const has = (condition: string) => found.some(e => e.type === 'apply_condition' && e.conditionId === condition);
  const ends = /After (\d+) (minute|hour)s?, it succeeds automatically/.exec(text) ?? /is cursed for (\d+) (minute|hour)/.exec(text);
  for (const sentence of sentences(text)) {
    const during = new RegExp(`^While (${CONDITION}), the target (?:also )?has`).exec(sentence);
    if (!ALWAYS.test(sentence) && !(during && has(during[1].toLowerCase()))) continue;
    for (const m of all(RESULT, sentence)) {
      if (m[1] || m[2]) continue;
      found.push({
        type: 'damage',
        dice: (m[4] ?? m[3]).replace(/ /g, ''),
        damageType: m[5].toLowerCase(),
        ...(half ? { saveOnSuccess: 'half' as const } : {}),
      });
    }
    for (const m of all(GIVES, sentence)) {
      const time = /^[^.]*?\bfor (\d+) (round|minute|hour)/.exec(m[2]) ?? ends;
      const duration: Duration = time
        ? { unit: `${time[2]}s` as 'minutes', remaining: Number(time[1]) }
        : /until the (?:end|start) of/.test(m[2])
          ? { unit: 'rounds', remaining: 1 }
          : { unit: 'permanent', remaining: 0 };
      for (const c of lower(m[1], CONDITION)) if (!has(c)) found.push({ type: 'apply_condition', conditionId: c, duration });
    }
  }
  return found;
}

function read2024(actionType: FeatureActivation['actionType'], text: string): ActionRead {
  const attack = /Attack Roll: [+-]\d+(?: \([^)]*\))?, (?:reach (\d+) (?:ft\.|feet))?(?: or )?(?:range ([\d/]+) (?:ft\.|feet))?/.exec(text);
  const save = new RegExp(`${SAVE} Saving Throw: DC (\\d+)([^.]*)`).exec(text);
  const who = save ? save[3] : text;
  const shape = /(\d+)-foot(?:-long, \d+-foot-wide|-radius)? (Cone|Line|Cube|Sphere|Emanation|Cylinder)/.exec(who),
    within = /within (\d+) (?:feet|ft\.)/.exec(who);
  const from =
    shape && !/centered on a point/.test(who) ? `${shape[1]} feet ${shape[2].toLowerCase()}` : within ? `${within[1]} feet` : null;
  // the label a part of the text stands under; a part under any other label ("Success", "Second Failure", "Failure by 5 or More") only sometimes happens
  const parts = text.split(
    /\b((?:First |Second |Third |Subsequent )?Failures?(?: by \d+ or More| or Success)?|Success|Hit|Trigger|Response): /,
  );
  const under = (labels: string[]) => parts.filter((_, i) => i > 0 && i % 2 === 0 && labels.includes(parts[i - 1]));
  const effects = (labels: string[], half: boolean) =>
    under(labels).reduce<AbilityEffect[]>((list, t) => list.concat(results(t, half)), []);
  return {
    activation: {
      actionType,
      resourceCost: null,
      range: attack
        ? [attack[1], attack[2]]
            .filter(Boolean)
            .map(r => `${r} feet`)
            .join(' or ')
        : from,
      target: attack
        ? 'single'
        : shape || /\b(?:each|any|all) /i.test(who)
          ? 'area'
          : /\bone |\bthe target\b|\ba creature\b/.test(who)
            ? 'single'
            : 'self',
      requiresSave: save ? { ability: save[1].slice(0, 3).toLowerCase() as Ability, dc: Number(save[2]) } : null,
    },
    abilityEffects: [...effects(['Hit'], false), ...effects(['Failure', 'First Failure'], /\bSuccess: Half damage/.test(text))],
  };
}

// ── 5e ───────────────────────────────────────────────────────────────────────

const DAMAGE_WORD = DAMAGE.toLowerCase(),
  CONDITION_WORD = CONDITION.toLowerCase();
// "lightning or thunder damage": the first one
const HIT = new RegExp(
  `(\\bor |, |extra )?(\\d+) \\((\\d+d\\d+(?: ?[+-] ?\\d+)?)\\) (?:magical )?(${DAMAGE_WORD})(?: or ${DAMAGE_WORD})? damage( (?:if|when) (?:it is )?(?:used|wielded)| at the (?:start|end) of| (?:for )?every| with \\w+)?`,
  'g',
);
const SUFFERS = new RegExp(
  `(?:\\bor (?:be |become |becomes |fall |falls )?|\\b(?:is|are|be|becomes?) |\\band (?:knocked |falls? )|\\) and )(?:(?!${CONDITION_WORD})\\w+ and )?(?:also |instead |knocked |magically |fall )*((?:${CONDITION_WORD}(?:, and |, | and )?)+)(?! creature)(?=([^.]*))`,
  'g',
);
// What a creature takes later, or only in some cases, stays text.
const LATER = /^At the (?:start|end) of|^If the [^.]* takes \d+ damage or more on a single turn/;
const SOMETIMES =
  /fails? (?:the saving throw |its saving throw |the save )?by \d+ or more|to 0 hit points|has advantage (?:against the target|on the attack roll)|\b(?:ends|lasts|until|unless|if)\b[^.]* is incapacitated|^If the [^.]*grappled by the|^(?:On a|If the) success|successful saving throw|\bimmune\b|^A (?:target|creature) (?:is immune|can repeat)/;

type Condition = Extract<AbilityEffect, { type: 'apply_condition' }>;
function conditions2014(certain: string[]): Condition[] {
  const found: Condition[] = [];
  let last: Duration | null = null;
  for (const sentence of certain) {
    const goesOn = /^(?:Until this|While)\b|while \w+ in this way/.test(sentence); // "Until this poison ends, the target is paralyzed": as long as the one before
    for (const m of all(SUFFERS, sentence)) {
      const time = /for (?:up to )?(\d+) (round|minute|hour)/.exec(m[2]) ?? /\(?\b(1) (minute|hour|round)\b/.exec(m[2]);
      const duration: Duration = time
        ? { unit: `${time[2]}s` as 'minutes', remaining: Number(time[1]) }
        : goesOn && last
          ? last
          : /until the (?:end|start) of/.test(m[2])
            ? { unit: 'rounds', remaining: 1 }
            : { unit: 'permanent', remaining: 0 };
      last = duration;
      for (const c of lower(m[1], CONDITION_WORD)) {
        if (c === 'exhaustion' || c === 'invisible' || found.some(f => f.conditionId === c)) continue;
        if (c === 'grappled' && !/grappled \(escape DC \d+\)/.test(sentence)) continue;
        found.push({ type: 'apply_condition', conditionId: c, duration });
      }
    }
  }
  return found;
}

function read2014(actionType: FeatureActivation['actionType'], printed: string): ActionRead {
  // of several breath weapons to choose from, the first one
  const choice = /following breath weapons\.\n([^\n]*)/.exec(printed);
  const once = (choice ? choice[1] : printed).replace(
    /\((\d+d\d+ ?\+ ?\d+) plus (\d+d\d+)\) (\w+) damage/g,
    '($1) $3 damage plus 1 ($2) $3 damage',
  );
  const saves = new RegExp(`(with a successful )?DC (\\d+) ${SAVE}(?: or [A-Z][a-z]+)?(?: \\([A-Za-z]+\\))? sav`, 'g');
  // a second save is another part of the action: a wall that is walked through later, the second of three roars
  const second = all(saves, once)[1],
    kept = sentences(second ? once.slice(0, second.index).replace(/[^.]*$/, '') || once : once).filter(s => !LATER.test(s)),
    text = kept.join(' ');
  const save = all(saves, text).filter(m => !m[1])[0];
  const reach = /(?:reach|ranged?) (\d+(?:\/\d+)?) ?(?:ft\.|feet)/.exec(text),
    thrown = /reach \d+ (?:ft\.|feet) (?:or|and) range (\d+(?:\/\d+)?) (?:ft\.|feet)/.exec(text);
  const shape = /(\d+)-foot(?:-radius)?[- ](cone|line|cube|sphere|cylinder|radius)|(line|cone)(?: of \w+)? that is (\d+) feet/.exec(text),
    within = /within (\d+) (?:feet|ft\.)/.exec(text);
  const breath = !!shape && (!!shape[3] || shape[2] === 'cone' || shape[2] === 'line');
  const area =
    /[Ee]ach (?:other )?(?:\w+ )?(?:creature|target|enemy|humanoid)|[Ee]ach non|[Aa]ll other creatures|[Aa]ny creature|[Ee]very (?:creature|humanoid)|[Cc]reatures? in (?:that|the) area/.test(
      text,
    );
  const single = /\bone (?:target|creature|humanoid|beast|willing)|the target|\ba (?:creature|target)|another creature/i.test(text);
  const attack = /^(?:Melee|Ranged)/.test(text);
  const activation: FeatureActivation = {
    actionType,
    resourceCost: null,
    range: reach
      ? `${reach[1]} feet${thrown ? ` or ${thrown[1]} feet` : ''}`
      : within && !breath
        ? `${within[1]} feet`
        : shape
          ? `${shape[1] ?? shape[4]} feet ${shape[2] ?? shape[3]}`
          : /\btouch(?:es)? /.test(text)
            ? '5 feet'
            : null,
    target: !attack && (area || (shape && shape[2] !== 'cube')) ? 'area' : single || reach ? 'single' : 'self',
    requiresSave: save ? { ability: save[3].slice(0, 3).toLowerCase() as Ability, dc: Number(save[2]) } : null,
  };
  // a list to pick or roll from ("1. Charm Ray. The target must ..."): its text says what each does
  if (/\b1\. [A-Z][\s\S]*\b2\. [A-Z]/.test(printed)) return { activation: { ...activation, requiresSave: null }, abilityEffects: [] };

  const found: AbilityEffect[] = [];
  const flat = new RegExp(`Hit: (\\d+) (${DAMAGE_WORD}) damage`).exec(text),
    heal = /target (?:magically )?regains \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\) hit points/.exec(text);
  if (flat) found.push({ type: 'damage', dice: flat[1], damageType: flat[2] });
  // a save halves what is taken for failing it, not what the bite itself did
  const half = !!save && /half as much|half the (?:\w+ )?damage|half damage/.test(once);
  for (const m of all(HIT, text)) {
    if (m[1] || m[5]) continue; // the other way to do the same hit: "or 10 (1d10 + 5) slashing damage if used with two hands"
    found.push({
      type: 'damage',
      dice: m[3].replace(/ /g, ''),
      damageType: m[4],
      ...(half && m.index > save.index ? { saveOnSuccess: 'half' as const } : {}),
    });
  }
  if (heal) found.push({ type: 'heal', dice: heal[1].replace(/ /g, '') });
  // who an attack can be made against ("a creature that is grappled, incapacitated, or restrained") stands before its "Hit:"
  const after = attack ? sentences(text.slice(Math.max(0, text.indexOf('Hit: ')))) : kept;
  return {
    activation,
    abilityEffects: [
      ...found,
      ...conditions2014(after.filter((s, i) => !SOMETIMES.test(s) && !(/^While swallowed/.test(s) && SOMETIMES.test(after[i - 1] ?? '')))),
    ],
  };
}

/** An action's printed text -> who it is used on, the save, and its results. Without the edition, the wording tells it. */
export function readAction(actionType: FeatureActivation['actionType'], text: string, edition?: '5e' | '5.5e'): ActionRead {
  const newer = edition ? edition === '5.5e' : /Attack Roll: |Saving Throw: DC|\bTrigger: /.test(text);
  return newer ? read2024(actionType, text) : read2014(actionType, text);
}
