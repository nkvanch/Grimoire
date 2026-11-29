// Decision 6: a game's DM side declared as data (the desktop's plan, Task 6): what players see of a thing, a stand-in's fields and
// what session prep holds, checked whole, with a d20 template to start from.
import { d20Template, dmSideProblem, playersView, rulesetProblem, standInExample, type DmSide } from '../dmSide';

const side = (over: Partial<DmSide> = {}): DmSide => ({ ...d20Template(), ...over });

describe('playersView', () => {
  it('a game declared as data hides what it declares: hp banded at 25 %, a secret field removed', () => {
    const s = side({
      hidden: {
        combatant: [
          { field: 'hp', level: 'band', band: 0.25 },
          { field: 'secretWeakness', level: 'hidden' },
        ],
      },
    });
    const ogre = { name: 'Ogre', hp: 10, maxHp: 59, secretWeakness: 'fire', ac: 11 };
    expect(playersView(ogre, 'combatant', s)).toEqual({ name: 'Ogre', hp: 'bloodied', ac: 11 });
    expect(playersView({ ...ogre, hp: 30 }, 'combatant', s)).toMatchObject({ hp: 'healthy' });
    expect(playersView({ ...ogre, hp: 0 }, 'combatant', s)).toMatchObject({ hp: 'down' });
    expect(ogre.secretWeakness).toBe('fire'); // the DM's copy is untouched
  });

  it("a band follows the desktop's rule: at or below floor(max x band) is bloodied", () => {
    const s = side({ hidden: { combatant: [{ field: 'hp', level: 'band', band: 0.5 }] } });
    expect(playersView({ hp: 5, maxHp: 11 }, 'combatant', s).hp).toBe('bloodied');
    expect(playersView({ hp: 6, maxHp: 11 }, 'combatant', s).hp).toBe('healthy');
  });

  it('a band with no usable maximum removes the field rather than guess', () => {
    const s = side({ hidden: { combatant: [{ field: 'wounds', level: 'band', band: 0.5 }] } });
    expect(playersView({ name: 'X', wounds: 3 }, 'combatant', s)).toEqual({ name: 'X' });
    expect(playersView({ name: 'X', wounds: 3, maxWounds: 0 }, 'combatant', s)).toEqual({ name: 'X' });
  });

  it('fields not declared, and kinds not declared, are shown as they are', () => {
    expect(playersView({ gold: 5 }, 'reward', d20Template())).toEqual({ gold: 5 });
    expect(
      playersView({ name: 'Ogre', speed: 40 }, 'combatant', side({ hidden: { combatant: [{ field: 'speed', level: 'shown' }] } })),
    ).toEqual({
      name: 'Ogre',
      speed: 40,
    });
  });
});

describe('dmSideProblem', () => {
  it('the d20 template is a working DM side', () => {
    expect(dmSideProblem(d20Template())).toBeNull();
  });

  it.each([
    ['not an object', [], 'the DM side must be an object'],
    [
      'an unknown level',
      { hidden: { combatant: [{ field: 'hp', level: 'blurred' }] } },
      'the level "blurred" is not hidden, shown or band',
    ],
    [
      'a band out of range',
      { hidden: { combatant: [{ field: 'hp', level: 'band', band: 1 }] } },
      'a band must be a number above 0 and below 1',
    ],
    [
      'a field listed twice',
      {
        hidden: {
          combatant: [
            { field: 'hp', level: 'hidden' },
            { field: 'hp', level: 'shown' },
          ],
        },
      },
      'the field "hp" is listed twice',
    ],
    ['an unknown prep part', { prepParts: ['quests', 'treasureMaps'] }, 'the prep part "treasureMaps" is not one the app knows'],
    ['a stand-in field of another kind', { standIn: [{ id: 'mood', kind: 'enum' }] }, 'a stand-in field is a number or text'],
    [
      'a default of the wrong kind',
      { standIn: [{ id: 'hp', kind: 'number', constraints: { default: 'ten' } }] },
      'the default of "hp" must be a number',
    ],
    ['a bad initiative die', { initiativeDie: 'd1' }, 'the initiative die must be d2 to d100'],
    [
      'an initiative field the stand-in lacks',
      { initiativeField: 'speed' },
      'the initiative field "speed" is not a number field of the stand-in',
    ],
    ['a newer payload format', { payloadFormat: 2 }, 'payload format 2 is not one this app reads'],
    ['a kind not keyed as agreed', { hidden: { secret: [] } }, 'the kind "secret" is not combatant, reward, roll or category:<type>'],
  ])('refuses %s whole, naming why', (_what, over, why) => {
    const value = Array.isArray(over) ? over : { ...d20Template(), ...over };
    expect(dmSideProblem(value)).toEqual(expect.stringContaining(why));
  });

  it('a category of the prep is "category:<type>"', () => {
    expect(dmSideProblem({ ...d20Template(), prepParts: ['quests', 'category:secret'] })).toBeNull();
    expect(dmSideProblem({ ...d20Template(), prepParts: ['category:'] })).not.toBeNull();
    expect(dmSideProblem({ ...d20Template(), hidden: { 'category:secret': [{ field: 'truth', level: 'hidden' }] } })).toBeNull();
  });
});

describe('rulesetProblem', () => {
  const game = { id: 'mygame', label: 'My Game', gameId: 'mygame' };
  it("checks a ruleset record as the desktop does, and its DM side, in the desktop's words", () => {
    expect(rulesetProblem(game)).toBeNull();
    expect(rulesetProblem({ ...game, dmSide: d20Template() })).toBeNull();
    expect(rulesetProblem({ id: 'mygame', gameId: 'mygame' })).toBe('ruleset "mygame": ruleset "mygame" needs a label (/label).');
    expect(rulesetProblem({ ...game, gameId: '' })).toBe('ruleset "mygame": ruleset "mygame" needs the game it belongs to (/gameId).');
    expect(rulesetProblem({ ...game, dmSide: { initiativeDie: 'd1' } })).toMatch(
      /^ruleset "mygame": the initiative die must be d2 to d100 \(\/dmSide\/initiativeDie\)\.$/,
    );
  });
});

it("the stand-in example takes each field's default (an empty text reads Example), with a maximum for each banded field", () => {
  expect(standInExample(d20Template())).toEqual({ name: 'Example', level: 1, hp: 10, maxHp: 10, ac: 10, initBonus: 0 });
});
