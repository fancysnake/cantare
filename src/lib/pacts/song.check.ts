/**
 * Tests for the song schema: a link that is not http(s) must fail the build,
 * since the page renders it as an href. Run it with
 * `node --test src/lib/pacts/song.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { songMetaSchema } from '#pacts/song';

const meta = { title: 'T', artist: 'A', urls: [], tags: [] };

await test('the required fields alone parse', () => {
  assert.deepEqual(songMetaSchema.parse(meta), meta);
  assert.throws(() => songMetaSchema.parse({ ...meta, title: undefined }));
  assert.throws(() => songMetaSchema.parse({ ...meta, tags: undefined }));
});

await test('a redirect or a url must be http or https', () => {
  for (const href of ['https://example.org/a', 'http://example.org/a']) {
    assert.equal(songMetaSchema.parse({ ...meta, redirect: href }).redirect, href);
    assert.deepEqual(songMetaSchema.parse({ ...meta, urls: [{ href, label: 'x' }] }).urls, [
      { href, label: 'x' },
    ]);
  }
  for (const href of [
    'javascript:alert(1)',
    'ftp://example.org/a',
    'xhttps://example.org',
    'httpsx://example.org',
    'example',
  ]) {
    assert.throws(() => songMetaSchema.parse({ ...meta, redirect: href }), href);
    assert.throws(() => songMetaSchema.parse({ ...meta, urls: [{ href, label: 'x' }] }), href);
  }
});

await test('the capo is a number', () => {
  assert.equal(songMetaSchema.parse({ ...meta, capo: 2 }).capo, 2);
  assert.throws(() => songMetaSchema.parse({ ...meta, capo: '2' }));
});
