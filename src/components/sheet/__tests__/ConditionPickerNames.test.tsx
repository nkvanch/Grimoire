// Add Condition on the sheet showed the condition's id: the list said "blinded" and the next step "How long — blinded?"
// (found 2026-12-13 on the emulator). Both now show the condition's name.
import React from 'react';
import TestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { ConditionPickerModal } from '../character/ConditionPickerModal';

function texts(pendingConditionId: string | null): string[] {
  const noop = () => {};
  let r!: TestRenderer.ReactTestRenderer;
  TestRenderer.act(() => {
    r = TestRenderer.create(
      <ConditionPickerModal
        condModal
        closeConditionFlow={noop}
        pendingConditionId={pendingConditionId}
        condSearch=""
        setCondSearch={noop}
        filteredConds={[{ id: 'blinded', name: 'Blinded' }]}
        setPendingConditionId={noop}
        onAddCondition={noop}
        setCondModal={noop}
        setRoundsPromptOpen={noop}
      />,
    );
  });
  return r.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
}

test('the list shows condition names', () => {
  expect(texts(null)).toContain('Blinded');
  expect(texts(null)).not.toContain('blinded');
});

test('the duration question names the condition', () => {
  expect(texts('blinded')).toContain('How long — Blinded?');
});
