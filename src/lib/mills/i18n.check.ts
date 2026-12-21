/**
 * Tests for the choice of UI strings. Run it with
 * `node --test src/lib/mills/i18n.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { strings } from '#mills/i18n';

await test('a site locale with a table gets its strings', () => {
  assert.equal(strings('pl').locale, 'pl');
  assert.equal(strings('en').locale, 'en');
  assert.notEqual(strings('pl').t.navAllSongs, strings('en').t.navAllSongs);
});

await test('a site locale with no table gets English', () => {
  assert.deepEqual(strings('de'), strings('en'));
});

await test('both tables build their labels', () => {
  for (const locale of ['en', 'pl']) {
    const { t } = strings(locale);
    assert.ok(t.themeAria('x').includes('x'));
    assert.equal(t.facets.artists.heading('Burns'), 'Burns');
    assert.equal(t.facets.albums.heading('Poems'), 'Poems');
    assert.ok(t.facets.tags.heading('folk').endsWith(': folk'));
    assert.ok(t.facets.languages.heading('pl').endsWith(': pl'));
  }
});

await test('the song count takes the plural form of its locale', () => {
  const en = strings('en').t;
  assert.deepEqual([1, 2, 5].map(en.songCount), ['1 song', '2 songs', '5 songs']);
  const pl = strings('pl').t;
  assert.deepEqual([1, 2, 4, 5, 12, 22, 25].map(pl.songCount), [
    '1 piosenka',
    '2 piosenki',
    '4 piosenki',
    '5 piosenek',
    '12 piosenek',
    '22 piosenki',
    '25 piosenek',
  ]);
});
