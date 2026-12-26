/*
 * The song collection: `.cho` files from `CANTARE_SONGS_DIR`, each with its
 * metadata and the songbooks it belongs to. Apart from the pages module,
 * because that one reads the collection this one defines.
 * `CANTARE_REQUIRE_CHORDS=1` makes a chordless lyric line fail the load.
 * The dev server loads the collection again when a `.cho` file changes.
 */
import type { Loader } from 'astro/loaders';

import { z } from 'astro/zod';
import path from 'node:path';

import { songbooks } from '#inits/songbooks';
import { isSongPath, readSongFiles } from '#links/songs/fs';
import { requireChords, songMeta } from '#mills/song';
import { songbooksOf } from '#mills/songbook';
import { songMetaSchema } from '#pacts/song';

const SONGS_DIR = process.env.CANTARE_SONGS_DIR ?? 'songs';
const REQUIRE_CHORDS = process.env.CANTARE_REQUIRE_CHORDS === '1';

export const songSchema = songMetaSchema.extend({
  songbooks: z.array(z.string()),
  source: z.string(),
});

const loadSongs = async () => {
  const files = await readSongFiles(SONGS_DIR);
  if (REQUIRE_CHORDS) requireChords(files);
  return files.map((file) => {
    const { id, source } = file;
    const meta = songMeta(file);
    return { id, source, ...meta, songbooks: songbooksOf(meta, songbooks) };
  });
};

export const songLoader: Loader = {
  name: 'cantare-songs',
  load: async (context) => {
    const { store, watcher, logger } = context;
    const sync = async (): Promise<void> => {
      const songs = await loadSongs();
      const entries = await Promise.all(
        songs.map(async ({ id, ...data }) => ({
          id,
          data: await context.parseData({ id, data }),
        })),
      );
      store.clear();
      for (const entry of entries) store.set(entry);
    };
    await sync();
    if (!watcher) return;

    const root = path.resolve(SONGS_DIR) + path.sep;
    // One reload at a time, in event order, so the last event decides the store.
    let pending: Promise<void> = Promise.resolve();
    const reload = (changed: string): void => {
      if (!isSongPath(SONGS_DIR, changed)) return;
      pending = pending.then(sync).then(
        () => {
          logger.info(`Reloaded songs after a change in ${path.relative(root, changed)}`);
        },
        // A song that fails to load keeps the last good collection on screen.
        (error: unknown) => {
          logger.error(`Failed to reload songs: ${String(error)}`);
        },
      );
    };
    // A songs directory outside the package root is not watched by default.
    watcher.add(root);
    watcher.on('add', reload);
    watcher.on('change', reload);
    watcher.on('unlink', reload);
  },
};
