// The spells a species trait casts without a slot ("At 3rd level you can cast Faerie Fire once with this trait"): each is a card of its own
// with a use of its own, and it is off until the character has the level.
import { castingAction } from '../../engine/castingAction';
import type { Ability, Feature } from '../../engine/types';
import { ABILITY_NAMES } from '../abilityBonuses';
import { activation, feature } from '../homebrewPack/helpers';
import { FULL_SPELL_LIBRARY } from '../spells/index';

/** `castAt`: the slot level it is cast as, where the trait names a higher one than the spell's own. */
export type TraitSpell = { spell: string; level?: number; castAt?: number; atWill?: true };

/** `ability`: null where the player chooses Intelligence, Wisdom or Charisma. The ids start with the trait's: what replaces the trait replaces them. */
export function traitSpells(trait: { id: string; name: string; refId: string }, ability: Ability | null, spells: TraitSpell[]): Feature[] {
  return spells.map(({ spell: spellId, level = 1, castAt, atWill }) => {
    const spell = FULL_SPELL_LIBRARY.find(s => s.id === spellId);
    if (!spell) throw new Error(`${trait.id}: no spell "${spellId}"`);
    const id = `${trait.id}_${spellId}`;
    const name = `${spell.name} (${trait.name})`;
    return feature({
      id,
      name,
      level,
      source: { kind: 'race', refId: trait.refId },
      description: `You can cast ${spell.name} with this trait${castAt ? ` as a level ${castAt} spell` : ''}, without a spell slot, ${atWill ? 'as often as you like' : 'once per long rest'}. ${
        ability
          ? `${ABILITY_NAMES[ability]} is your spellcasting ability for it.`
          : 'You choose Intelligence, Wisdom or Charisma as your spellcasting ability for it.'
      }`,
      activation: activation(castingAction(spell.castingTime), {
        ...(atWill ? {} : { resource: `${id}_use` }),
        range: spell.range,
        target: 'single',
      }),
      abilityEffects: [{ type: 'cast_spell', spellId }],
      resources: atWill ? undefined : [{ resourceId: `${id}_use`, name, maximum: 1, recharge: 'long_rest' }],
    });
  });
}
