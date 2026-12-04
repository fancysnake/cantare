/*
 * What pages read at build time: the songs, their groupings, the chord
 * fingerings and the internal links. Build only: it reads the content
 * collection and the chord database (~900 kB), so no browser script imports it.
 */
import { getCollection, type CollectionEntry } from 'astro:content';

import type { DiagramData } from '#pacts/chord';

import { locale, site, t } from '#inits/site';
import { songbooks } from '#inits/songbooks';
import { fingeringsForSuffixes } from '#links/chords/chords-db';
import { diagramSuffixes } from '#mills/chord-lookup';
import { groupBySlug } from '#mills/facets';
import { routesFor } from '#mills/routes';
import { songbookCss, songbookOptions } from '#mills/songbook';
import { themeCss } from '#mills/theme';
import { FACET_KEYS, type Facet, type FacetKey } from '#pacts/songbook';

export const routes = routesFor(import.meta.env.BASE_URL);

type Song = CollectionEntry<'songs'>;

export type SongFacet = Facet<Song>;

export const allSongs = (): Promise<Song[]> => getCollection('songs');

/** The songs grouped by each value under `key`, sorted by name in the site locale. */
export const facets = async (key: FacetKey): Promise<SongFacet[]> =>
  groupBySlug(await allSongs(), key, locale);

/** `getStaticPaths` for the facet pages: one per group of every facet key. */
export const facetPaths = async () => {
  const paths = FACET_KEYS.map(async (facetKey) =>
    (await facets(facetKey)).map((facet) => ({
      params: { facet: facetKey, slug: facet.slug },
      props: { facetKey, facet },
    })),
  );
  return (await Promise.all(paths)).flat();
};

/** The songbook switcher's choices. */
export const loadSongbookOptions = async (): Promise<{ slug: string; name: string }[]> =>
  songbookOptions(songbooks, await allSongs(), t.songbookOther);

/** The `<head>` stylesheet: the palette overrides from the site config, then the songbook rules. */
export const headCss = async (): Promise<string> =>
  [themeCss(site), songbookCss((await loadSongbookOptions()).map(({ slug }) => slug))]
    .filter(Boolean)
    .join('\n');

/** The fingerings a song page embeds for its chords, all twelve roots, so transposing needs no database. */
export const diagramDataFor = (chordNames: string[]): DiagramData =>
  fingeringsForSuffixes(diagramSuffixes(chordNames));
