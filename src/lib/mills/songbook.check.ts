/**
 * Self-check for songbook membership and songbook config validation. Matching
 * decides what a reader sees in every list, and neither `astro check` nor oxlint
 * can see a wrong rule. Run it with `node --test src/lib/mills/songbook.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseSiteConfig } from '#mills/config';
import {
  facetValues,
  songbookCss,
  songbookMatchers,
  songbookOptions,
  songbooksOf,
} from '#mills/songbook';
import { OTHER, type SongbookFields } from '#pacts/songbook';

const books = songbookMatchers([
  { name: 'Campfire', tags: ['folk', 'Shanty'] },
  { name: 'Celebrations', tags: ['hymn'], artists: ['Robert Burns'] },
  { name: 'Polish', languages: ['pl'], albums: ['Kolędy'] },
]);

const song = (fields: Partial<SongbookFields>): SongbookFields => ({
  artist: 'Traditional',
  tags: [],
  ...fields,
});

await test('a missing album or language is no value', () => {
  // A missing album or language is no value, so it groups and matches nothing.
  assert.deepEqual(facetValues(song({ tags: ['folk'], language: 'en' })), {
    tags: ['folk'],
    artists: ['Traditional'],
    albums: [],
    languages: ['en'],
  });
});

await test('any listed value under any key picks the song', () => {
  assert.deepEqual(songbooksOf(song({ tags: ['folk'] }), books), ['campfire']);
  assert.deepEqual(songbooksOf(song({ artist: 'Robert Burns' }), books), ['celebrations']);
  assert.deepEqual(songbooksOf(song({ album: 'Kolędy' }), books), ['polish']);
});

await test('matching ignores case and accents', () => {
  // Matching ignores case and accents, like the listing pages' slugs.
  assert.deepEqual(songbooksOf(song({ tags: ['shanty'] }), books), ['campfire']);
  assert.deepEqual(songbooksOf(song({ album: 'koledy' }), books), ['polish']);
});

await test('a song can sit in several songbooks', () => {
  assert.deepEqual(songbooksOf(song({ tags: ['hymn'], language: 'PL' }), books), [
    'celebrations',
    'polish',
  ]);
});

await test('unpicked songs land in Other', () => {
  // Unpicked songs land in Other; with no songbooks there is nothing to belong to.
  assert.deepEqual(songbooksOf(song({ tags: ['test'] }), books), [OTHER]);
  assert.deepEqual(songbooksOf(song({ tags: ['folk'] }), []), []);
});

await test('Other is offered only when some song lands in it', () => {
  const offered = songbookMatchers([{ name: 'Campfire', tags: ['folk'] }]);
  assert.deepEqual(songbookOptions(offered, [{ data: { songbooks: ['campfire'] } }], 'Rest'), [
    { slug: 'campfire', name: 'Campfire' },
  ]);
  assert.deepEqual(songbookOptions(offered, [{ data: { songbooks: [OTHER] } }], 'Rest'), [
    { slug: 'campfire', name: 'Campfire' },
    { slug: OTHER, name: 'Rest' },
  ]);
  assert.deepEqual(
    songbookOptions(
      offered,
      [{ data: { songbooks: ['campfire'] } }, { data: { songbooks: [OTHER] } }],
      'Rest',
    ),
    [
      { slug: 'campfire', name: 'Campfire' },
      { slug: OTHER, name: 'Rest' },
    ],
  );
});

const site = { name: 'Site', description: 'Songs', url: 'https://example.org', locale: 'en' };
const parseWithSongbooks = (songbooks: unknown) => parseSiteConfig({ ...site, songbooks });

await test('the config accepts songbooks that each list a value', () => {
  const songbooks = [
    { name: 'Campfire', tags: ['folk'] },
    { name: 'Polish', languages: ['pl'], albums: [] },
    { name: 'Burns', artists: ['Robert Burns'] },
  ];
  assert.deepEqual(parseWithSongbooks(songbooks).songbooks, songbooks);
});

await test('a config error names the songbook it is about', () => {
  const broken = [
    { name: 'Choir', tags: ['x'] },
    { name: 'choir', tags: ['y'] },
    { name: 'Empty' },
  ];
  assert.throws(
    () => parseWithSongbooks(broken),
    (error) =>
      error instanceof Error &&
      error.message.includes(
        '✖ lists no artists, albums, tags, languages, so it would hold no songs\n  → at songbooks[2]',
      ) &&
      error.message.includes(
        '✖ "choir" clashes with another songbook (or the built-in "other")\n  → at songbooks[1].name',
      ) &&
      !error.message.includes('songbooks[0]'),
  );
});

await test('the config rejects a songbook that cannot work', () => {
  assert.deepEqual(songbookMatchers(parseSiteConfig(site).songbooks), []);
  assert.throws(() => parseWithSongbooks([{ name: 'Empty' }]), /hold no songs/);
  assert.throws(() => parseWithSongbooks([{ name: 'Empty', tags: [] }]), /hold no songs/);
  assert.throws(() => parseWithSongbooks([{ name: 'Other', tags: ['x'] }]), /clashes/);
  assert.throws(
    () =>
      parseWithSongbooks([
        { name: 'Choir', tags: ['x'] },
        { name: 'choir', tags: ['y'] },
      ]),
    /clashes/,
  );
  assert.throws(() => parseWithSongbooks([{ name: 'Typo', tags: ['x'], tag: ['y'] }]), /"tag"/);
  assert.throws(() => parseWithSongbooks({ name: 'Campfire', tags: ['x'] }), /expected array/);
  assert.throws(() => parseWithSongbooks([{ name: '!!', tags: ['x'] }]), /no letters or digits/);
  assert.throws(() => parseWithSongbooks([{ name: 'Blank', tags: [''] }]), /no letters or digits/);
  assert.throws(
    () => parseWithSongbooks([{ name: 'Kanji', artists: ['日本'] }]),
    /no letters or digits/,
  );
});

const BASE_CSS =
  "[data-songbooks-note], [data-songbooks-count]:not([data-songbooks-count='']) { display: none; }";
const cssFor = (slug: string): string =>
  [
    `:root[data-songbook='${slug}'] [data-songbooks]:not([data-songbooks~='${slug}']),`,
    `:root[data-songbook='${slug}'] [data-songbooks-count=''],`,
    `:root[data-songbook='${slug}'] [data-songbooks-group]:not(:has([data-songbooks~='${slug}'])) { display: none; }`,
    `:root[data-songbook='${slug}'] [data-songbooks-dim]:not([data-songbooks-dim~='${slug}']) { opacity: 0.5; }`,
    `:root[data-songbook='${slug}'] [data-songbooks-note]:not([data-songbooks-note~='${slug}']) { display: block; }`,
    `:root[data-songbook='${slug}'] [data-songbooks-count='${slug}'] { display: inline; }`,
  ].join('\n');

await test('the songbook CSS has one block per songbook, after the defaults', () => {
  assert.equal(songbookCss([]), '');
  assert.equal(songbookCss(['campfire']), [BASE_CSS, cssFor('campfire')].join('\n'));
  assert.equal(
    songbookCss(['campfire', 'other']),
    [BASE_CSS, cssFor('campfire'), cssFor('other')].join('\n'),
  );
});
