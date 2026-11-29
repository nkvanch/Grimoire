// The Versions panel (MIG-018 step 5): moving a pinned character onto the installed versions is previewed first, with the numbers that
// change, and a result the checks would refuse offers no Confirm.
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { VersionsModal } from '../VersionsModal';

const notes = { pinned: true, lockedAt: 1_700_000_000, differences: ['item:hb_katana: the installed version differs'] };
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => [].concat(t.props.children).join(''));
const render = (props: Partial<React.ComponentProps<typeof VersionsModal>>) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<VersionsModal visible notes={notes} onPin={() => {}} onClose={() => {}} {...props} />);
  });
  return r;
};
const press = (r: TestRenderer.ReactTestRenderer, testID: string) => {
  act(() => {
    r.root.findByProps({ testID }).props.onPress();
  });
};

it('asks for the preview first; the preview lists what changes, and Confirm moves the character', () => {
  let asked = 0;
  const notPreviewed = render({ onPin: () => asked++ });
  expect(texts(notPreviewed)).toContain('Use the installed versions');
  press(notPreviewed, 'versions-pin');
  expect(asked).toBe(1);

  let confirmed = 0;
  const previewed = render({
    preview: { changes: ['Katana: +5 to hit, 1d10+3 slashing → +5 to hit, 1d12+3 slashing'], refusal: null },
    onConfirm: () => confirmed++,
  });
  expect(texts(previewed)).toEqual(
    expect.arrayContaining([
      'Use the installed versions?',
      'On the sheet, this changes:',
      'Katana: +5 to hit, 1d10+3 slashing → +5 to hit, 1d12+3 slashing',
    ]),
  );
  press(previewed, 'versions-confirm');
  expect(confirmed).toBe(1);
});

it('says when no number changes, and offers no Confirm for a result the checks would refuse', () => {
  expect(texts(render({ preview: { changes: [], refusal: null } }))).toContain(
    'No number on the sheet changes; only the record of versions moves.',
  );
  const refused = render({ preview: { changes: [], refusal: 'Item "x" is not in the library.' } });
  expect(texts(refused)).toContain('Not possible: Item "x" is not in the library.');
  expect(refused.root.findAllByProps({ testID: 'versions-confirm' })).toHaveLength(0);
});
