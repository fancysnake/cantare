/**
 * Tests for song.ts: word grouping, chorus and chord-pattern recalls,
 * transposition, the chord check and the metadata. Most read the formatter's
 * HTML back, which neither `astro check` nor oxlint can see. Run it with
 * `node --test src/lib/mills/song.check.ts`.
 */
import { HtmlDivFormatter } from 'chordsheetjs';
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

/** The plain text of each `.word` span, chords and other marks stripped. */
function words(source: string): string[] {
  const html = renderSong(parseSong(source));
  return [...html.matchAll(/<span class="word">(.*?)<\/span>/g)].map((match) =>
    (match[1] ?? '')
      .replace(/<div class="(?!column|lyrics)[^"]*">.*?<\/div>/g, '')
      .replace(/<[^>]*>/g, '')
      .trim(),
  );
}

const COLUMN =
  /<div class="column"><div class="chord">(.*?)<\/div><div class="lyrics">(.*?)<\/div><\/div>/g;

/** Every column of rendered html as [chord, lyrics], in order. */
function columnsIn(html: string): [string, string][] {
  return [...html.matchAll(COLUMN)].map((match) => [match[1] ?? '', match[2] ?? '']);
}

const chordsIn = (html: string): string[] =>
  columnsIn(html)
    .map(([chord]) => chord)
    .filter(Boolean);

/** Every column of a song as [chord, lyrics], in order. */
const columns = (source: string): [string, string][] => columnsIn(renderSong(parseSong(source)));

const chords = (source: string): string[] => chordsIn(renderSong(parseSong(source)));

/** The text of every lyrics cell, in order. */
const lyrics = (source: string): string[] => columns(source).map(([, text]) => text);

/** A trailing song of two sections of one chord pattern: the `first` lines, then the `later` ones. */
const twoSections = (pattern: string, first: string[], later: string[]): string =>
  [
    '{chord_style: trailing}',
    `{sov pattern="${pattern}"}`,
    ...first,
    '{eov}',
    `{sov pattern="${pattern}"}`,
    ...later,
    '{eov}',
  ].join('\n');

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

const bracketsAmongWords = (first: string): string[] =>
  words(twoSections('F', [first], ['later'])).slice(-3);

const slashes = (first: string): string => twoSections('D', [first], ['two']);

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

await test('a line marked [:] gives its chord run to the chordless lines after it', () => {
  // In its own section, and in a later section of its pattern past the first
  // section's length. A line with its own chords keeps them; a later mark takes over.
  const repeated = twoSections(
    'R',
    ['one [Em] ([D]) [:]', 'two', 'three [G]'],
    ['four', 'five', 'six', 'seven', 'eight [C] [:]', 'nine'],
  );
  const first = ['Em', 'D', 'Em', 'D', 'G'];
  assert.deepEqual(chords(repeated), [...first, ...first, 'Em', 'D', 'C', 'C']);
  assert.deepEqual(words(repeated).slice(0, 4), ['one', '()', 'two', '()']);
  assert.doesNotMatch(renderSong(parseSong(repeated)), />:</);
  assert.deepEqual(chordlessLines(repeated), []);
});

await test('a [:] mark stops at the end of its section and needs chords on its line', () => {
  const scoped = [
    '{chord_style: trailing}',
    '{sov}',
    'one [Em] [:]',
    'two',
    '{eov}',
    'three',
    '{soc}',
    'four [:]',
    'five',
    '{eoc}',
  ].join('\n');
  assert.deepEqual(chords(scoped), ['Em', 'Em']);
  assert.deepEqual(chordlessLines(scoped), [6, 8, 9]);
  // An inline song shows the mark as the chord the parser reads.
  assert.deepEqual(chords(scoped.replace('{chord_style: trailing}', '')), ['Em', ':', ':']);
});

await test('a [:] mark works in a song without sections', () => {
  const loose = ['{chord_style: trailing}', 'one [Em] [:]', 'two', 'three'].join('\n');
  assert.deepEqual(chords(loose), ['Em', 'Em', 'Em']);
  assert.deepEqual(chordlessLines(loose), []);
});

await test('a line without chords in the first section does not block the repeated run', () => {
  const intro = [
    '{chord_style: trailing}',
    '{sov pattern="A"}',
    'intro',
    'one [C] [:]',
    'two',
    '{eov}',
    '{sov pattern="A"}',
    'a',
    'b',
    'c',
    'd',
    '{eov}',
  ].join('\n');
  assert.deepEqual(chords(intro), ['C', 'C', 'C', 'C', 'C', 'C']);
  assert.deepEqual(chordlessLines(intro), [3]);
});

await test('a run that opens with a bracket keeps it when replayed', () => {
  const bracketFirst = twoSections('B', ['one\t([Bm]) [E]'], ['two']);
  assert.deepEqual(words(bracketFirst), ['one', '()', '', 'two', '()', '']);
});

await test('a replayed run carries the chords and brackets of the first section, never its words', () => {
  const wordsBorrowed = twoSections('C', ['[*N.C.]one', 'a [G]two'], ['three', 'four']);
  assert.deepEqual(words(wordsBorrowed).slice(3), ['three', '', 'four', '']);
  assert.deepEqual(chords(wordsBorrowed), ['G', 'G']);
});

await test('replayed brackets pair up when a closing bracket sticks to a word', () => {
  const bracketAfterWord = twoSections('E', ['one ([Bm]two) [E]'], ['three']);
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

const FAR_SPELLING = /^(?:Cb|Fb|B#|E#)/;

/** The key and the distinct chords of a transposed song. */
function transposed(
  source: string,
  semitones: number,
): { key: string | undefined; chords: string[] } {
  const { html, key } = renderTransposed(source, semitones);
  return { key, chords: [...new Set(chordsIn(html))] };
}

await test('a transposed song lands in a key that players read', () => {
  const minor = '{key: Am}\n[Am]a [G]b [C]c [D]d [Dm]e [E7]f';
  const sharpMinor = { key: 'F#m', chords: ['F#m', 'E', 'A', 'B', 'Bm', 'C#7'] };
  assert.deepEqual(transposed(minor, -3), sharpMinor);
  assert.deepEqual(transposed(minor, 9), sharpMinor);
  const major = '{key: G}\n[G]a [D]b [C]c [Em]d';
  const flatMajor = { key: 'Bb', chords: ['Bb', 'F', 'Eb', 'Gm'] };
  assert.deepEqual(transposed(major, 3), flatMajor);
  assert.deepEqual(transposed(major, -9), flatMajor);
});

await test('no transposition spells a main chord of the key Cb, Fb, B# or E#', () => {
  const major = '{key: C}\n[C]a [Dm]b [Em]c [F]d [G7]e [Am]f';
  const minor = '{key: Am}\n[Am]a [C]b [Dm]c [E7]d [F]e [G]f';
  for (const source of [major, minor]) {
    for (let semitones = 1; semitones <= 11; semitones += 1) {
      const up = transposed(source, semitones);
      assert.deepEqual(up, transposed(source, semitones - 12));
      assert.deepEqual(
        [up.key ?? '', ...up.chords].filter((name) => FAR_SPELLING.test(name)),
        [],
        `${source} at +${semitones}`,
      );
    }
  }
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

await test('a column marked with something other than a chord is grouped like the rest', () => {
  assert.deepEqual(words('[N.C.]spoken'), ['spoken']);
  assert.deepEqual(words('[*N.C.]spoken'), ['spoken']);
  assert.deepEqual(words('[C]a [N.C.]spo[*N.C.]ken [|]wo[G]rd'), ['a', 'spoken', 'word']);
});

// The guard against a chordsheetjs bump that changes the markup groupWords reads.
await test('rendering fails when the formatter emits no column the grouping knows', (t) => {
  const song = parseSong('[C]la');
  t.mock.method(HtmlDivFormatter.prototype, 'format', () => '<div class="col">la</div>');
  assert.throws(() => renderSong(song), /groupWords missed a column/);
  assert.throws(() => renderSong(parseSong('{title: X}\n[C]la')), /groupWords missed a column/);
  assert.equal(renderSong(parseSong('{title: X}')), '<div class="col">la</div>');
});

await test('rendering fails when the grouping misses one column of many', (t) => {
  const song = parseSong('[C]la [G]la');
  const known = '<div class="column"><div class="chord">C</div><div class="lyrics">la </div></div>';
  let html = '';
  t.mock.method(HtmlDivFormatter.prototype, 'format', () => html);
  for (const changed of [
    '<div class="column"><span class="chord">G</span><div class="lyrics">la</div></div>',
    '<div class="column wide"><div class="chord">G</div><div class="lyrics">la</div></div>',
  ]) {
    for (html of [known + changed, changed + known]) {
      assert.throws(() => renderSong(song), /groupWords missed a column/);
    }
  }
  html = known + known;
  assert.equal(renderSong(song).split('class="word"').length - 1, 2);
});
