/**
 * Tests for reading the songs directory. Run it with
 * `node --test src/lib/links/songs/fs.check.ts`.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { readSongFiles } from '#links/songs/fs';

/** A songs directory holding `files`, path → content; removed when the test ends. */
function songsDir(t: TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'cantare-songs-'));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

await test('every .cho file is read, subfolders included; the filename is the id', async (t) => {
  const root = songsDir(t, {
    'a.cho': '{title: A}',
    'burns/b.cho': '{title: B}',
    'notes.txt': 'not a song',
    'c.cho.bak': 'not a song',
  });
  const files = await readSongFiles(root);
  assert.deepEqual(
    files.toSorted((x, y) => x.id.localeCompare(y.id)),
    [
      { id: 'a', path: 'a.cho', source: '{title: A}' },
      { id: 'b', path: join('burns', 'b.cho'), source: '{title: B}' },
    ],
  );
});

await test('a folder named like a song is no song', async (t) => {
  const root = songsDir(t, { 'folder.cho/a.cho': '{title: A}' });
  assert.deepEqual(
    (await readSongFiles(root)).map(({ id }) => id),
    ['a'],
  );
});

await test('two files with one name fail, naming both', async (t) => {
  const root = songsDir(t, { 'a.cho': '', 'burns/a.cho': '' });
  await assert.rejects(
    readSongFiles(root),
    (error) =>
      error instanceof Error &&
      error.message.startsWith('Duplicate song slug "a": ') &&
      error.message.includes(join('burns', 'a.cho')) &&
      error.message.endsWith('Filenames must be unique across subfolders.'),
  );
});
