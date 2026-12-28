import type { Feature } from '../../../engine/types';
import { importMonsters, traitFromText } from '../importMonsters';

const BLOCK = `Mire Stalker
Large monstrosity, unaligned
Armor Class 14 (natural armor)
Hit Points 45 (6d10 + 12)
Speed 30 ft.
STR DEX CON INT WIS CHA
16 (+3) 12 (+1) 14 (+2) 3 (-4) 12 (+1) 6 (-2)
Senses passive Perception 11
Languages -
Challenge 2 (450 XP)
Actions
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 8 (1d10 + 3) piercing damage.`;

describe('importMonsters', () => {
  it('gives every monster an id of its own, also when its name is here already', () => {
    const found = importMonsters(`${BLOCK}\n${BLOCK}`, ['mire_stalker']);
    expect(found.map(f => [f.monster.id, f.monster.name])).toEqual([
      ['mire_stalker_2', 'Mire Stalker'],
      ['mire_stalker_3', 'Mire Stalker'],
    ]);
    expect(found[0].monster.features.every(f => f.id.startsWith('mire_stalker_2_'))).toBe(true);
    expect(found[0].monster.srd).toBeUndefined(); // it is the person's own
  });

  it('files a 2024 block under those rules, an older one under none', () => {
    const newer = BLOCK.replace('Armor Class 14 (natural armor)', 'AC 14 Initiative +1 (11)').replace(
      'Challenge 2 (450 XP)',
      'CR 2 (XP 450; PB +2)',
    );
    expect([importMonsters(BLOCK, [])[0].monster.rulesetId, importMonsters(newer, [])[0].monster.rulesetId]).toEqual([
      undefined,
      'dnd5e-2024',
    ]);
  });

  it('says so when the pages after a monster were read as part of it', () => {
    const chapter = Array.from({ length: 50 }, (_, i) => `Rule ${'ABCDEFGHIJ'[i % 10]}. The mire is wide and cold.`).join('\n');
    expect(importMonsters(BLOCK, [])[0].doubts).toEqual([]);
    expect(importMonsters(`${BLOCK}\n${chapter}`, [])[0].doubts.join()).toContain('It ends with text that is not its own');
  });

  it('reads what a document or a PDF puts between the words', () => {
    const plain = importMonsters(BLOCK, []);
    expect(importMonsters(BLOCK.replace(/(Class|Points|Bite\.) /g, '$1\u200b \u200b'), [])).toEqual(plain);
    expect(importMonsters(BLOCK.replace(/ /g, '\t\r'), [])).toEqual(plain);
  });

  it('names an attack whatever its letters: "+1 Hellfire Spear", "Short sword"', () => {
    for (const name of ['+1 Hellfire Spear', 'Short sword']) {
      const [{ monster, doubts }] = importMonsters(BLOCK.replace('Bite', name), []);
      expect([monster.features.map(f => f.name), doubts]).toEqual([[name], []]);
    }
  });

  it('says that a block has no name', () => {
    const [{ monster, doubts }] = importMonsters(BLOCK.split('\n').slice(1).join('\n'), []);
    expect([monster.name, doubts[0]]).toEqual(['Unnamed monster', 'The name could not be read.']);
  });
});

describe('traitFromText', () => {
  const bite = importMonsters(BLOCK, [])[0].monster.features.find(f => f.name === 'Bite')!;
  const dice = (f: Feature | null) => (f?.abilityEffects ?? []).map(e => ('dice' in e ? e.dice : e.type));

  it('reads an attack that was changed again, and keeps its id and what it costs', () => {
    const paid = { ...bite, activation: { ...bite.activation!, resourceCost: { resourceId: 'legendary_actions', quantity: 2 } } };
    const changed = traitFromText(
      { name: 'Great Bite', description: bite.description.replace('8 (1d10 + 3)', '14 (2d10 + 3)') },
      paid,
      'x',
      'm',
    )!;
    expect([changed.id, changed.name, dice(changed), changed.activation!.resourceCost!.quantity]).toEqual([
      bite.id,
      'Great Bite',
      ['2d10+3'],
      2,
    ]);
  });

  it('leaves alone what the text does not say: another name, or a trait whose effects are its own', () => {
    expect(traitFromText({ name: 'Snap', description: bite.description }, bite, 'x', 'm')).toEqual({ ...bite, name: 'Snap' });
    const movement: Feature = {
      ...bite,
      description: 'Speed 30 ft., swim 40 ft.',
      activation: undefined,
      abilityEffects: undefined,
      passive: true,
      effects: [
        {
          type: 'grant_movement',
          target: 'movement',
          operation: 'add',
          value: null,
          condition: null,
          movementType: 'swim',
          movementRange: 40,
        },
      ],
    };
    expect(traitFromText({ name: 'Movement', description: 'It swims well.' }, movement, 'x', 'm')).toEqual({
      ...movement,
      name: 'Movement',
      description: 'It swims well.',
    });
  });

  it('takes the attack away when the text has none any more', () => {
    const plain = traitFromText({ name: 'Bite', description: 'It only looks hungry.' }, bite, 'x', 'm')!;
    expect([dice(plain), plain.activation!.requiresSave]).toEqual([[], null]);
  });

  it('makes a new attack from its text, and leaves a plain new trait to the builder', () => {
    const claw = traitFromText(
      { name: 'Claw', description: 'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 6 (1d6 + 3) slashing damage.' },
      null,
      'm_claw',
      'm',
    )!;
    expect([claw.id, claw.activation!.range, dice(claw)]).toEqual(['m_claw', '5 feet', ['1d6+3']]);
    expect(traitFromText({ name: 'Keen Smell', description: 'It smells well.' }, null, 'm_smell', 'm')).toBeNull();
  });
});
