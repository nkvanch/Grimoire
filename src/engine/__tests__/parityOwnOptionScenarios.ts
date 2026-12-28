// Infusions and class options people make, for the native-parity fixtures: what each draft is saved as, a pack that carries them as the
// app exports it, and a character that learns, infuses, picks and swaps with them. Pure data (no I/O).
import { infusionRecord, optionErrors, optionRecord, type OwnOptionDraft, type OwnOptionKind } from '../../content/homebrewOptionCompile';
import { INFUSION_RECORD, OPTION_RECORD } from '../../content/homebrewOptions';
import { createPackageContentPack } from '../backup';
import type { GenericDefinition } from '../genericDefinitions';
import type { ChoiceDefinition, DraftTrait, Entity } from '../types';
import { trait } from './parityHomebrewScenarios';
import { buildInfusionCases, type InfusionCase } from './parityInfusionScenarios';

type OwnOptionCase = { name: string; type: OwnOptionKind; id: string; draft: OwnOptionDraft };

const STYLES = 'fighter_fighting_style'; // the SRD 5.1 fighter's list

export function buildOwnOptionCases(): OwnOptionCase[] {
  const out: OwnOptionCase[] = [];
  const one = (type: OwnOptionKind, name: string, effect: Partial<DraftTrait>, over: Partial<OwnOptionDraft> = {}) => {
    const words = { name, description: ` ${name}, in words. `, minLevel: '', itemType: '', lists: [] as string[] };
    const id = name.trim().toLowerCase().replace(/\W+/g, '_');
    out.push({
      name: `${type === INFUSION_RECORD ? 'infusion' : 'option'}-${id}`,
      type,
      id,
      draft: { ...words, trait: trait('Effect', effect), ...over },
    });
  };
  const damage = { effectKind: 'stat_bonus', statTarget: 'this_weapon', statAmount: '1' } as const;
  one(INFUSION_RECORD, 'Biting Haft', damage, { minLevel: '2', itemType: 'weapon' });
  one(INFUSION_RECORD, 'Humming Shell', { effectKind: 'ac_bonus', acBonusAmount: '1' }, { minLevel: '6', itemType: ' armor ' });
  one(INFUSION_RECORD, 'Whispering Steel', {}, { itemType: 'any item' });
  one(INFUSION_RECORD, 'Waking Lamp', { atWill: true });
  one(INFUSION_RECORD, 'Too Far', { effectKind: 'resource_ability' }, { minLevel: '25' });
  one(OPTION_RECORD, 'Low Guard', { effectKind: 'ac_bonus', acBonusAmount: '1' }, { lists: [STYLES] });
  one(
    OPTION_RECORD,
    'Late Lesson',
    { effectKind: 'stat_bonus', statTarget: 'speed', statAmount: '5' },
    { lists: [STYLES, 'other_list'], minLevel: '5' },
  );
  one(OPTION_RECORD, 'Plain Words', {}, { lists: [STYLES] });
  one(OPTION_RECORD, 'No List', { limitedUse: true });
  one(OPTION_RECORD, ' ', {}, { lists: [STYLES] });
  return out;
}

export const runOwnOptionCase = ({ type, id, draft }: OwnOptionCase) => ({
  record: (type === INFUSION_RECORD ? infusionRecord : optionRecord)(draft, id),
  errors: optionErrors(type, draft),
});

/** The good ones, in a pack as the app exports it. */
export function ownOptionPack(): { records: GenericDefinition[]; text: string } {
  const records = buildOwnOptionCases()
    .map(runOwnOptionCase)
    .filter(r => r.errors.length === 0)
    .map(r => r.record);
  const homebrew = {
    races: [],
    subraces: [],
    classes: [],
    subclasses: [],
    items: [],
    spells: [],
    backgrounds: [],
    feats: [],
    features: [],
    monsters: [],
  };
  const pack = createPackageContentPack(homebrew, [], { name: 'Made at the table' }, null, 'test', records);
  return { records, text: JSON.stringify({ ...pack, createdAt: 0, modifiedAt: 0, packageId: 'pkg_own_options' }, null, 2) };
}

/** A character of the invented class that infuses, who also has a fighter's list to pick from. */
export function buildOwnOptionPlays(base: Entity, styles: ChoiceDefinition): InfusionCase[] {
  const learner = buildInfusionCases(base).find(c => c.name === 'weapon')!.entity;
  const list = { id: 'ch_style', definition: styles, grantedAt: 1, resolved: false, selections: [] };
  const entity = { ...learner, choices: [...learner.choices, list] };
  const pick = (ids: string[]) => ({ name: 'pick' as const, args: { choiceId: 'ch_style', ids } });
  const swap = (from: string, to: string) => ({ name: 'swapOption' as const, args: { choiceId: 'ch_style', from, to } });
  const defense = (styles.pool as { id: string }[]).find(o => o.id.includes('defense'))!.id;
  const swappable = JSON.parse(JSON.stringify(entity)) as Entity;
  swappable.choices[swappable.choices.length - 1].definition.replace = { timing: 'level_up', rule: '' };
  return [
    {
      name: 'learn-and-infuse',
      entity,
      ops: [
        { name: 'forget', args: { id: 'keen_edge' } },
        { name: 'learn', args: { id: 'biting_haft' } },
        { name: 'infuse', args: { itemId: 'longsword', instanceId: 'i-b', id: 'biting_haft' } },
      ],
    },
    { name: 'pick', entity, ops: [pick(['option_low_guard'])] },
    { name: 'pick-the-books-own', entity, ops: [pick([defense])] },
    // the refused pick changes nothing; what is done before it works out the character's numbers once
    { name: 'too-low-a-level', entity, ops: [{ name: 'forget', args: { id: 'keen_edge' } }, pick(['option_late_lesson'])] },
    {
      name: 'swap-in-and-out',
      entity: swappable,
      ops: [pick([defense]), swap(defense, 'option_low_guard'), swap('option_low_guard', 'option_plain_words')],
    },
  ];
}
