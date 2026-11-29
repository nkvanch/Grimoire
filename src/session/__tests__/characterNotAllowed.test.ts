// Decision 8 of 2026-11-25 (CONTRACTS.md): a player's report may carry `notAllowed`, what the character holds that the room's linked
// campaign does not allow, worked out by the player's app from the policy the room sends. A notice for the DM, never a refusal; the DM's
// and the player's own, like rulesetId; another player's view leaves it out.
import { newRig, addDm, addPlayer, seedPrep } from '../testing/harness';
import type { CampaignPolicy } from '../../engine/campaignCompatibility';

const BLADE = { type: 'item', id: 'cursed_blade', name: 'Cursed Blade' };

describe('player.report_character with notAllowed', () => {
  it('is worked out against the linked campaign, reported again when it is linked, and reaches the DM only', async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const alice = await addPlayer(rig, 'alice');
    const bob = await addPlayer(rig, 'bob');
    const seen: (CampaignPolicy | null)[] = [];
    Object.assign(alice.character!, {
      notAllowed: (policy: CampaignPolicy | null) => {
        seen.push(policy);
        return policy ? [BLADE] : [];
      },
    });
    alice.peer.reportCharacter();
    await rig.settle();
    expect(dm.peer.view!.characters.alice).not.toHaveProperty('notAllowed');

    await seedPrep(dm);
    await dm.peer.selectCampaign('camp-auto');
    await rig.settle();
    expect(seen.at(-1)?.campaignId).toBe('camp-auto');
    expect(dm.peer.view!.characters.alice.notAllowed).toEqual([BLADE]);
    expect(alice.peer.view!.characters.alice.notAllowed).toEqual([BLADE]);
    expect(bob.peer.partyView().find(c => c.participantId === 'alice')).not.toHaveProperty('notAllowed');
    expect(rig.net.receivedBy('bob').join('\n')).not.toContain('Cursed Blade');
  });

  it('a report that changes only the list is not a no-op', async () => {
    const rig = await newRig();
    const dm = await addDm(rig);
    const alice = await addPlayer(rig, 'alice');
    let rows = [BLADE];
    Object.assign(alice.character!, { notAllowed: () => rows });
    alice.peer.reportCharacter();
    await rig.settle();
    rows = [];
    const opId = alice.peer.reportCharacter()!;
    await rig.settle();
    expect(alice.peer.resultOf(opId)).toMatchObject({ status: 'applied' });
    expect(alice.peer.resultOf(opId)).not.toMatchObject({ reason: 'no-op' });
    expect(dm.peer.view!.characters.alice).not.toHaveProperty('notAllowed');
  });

  it.each([
    ['more than 64 rows', Array.from({ length: 65 }, (_, i) => ({ type: 'item', id: `i${i}`, name: `I${i}` }))],
    ['an empty name', [{ type: 'item', id: 'x', name: '' }]],
    ['a text over 200 characters', [{ type: 'item', id: 'x', name: 'n'.repeat(201) }]],
    ['not a list', { type: 'item' }],
  ])('a report with %s is refused as malformed', async (_what, notAllowed) => {
    const rig = await newRig();
    await addDm(rig);
    const alice = await addPlayer(rig, 'alice');
    const opId = alice.peer.sendRaw({
      kind: 'player.report_character',
      characterId: 'char_alice',
      revision: 99,
      summary: { name: 'Mira', hp: 10, maxHp: 10, ac: 14 },
      notAllowed: notAllowed as never,
    });
    await rig.settle();
    expect(alice.peer.resultOf(opId)).toMatchObject({ status: 'rejected', reason: 'malformed' });
  });
});
