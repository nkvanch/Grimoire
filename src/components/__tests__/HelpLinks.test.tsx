// The app points to the website's guides (2026-12-15: nothing in the app linked to them). Settings lists them; each opens its page.
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Linking, Text } from 'react-native';
import { HelpLinks, HELP_LINKS } from '../HelpLinks';

test('lists the guides and opens the one pressed', () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<HelpLinks />);
  });
  const texts = r.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
  for (const l of HELP_LINKS) expect(texts).toContain(l.title);
  expect(HELP_LINKS[0].url).toBe('https://nkvanch.github.io/Grimoire/guide.html');

  act(() => {
    r.root.findByProps({ testID: 'help-link-guide' }).props.onPress();
  });
  expect(open).toHaveBeenCalledWith('https://nkvanch.github.io/Grimoire/guide.html');
  open.mockRestore();
});
