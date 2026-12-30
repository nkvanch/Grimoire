// Each step of making a character goes back to the list of steps that is open. Opening another one on top made "Back" walk through every finished step.
import fs from 'fs';
import path from 'path';

const files = ['app/creation', 'src/components/creation'].flatMap(dir =>
  (fs.readdirSync(dir, { recursive: true }) as string[]).filter(f => f.endsWith('.tsx')).map(f => path.join(dir, f)),
);

it('only the first step opens the list of steps; the others return to it', () => {
  const opening = files.filter(f => /\b(push|replace|navigate)\([^)]*'\/creation\/hub'/.test(fs.readFileSync(f, 'utf8')));
  expect(files.length).toBeGreaterThan(30);
  expect(opening.map(f => path.basename(f))).toEqual(['name.tsx']);
});
