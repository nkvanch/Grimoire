// Text and buttons cut or covered on a small screen with large text (seen on the emulator, 2026-12-24): the Back button of a
// page with nothing to show lay under the status bar, a condition read "blinde", and a name broke inside a word.
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { makeEmptyEntity } from '../../engine/defaults';
import { Fonts, Spacing } from '../../theme';
import { CombatantRow } from '../dm/CombatantRow';
import { PageNotice } from '../PageNotice';
import { styles as sheetStyles } from '../sheet/screen/sheetScreenStyles';
import { WholeWords } from '../WholeWords';

function render(element: React.ReactElement) {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(element);
  });
  return r;
}

it('a page with nothing to show keeps its Back button below the status bar', () => {
  const back = jest.fn();
  const r = render(<PageNotice text="Character not found." onBack={back} />);
  const top = StyleSheet.flatten((r.toJSON() as TestRenderer.ReactTestRendererJSON).props.style).paddingTop;
  expect(top).toBeGreaterThanOrEqual(Spacing.xl + 8);
  act(() => {
    r.root.find(n => typeof n.props.onPress === 'function').props.onPress();
  });
  expect(back).toHaveBeenCalled();
  expect(r.root.findAllByType(Text).map(t => t.props.children)).toContain('Character not found.');
});

it('a combatant in the fight shows the whole name of a condition', () => {
  const entity = makeEmptyEntity('c1');
  entity.conditions = [{ id: 'blinded', source: 'dm' }] as unknown as typeof entity.conditions;
  const entry = { entityId: 'c1', name: 'Aria', initiative: 0 } as unknown as React.ComponentProps<typeof CombatantRow>['entry'];
  const r = render(<CombatantRow entry={entry} entity={entity} isCurrent={false} onPress={() => {}} />);
  expect(r.root.findAllByType(Text).map(t => t.props.children)).toContain('blinded');
});

describe('a name in a narrow place', () => {
  const laidOut = (r: TestRenderer.ReactTestRenderer, ...lines: string[]) =>
    act(() => {
      r.root.findByType(Text).props.onTextLayout({ nativeEvent: { lines: lines.map(text => ({ text })) } });
    });
  const size = (r: TestRenderer.ReactTestRenderer) => StyleSheet.flatten(r.root.findByType(Text).props.style).fontSize;

  it('is written smaller while a line ends inside a word, and stops at the smallest size', () => {
    const r = render(<WholeWords style={{ fontSize: 20 }}>Aria Stonewall</WholeWords>);
    laidOut(r, 'Aria St', 'onewall');
    expect(size(r)).toBeLessThan(20);
    for (let i = 0; i < 20; i++) laidOut(r, 'Aria St', 'onewall');
    expect(size(r)).toBeCloseTo(12);
  });

  it('keeps its size when the lines end between words or after a hyphen', () => {
    const r = render(<WholeWords style={{ fontSize: 20 }}>Aria Al-Zahra</WholeWords>);
    laidOut(r, 'Aria ', 'Al-', 'Zahra');
    expect(size(r)).toBe(20);
  });

  // AppText picks the face by size, so a title written smaller fell into the text face
  it('keeps the heading face on the sheet however small it is written', () => {
    expect(StyleSheet.flatten(sheetStyles.charName).fontFamily).toBe(Fonts.display);
  });
});
