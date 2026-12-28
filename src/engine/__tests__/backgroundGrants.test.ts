import { FULL_BACKGROUND_LIBRARY } from '../../content/backgrounds';
import { ALL_CHAR_CLASSES } from '../../content/classes';
import { backgroundGeneratedFeatures, compileBackgroundFields } from '../../content/homebrewCompile';
import { ALL_TOOLS } from '../../content/tools';
import { swapBackground } from '../levelingBackground';
import { acquireClass } from '../leveling';
import { recomputeDerived } from '../pipeline';
import { makeEmptyEntity, DEFAULT_RULES as rules } from '../defaults';
import { Background, Entity, RulesetId } from '../types';

const bg = (id: string) => FULL_BACKGROUND_LIBRARY.find(b => b.id === id)!;
const cls = (id: string) => ALL_CHAR_CLASSES.find(c => c.id === id)!;
const pending = (e: Entity, kind: string) => e.choices.filter(c => !c.resolved && c.definition.kind === kind);
const toolId = (name: string) => ALL_TOOLS.find(t => t.name.toLowerCase() === name.toLowerCase())?.id;
const GROUPS: Record<string, string> = {
  "One artisan's tools": 'artisan',
  'One gaming set': 'gaming_set',
  'One musical instrument': 'musical_instrument',
};

describe('a background gives the tools and languages it lists', () => {
  it.each(FULL_BACKGROUND_LIBRARY.map(b => [b.id, b] as const))('%s', (_id, background) => {
    const e = swapBackground(makeEmptyEntity('bg-test'), background, rules);
    for (const listed of background.toolProficiencies ?? []) {
      const id = toolId(listed);
      if (id) expect(e.proficiencies.tools).toContain(id);
      else {
        const pools = pending(e, 'tool').map(c =>
          (c.definition.pool as { id: string }[]).map(o => ALL_TOOLS.find(t => t.id === o.id)!.category),
        );
        expect(pools.some(p => p.every(c => c === GROUPS[listed]))).toBe(true);
      }
    }
  });
});

describe('a tool of the background the character already has', () => {
  it("is only the 2014 rules' doing", () => {
    const e = { ...makeEmptyEntity('bg-test'), rulesetId: 'dnd5e-2024' as RulesetId };
    const rogue = recomputeDerived(acquireClass(e, cls('rogue'), rules), rules);
    expect(pending(swapBackground(rogue, bg('criminal_2024'), rules), 'tool')).toHaveLength(0);
  });
});

describe('a homebrew background', () => {
  const draft = {
    name: 'Tinker',
    skills: [],
    toolProfs: ["Smith's Tools", 'Clockwork Kit'],
    languages: 'Dwarvish, Old Gearish',
    equipmentNote: '',
    features: [],
  };
  const made = { ...compileBackgroundFields(draft, 'hb_tinker'), srd: false } as unknown as Background;

  it('gives its tools and languages, one the app has never heard of too', () => {
    const e = swapBackground(makeEmptyEntity('bg-test'), made, rules);
    expect(e.proficiencies.tools).toEqual(['smiths_tools', 'Clockwork Kit']);
    expect(e.proficiencies.languages).toEqual(['dwarvish', 'old_gearish']);
  });

  it('made before languages were given still gives them', () => {
    const old = { ...made, languages: undefined, features: backgroundGeneratedFeatures(draft, 'hb_tinker') };
    expect(swapBackground(makeEmptyEntity('bg-test'), old, rules).proficiencies.languages).toEqual(['dwarvish', 'old_gearish']);
  });
});
