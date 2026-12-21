/**
 * Tests for the fingering lookup. Run it with
 * `node --test src/lib/links/chords/chords-db.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fingeringsForSuffixes } from '#links/chords/chords-db';
import { CHORD_ROOTS } from '#pacts/chord';

await test('each suffix gives a fingering for all twelve roots', () => {
  assert.deepEqual(
    Object.keys(fingeringsForSuffixes(['major', 'minor'])),
    ['major', 'minor'].flatMap((suffix) => CHORD_ROOTS.map((root) => `${root}|${suffix}`)),
  );
});

await test('a root gets its own first fingering, with the diagram fields alone', () => {
  const data = fingeringsForSuffixes(new Set(['major', 'minor']));
  assert.deepEqual(data['C|major'], {
    frets: [-1, 3, 2, 0, 1, 0],
    fingers: [0, 3, 2, 0, 1, 0],
    baseFret: 1,
    barres: [],
  });
  assert.deepEqual(data['F#|minor'], {
    frets: [2, 4, 4, 2, 2, 2],
    fingers: [1, 3, 4, 1, 1, 1],
    baseFret: 1,
    barres: [2],
  });
});

await test('a suffix the database lacks gives nothing', () => {
  assert.deepEqual(fingeringsForSuffixes(['nonsense']), {});
  assert.deepEqual(fingeringsForSuffixes([]), {});
});
