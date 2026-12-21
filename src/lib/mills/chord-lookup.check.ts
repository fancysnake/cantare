/**
 * Tests for chord-name parsing: a wrong root or suffix looks up the wrong
 * diagram, or none, and nothing else reports it. Run it with
 * `node --test src/lib/mills/chord-lookup.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chordKey, diagramSuffixes, normalizeSuffix, parseChordName } from '#mills/chord-lookup';

await test('a chord name splits into root and suffix', () => {
  assert.deepEqual(parseChordName('C'), { root: 'C', suffix: '' });
  assert.deepEqual(parseChordName('F#m7'), { root: 'F#', suffix: 'm7' });
  assert.deepEqual(parseChordName('Bbsus4'), { root: 'Bb', suffix: 'sus4' });
  assert.deepEqual(parseChordName('  Am '), { root: 'A', suffix: 'm' });
});

await test('a bass note is dropped', () => {
  assert.deepEqual(parseChordName('C/G'), { root: 'C', suffix: '' });
  assert.deepEqual(parseChordName('Am7/F#'), { root: 'A', suffix: 'm7' });
});

await test('a root with no diagram spelling maps to the one that has', () => {
  const spellings = [
    ['Db', 'C#'],
    ['D#', 'Eb'],
    ['Gb', 'F#'],
    ['G#', 'Ab'],
    ['A#', 'Bb'],
    ['Cb', 'B'],
    ['B#', 'C'],
    ['Fb', 'E'],
    ['E#', 'F'],
  ];
  for (const [written, keyed] of spellings) {
    assert.deepEqual(parseChordName(`${written}m`), { root: keyed, suffix: 'm' });
  }
});

await test('a name that starts with no note is no chord', () => {
  assert.equal(parseChordName('N.C.'), null);
  assert.equal(parseChordName('xAm'), null);
  assert.equal(parseChordName(''), null);
});

await test('a suffix alias maps to the database spelling', () => {
  const aliases = [
    ['', 'major'],
    ['maj', 'major'],
    ['M', 'major'],
    ['m', 'minor'],
    ['min', 'minor'],
    ['-', 'minor'],
    ['+', 'aug'],
    ['o', 'dim'],
    ['ø', 'm7b5'],
    ['M7', 'maj7'],
    ['Δ', 'maj7'],
    ['2', 'sus2'],
    ['4', 'sus4'],
  ] as const;
  for (const [written, keyed] of aliases) assert.equal(normalizeSuffix(written), keyed);
  assert.equal(normalizeSuffix('m7'), 'm7');
});

await test('a chord name gives its diagram key', () => {
  assert.equal(chordKey('F#m7'), 'F#|m7');
  assert.equal(chordKey('Am'), 'A|minor');
  assert.equal(chordKey('Db/Ab'), 'C#|major');
  assert.equal(chordKey('N.C.'), null);
});

await test('a song gives each normalized suffix once', () => {
  assert.deepEqual(diagramSuffixes(['C', 'G', 'Am', 'Em', 'N.C.', 'D7', 'A7']), [
    'major',
    'minor',
    '7',
  ]);
  assert.deepEqual(diagramSuffixes([]), []);
});
