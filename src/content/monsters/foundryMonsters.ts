// An NPC as Foundry's dnd5e system exports it. What a stat block prints, it keeps in pieces: an attack is a weapon with an activity, and its
// text says only "[[/attack extended]]. [[/damage extended]].", so the sentences are put together here.
import { modifier, proficiencyBonus } from '../../engine/abilityMath';
import { ABILITY_NAMES, at, isObject, listOf, rating, signed, speedOf, textOf, type Block, type Entry, type Json } from './toolBlock';

const SIZES: Record<string, string> = { tiny: 'Tiny', sm: 'Small', med: 'Medium', lg: 'Large', huge: 'Huge', grg: 'Gargantuan' };
const SKILLS: Record<string, string> = {
  acr: 'Acrobatics', ani: 'Animal Handling', arc: 'Arcana', ath: 'Athletics', dec: 'Deception', his: 'History', ins: 'Insight', itm: 'Intimidation', inv: 'Investigation',
  med: 'Medicine', nat: 'Nature', prc: 'Perception', prf: 'Performance', per: 'Persuasion', rel: 'Religion', slt: 'Sleight of Hand', ste: 'Stealth', sur: 'Survival',
}; // prettier-ignore
const SHORT = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SECTION: Record<string, string> = {
  action: 'Actions',
  bonus: 'Bonus Actions',
  reaction: 'Reactions',
  legendary: 'Legendary Actions',
  mythic: 'Legendary Actions',
  lair: 'Lair Actions',
};
const values = (v: unknown): unknown[] => (isObject(v) ? Object.keys(v).map(k => v[k]) : listOf(v));

export function foundryBlock(actor: Json): Block | null {
  const s = isObject(actor.system) ? actor.system : actor.data;
  if (!isObject(at(s, 'attributes')) || !isObject(at(s, 'abilities')) || (actor.type && actor.type !== 'npc')) return null;

  const scores = SHORT.map(a => Number(at(s, 'abilities', a, 'value')) || 10);
  const mod = (ability: string) => modifier(scores[SHORT.indexOf(ability)] ?? 10);
  const cr = Number(at(s, 'details', 'cr')) || 0;
  const pb = proficiencyBonus(Math.max(1, cr));
  const newer = at(s, 'source', 'rules') === '2024';
  const items = listOf(actor.items).filter(isObject);

  const list = (key: string) =>
    [...listOf(at(s, 'traits', key, 'value')).map(textOf), textOf(at(s, 'traits', key, 'custom'))].filter(Boolean).join(', ');
  /** A list with "from nonmagical attacks", where weapons of some kinds get past it. */
  const guarded = (key: string) => {
    const weapons = ['bludgeoning', 'piercing', 'slashing'];
    const all = listOf(at(s, 'traits', key, 'value')).map(textOf);
    if (!listOf(at(s, 'traits', key, 'bypasses')).length || !weapons.every(w => all.includes(w))) return list(key);
    return (
      [...all.filter(d => !weapons.includes(d)), textOf(at(s, 'traits', key, 'custom'))].filter(Boolean).join(', ') +
      `; ${weapons.join(', ')} from nonmagical attacks`
    );
  };

  function armorClass(): string {
    const ac = at(s, 'attributes', 'ac');
    const calc = textOf(at(ac, 'calc'));
    if (calc !== 'default' && textOf(at(ac, 'flat') ?? at(ac, 'value')))
      return `${textOf(at(ac, 'flat') ?? at(ac, 'value'))}${calc === 'natural' ? ' (natural armor)' : ''}`;
    const worn = items.filter(
      i => i.type === 'equipment' && at(i, 'system', 'equipped') !== false && Number(at(i, 'system', 'armor', 'value')),
    );
    const kind = (i: Json) => textOf(at(i, 'system', 'type', 'value') ?? at(i, 'system', 'armor', 'type'));
    const shield = worn.find(i => kind(i) === 'shield');
    const suit = worn.find(i => ['light', 'medium', 'heavy'].includes(kind(i)));
    const most = suit ? { light: 99, medium: 2, heavy: 0 }[kind(suit)]! : 99;
    const total =
      Number(at(suit, 'system', 'armor', 'value') ?? 10) + Math.min(mod('dex'), most) + Number(at(shield, 'system', 'armor', 'value') ?? 0);
    const names = [suit, shield].filter(isObject).map(i => textOf(i.name).toLowerCase());
    return `${total}${names.length ? ` (${names.join(', ')})` : ''}`;
  }

  /** A bonus as Foundry writes one: "2", "@mod + 1", "@abilities.dex.mod". */
  const bonusOf = (v: unknown, ability: string): number =>
    textOf(v)
      .replace(/@abilities\.(\w+)\.mod/g, (_, a: string) => String(mod(a)))
      .replace(/@mod/g, String(ability === 'none' ? 0 : mod(ability)))
      .replace(/@prof/g, String(pb))
      .split('+')
      .reduce((sum, part) => sum + (Number(part) || 0), 0);

  const rolled = (n: number, die: number, more: number): string =>
    `${Math.max(1, Math.floor((n * (die + 1)) / 2) + more)} (${n}d${die}${more ? ` ${more < 0 ? '-' : '+'} ${Math.abs(more)}` : ''})`;

  /** "12 (2d6 + 5) bludgeoning" of one part of the damage. */
  function damage(part: unknown, ability: string, own = 0): string {
    const more = own + bonusOf(at(part, 'bonus'), ability);
    const [n, die] = [Number(at(part, 'number')), Number(at(part, 'denomination'))];
    const type = listOf(at(part, 'types')).map(textOf)[0] ?? '';
    const kind = newer ? type.charAt(0).toUpperCase() + type.slice(1) : type;
    if (n && die) return `${rolled(n, die, more)} ${kind}`.trim();
    const custom = at(part, 'custom', 'enabled') === true ? textOf(at(part, 'custom', 'formula')) : '';
    return custom || more > 0 ? `${custom || more} ${kind}`.trim() : '';
  }

  function entry(item: Json): { section: string; entry: Entry } {
    const own = item.system ?? item.data;
    const acts = values(at(own, 'activities')).filter(isObject);
    const attack = acts.find(a => a.type === 'attack');
    const save = acts.find(a => a.type === 'save');
    const range = at(own, 'range');
    const props = at(own, 'properties');
    const weapon = textOf(at(own, 'type', 'value')) || textOf(at(own, 'weaponType'));
    const ranged = textOf(at(attack, 'attack', 'type', 'value')) === 'ranged' || /R$/.test(weapon); // "martialR"
    const nimble = weapon === 'natural' || (Array.isArray(props) ? props.includes('fin') : at(props, 'fin') === true);
    const usual = ranged || (nimble && mod('dex') > mod('str')) ? 'dex' : 'str';
    const ability = textOf(at(attack, 'attack', 'ability')) || usual;
    const ownMod = ability === 'none' ? 0 : mod(ability);
    const extra = bonusOf(at(attack, 'attack', 'bonus'), ability) + (Number(at(own, 'magicalBonus')) || 0);
    const toHit = at(attack, 'attack', 'flat') === true ? extra : ownMod + pb + extra;

    const saveAbility = (act: Json | undefined): string => {
      const by = textOf(at(act, 'save', 'dc', 'calculation'));
      return by === 'spellcasting' ? textOf(at(s, 'attributes', 'spellcasting')) || 'int' : by || 'str';
    };
    const hurts = (act: Json | undefined): string => {
      const hits = act?.type === 'attack';
      const base = hits && at(act, 'damage', 'includeBase') !== false ? [damage(at(own, 'damage', 'base'), ability, ownMod)] : [];
      const parts = listOf(at(act, 'damage', 'parts')).map(p => damage(p, hits ? ability : saveAbility(act)));
      return [...base, ...parts].filter(Boolean).join(' damage plus ');
    };
    const far =
      textOf(at(range, 'value')) && (ranged || at(range, 'long'))
        ? `range ${textOf(at(range, 'value'))}${at(range, 'long') ? `/${textOf(at(range, 'long'))}` : ''} ft.`
        : '';
    const reach = ranged && far ? '' : `reach ${textOf(at(range, 'reach')) || '5'} ft.`;
    const how = `${[reach && 'Melee', far && 'Ranged'].filter(Boolean).join(' or ')}`;
    const where = [reach, far].filter(Boolean).join(' or ');
    const spell = textOf(at(attack, 'attack', 'type', 'classification')) === 'spell' ? 'Spell' : 'Weapon';
    const attackLine = newer
      ? `${how} Attack Roll: ${signed(toHit)}, ${where}`
      : `${how} ${spell} Attack: ${signed(toHit)} to hit, ${where}, one target`;

    /** The activity a "[[...]]" speaks of: "[[/save activity=eUhLoDYzWkXnIKKj]]". */
    const meant = (given: string, otherwise: Json | undefined): Json | undefined => {
      const activity = at(at(own, 'activities'), /activity=(\w+)/.exec(given)?.[1] ?? '');
      return isObject(activity) ? activity : otherwise;
    };
    const lookup = (given: string, shown = ''): string => {
      const act = meant(given, acts[0]);
      if (/@name/.test(given)) return textOf(actor.name).toLowerCase();
      if (/@item\.name/.test(given)) return textOf(item.name).toLowerCase();
      if (/duration/.test(given)) {
        const [n, unit] = [textOf(at(act, 'duration', 'value')), textOf(at(act, 'duration', 'units'))];
        return n && unit ? `${n} ${unit}${n === '1' ? '' : 's'}` : shown;
      }
      const size = textOf(at(act, 'target', 'template', 'size'));
      if (/template\.size/.test(given)) return size || shown;
      if (/template/.test(given)) return size ? `${size}-foot ${textOf(at(act, 'target', 'template', 'type'))}` : shown;
      if (/range/.test(given)) return textOf(at(act, 'range', 'value')) ? `${textOf(at(act, 'range', 'value'))} feet` : shown;
      return shown;
    };

    const text = textOf(at(own, 'description', 'value') ?? at(own, 'description'))
      .replace(/\[\[\/attack([^\]]*)\]\](?:\{[^}]*\})?/g, (_, given: string) =>
        /extended/.test(given) ? attackLine : `${signed(toHit)}${newer ? '' : ' to hit'}`,
      )
      .replace(/\[\[\/(damage|heal)([^\]]*)\]\](?:\{[^}]*\})?/g, (_, does: string, given: string) => {
        const dice = /(\d+)d(\d+)(?: ?\+ ?(\d+))?/.exec(given);
        const type = /\b(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/.exec(
          given,
        )?.[0];
        if (dice) return `${rolled(Number(dice[1]), Number(dice[2]), Number(dice[3] ?? 0))}${type ? ` ${type}` : ''}`;
        if (does === 'heal')
          return `${damage(
            at(
              meant(
                given,
                acts.find(a => a.type === 'heal'),
              ),
              'healing',
            ),
            'none',
          ).replace(/ healing$/i, '')} hit points`;
        const act = meant(given, /extended/.test(given) ? (attack ?? save) : (save ?? attack ?? acts[0]));
        return /extended/.test(given) ? `Hit: ${hurts(act)} damage` : hurts(act);
      })
      .replace(/\[\[\/save([^\]]*)\]\](?:\{[^}]*\})?( saving throw)?/g, (_, given: string, follows: string | undefined) => {
        const act = meant(given, save);
        const rest = given.replace(/\w+=\S+/g, '');
        const short = SHORT.find(a => new RegExp(`\\b${a}`, 'i').test(rest)) ?? (textOf(listOf(at(act, 'save', 'ability'))[0]) || 'dex');
        const by = ABILITY_NAMES[SHORT.indexOf(short)] ?? 'Dexterity';
        const dc = /\d+/.exec(rest)?.[0] ?? (textOf(at(act, 'save', 'dc', 'formula')) || 8 + pb + mod(saveAbility(act)));
        return newer && !follows ? `${by} Saving Throw: DC ${dc}` : `DC ${dc} ${by} saving throw`;
      })
      .replace(/\[\[lookup ([^\]]*)\]\](?:\{([^}]*)\})?/g, (_, given: string, shown?: string) => lookup(given, shown))
      .replace(/(?:\[\[[^\]]*\]\]|@\w+\[[^\]]*\]|&(?:amp;)?Reference\[[^\]]*\])\{([^}]*)\}/gi, '$1')
      .replace(/&(?:amp;)?Reference\[(?:\w+=)?([\w ]+?)(?: \w+=\w+)*\]/gi, '$1')
      .replace(/\[\[[^\]]*\]\]|@\w+\[[^\]]*\]/g, '')
      .replace(/<\/(?:p|li|h\d|tr|div)>|<br ?\/?>/g, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&(?:rsquo|lsquo|apos|#39);/g, "'")
      .replace(/&(?:quot|ldquo|rdquo);/g, '"')
      .replace(/&(?:ndash|mdash|minus);/g, '-')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/ +([.,])/g, '$1')
      .replace(/\bft\.\./g, 'ft.');

    const uses = at(own, 'uses');
    const recovery = listOf(at(uses, 'recovery'))[0];
    const max = textOf(at(uses, 'max'));
    const from = textOf(at(recovery, 'formula')) || '6';
    const often =
      at(recovery, 'period') === 'recharge'
        ? from === '6'
          ? 'Recharge 6'
          : `Recharge ${from}-6`
        : max && at(recovery, 'period') === 'day'
          ? `${max}/Day`
          : '';
    const name = textOf(item.name).replace(/\.$/, '');
    const said =
      item.type === 'weapon' && attack && !/Attack(?: Roll)?:/.test(text) ? `${attackLine}. Hit: ${hurts(attack)} damage. ${text}` : text;
    const kind = acts.map(a => textOf(at(a, 'activation', 'type'))).find(k => SECTION[k]) ?? textOf(at(own, 'activation', 'type'));
    return {
      section: SECTION[kind] ?? (name === 'Multiattack' || item.type === 'weapon' ? 'Actions' : name === 'Legendary Actions' ? name : ''),
      entry: { name: often && !name.includes('(') ? `${name} (${often})` : name === 'Legendary Actions' ? '' : name, text: said },
    };
  }

  const read = items.filter(i => i.type === 'feat' || i.type === 'weapon').map(entry);
  const spells = items.filter(i => i.type === 'spell').map(i => textOf(i.name));
  if (spells.length) read.push({ section: '', entry: { name: 'Spells', text: `${spells.join(', ')}.` } });
  const senses = at(s, 'attributes', 'senses');
  const far = ['darkvision', 'blindsight', 'tremorsense', 'truesight']
    .filter(k => Number(at(senses, k) ?? at(senses, 'ranges', k)))
    .map(k => `${k} ${textOf(at(senses, k) ?? at(senses, 'ranges', k))} ft.`);
  const skills = Object.keys(SKILLS).filter(k => Number(at(s, 'skills', k, 'value')));
  const skill = (k: string) =>
    mod(textOf(at(s, 'skills', k, 'ability')) || 'wis') + Math.floor(pb * Number(at(s, 'skills', k, 'value') ?? 0));
  const perception = skill('prc') || mod('wis');
  const swarm = textOf(at(s, 'details', 'type', 'swarm'));
  const creature = textOf(at(s, 'details', 'type', 'value') ?? at(s, 'details', 'type')) || 'humanoid';
  const kind = swarm ? `swarm of ${SIZES[swarm] ?? 'Tiny'} ${creature}s` : creature;
  const subtype = textOf(at(s, 'details', 'type', 'subtype'));
  const legendary = textOf(at(s, 'resources', 'legact', 'max'));
  if (Number(legendary) && !read.some(r => r.section === 'Legendary Actions' && !r.entry.name))
    read.unshift({ section: 'Legendary Actions', entry: { name: '', text: `It can take ${legendary} legendary actions.` } });

  return {
    name: textOf(actor.name),
    head: `${SIZES[textOf(at(s, 'traits', 'size'))] ?? 'Medium'} ${kind}${subtype ? ` (${subtype.toLowerCase()})` : ''}, ${textOf(at(s, 'details', 'alignment')).toLowerCase() || 'unaligned'}`,
    ac: armorClass(),
    hp: `${textOf(at(s, 'attributes', 'hp', 'max') ?? at(s, 'attributes', 'hp', 'value'))}${textOf(at(s, 'attributes', 'hp', 'formula')) ? ` (${textOf(at(s, 'attributes', 'hp', 'formula'))})` : ''}`,
    speed: speedOf(at(s, 'attributes', 'movement')),
    scores,
    lines: [
      [
        'Saving Throws',
        SHORT.filter(a => Number(at(s, 'abilities', a, 'proficient')))
          .map(a => `${ABILITY_NAMES[SHORT.indexOf(a)]} ${signed(mod(a) + pb)}`)
          .join(', '),
      ],
      ['Skills', skills.map(k => `${SKILLS[k]} ${signed(skill(k))}`).join(', ')],
      ['Damage Vulnerabilities', guarded('dv')],
      ['Damage Resistances', guarded('dr')],
      ['Damage Immunities', guarded('di')],
      ['Condition Immunities', list('ci')],
      ['Senses', [...far, `passive Perception ${10 + perception}`].join(', ')],
      ['Languages', list('languages')],
    ],
    cr: rating(cr),
    sections: ['', 'Actions', 'Bonus Actions', 'Reactions', 'Legendary Actions', 'Lair Actions'].map(h => [
      h,
      read.filter(r => r.section === h).map(r => r.entry),
    ]),
  };
}
