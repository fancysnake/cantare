/**
 * Tests for the theme CSS: a wrong selector loses to the bundled stylesheet,
 * and the override silently does nothing. Run it with
 * `node --test src/lib/mills/theme.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { themeCss } from '#mills/theme';

const LIGHT = ':root:root { --color-accent: #f00; --color-surface: #fff; }';
const DARK = [
  "@media (prefers-color-scheme: dark) { :root:root:not([data-theme='light']) { --color-accent: #0f0; } }",
  ":root:root[data-theme='dark'] { --color-accent: #0f0; }",
];

await test('no overrides give no CSS', () => {
  assert.equal(themeCss({}), '');
  assert.equal(themeCss({ theme: {}, themeDark: {} }), '');
});

await test('a light override sets the properties on the doubled root', () => {
  assert.equal(themeCss({ theme: { accent: '#f00', surface: '#fff' } }), LIGHT);
});

await test('a dark override applies under the media query and under the forced theme', () => {
  assert.equal(themeCss({ themeDark: { accent: '#0f0' } }), DARK.join('\n'));
});

await test('both overrides give the light block first', () => {
  assert.equal(
    themeCss({ theme: { accent: '#f00', surface: '#fff' }, themeDark: { accent: '#0f0' } }),
    [LIGHT, ...DARK].join('\n'),
  );
});
