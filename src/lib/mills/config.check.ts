/**
 * Self-check for site config validation: a mistake the schema lets through
 * renders as `undefined` or as a silently missing field. Run it with
 * `node --test src/lib/mills/config.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseSiteConfig } from '#mills/config';

const site = { name: 'Site', description: 'Songs', url: 'https://example.org', locale: 'en' };

await test('a valid config parses unchanged', () => {
  assert.deepEqual(parseSiteConfig(site), site);
});

await test('a misspelled key fails, whether the field it meant is required or optional', () => {
  assert.throws(() => parseSiteConfig({ ...site, name: undefined, nmae: 'Site' }), /"nmae"/);
  assert.throws(() => parseSiteConfig({ ...site, themeDrak: {} }), /"themeDrak"/);
  assert.throws(() => parseSiteConfig({ ...site, footer: { text: 'x', link: 'y' } }), /"link"/);
});

await test('a footer parses with or without its link', () => {
  for (const footer of [{ text: 'x' }, { text: 'x', href: 'https://example.org' }]) {
    assert.deepEqual(parseSiteConfig({ ...site, footer }).footer, footer);
  }
  assert.throws(() => parseSiteConfig({ ...site, footer: {} }), /text/);
});

await test('a wrong type fails', () => {
  assert.throws(() => parseSiteConfig({ ...site, description: 7 }), /expected string/);
  assert.throws(() => parseSiteConfig({ ...site, footer: 'x' }), /expected object/);
});
