// A question with as many answers as the character has weapons or castings is asked in the app's own list: Android's alert shows three
// buttons and drops the rest, "Cancel" with them (audit 2026-12-28, finding 2).
jest.mock('../../../content/spellRepo', () => jest.requireActual('../../../content/spellRepo.ts'));

import fs from 'fs';
import path from 'path';
import React from 'react';
import { Alert } from 'react-native';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DEFAULT_RULES, makeEmptyEntity } from '../../../engine/defaults';
import { acquireClass, levelUpClass } from '../../../engine/leveling';
import { recomputeDerived } from '../../../engine/pipeline';
import { getProgressionForClass } from '../../../content/classes/progressions';
import { ALL_CHAR_CLASSES } from '../../../content/classes';
import { TabActions } from '../TabActions';
import { ActionCardRow } from '../ActionCardRow';
import type { ActionCard, Entity } from '../../../engine/types';

const rules = { ...DEFAULT_RULES, hpMode: 'max' as const };
const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let r: TestRenderer.ReactTestRenderer;
const show = (el: React.ReactElement) =>
  act(() => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>);
  });
const texts = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : texts(c))).join('');
const button = (re: RegExp) => r.root.findAll(n => typeof n.props.onPress === 'function' && re.test(texts(n))).pop();
const press = (re: RegExp) => {
  const b = button(re);
  if (!b) throw new Error(`no button ${re}`);
  act(() => {
    b.props.onPress();
  });
};
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
beforeEach(() => alert.mockClear());
afterEach(() => act(() => r.unmount()));

const WEAPONS = ['longsword', 'battleaxe', 'warhammer', 'morningstar', 'greatsword'];
function fighter(): Entity {
  const cls = ALL_CHAR_CLASSES.find(c => c.id === 'fighter')!;
  let e = acquireClass(makeEmptyEntity('f'), cls, rules);
  for (let i = 2; i <= 5; i++) e = levelUpClass(e, 'fighter', getProgressionForClass(cls), rules, cls);
  const equipped = WEAPONS.map((itemId, i) => ({ id: `w${i}`, itemId, quantity: 1, attuned: false, features: [] }));
  return recomputeDerived({ ...e, inventory: { ...e.inventory, equipped } }, rules);
}

it('the attack question lists every weapon and can be cancelled', () => {
  let entity = fighter();
  const update = jest.fn((e: Entity) => {
    entity = e;
  });
  show(<TabActions entity={entity} rules={rules} onEntityUpdate={update} />);
  press(/⚔️ Attack/);
  expect(alert).not.toHaveBeenCalled();
  expect(texts(r.root)).toContain('Attack 1 of 2');
  const list = r.root.findAll(n => n.props.testID === 'choice-option' && typeof n.type === 'string').map(texts);
  expect(list).toEqual(entity.actionCards!.filter(c => c.isWeaponAttack && c.activation.actionType === 'action').map(c => c.name));
  expect(list.length).toBeGreaterThan(3);
  press(/^Cancel$/);
  expect(texts(r.root)).not.toContain('Attack 1 of 2');
  expect(update).not.toHaveBeenCalled();
  press(/⚔️ Attack/);
  press(new RegExp(`^${list[4]}$`));
  expect(update).toHaveBeenCalledTimes(1);
});

it('a spell that can be cast in four ways offers all four', () => {
  const e = fighter();
  const card = {
    ...e.actionCards![0],
    name: 'Light',
    ritualEligible: false,
    spellCastingContexts: ['a', 'b', 'c', 'd'].map(id => ({
      contextKey: id,
      sourceKind: 'class',
      sourceId: id,
      classId: id,
      castingAbility: 'int',
      legal: true,
      ritualLegal: false,
    })),
  } as unknown as ActionCard;
  show(<ActionCardRow card={card} entity={e} onUse={jest.fn()} />);
  press(/^Use$/);
  expect(alert).not.toHaveBeenCalled();
  expect(r.root.findAll(n => n.props.testID === 'choice-option' && typeof n.type === 'string')).toHaveLength(4);
});

it('no alert builds its buttons from a list', () => {
  const root = path.resolve(__dirname, '../../../..');
  const files = ['app', 'src']
    .flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true }).map(f => path.join(root, d, String(f))))
    .filter(f => /\.tsx?$/.test(f) && !f.includes('__tests__'));
  expect(files.length).toBeGreaterThan(300);
  const call = (text: string, from: number) => {
    // the text of one call, up to its own closing bracket
    let depth = 0;
    for (let i = from; i < text.length; i++) {
      if (text[i] === '(') depth++;
      if (text[i] === ')' && --depth === 0) return text.slice(from, i);
    }
    return '';
  };
  const bad = files.filter(f => {
    const text = fs.readFileSync(f, 'utf8');
    return [...text.matchAll(/Alert\.alert(?=\()/g)].some(m => /\.\.\.[\w.]+\.map\(/.test(call(text, m.index + m[0].length)));
  });
  expect(bad.map(f => path.relative(root, f))).toEqual([]);
});
