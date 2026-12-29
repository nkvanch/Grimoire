import type { FeatureActivation } from './types';

/** What casting takes in a turn, from the spell's casting time ("1 bonus action", "1 reaction, which you take when ..."). */
export function castingAction(castingTime: string): FeatureActivation['actionType'] {
  return castingTime.includes('bonus action') ? 'bonus_action' : castingTime.includes('reaction') ? 'reaction' : 'action';
}
