/**
 * Tests for slugs: a slug is a URL segment and the key songbooks match on, so
 * two spellings of one value must give one slug. Run it with
 * `node --test src/lib/pacts/slug.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { slugify } from '#pacts/slug';

await test('case and accents are dropped', () => {
  assert.equal(slugify('Kolędy'), 'koledy');
  assert.equal(slugify('ÉCOLE'), 'ecole');
});

await test('each run of other characters becomes one hyphen', () => {
  assert.equal(slugify('Robert  Burns'), 'robert-burns');
  assert.equal(slugify("What's up, doc?"), 'what-s-up-doc');
  assert.equal(slugify('Top 40'), 'top-40');
});

await test('no hyphen leads or trails', () => {
  assert.equal(slugify('--a--'), 'a');
  assert.equal(slugify('  (Live)  '), 'live');
  assert.equal(slugify('a-b'), 'a-b');
});

await test('a value with no letter or digit gives an empty slug', () => {
  assert.equal(slugify('日本'), '');
  assert.equal(slugify('!!'), '');
  assert.equal(slugify(''), '');
});
