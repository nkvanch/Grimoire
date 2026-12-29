// Raising the cap during an improvement, through the picker's own steps (useAsiFeatChoice): the cap dialog offers "Raise the cap to N"
// beside Overrule; its warning comes first; confirming saves rules of the character's own and applies the improvement under them.
jest.mock('../../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([]),
  saveCustomRuleProfile: jest.fn(() => Promise.resolve()),
  deleteCustomRuleProfile: jest.fn(),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Alert as RNAlert } from 'react-native';
import { useAsiFeatChoice } from '../asiFeatPicker/useAsiFeatChoice';
import { makeEmptyEntity, DEFAULT_RULES } from '../../engine/defaults';
import { useCustomRuleProfileStore } from '../../store/customRuleProfileStore';
import { useCharacterStore } from '../../store/characterStore';
import { RULESETS } from '../../content/rulesets';
import type { ChoiceState, Entity, RulesetId } from '../../engine/types';

type Api = ReturnType<typeof useAsiFeatChoice>;
type Button = { text?: string; onPress?: () => void };

function Harness({
  entity,
  onResolved,
  apiRef,
  shown,
}: {
  entity: Entity;
  shown?: Entity['stats'];
  onResolved: (e: Entity, label?: string) => void;
  apiRef: { current?: Api };
}) {
  apiRef.current = useAsiFeatChoice({
    entity,
    choice: { id: 'c1' } as ChoiceState,
    rules: { ...DEFAULT_RULES, maxAbilityScore: 20 },
    onResolved,
    featOnly: false,
    ruleAsiMode: 'either' as never,
    requireBoth: false,
    allFeats: [],
    prereqById: {},
    effectiveStats: shown ?? entity.stats,
    maxScore: 20,
    setSearch: () => {},
  });
  return null;
}

it('raises the cap for this character, after the warning, and applies the improvement under its own rules', async () => {
  useCharacterStore.setState({ characters: [] } as never);
  const start = useCustomRuleProfileStore.getState().profiles.length;
  const base = makeEmptyEntity('tess');
  const tess: Entity = {
    ...base,
    identity: { ...base.identity, name: 'Tess' },
    rulesetId: 'dnd5e-2014' as RulesetId,
    stats: { ...base.stats, str: 20 },
  };
  const alerts: { title: string; message?: string; buttons: Button[] }[] = [];
  jest.spyOn(RNAlert, 'alert').mockImplementation((title, message, buttons) => {
    alerts.push({ title, message, buttons: buttons ?? [] });
  });
  const resolved = jest.fn();
  const api: { current?: Api } = {};
  await act(async () => {
    TestRenderer.create(<Harness entity={tess} onResolved={resolved} apiRef={api} />);
  });
  await act(async () => {
    api.current!.setMode('+2');
    api.current!.setFirst('str');
  });
  await act(async () => {
    api.current!.handleApply();
  });
  expect(alerts[0].title).toBe('Past the ability cap');
  // the score the improvement would give, as the desktop words it ("STR 22: the cap at this table is 20.")
  expect(alerts[0].message).toMatch(/^STR 22: the cap at this table is 20\. Raise the cap to 22 for this character from now on/);
  expect(alerts[0].buttons.map(b => b.text)).toEqual(['Cancel', 'Raise the cap to 22', 'Overrule']);

  await act(async () => {
    alerts[0].buttons[1].onPress!();
  });
  const name = `${RULESETS['dnd5e-2014'].name}, ability cap 22`;
  expect(alerts[1].title).toBe('Raise the cap: rules of its own');
  expect(alerts[1].message).toContain(`Tess moves out of those preset rules onto rules of its own, "${name}"`);
  expect(resolved).not.toHaveBeenCalled(); // nothing happens before the warning is confirmed

  await act(async () => {
    alerts[1].buttons[1].onPress!();
  });
  const saved = useCustomRuleProfileStore.getState().profiles;
  expect(saved).toHaveLength(start + 1);
  const mine = saved.find(p => p.name === name)!;
  expect(mine.rules.maxAbilityScore).toBe(22);
  const [updated, label] = resolved.mock.calls[0] as [Entity, string];
  expect(updated.stats.str).toBe(22);
  expect(updated.customRuleProfileId).toBe(mine.id);
  expect(label).toBe(`Ability cap raised from 20 to 22, moving to "${name}"; ability scores raised`);
});

it('does not ask about a score an item gives: only the own score counts, as in the engine', async () => {
  const base = makeEmptyEntity('tess');
  const tess: Entity = { ...base, stats: { ...base.stats, int: 15 } };
  const alert = jest.spyOn(RNAlert, 'alert').mockClear();
  const resolved = jest.fn();
  const api: { current?: Api } = {};
  await act(async () => {
    TestRenderer.create(<Harness entity={tess} shown={{ ...tess.stats, int: 19 }} onResolved={resolved} apiRef={api} />);
  });
  await act(async () => {
    api.current!.setMode('+2');
    api.current!.setFirst('int');
  });
  await act(async () => {
    api.current!.handleApply();
  });
  expect(alert).not.toHaveBeenCalled();
  expect((resolved.mock.calls[0] as [Entity])[0].stats.int).toBe(17);
});
