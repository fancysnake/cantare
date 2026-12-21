/**
 * Tests for the internal links: a wrong href type-checks and lints, then is a
 * dead link under a sub-path. Run it with `node --test src/lib/mills/routes.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { routesFor } from '#mills/routes';

await test('at the root every href starts with one slash', () => {
  const routes = routesFor('/');
  assert.equal(routes.homeHref(), '/');
  assert.equal(routes.songsHref(), '/songs/');
  assert.equal(routes.songHref('auld-lang-syne'), '/songs/auld-lang-syne/');
  assert.equal(routes.facetIndexHref('tags'), '/tags/');
  assert.equal(routes.url('/pagefind/pagefind.js'), '/pagefind/pagefind.js');
});

await test('a sub-path prefixes every href, with or without its trailing slash', () => {
  for (const base of ['/demo', '/demo/']) {
    const routes = routesFor(base);
    assert.equal(routes.homeHref(), '/demo/');
    assert.equal(routes.songsHref(), '/demo/songs/');
    assert.equal(routes.songHref('a'), '/demo/songs/a/');
    assert.equal(routes.facetIndexHref('artists'), '/demo/artists/');
    assert.equal(routes.facetHref('albums', 'Kolędy'), '/demo/albums/koledy/');
    assert.equal(routes.url('/pagefind/pagefind.js'), '/demo/pagefind/pagefind.js');
  }
});

await test('a facet href carries the slug of the value', () => {
  assert.equal(routesFor('/').facetHref('artists', 'Robert Burns'), '/artists/robert-burns/');
});

await test('a song with a redirect links there in a new tab', () => {
  const routes = routesFor('/demo/');
  assert.deepEqual(routes.songLink({ id: 'a', data: { redirect: 'https://example.org/a' } }), {
    href: 'https://example.org/a',
    target: '_blank',
  });
  assert.deepEqual(routes.songLink({ id: 'a', data: {} }), { href: '/demo/songs/a/' });
});
