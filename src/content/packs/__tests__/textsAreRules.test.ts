// A rules text is read by the player: what this program can or cannot do has no place in it. "Apply this by hand." is how a text says that a
// part is left to the player.
import { buildSrd51Pack, buildSrd521Pack } from '../srdPacks';
import { speaksOfTheApp } from '../../../engine/aboutTheApp';

const packs = {
  'SRD 5.1': buildSrd51Pack(),
  'SRD 5.2.1': buildSrd521Pack(),
};

/** Every sentence shown to the player: texts long enough to be one, wherever they stand in the pack. */
function shown(value: unknown, at: string, found: [string, string][] = []): [string, string][] {
  if (typeof value === 'string') {
    if (/ .* /.test(value)) found.push([at, value]);
  } else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) shown(v, `${at}.${(v as { id?: string } | null)?.id ?? k}`, found);
  return found;
}

it.each(Object.entries(packs))('%s says nothing about the program', (_, pack) => {
  expect(
    shown(pack.homebrew, '')
      .filter(([, text]) => speaksOfTheApp(text))
      .map(([at, text]) => `${at}: ${text.slice(0, 400)}`),
  ).toEqual([]);
});

it.each([
  'Add your Wisdom modifier. No formula slot exists for this bonus.',
  'Not modeled, the engine has no such thing.',
  'Usable twice, tracked here as a single-use pool.',
  '(The ASI is real. Not applied mechanically.)',
  "The disadvantage isn't auto-applied.",
])('finds the note in: %s', text => expect(speaksOfTheApp(text)).toBe(true));

it.each([
  'You automatically succeed. Apply this by hand.',
  'You convert raw materials into products of the same material.',
  'It is impossible to track which image is real.',
  'There is no way to tell.',
])('leaves a rule alone: %s', text => expect(speaksOfTheApp(text)).toBe(false));
