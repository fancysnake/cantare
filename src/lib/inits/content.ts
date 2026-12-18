/*
 * The song collection: `.cho` files from `CANTARE_SONGS_DIR`, each with its
 * metadata and the songbooks it belongs to. Apart from the pages module,
 * because that one reads the collection this one defines.
 * `CANTARE_REQUIRE_CHORDS=1` makes a chordless lyric line fail the load.
 */
import { z } from 'astro/zod';

import { songbooks } from '#inits/songbooks';
import { readSongFiles } from '#links/songs/fs';
import { requireChords, songMeta } from '#mills/song';
import { songbooksOf } from '#mills/songbook';
import { songMetaSchema } from '#pacts/song';

const SONGS_DIR = process.env.CANTARE_SONGS_DIR ?? 'songs';
const REQUIRE_CHORDS = process.env.CANTARE_REQUIRE_CHORDS === '1';

export const songSchema = songMetaSchema.extend({
  songbooks: z.array(z.string()),
  source: z.string(),
});

export const loadSongs = async (): Promise<({ id: string } & z.infer<typeof songSchema>)[]> => {
  const files = await readSongFiles(SONGS_DIR);
  if (REQUIRE_CHORDS) requireChords(files);
  return files.map((file) => {
    const { id, source } = file;
    const meta = songMeta(file);
    return { id, source, ...meta, songbooks: songbooksOf(meta, songbooks) };
  });
};
