// The death save roller on the sheet (audit 2026-12-08, finding 3): a natural 20 wrote 1 HP and then, in the same press, a second
// update built from the copy the screen still held put HP back to 0. The parent here hands the section its callbacks the way
// TabCharacter does: each one builds on the character of the render it was made in.
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { makeEmptyEntity, DEFAULT_RULES } from '../../../engine/defaults';
import { recomputeDerived } from '../../../engine/pipeline';
import { setRandomSource } from '../../../engine/dice';
import { DeathSavesSection } from '../DeathSavesSection';
import type { Entity } from '../../../engine/types';

const rules = { ...DEFAULT_RULES };

function dying(saves: { successes: number; failures: number }): Entity {
  const e = makeEmptyEntity('ds');
  return {
    ...e,
    resources: { ...e.resources, hp: { current: 0, maximum: 12, temp: 0 }, deathSaves: { ...saves, stable: saves.successes >= 3 } },
  };
}

function setup(initial: Entity) {
  let entity = recomputeDerived(initial, rules);
  let renderer!: TestRenderer.ReactTestRenderer;
  const install = (next: Entity) => {
    entity = next;
    act(() => {
      renderer.update(element());
    });
  };
  const element = () => {
    const shown = entity;
    return <DeathSavesSection entity={shown} rules={rules} saves={shown.resources.deathSaves} onEntityUpdate={install} />;
  };
  act(() => {
    renderer = TestRenderer.create(element());
  });
  const press = (label: string) => {
    const btn = renderer.root.findAll(
      n => typeof n.props.onPress === 'function' && n.findAll(c => c.children.includes(label)).length > 0,
    )[0];
    if (!btn) throw new Error(`no button "${label}"`);
    act(() => {
      btn.props.onPress();
    });
  };
  const text = () => JSON.stringify(renderer.toJSON());
  return {
    press,
    text,
    getEntity: () => entity,
    unmount: () =>
      act(() => {
        renderer.unmount();
      }),
  };
}

describe('DeathSavesSection', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    setRandomSource(Math.random);
    jest.useRealTimers();
  });

  it('a natural 20 leaves the character at 1 HP with both counters cleared', () => {
    setRandomSource(() => 0.999); // d20 comes up 20
    const t = setup(dying({ successes: 1, failures: 2 }));
    t.press('🎲 Roll');
    expect(t.getEntity().resources.hp.current).toBe(1);
    expect(t.getEntity().resources.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    t.unmount();
  });

  it('three successes say stable at 0 HP, not 1 HP', () => {
    const t = setup(dying({ successes: 2, failures: 0 }));
    t.press('✔ Success');
    expect(t.getEntity().resources.hp.current).toBe(0);
    expect(t.text()).toContain('Stable at 0 HP');
    expect(t.text()).not.toContain('1 HP');
    t.unmount();
  });
});
