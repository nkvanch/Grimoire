// ============================================================================
// FILE: src/content/subclasses/cleric.ts
// Cleric subclasses: Life, Light, Arcana, Death, Forge, Grave, Knowledge,
// Nature, Order, Peace, Tempest, Trickery, Twilight, War, plus four deferred
// reflavors (Zeal, Solidarity, Strength) built for Magic: The
// pantheon — non-official either way, srd: false throughout.
// ============================================================================
import { ClassProgression } from '../../engine/types';
import { withReadySpells } from './ownSpells';

export type SubclassProgression = ClassProgression & { name: string };

// ── Life Domain ───────────────────────────────────────────────────────────────

export const lifeDomainProgression: SubclassProgression = {
  classId: 'cleric',
  name: 'Life Domain',
  srd: true,
  entries: withReadySpells({
    1: ['bless', 'cure_wounds'], 3: ['lesser_restoration', 'spiritual_weapon'], 5: ['beacon_of_hope', 'revivify'],
    7: ['death_ward', 'guardian_of_faith'], 9: ['mass_cure_wounds', 'raise_dead'],
  }, [
    {
      level: 1, hpDie: 8, choices: [],
      grants: [
        { kind: 'feature', value: { id: 'life_domain_proficiency', name: 'Bonus Proficiency', description: 'Proficiency with heavy armor.', source: { kind: 'subclass', refId: 'life_domain' }, level: 1, effects: [], actions: [], choices: [], passive: true } },
        { kind: 'feature', value: { id: 'disciple_of_life', name: 'Disciple of Life', description: 'Healing spells are more effective: whenever you use a spell of 1st level or higher to restore HP to a creature, regain additional HP equal to 2 + the spell\'s level.', source: { kind: 'subclass', refId: 'life_domain' }, level: 1, effects: [], actions: [], choices: [], passive: true } },
      ],
    },
    {
      level: 2, hpDie: 8, choices: [],
      grants: [
        { kind: 'feature', value: { id: 'preserve_life', name: 'Channel Divinity: Preserve Life', description: 'Restore HP to any number of creatures within 30 feet, distributing up to 5× your cleric level in HP. Can\'t bring a creature above half its HP maximum.', source: { kind: 'subclass', refId: 'life_domain' }, level: 2, actions: [], choices: [], passive: false, effects: [],
          activation: { actionType: 'action', resourceCost: { resourceId: 'channel_divinity_pool', quantity: 1 }, range: '30 feet', target: 'area', requiresSave: null },
          abilityEffects: [],
        } },
      ],
    },
    {
      level: 6, hpDie: 8, choices: [],
      grants: [
        { kind: 'feature', value: { id: 'blessed_healer', name: 'Blessed Healer', description: 'When you cast a healing spell of 1st level or higher on another creature, you regain HP equal to 2 + the spell\'s level.', source: { kind: 'subclass', refId: 'life_domain' }, level: 6, effects: [], actions: [], choices: [], passive: true } },
      ],
    },
    {
      level: 8, hpDie: 8, choices: [],
      grants: [
        { kind: 'feature', value: { id: 'divine_strike_life', name: 'Divine Strike', description: 'Once per turn, deal an extra 1d8 radiant damage to one creature with a weapon attack (2d8 at level 14).', source: { kind: 'subclass', refId: 'life_domain' }, level: 8, effects: [], actions: [], choices: [], passive: false,
          activation: { actionType: 'free', resourceCost: null, range: '5 feet', target: 'single', requiresSave: null },
          abilityEffects: [{ type: 'damage', dice: '1d8', diceByLevel: [{ level: 14, dice: '2d8' }], damageType: 'radiant' }],
        } },
      ],
    },
    {
      level: 17, hpDie: 8, choices: [],
      grants: [
        { kind: 'feature', value: { id: 'supreme_healing', name: 'Supreme Healing', description: 'Instead of rolling dice for healing spells, use the maximum result for each die.', source: { kind: 'subclass', refId: 'life_domain' }, level: 17, effects: [], actions: [], choices: [], passive: true } },
      ],
    },
  ]),
};

export const CLERIC_SUBCLASSES: SubclassProgression[] = [
  lifeDomainProgression,
];
