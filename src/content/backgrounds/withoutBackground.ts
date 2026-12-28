import { revokeEntitlementsFromChoice, revokeResourceSource } from '../../engine/entitlements';
import { revokeBackgroundOriginFeat } from '../../engine/levelingBackground';
import { type Background, BACKGROUND_CHOICE_PREFIX, type Entity } from '../../engine/types';
import { reopenEquipmentChoice } from '../items/equipmentDisplay';
import { backgroundSkillGrants } from './backgroundBrowse';

/** The character before they took their background, its picks and its kit too: for choosing another one while the character is made.
 *  `bg` is undefined when its record is gone. */
export function withoutBackground(entity: Entity, bg: Background | undefined): Entity {
  const isPick = (c: Entity['choices'][number]) => c.definition.id.startsWith(BACKGROUND_CHOICE_PREFIX);
  let updated = revokeBackgroundOriginFeat(entity);
  for (const c of updated.choices.filter(isPick)) updated = revokeEntitlementsFromChoice(reopenEquipmentChoice(updated, c.id), c.id);
  const skills = { ...updated.skills.skills };
  for (const key of bg ? backgroundSkillGrants(bg) : []) if (skills[key]) skills[key] = { ...skills[key], trained: false };
  return revokeResourceSource(
    {
      ...updated,
      features: updated.features.filter(f => f.source.kind !== 'background'),
      skills: { skills },
      choices: updated.choices.filter(c => !isPick(c)),
    },
    'background',
    entity.identity.backgroundId,
  );
}
