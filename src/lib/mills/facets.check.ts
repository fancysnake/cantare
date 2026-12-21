/**
 * Tests for facet grouping, which decides the listing pages and what each one
 * holds. Run it with `node --test src/lib/mills/facets.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SongbookFields } from '#pacts/songbook';

import { groupBySlug } from '#mills/facets';

const song = (id: string, fields: Partial<SongbookFields>) => ({
  id,
  data: { artist: 'Traditional', tags: [], ...fields },
});

await test('songs group by the slug of a value; the first spelling names the group', () => {
  const a = song('a', { tags: ['Kolędy', 'folk'] });
  const b = song('b', { tags: ['koledy'] });
  const c = song('c', { tags: [] });
  assert.deepEqual(groupBySlug([a, b, c], 'tags', 'en'), [
    { slug: 'folk', name: 'folk', songs: [a] },
    { slug: 'koledy', name: 'Kolędy', songs: [a, b] },
  ]);
});

await test('a missing album or language makes no group', () => {
  const a = song('a', { album: 'Poems' });
  const b = song('b', {});
  assert.deepEqual(groupBySlug([a, b], 'albums', 'en'), [
    { slug: 'poems', name: 'Poems', songs: [a] },
  ]);
  assert.deepEqual(groupBySlug([a, b], 'languages', 'en'), []);
  assert.deepEqual(
    groupBySlug([a, b], 'artists', 'en').map(({ songs }) => songs),
    [[a, b]],
  );
});

await test('groups sort by name in the locale', () => {
  const songs = ['Zorn', 'Ärger', 'Apfel'].map((artist) => song(artist, { artist }));
  const names = (locale: string) => groupBySlug(songs, 'artists', locale).map(({ name }) => name);
  assert.deepEqual(names('de'), ['Apfel', 'Ärger', 'Zorn']);
  assert.deepEqual(names('sv'), ['Apfel', 'Zorn', 'Ärger']);
});
