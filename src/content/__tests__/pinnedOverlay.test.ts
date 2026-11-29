// A pinned character's kept versions laid over the catalog while it is computed (content/pinnedOverlay.ts): every lookup by id inside
// sees them, nothing outside does, and a recompute of another character inside sees only its own.
import { itemRepo } from '../itemRepo';
import { spellRepo } from '../spellRepo';
import { officialClasses } from '../runtimeRules';
import { registerPinnedResolver, withPinned, withPinnedList, pinnedRecord } from '../pinnedOverlay';
import type { Entity } from '../../engine/types';

const pinnedOne = { id: 'pinned-one' } as unknown as Entity;
const other = { id: 'other' } as unknown as Entity;
const keptSword = { id: 'longsword', name: 'Longsword (as kept)' };
const keptSpell = { id: 'fire_bolt', name: 'Fire Bolt (as kept)', classes: ['wizard'] };
const keptFighter = { id: 'fighter', name: 'Fighter (as kept)' };
const keptGone = { id: 'old_class', name: 'A class no longer installed' };

beforeEach(() =>
  registerPinnedResolver(e =>
    e === pinnedOne
      ? new Map<string, unknown>([
          ['item:longsword', keptSword],
          ['spell:fire_bolt', keptSpell],
          ['class:fighter', keptFighter],
          ['class:old_class', keptGone],
        ])
      : null,
  ),
);
afterAll(() => registerPinnedResolver(null));

it('the item and spell repositories and the class list give the kept versions while the character is computed, and only then', () => {
  withPinned(pinnedOne, () => {
    expect(itemRepo.getItemSync('longsword')).toBe(keptSword);
    expect(spellRepo.getSpellSync('fire_bolt')?.name).toBe('Fire Bolt (as kept)');
    const classes = officialClasses();
    expect(classes.find(c => c.id === 'fighter')).toBe(keptFighter);
    expect(classes.find(c => c.id === 'old_class')).toBe(keptGone); // kept though no longer installed
    expect(withPinnedList('class', [{ id: 'wizard' }])).toEqual([{ id: 'wizard' }, keptFighter, keptGone]);
  });
  expect(itemRepo.getItemSync('longsword')).not.toBe(keptSword);
  expect(pinnedRecord('item', 'longsword')).toBeUndefined();
  expect(officialClasses().find(c => c.id === 'old_class')).toBeUndefined();
});

it('another character computed inside sees only its own versions, and the first gets its own back after', () => {
  withPinned(pinnedOne, () => {
    withPinned(other, () => expect(pinnedRecord('item', 'longsword')).toBeUndefined());
    expect(pinnedRecord('item', 'longsword')).toBe(keptSword);
  });
});
