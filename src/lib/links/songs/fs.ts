import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { SongFile } from '#pacts/song';

const isSongName = (name: string): boolean => name.endsWith('.cho');

/** Whether `file` is a path that `readSongFiles(dir)` would read as a song. */
export const isSongPath = (dir: string, file: string): boolean =>
  file.startsWith(path.resolve(dir) + path.sep) && isSongName(file);

/** Every `.cho` file under `dir`; throws when two share a slug. */
export async function readSongFiles(dir: string): Promise<SongFile[]> {
  const root = path.resolve(dir);
  // Recurse so songs can be organized in subfolders (e.g. by artist). The
  // slug stays the bare filename — the `/songs/[slug]` route is a single
  // segment, so subfolders are organizational only and never appear in URLs.
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile() && isSongName(entry.name));

  const seen = new Map<string, string>();
  const located = files.map((entry) => {
    const filePath = path.join(entry.parentPath, entry.name);
    const relative = path.relative(root, filePath);
    const id = entry.name.replace(/\.cho$/, '');
    if (id === '') {
      throw new Error(`Song file ${relative} has no name before ".cho". Rename it.`);
    }
    const prior = seen.get(id);
    if (prior !== undefined) {
      throw new Error(
        `Duplicate song slug "${id}": ${prior} and ${relative}. Filenames must be unique across subfolders.`,
      );
    }
    seen.set(id, relative);
    return { id, filePath, relative };
  });

  return Promise.all(
    located.map(async ({ id, filePath, relative }) => ({
      id,
      path: relative,
      source: await fs.readFile(filePath, 'utf-8'),
    })),
  );
}
