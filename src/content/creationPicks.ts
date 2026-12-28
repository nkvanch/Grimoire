// What was picked in each step of creation, by name: the hub's rows and the finished "Feature Picks" step read it.
import { getInfusion } from './runtimeRules';
import { languageName, skillName, toolById } from './vocabulary';
import { isFeaturePick, readCreationPicks } from './creationProgress';
import { lookupSpell, splitSelection } from '../engine/prerequisites';
import { selectionLabel } from '../engine/levelingPoolChoices';
import { eligibleMasteryWeapons, masteredWeaponIds } from '../engine/weaponMastery';
import type { ChoiceOption, ChoiceState, Entity, Feature } from '../engine/types';

const poolOf = (choice: ChoiceState): ChoiceOption[] => (Array.isArray(choice.definition.pool) ? choice.definition.pool : []);
const spellName = (id: string): string => lookupSpell(id)?.name ?? id;
const featNames = (entity: Entity): string[] => entity.features.filter(f => f.source.kind === 'feat').map(f => f.name);

/** An ability improvement's own record of itself: "str+1,dex+1" or "feat:alert". */
function improvementName(entity: Entity, selection: string): string {
  if (selection.startsWith('feat:')) {
    const id = selection.slice('feat:'.length);
    return entity.features.find(f => f.source.kind === 'feat' && f.source.refId === id)?.name ?? id.replace(/_/g, ' ');
  }
  if (selection === 'no_change') return 'No change';
  return selection
    .split(',')
    .map(part => part.replace(/^(\w+)(\+\d+)$/, (_, ability: string, by: string) => `${by} ${ability.toUpperCase()}`))
    .join(', ');
}

function pickName(entity: Entity, choice: ChoiceState, selection: string): string {
  switch (choice.definition.kind) {
    case 'skill':
    case 'expertise':
      return skillName(selection);
    case 'tool':
      return toolById(selection)?.name ?? selection;
    case 'language':
      return languageName(selection);
    case 'spell':
      return spellName(selection);
    case 'infusion':
      return getInfusion(selection)?.name ?? selection;
    case 'asi':
      return improvementName(entity, selection);
    default:
      return selectionLabel(poolOf(choice), selection);
  }
}

/** The names picked in a made choice. */
export const pickNames = (entity: Entity, choice: ChoiceState): string[] =>
  choice.resolved ? choice.selections.map(s => pickName(entity, choice, s)) : [];

/** The picks of a made feature or infusion choice, with their texts. */
export function pickTexts(entity: Entity, choice: ChoiceState): { name: string; description: string }[] {
  const names = pickNames(entity, choice);
  return names.map((name, i) => {
    const { optionId } = splitSelection(choice.selections[i]);
    const text =
      choice.definition.kind === 'infusion'
        ? getInfusion(optionId)?.description
        : (poolOf(choice).find(o => o.id === optionId)?.value as Feature | undefined)?.description;
    return { name, description: text ?? '' };
  });
}

/** Everything picked in one row of the creation hub (its section key), by name. */
export function picksOfSection(entity: Entity, section: string): string[] {
  const of = (kind: (c: ChoiceState) => boolean) => entity.choices.filter(kind).flatMap(c => pickNames(entity, c));
  switch (section) {
    case 'scores':
      return Object.entries(entity.stats).map(([ability, score]) => `${ability.toUpperCase()} ${score}`);
    case 'weapon_mastery': {
      const names = new Map(eligibleMasteryWeapons(entity).map(w => [w.id, w.name]));
      return masteredWeaponIds(entity).map(id => names.get(id) ?? id);
    }
    case 'spells': {
      const own = readCreationPicks(entity);
      return [...of(c => c.definition.kind === 'spell'), ...[...own.cantrips, ...own.spells].map(spellName)];
    }
    case 'feats':
      return featNames(entity);
    case 'skills':
      return of(c => c.definition.kind === 'skill');
    case 'features':
      return of(isFeaturePick);
    default:
      return of(c => c.definition.kind === section);
  }
}
