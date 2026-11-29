// Decision 8 of 2026-11-25: a picker marks an option a campaign the character is in does not allow, before it is taken, and the
// option stays takeable (the desktop's ChoicePanel and lists). Shown on the shared feat row, which every feat picker uses.
jest.mock('../db/packRegistryRepo', () => ({
  ...jest.requireActual('../db/packRegistryRepo'),
  loadInstalledPacks: jest.fn(() => Promise.resolve([])),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { FeatRow } from '../components/asiFeatPicker/FeatRow';
import { useCampaignStore } from '../store/campaignStore';
import { useInstalledPacks } from '../store/campaignPackPolicy';
import { makeEmptyEntity } from '../engine/defaults';
import type { Feat } from '../engine/types';

const REFUSAL = 'Not allowed by "Curse": from Forbidden, which Curse does not allow';
const feat = { id: 'dark_gift', name: 'Dark Gift', description: 'A gift.' } as Feat;

function rowFor(characterId: string) {
  const entity = makeEmptyEntity(characterId, 'character');
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <FeatRow
        f={feat}
        selected={false}
        prereq={undefined}
        homebrewFeatIds={new Set(['dark_gift'])}
        entity={entity}
        featAbility={null}
        setFeatAbility={() => undefined}
        featSkills={{}}
        setFeatSkills={() => undefined}
        effectiveStats={entity.stats}
        maxScore={20}
        canApply={() => true}
        onFeatTap={() => undefined}
        commitFeat={() => undefined}
      />,
    );
  });
  const text = JSON.stringify(r.toJSON());
  const pressable = r.root.findAll(n => typeof n.props.onPress === 'function' && n.props.disabled !== true).length > 0;
  act(() => r.unmount());
  return { text, pressable };
}

beforeEach(() => {
  useCampaignStore.setState({ campaigns: [{ id: 'c1', name: 'Curse', characterIds: ['aria'], bannedPackIds: ['p'] }] } as never);
  useInstalledPacks.setState({ packs: [{ id: 'p', name: 'Forbidden', importedAt: 0, itemRefs: [{ type: 'feat', id: 'dark_gift' }] }] });
});

it('marks a feat the character’s campaign does not allow, and leaves it takeable', () => {
  const aria = rowFor('aria');
  expect(aria.text).toContain(JSON.stringify(REFUSAL).slice(1, -1)); // the rendered tree is JSON, its quotes escaped
  expect(aria.pressable).toBe(true);
});

it('says nothing for a character in no such campaign', () => {
  expect(rowFor('bob').text).not.toContain('Not allowed');
});
