// CODE-18: CI runs `prettier --check` on app/ and src/, apart from the files in .prettierignore that were never formatted. That list
// may only shrink: a new file is formatted, never added to it.
import * as fs from 'fs';
import * as path from 'path';

const BACKLOG_AT_START = 958; // 2026-11-20, when the check was turned on

it('the list of unformatted files does not grow', () => {
  const listed = fs
    .readFileSync(path.resolve(__dirname, '..', '..', '.prettierignore'), 'utf8')
    .split('\n')
    .filter(l => l.trim() && !l.startsWith('#'));
  expect(listed.length).toBeLessThanOrEqual(BACKLOG_AT_START);
});
