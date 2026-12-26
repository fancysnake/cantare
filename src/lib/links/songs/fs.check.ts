/**
 * Tests for reading the songs directory. Run it with
 * `node --test src/lib/links/songs/fs.check.ts`.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { test, type TestContext } from 'node:test';

import { isSongPath, readSongFiles } from '#links/songs/fs';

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

await test('a song path is a .cho file under the songs directory', () => {
  const dir = join(tmpdir(), 'cantare-songs-path');
  assert.equal(isSongPath(dir, join(dir, 'a.cho')), true);
  assert.equal(isSongPath(dir, join(dir, 'burns', 'b.cho')), true);
  assert.equal(isSongPath(dir, join(dir, 'notes.txt')), false);
  assert.equal(isSongPath(dir, join(dir, 'c.cho.bak')), false);
  assert.equal(isSongPath(dir, join(tmpdir(), 'elsewhere', 'a.cho')), false);
  assert.equal(isSongPath(dir, `${dir}-sibling${sep}a.cho`), false);
});

await test('a file named only .cho fails, naming its path', async (t) => {
  const root = songsDir(t, { 'a.cho': '', 'burns/.cho': '' });
  await assert.rejects(
    readSongFiles(root),
    (error) =>
      error instanceof Error &&
      error.message.includes(join('burns', '.cho')) &&
      error.message.includes('no name'),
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
