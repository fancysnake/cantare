/**
 * Tests for reading the songs directory. Run it with
 * `node --test src/lib/links/songs/fs.check.ts`.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { readSongFiles } from '#links/songs/fs';

/** A throwaway songs directory holding `files`, path → content. */
function songsDir(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'cantare-songs-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

await test('every .cho file is read, subfolders included; the filename is the id', async () => {
  const root = songsDir({
    'a.cho': '{title: A}',
    'burns/b.cho': '{title: B}',
    'notes.txt': 'not a song',
    'c.cho.bak': 'not a song',
  });
  try {
    const files = await readSongFiles(root);
    assert.deepEqual(
      files.toSorted((x, y) => x.id.localeCompare(y.id)),
      [
        { id: 'a', path: 'a.cho', source: '{title: A}' },
        { id: 'b', path: join('burns', 'b.cho'), source: '{title: B}' },
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await test('a folder named like a song is no song', async () => {
  const root = songsDir({ 'folder.cho/a.cho': '{title: A}' });
  try {
    assert.deepEqual(
      (await readSongFiles(root)).map(({ id }) => id),
      ['a'],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await test('two files with one name fail, naming both', async () => {
  const root = songsDir({ 'a.cho': '', 'burns/a.cho': '' });
  try {
    await assert.rejects(
      readSongFiles(root),
      (error) =>
        error instanceof Error &&
        error.message.startsWith('Duplicate song slug "a": ') &&
        error.message.includes(join('burns', 'a.cho')) &&
        error.message.endsWith('Filenames must be unique across subfolders.'),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
