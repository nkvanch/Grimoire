import { raceGives } from '../raceBrowse';
import type { Feature, Race } from '../../../engine/types';

const trait = (more: Partial<Feature>) => ({ id: 't', name: 'T', effects: [], ...more }) as unknown as Feature;

it('a species whose trait casts a spell by itself gives spells', () => {
  const casts = trait({ abilityEffects: [{ type: 'cast_spell', spellId: 'jump' }] });
  const parts = (features: Feature[], more: object = {}) => [{ features, ...more }] as unknown as Race[];
  expect(raceGives(parts([casts]))).toEqual(['spells']);
  expect(raceGives(parts([], { ancestryChoice: { prompt: '', options: [{ id: 'a', name: 'A', blurb: '', features: [casts] }] } }))).toEqual(
    ['spells'],
  );
  expect(raceGives(parts([trait({})]))).toEqual([]);
});
