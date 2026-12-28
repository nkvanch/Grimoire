// The Abilities tab, the printed sheet and the text export show the numbers the app rolls with: half proficiency, bonuses from
// items to one skill or to every save, and the speed after conditions (audit 2026-12-28, findings 1 and 15).
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TabAbilities } from '../components/sheet/TabAbilities';
import { buildSheetModel } from '../io/characterSheetPdf';
import { buildCharacterMarkdown } from '../io/exportText';
import { EntityAdapter } from '../store/sessionEntityAdapter';
import { useCharacterStore } from '../store/characterStore';
import { skillCheckBonus } from '../engine/skillCheck';
import { recomputeDerived } from '../engine/pipeline';
import { DEFAULT_RULES, makeEmptyEntity } from '../engine/defaults';
import type { Effect, Entity, FeatureInstance } from '../engine/types';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const feature = (id: string, effects: Partial<Effect>[]): FeatureInstance =>
  ({ id, name: id, description: '', source: { kind: 'item', refId: id }, isActive: true, effects }) as unknown as FeatureInstance;

function bard(): Entity {
  const e = makeEmptyEntity('bard');
  return recomputeDerived(
    {
      ...e,
      identity: { ...e.identity, level: 5, classId: 'bard' },
      proficiencies: { ...e.proficiencies, savingThrows: ['dex'] },
      features: [
        feature('jack_of_all_trades', []),
        feature('boots', [{ type: 'stat_modifier', target: 'skill.stealth', operation: 'add', value: 5 }]),
        feature(
          'cloak',
          ['str', 'dex', 'con', 'int', 'wis', 'cha'].map(a => ({
            type: 'stat_modifier',
            target: `savingThrows.${a}`,
            operation: 'add',
            value: 1,
          })),
        ),
        feature('held', [{ type: 'stat_modifier', target: 'speed', operation: 'set', value: 0 }]),
      ],
    },
    DEFAULT_RULES,
  );
}
const name = (_: string, id: string) => id;

describe('every place that shows a skill, a save or the speed', () => {
  const d = bard();
  it('stands on a character whose numbers a plain sum gets wrong', () => {
    expect([
      skillCheckBonus(d, 'stealth', 'dex'),
      skillCheckBonus(d, 'arcana', 'int'),
      d.derived.savingThrows.dex,
      d.derived.speed,
    ]).toEqual([6, 1, 4, 0]);
  });

  it('the Abilities tab', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(
        <SafeAreaProvider initialMetrics={metrics}>
          <TabAbilities entity={d} rules={DEFAULT_RULES} isDm={false} campaignId="" deviceId="" onEntityUpdate={() => undefined} />
        </SafeAreaProvider>,
      );
    });
    const t = r.root.findAllByType(Text).map(x => [x.props.children].flat().join(''));
    expect([t[t.lastIndexOf('Stealth') + 2], t[t.lastIndexOf('Arcana') + 2]]).toEqual(['+6', '+1']);
    act(() => r.unmount());
  });

  it('the printed sheet', () => {
    const m = buildSheetModel(d, name);
    expect(['Stealth', 'Arcana'].map(n => m.skills.find(s => s.name === n)!.mod)).toEqual(['+6', '+1']);
    expect(m.abilities.map(a => a.save)).toEqual(['+1', '+4', '+1', '+1', '+1', '+1']);
  });

  it('the text of the character', () => {
    const md = buildCharacterMarkdown(d, name);
    expect(md).toContain('**Stealth** (DEX) +6');
    expect(md).toContain('**Arcana** (INT) +1');
    expect(md).toContain('**Dexterity** +4');
    expect(md).toContain('**Speed** 0 ft');
  });

  it('what a room tells the DM about the speed', () => {
    useCharacterStore.setState({ characters: [d] });
    expect(new EntityAdapter(d.id).vitals().speed).toBe(0);
  });
});
