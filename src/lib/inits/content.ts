/*
 * The song collection: `.cho` files from `CANTARE_SONGS_DIR`, each with its
 * metadata and the songbooks it belongs to. Under `CANTARE_REQUIRE_CHORDS=1`
 * a lyric line without a chord or an N.C. mark fails the load. Apart from the pages module,
 * because that one reads the collection this one defines.
 */
import { z } from 'astro/zod';

import { songbooks } from '#inits/songbooks';
import { readSongFiles } from '#links/songs/fs';
import { chordlessLines, songMeta } from '#mills/song';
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
  if (REQUIRE_CHORDS) {
    const chordless = files.flatMap(({ path, source }) =>
      chordlessLines(source).map((line) => `${path}:${line}`),
    );
    if (chordless.length > 0) {
      throw new Error(
        `Lyric lines with neither a chord nor an N.C. mark ([N.C.]):\n${chordless.join('\n')}`,
      );
    }
  }
  return files.map((file) => {
    const { id, source } = file;
    const meta = songMeta(file);
    return { id, source, ...meta, songbooks: songbooksOf(meta, songbooks) };
  });
};
