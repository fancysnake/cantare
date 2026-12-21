/**
 * Self-check for word grouping — the one part of song.ts that reads its own
 * renderer's HTML back, so neither `astro check` nor oxlint can see a wrong
 * boundary rule. Run it with `node src/lib/song.check.ts`.
 */
import assert from 'node:assert/strict';
import { stdout } from 'node:process';

import {
  ChordlessLinesError,
  chordlessLines,
  extractMeta,
  parseSong,
  renderSong,
  requireChords,
  songMeta,
} from '#mills/song';

/** The plain text of each `.word` span, chords stripped. */
function words(source: string): string[] {
  const html = renderSong(parseSong(source));
  return [...html.matchAll(/<span class="word">(.*?)<\/span>/g)].map((match) =>
    (match[1] ?? '')
      .replace(/<div class="chord">.*?<\/div>/g, '')
      .replace(/<[^>]*>/g, '')
      .trim(),
  );
}

// A chord landing mid-word must not let the word wrap apart — and only that
// word is split off, so the complete words before it stay in one reflowable
// column rather than becoming atomic boxes of their own.
assert.deepEqual(words('And [G]grace my fears re[D]lieved'), [
  'And',
  'grace',
  'my fears',
  'relieved',
]);

// A chord jammed against punctuation leaves the following words in one pair;
// they must not be glued into a single unbreakable unit.
assert.deepEqual(words("Don't [Am]worry,[C] be happy"), ["Don't", 'worry,', 'be', 'happy']);

// Two urls on one host must not render two identically labelled buttons.
const { urls } = extractMeta(
  parseSong(
    '{meta: url https://www.youtube.com/watch?v=a Live, 1994}\n{meta: url https://www.youtube.com/watch?v=b}',
  ),
);
assert.deepEqual(urls, [
  { href: 'https://www.youtube.com/watch?v=a', label: 'Live, 1994' },
  { href: 'https://www.youtube.com/watch?v=b', label: 'youtube.com' },
]);

// A bracketed trailing run stays one unit with its brackets, and the closing
// bracket gets its own column instead of sitting under the last chord.
const bracketed = '{chord_style: trailing}\nlyrics [C] ([Em] [G])';
assert.deepEqual(words(bracketed), ['lyrics', '()']);
assert.match(
  renderSong(parseSong(bracketed)),
  /<div class="chord">G<\/div><div class="lyrics"><\/div><\/div><div class="column"><div class="chord"><\/div><div class="lyrics">\)<\/div>/,
);

// Mid-line, the closing punctuation carries the space that ends its word, and
// still gets its own column — the last of its `.word`, which global.css relies
// on to pull it flush against the chord.
const midLine = '{chord_style: trailing}\nlyrics [C] ([Em] [G]) [D], [A]';
assert.deepEqual(words(midLine), ['lyrics', '()', ',', '']);
assert.match(
  renderSong(parseSong(midLine)),
  /<div class="chord">G<\/div><div class="lyrics"><\/div><\/div><div class="column"><div class="chord"><\/div><div class="lyrics">\) <\/div><\/div><\/span>/,
);

// Inline songs keep an opening bracket followed by a space as a word of its own.
assert.deepEqual(words('word ([C] la)'), ['word', '(', 'la)']);

// The renamed `link` directive fails the build, naming the file.
assert.throws(
  () => songMeta({ id: 'x', path: 'a/x.cho', source: '{meta: link https://example.com}' }),
  /a\/x\.cho: \{meta: link\} was renamed to \{meta: redirect\}/,
);
assert.equal(songMeta({ id: 'x', path: 'x.cho', source: '{title: X}' }).title, 'X');

// A lyric line needs a chord or an N.C. mark; directives, comments, chord-only
// lines, tabs and grids are not lyric lines.
assert.deepEqual(
  chordlessLines(
    [
      '{title: X}',
      '# note',
      '[Am]chord',
      '[N.C.]mark',
      'annotated [*N.C.]mark',
      'bare',
      '[C] [G]',
      '{start_of_tab}',
      'e|---0---|',
      '{end_of_tab}',
      '{start_of_grid}',
      '| Am . . . |',
      '{end_of_grid}',
      'directed [*softly]',
    ].join('\n'),
  ),
  [6, 14],
);

// Only the documented marks count: other spellings of N.C. are flagged.
assert.deepEqual(
  chordlessLines(['[*nc]a', '[*N.C]b', '[*n.c.]c', '[*NC]d', '[*N.C.]e'].join('\n')),
  [1, 2, 3, 4],
);

// A later section of a pattern takes, line by line, the chord run of the first
// one: brackets included, its own chords kept, and nothing past the first
// section's length. A section without the attribute, and an inline song, take none.
const patterned = [
  '{chord_style: trailing}',
  '{sov pattern="A"}',
  'one\t[Bm] ([E])',
  'two\t[D]',
  '{eov}',
  '{start_of_verse: label="Verse 2" pattern="A"}',
  'three',
  'four [G]',
  'five',
  '{end_of_verse}',
  '{sov}',
  'six',
  '{eov}',
].join('\n');
const chords = (source: string): string[] =>
  [...renderSong(parseSong(source)).matchAll(/<div class="chord">([^<]+)<\/div>/g)].map(
    (match) => match[1] ?? '',
  );
assert.deepEqual(chords(patterned), ['Bm', 'E', 'D', 'Bm', 'E', 'G']);
assert.deepEqual(words(patterned).slice(4, 6), ['three', '()']);
assert.deepEqual(chordlessLines(patterned), [9, 12]);
assert.deepEqual(chordlessLines(patterned.replace('{chord_style: trailing}', '')), [7, 9, 12]);

// A run that opens with a bracket keeps it when replayed.
const bracketFirst = [
  '{chord_style: trailing}',
  '{sov pattern="B"}',
  'one\t([Bm]) [E]',
  '{eov}',
  '{sov pattern="B"}',
  'two',
  '{eov}',
].join('\n');
assert.deepEqual(words(bracketFirst), ['one', '()', '', 'two', '()', '']);

// A replayed run carries the chords and brackets of the first section, never its words.
const wordsBorrowed = [
  '{chord_style: trailing}',
  '{sov pattern="C"}',
  '[*N.C.]one',
  'a [G]two',
  '{eov}',
  '{sov pattern="C"}',
  'three',
  'four',
  '{eov}',
].join('\n');
assert.deepEqual(words(wordsBorrowed).slice(2), ['three', 'four', '']);
assert.deepEqual(chords(wordsBorrowed), ['G', 'G']);

// A closing bracket stuck to a word stays, so the replayed brackets pair up.
const bracketAfterWord = [
  '{chord_style: trailing}',
  '{sov pattern="E"}',
  'one ([Bm]two) [E]',
  '{eov}',
  '{sov pattern="E"}',
  'three',
  '{eov}',
].join('\n');
assert.equal(words(bracketAfterWord).join(' ').match(/[()]/g)?.join(''), '()()');

// A bracket pair that opens and closes inside the dropped words leaves no closer behind:
// only the pair of the first section remains.
assert.equal(
  words(bracketAfterWord.replace('one ([Bm]two) [E]', 'one [Bm](two) [E]'))
    .join(' ')
    .match(/[()]/g)
    ?.join(''),
  '()',
);

// Brackets among the words pair up whatever surrounds them: a bracketed aside after the
// closer, several words before it, and an aside nested in another.
const bracketsAmongWords = (first: string): string[] =>
  words(
    [
      '{chord_style: trailing}',
      '{sov pattern="F"}',
      first,
      '{eov}',
      '{sov pattern="F"}',
      'later',
      '{eov}',
    ].join('\n'),
  ).slice(-3);
assert.deepEqual(bracketsAmongWords('one ([Bm]two) (aside) [E]'), ['', 'later', '()']);
assert.deepEqual(bracketsAmongWords('one ([Bm]two three) (aside) [E]'), ['', 'later', '()']);
assert.deepEqual(bracketsAmongWords('one ([Bm]two ((aside))) [E]'), ['', 'later', '()']);

// A run of beat slashes between chords is replayed whole, however many there are.
const slashes = (first: string): string =>
  [
    '{chord_style: trailing}',
    '{sov pattern="D"}',
    first,
    '{eov}',
    '{sov pattern="D"}',
    'two',
    '{eov}',
  ].join('\n');
assert.deepEqual(words(slashes('one [Bm] / / [E]')), ['one', '/ /', '', 'two', '/ /', '']);
assert.deepEqual(chords(slashes('one [Bm] / / [E]')), ['Bm', 'E', 'Bm', 'E']);

// The report names every offending file and line.
assert.throws(
  () => {
    requireChords([
      { id: 'a', path: 'a/a.cho', source: '[C]ok\nbare' },
      { id: 'b', path: 'b/b.cho', source: '[C]ok' },
      { id: 'c', path: 'c/c.cho', source: 'bare' },
    ]);
  },
  (error) =>
    error instanceof ChordlessLinesError &&
    error.message.endsWith(':\na/a.cho:2\nc/c.cho:1') &&
    error.name === 'ChordlessLinesError',
);
requireChords([{ id: 'x', path: 'x.cho', source: '[C]ok' }]);

stdout.write('song.check: ok\n');
