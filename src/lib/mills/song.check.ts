import { HtmlDivFormatter } from 'chordsheetjs';
/**
 * Self-check for word grouping — the one part of song.ts that reads its own
 * renderer's HTML back, so neither `astro check` nor oxlint can see a wrong
 * boundary rule. Run it with `node --test src/lib/mills/song.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ChordlessLinesError,
  chordlessLines,
  extractMeta,
  parseSong,
  renderSong,
  renderTransposed,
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

await test('a chord mid-word splits off only that word', () => {
  // A chord landing mid-word must not let the word wrap apart — and only that
  // word is split off, so the complete words before it stay in one reflowable
  // column rather than becoming atomic boxes of their own.
  assert.deepEqual(words('And [G]grace my fears re[D]lieved'), [
    'And',
    'grace',
    'my fears',
    'relieved',
  ]);
});

await test('a chord against punctuation does not glue the following words', () => {
  // A chord jammed against punctuation leaves the following words in one pair;
  // they must not be glued into a single unbreakable unit.
  assert.deepEqual(words("Don't [Am]worry,[C] be happy"), ["Don't", 'worry,', 'be', 'happy']);
});

await test('two urls on one host get distinct labels', () => {
  const { urls } = extractMeta(
    parseSong(
      '{meta: url https://www.youtube.com/watch?v=a Live, 1994}\n{meta: url https://www.youtube.com/watch?v=b}',
    ),
  );
  assert.deepEqual(urls, [
    { href: 'https://www.youtube.com/watch?v=a', label: 'Live, 1994' },
    { href: 'https://www.youtube.com/watch?v=b', label: 'youtube.com' },
  ]);
});

await test('a bracketed trailing run stays one unit', () => {
  // A bracketed trailing run stays one unit with its brackets, and the closing
  // bracket gets its own column instead of sitting under the last chord.
  const bracketed = '{chord_style: trailing}\nlyrics [C] ([Em] [G])';
  assert.deepEqual(words(bracketed), ['lyrics', '()']);
  assert.match(
    renderSong(parseSong(bracketed)),
    /<div class="chord">G<\/div><div class="lyrics"><\/div><\/div><div class="column"><div class="chord"><\/div><div class="lyrics">\)<\/div>/,
  );
});

await test('mid-line closing punctuation gets its own column', () => {
  // Mid-line, the closing punctuation carries the space that ends its word, and
  // still gets its own column — the last of its `.word`, which global.css relies
  // on to pull it flush against the chord.
  const midLine = '{chord_style: trailing}\nlyrics [C] ([Em] [G]) [D], [A]';
  assert.deepEqual(words(midLine), ['lyrics', '()', ',', '']);
  assert.match(
    renderSong(parseSong(midLine)),
    /<div class="chord">G<\/div><div class="lyrics"><\/div><\/div><div class="column"><div class="chord"><\/div><div class="lyrics">\) <\/div><\/div><\/span>/,
  );
});

await test('an opening bracket followed by a space is a word of its own', () => {
  assert.deepEqual(words('word ([C] la)'), ['word', '(', 'la)']);
});

await test('the renamed link directive fails, naming the file', () => {
  assert.throws(
    () => songMeta({ id: 'x', path: 'a/x.cho', source: '{meta: link https://example.com}' }),
    /a\/x\.cho: \{meta: link\} was renamed to \{meta: redirect\}/,
  );
  assert.equal(songMeta({ id: 'x', path: 'x.cho', source: '{title: X}' }).title, 'X');
});

await test('a lyric line needs a chord or an N.C. mark', () => {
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
});

await test('only the documented N.C. marks count', () => {
  assert.deepEqual(
    chordlessLines(
      ['[*nc]a', '[*N.C]b', '[*n.c.]c', '[*NC]d', '[*N.C.]e', '[*xN.C.]f', '[*N.C.x]g'].join('\n'),
    ),
    [1, 2, 3, 4, 6, 7],
  );
  // A line of whitespace is no lyric line.
  assert.deepEqual(chordlessLines('[C]a\n \n\t\nbare'), [4]);
});

const chords = (source: string): string[] =>
  [...renderSong(parseSong(source)).matchAll(/<div class="chord">([^<]+)<\/div>/g)].map(
    (match) => match[1] ?? '',
  );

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

await test('a later section of a pattern takes the chord run of the first, line by line', () => {
  // Brackets included, its own chords kept, and nothing past the first section's
  // length. A section without the attribute, and an inline song, take none.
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
  assert.deepEqual(chords(patterned), ['Bm', 'E', 'D', 'Bm', 'E', 'G']);
  assert.deepEqual(words(patterned).slice(4, 6), ['three', '()']);
  assert.deepEqual(chordlessLines(patterned), [9, 12]);
  assert.deepEqual(chordlessLines(patterned.replace('{chord_style: trailing}', '')), [7, 9, 12]);
});

await test('a run that opens with a bracket keeps it when replayed', () => {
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
});

await test('a replayed run carries the chords and brackets of the first section, never its words', () => {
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
});

await test('replayed brackets pair up when a closing bracket sticks to a word', () => {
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
  // A pair that opens and closes inside the dropped words leaves no closer behind:
  // only the pair of the first section remains.
  assert.equal(
    words(bracketAfterWord.replace('one ([Bm]two) [E]', 'one [Bm](two) [E]'))
      .join(' ')
      .match(/[()]/g)
      ?.join(''),
    '()',
  );
});

await test('brackets among the words pair up whatever surrounds them', () => {
  // A bracketed aside after the closer, several words before it, and an aside nested in another.
  assert.deepEqual(bracketsAmongWords('one ([Bm]two) (aside) [E]'), ['', 'later', '()']);
  assert.deepEqual(bracketsAmongWords('one ([Bm]two three) (aside) [E]'), ['', 'later', '()']);
  assert.deepEqual(bracketsAmongWords('one ([Bm]two ((aside))) [E]'), ['', 'later', '()']);
});

await test('a run of beat slashes between chords is replayed whole, however many there are', () => {
  assert.deepEqual(words(slashes('one [Bm] / / [E]')), ['one', '/ /', '', 'two', '/ /', '']);
  assert.deepEqual(chords(slashes('one [Bm] / / [E]')), ['Bm', 'E', 'Bm', 'E']);
});

await test('the report names every offending file and line', () => {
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
});

/** Every column as [chord, lyrics], in order. */
function columns(source: string): [string, string][] {
  const html = renderSong(parseSong(source));
  return [
    ...html.matchAll(
      /<div class="column"><div class="chord">(.*?)<\/div><div class="lyrics">(.*?)<\/div><\/div>/g,
    ),
  ].map((match) => [match[1] ?? '', match[2] ?? '']);
}

await test('a word fragment split off a column carries no chord', () => {
  assert.deepEqual(columns('And [G]grace my fears re[D]lieved'), [
    ['', 'And '],
    ['G', 'grace '],
    ['', 'my fears '],
    ['', 're'],
    ['D', 'lieved'],
  ]);
});

await test('whitespace after a chord closes the word before it, once', () => {
  assert.deepEqual(columns("Don't [Am]worry,[C] be happy"), [
    ['', "Don't "],
    ['Am', 'worry, '],
    ['C', ''],
    ['', 'be '],
    ['', 'happy'],
  ]);
  assert.deepEqual(columns('[C]a [G] b'), [
    ['C', 'a '],
    ['G', ''],
    ['', 'b'],
  ]);
});

await test('in a trailing run, brackets and punctuation leave the chord columns', () => {
  assert.deepEqual(columns('{chord_style: trailing}\nlyrics [C] ([Em] [G]) [D], [A]'), [
    ['', 'lyrics '],
    ['C', ''],
    ['', '('],
    ['Em', ''],
    ['G', ''],
    ['', ') '],
    ['D', ''],
    ['', ', '],
    ['A', ''],
  ]);
});

await test('in a trailing song, a chord over a word keeps its lyrics', () => {
  assert.deepEqual(columns('{chord_style: trailing}\n[C]la, [G]la'), [
    ['C', 'la, '],
    ['G', 'la'],
  ]);
  assert.deepEqual(columns('{chord_style: trailing}\nx [C],la'), [
    ['', 'x '],
    ['C', ',la'],
  ]);
  assert.deepEqual(columns('{chord_style: trailing}\nx [C]),'), [
    ['', 'x '],
    ['C', ''],
    ['', '),'],
  ]);
});

await test('an inline song keeps punctuation under its chord', () => {
  assert.deepEqual(columns('lyrics [C] ([Em] [G]) [D], [A]'), [
    ['', 'lyrics '],
    ['C', ''],
    ['', '( '],
    ['Em', ''],
    ['G', ') '],
    ['D', ', '],
    ['A', ''],
  ]);
});

await test('a word ends at the end of its row', () => {
  assert.equal(
    renderSong(parseSong('[C]a\n[G]b')),
    '<div class="chord-sheet"><div class="paragraph">' +
      '<div class="row"><span class="word"><div class="column"><div class="chord">C</div><div class="lyrics">a</div></div></span></div>' +
      '<div class="row"><span class="word"><div class="column"><div class="chord">G</div><div class="lyrics">b</div></div></span></div>' +
      '</div></div>',
  );
});

await test('a whitespace-only line breaks the paragraph and adds no row', () => {
  assert.deepEqual(columns('[C]a\n \n[G]b'), [
    ['C', 'a'],
    ['G', 'b'],
  ]);
  assert.equal(renderSong(parseSong('[C]a\n\t\n[G]b')).split('class="paragraph"').length - 1, 2);
});

/** The text of every lyrics cell, in order. */
function lyrics(source: string): string[] {
  const html = renderSong(parseSong(source));
  return [...html.matchAll(/<div class="lyrics">(.*?)<\/div>/g)].map((match) => match[1] ?? '');
}

const CHORUSES = '{soc: Pre}\n[C]alpha\n{eoc}\n\n{soc}\n[G]omega\n{eoc}\n\n';

await test('a labelled chorus recall replays the chorus with that label', () => {
  assert.deepEqual(lyrics(`${CHORUSES}{chorus: Pre}`), ['alpha', 'omega', 'alpha']);
});

await test('a bare or unmatched chorus recall replays the last chorus before it', () => {
  assert.deepEqual(lyrics(`${CHORUSES}{chorus}`), ['alpha', 'omega', 'omega']);
  assert.deepEqual(lyrics(`${CHORUSES}{chorus: Nope}`), ['alpha', 'omega', 'omega']);
  assert.deepEqual(lyrics('{soc}\n[C]alpha\n{eoc}\n\n{chorus}\n\n{soc}\n[G]omega\n{eoc}'), [
    'alpha',
    'alpha',
    'omega',
  ]);
});

await test('a chorus recall replays every line, as a chorus', () => {
  const source = '{soc}\n[C]alpha\n[G]beta\n{eoc}\n\n[D]verse\n\n{chorus}';
  assert.deepEqual(lyrics(source), ['alpha', 'beta', 'verse', 'alpha', 'beta']);
  assert.equal(renderSong(parseSong(source)).split('class="paragraph chorus"').length - 1, 2);
});

await test('a chorus recall with no chorus before it replays nothing', () => {
  assert.deepEqual(lyrics('{chorus}\n\n[C]verse'), ['verse']);
});

await test('a grid is its own paragraph, whatever surrounds it', () => {
  const grid =
    /<div class="paragraph grid"><div class="row"><div class="literal">\| C \. \|<\/div><\/div><\/div>/;
  for (const source of [
    '[C]text\n{sog}\n| C . |\n{eog}\n[G]more',
    '[C]text\n \n{start_of_grid}\n| C . |\n{end_of_grid}\n\t\n[G]more',
    '{sog}\n| C . |\n{eog}',
  ]) {
    assert.match(renderSong(parseSong(source)), grid);
    assert.deepEqual(lyrics(source), source.includes('text') ? ['text', 'more'] : []);
  }
});

await test('a run of whitespace in the lyrics is one space', () => {
  assert.deepEqual(lyrics('[C]a\t\tb   [G]c'), ['a ', 'b ', 'c']);
});

await test('a song with no lyric line renders', () => {
  assert.equal(
    renderSong(parseSong('{title: X}')),
    '<h1 class="title">X</h1><div class="chord-sheet"></div>',
  );
});

await test('transposing moves the chords and the key', () => {
  const up = renderTransposed('{key: C}\n[C]la [Am]la', 2);
  assert.match(up.html, /<div class="chord">D<\/div>/);
  assert.match(up.html, /<div class="chord">Bm<\/div>/);
  assert.equal(up.key, 'D');
  const same = renderTransposed('{key: C}\n[C]la', 0);
  assert.match(same.html, /<div class="chord">C<\/div>/);
  assert.equal(same.key, 'C');
  assert.equal(renderTransposed('[C]la', -1).key, undefined);
  assert.match(renderTransposed('[C]la', -1).html, /<div class="chord">B<\/div>/);
});

await test('the directives give the metadata', () => {
  assert.deepEqual(
    extractMeta(
      parseSong(
        [
          '{title: T}',
          '{artist: A}',
          '{album: Al}',
          '{meta: language pl}',
          '{key: G}',
          '{capo: 2}',
          '{copyright: PD}',
          '{meta: redirect https://example.org/x}',
          '{meta: tags a, b,,c }',
          '{meta: url https://example.org/y}',
        ].join('\n'),
      ),
    ),
    {
      title: 'T',
      artist: 'A',
      album: 'Al',
      language: 'pl',
      key: 'G',
      capo: 2,
      copyright: 'PD',
      redirect: 'https://example.org/x',
      urls: [{ href: 'https://example.org/y', label: 'example.org' }],
      tags: ['a', 'b', 'c'],
    },
  );
});

await test('missing directives give the defaults; a repeated one gives its first value', () => {
  assert.deepEqual(extractMeta(parseSong('{capo: x}\n{artist: A}\n{artist: B}')), {
    title: 'Untitled',
    artist: 'A',
    album: undefined,
    language: undefined,
    key: undefined,
    capo: undefined,
    copyright: undefined,
    redirect: undefined,
    urls: [],
    tags: [],
  });
  assert.equal(extractMeta(parseSong('')).artist, 'Unknown');
});

await test('a url label is the words after the href, or the host without a leading www', () => {
  assert.deepEqual(
    extractMeta(
      parseSong(
        [
          '{meta: url   https://awww.example.org/y  }',
          '{meta: url https://www.example.org/y  Live   set}',
        ].join('\n'),
      ),
    ).urls,
    [
      { href: 'https://awww.example.org/y', label: 'awww.example.org' },
      { href: 'https://www.example.org/y', label: 'Live set' },
    ],
  );
});

await test('a url that does not parse is its own label', () => {
  assert.deepEqual(extractMeta(parseSong('{meta: url nonsense}')).urls, [
    { href: 'nonsense', label: 'nonsense' },
  ]);
});

// The guard against a chordsheetjs bump that changes the markup groupWords reads.
await test('rendering fails when the formatter emits no column the grouping knows', (t) => {
  const song = parseSong('[C]la');
  t.mock.method(HtmlDivFormatter.prototype, 'format', () => '<div class="col">la</div>');
  assert.throws(() => renderSong(song), /groupWords matched no columns/);
  assert.throws(() => renderSong(parseSong('{title: X}\n[C]la')), /groupWords matched no columns/);
  assert.equal(renderSong(parseSong('{title: X}')), '<div class="col">la</div>');
});
