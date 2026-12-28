// The stat block reader on text the app was not made from: copied out of a PDF, written in Markdown, in either edition's print.
// The monsters here are invented.
import { findStatBlocks, printedLines, readStatBlock } from '../statBlock';
import { readAction } from '../statBlockActions';

const read = (text: string) => findStatBlocks(printedLines(text)).map((b, i) => readStatBlock(b, `m${i}`));
const line = (e: { type: string; dice?: string; conditionId?: string }) => e.dice ?? e.conditionId ?? e.type;

const OLDER = `Some words of the page before it.
Mire Stalker
Large monstrosity, unaligned
Armor Class 14 (natural armor)
Hit Points 45 (6d10 + 12)
Speed 30 ft., swim 40 ft.
STR DEX CON INT WIS CHA
16 (+3) 12 (+1) 14 (+2) 3 (−4) 12 (+1) 6 (−2)
Saving Throws Con +4
Skills Perception +3, Stealth +3
Damage Resistances cold; bludgeoning, piercing, and
slashing from nonmagical attacks
Senses darkvision 60 ft., passive Perception 13
Languages —
Challenge 2 (450 XP)
Keen Smell. The stalker has advantage on Wisdom
(Perception) checks that rely on smell.
Actions
Multiattack. The stalker makes two attacks: one with its
bite and one with its tail.
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one tar-
get. Hit: 8 (1d10 + 3) piercing damage, and the target must
succeed on a DC 12 Constitution saving throw or be
poisoned for 1 minute.
Mud Spray (Recharge 5–6). The stalker sprays mud in a
15-foot cone. Each creature in that area must make a DC
12 Dexterity saving throw, taking 14 (4d6) bludgeoning
damage on a failed save, or half as much damage on a
successful one.`;

const NEWER = `Mire Stalker
Large Monstrosity, Unaligned
AC 14 Initiative +1 (11)
HP 45 (6d10 + 12)
Speed 30 ft., Swim 40 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 16 +3 +3 Dex 12 +1 +1 Con 14 +2 +4
Int 3 −4 −4 Wis 12 +1 +1 Cha 6 −2 −2
Skills Perception +3
Senses Darkvision 60 ft.; Passive Perception 13
Languages None
CR 2 (XP 450; PB +2)
Actions
Bite. Melee Attack Roll: +5, reach 5 ft. Hit: 8 (1d10 + 3) Piercing damage, and the target has the Poisoned condition until the end of its next turn.`;

const MARKDOWN = `___
> ## Mire Stalker
>*Large monstrosity, unaligned*
> ___
> - **Armor Class** 14 (natural armor)
> - **Hit Points** 45 (6d10 + 12)
> - **Speed** 30 ft., swim 40 ft.
>___
>|STR|DEX|CON|INT|WIS|CHA|
>|:---:|:---:|:---:|:---:|:---:|:---:|
>|16 (+3)|12 (+1)|14 (+2)|3 (-4)|12 (+1)|6 (-2)|
>___
> - **Senses** darkvision 60 ft., passive Perception 13
> - **Languages** -
> - **Challenge** 2 (450 XP)
> ___
> ***Keen Smell.*** The stalker has advantage on Wisdom (Perception) checks that rely on smell.
> ### Actions
> ***Bite.*** *Melee Weapon Attack:* +5 to hit, reach 5 ft., one target. *Hit:* 8 (1d10 + 3) piercing damage.`;

describe('the stat block reader', () => {
  it('reads a block copied out of a PDF: broken lines, hyphens, no markings', () => {
    const [{ monster, doubts }, ...others] = read(OLDER);
    expect(others).toEqual([]);
    expect(doubts).toEqual([]);
    expect(monster).toMatchObject({
      name: 'Mire Stalker',
      size: 'large',
      type: 'monstrosity',
      alignment: 'unaligned',
      cr: 2,
      speed: 30,
      ac: { value: 14, source: 'natural armor' },
      hp: { dice: '6d10+12', average: 45 },
      stats: { str: 16, dex: 12, con: 14, int: 3, wis: 12, cha: 6 },
      senses: ['darkvision 60 ft', 'passive Perception 13'],
    });
    const named = (n: string) => monster.features.find(f => f.name === n)!;
    expect(monster.features.map(f => f.name)).toEqual(
      expect.arrayContaining(['Keen Smell', 'Multiattack', 'Bite', 'Mud Spray (Recharge 5-6)']),
    );
    expect(named('Bite').description).toContain('one target. Hit: 8');
    expect(named('Bite').abilityEffects!.map(line)).toEqual(['1d10+3', 'poisoned']);
    expect(named('Mud Spray (Recharge 5-6)').activation).toMatchObject({
      range: '15 feet cone',
      target: 'area',
      requiresSave: { ability: 'dex', dc: 12 },
    });
  });

  it('reads the 2024 print', () => {
    const [{ monster, doubts }] = read(NEWER);
    expect(doubts).toEqual([]);
    expect([monster.ac.value, monster.hp.average, monster.cr, monster.stats.con, monster.savingThrows]).toEqual([14, 45, 2, 14, ['con']]);
    expect(monster.features.find(f => f.name === 'Bite')!.abilityEffects!.map(line)).toEqual(['1d10+3', 'poisoned']);
  });

  it('reads Homebrewery Markdown', () => {
    const [{ monster, doubts }] = read(MARKDOWN);
    expect(doubts).toEqual([]);
    expect([monster.name, monster.size, monster.stats.str, monster.cr]).toEqual(['Mire Stalker', 'large', 16, 2]);
    expect(monster.features.find(f => f.name === 'Bite')!.abilityEffects!.map(line)).toEqual(['1d10+3']);
  });

  it('finds each of several monsters, and none in a page without one', () => {
    expect(
      read(`${OLDER}\n\nBog Imp\nTiny fiend, neutral evil\n${OLDER.split('\n').slice(3).join('\n')}`).map(r => r.monster.name),
    ).toEqual(['Mire Stalker', 'Bog Imp']);
    expect(read('The party walks into the mire. Speed is of the essence.')).toEqual([]);
    expect(read('')).toEqual([]);
  });

  // how the text of real PDFs comes out: two columns read across, a heading and its first entry on one line, a dash glued to what follows
  it.each([
    ['a dash instead of languages', 'Languages —\nChallenge', 'Languages ----\nChallenge'],
    ['the dash and the rating on one line', 'Languages —\nChallenge', 'Languages ----Challenge'],
    ['a heading with its first action', 'Actions\nMulti', 'ACTIONS Multi'],
    ['the same in the usual letters', 'Actions\nMulti', 'Actions Multi'],
    ['a scan with broken words', 'Actions\nMulti', 'ACTI O NS Multi'],
    [
      'ability scores in two rows',
      'STR DEX CON INT WIS CHA\n16 (+3) 12 (+1) 14 (+2) 3 (−4) 12 (+1) 6 (−2)',
      'STR\nDEX CON\n16 (+3) 12 (+1) 14 (+2)\nINT\nWIS\n3 (−4) 12 (+1)\nCHA 6 (−2)',
    ],
    ['a score that landed under the rest', '12 (+1) 6 (−2)\n', '12 (+1)\n', 'Challenge 2 (450 XP)', 'Challenge 2 (450 XP)\nCHA 6 (−2)'],
  ])('reads %s', (_, ...changes) => {
    let text = OLDER;
    for (let i = 0; i < changes.length; i += 2) {
      expect(text).toContain(changes[i]);
      text = text.replace(changes[i], changes[i + 1]);
    }
    expect(read(text)).toEqual(read(OLDER));
  });

  it('a proficiency bonus without a rating it could read', () => {
    const [{ doubts }] = read(OLDER.replace('Challenge 2 (450 XP)', 'Proficiency Bonus +3'));
    expect(doubts).toContain('The challenge rating could not be read.');
  });

  it('says what it could not read instead of guessing', () => {
    const [{ doubts }] = read(
      OLDER.replace('Hit Points 45 (6d10 + 12)', 'Hit Points 99 (6d10 + 12)').replace('Challenge 2 (450 XP)', 'Challenge ? (0 XP)'),
    );
    expect(doubts.length).toBeGreaterThanOrEqual(2);
  });
});

describe('an action read from its text', () => {
  const read5e = (text: string) => readAction('action', text, '5e');
  it.each([
    [
      'only the one-handed hit counts',
      'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 7 (1d8 + 3) slashing damage, or 8 (1d10 + 3) slashing damage if used with two hands.',
      ['1d8+3'],
    ],
    [
      'two dice in one bracket',
      'Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 15 (1d12 + 4 plus 1d8) slashing damage.',
      ['1d12+4', '1d8'],
    ],
    [
      'a worse result for failing badly stays text',
      'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 1 piercing damage, and the target must succeed on a DC 10 Constitution saving throw or be poisoned for 1 minute. If the saving throw fails by 5 or more, the target is instead poisoned for 5 (1d10) minutes and unconscious while poisoned in this way.',
      ['1', 'poisoned'],
    ],
    [
      'what is taken later stays text',
      'On a failure, a target takes 13 (2d8 + 4) bludgeoning damage. At the start of each of its turns, each target grappled by it takes 13 (2d8 + 4) bludgeoning damage.',
      ['2d8+4'],
    ],
    [
      'charmed magically',
      'The target must succeed on a DC 14 Wisdom saving throw or be magically charmed by the eel until the eel dies.',
      ['charmed'],
    ],
  ])('%s', (_, text, results) => expect(read5e(text).abilityEffects.map(line)).toEqual(results));

  it('takes the first of two abilities to save with', () => {
    expect(
      read5e("Each of those creatures must succeed on a DC 16 Strength or Dexterity saving throw (target's choice) or be knocked prone.")
        .activation.requiresSave,
    ).toEqual({ ability: 'str', dc: 16 });
  });
});
