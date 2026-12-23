import {
  ChordLyricsPair,
  ChordProParser,
  HtmlDivFormatter,
  Tag,
  CHORUS,
  type Line,
  type Song,
} from 'chordsheetjs';

import type { SongFile, SongMeta, SongUrl } from '#pacts/song';

const GRID_OPEN = /^\s*\{\s*(?:start_of_grid|sog)\b/i;
const GRID_CLOSE = /^\s*\{\s*(?:end_of_grid|eog)\b/i;

// chordsheetjs tags a paragraph as `grid` only when every line in it is a grid
// line. Two things break that, leaving the grid without its class (and so
// unhidable in lyrics-only mode):
//   1. chordsheetjs treats a whitespace-only line as content, not a paragraph
//      break, so a stray " " line next to a grid is absorbed as an empty lyric
//      row — making the paragraph mixed-type (INDETERMINATE).
//   2. A grid not separated from neighbouring content by a blank line at all
//      merges into that content's paragraph.
// Normalize whitespace-only lines to truly empty, then ensure a blank line
// around the grid delimiters, so every grid is its own paragraph.
function isolateGrids(source: string): string {
  const lines = source.split('\n').map((line) => (line.trim() === '' ? '' : line));
  const out: string[] = [];
  lines.forEach((line, i) => {
    const prev = out[out.length - 1];
    if (GRID_OPEN.test(line) && prev !== undefined && prev !== '') out.push('');
    out.push(line);
    const next = lines[i + 1];
    if (GRID_CLOSE.test(line) && next !== undefined && next !== '') out.push('');
  });
  return out.join('\n');
}

// chordsheetjs's expandChorusDirective replays only the last chorus block and
// treats `{chorus: Label}` as decoration — so `{soc: Pre-chorus}` blocks get
// recalled wrongly, and a second recall collides with the first. Expand here
// instead: `{chorus: Label}` replays the chorus whose `{soc: Label}` matches;
// bare/unmatched falls back to the last chorus before the recall. Recall line
// retagged chorus so its paragraph (label + lyrics) keeps the accent border.
function recallLabel(line: Line): string | undefined {
  const tag = line.items.find((item): item is Tag => item instanceof Tag && item.name === CHORUS);
  return tag?.value === '' ? undefined : tag?.value;
}

function expandChorusRecalls(song: Song): Song {
  // Build blocks (label + lyrics between soc/eoc) as we walk, so a recall sees
  // only blocks defined before it.
  const blocks: { label: string; lines: Line[] }[] = [];
  let current: { label: string; lines: Line[] } | null = null;
  const expanded: Line[] = [];
  for (const line of song.lines) {
    const soc = line.items.find(
      (item): item is Tag => item instanceof Tag && item.name === 'start_of_chorus',
    );
    const eoc = line.items.some((item) => item instanceof Tag && item.name === 'end_of_chorus');
    if (soc) {
      current = { label: soc.value, lines: [] };
      blocks.push(current);
    } else if (eoc) {
      current = null;
    } else if (current && line.type === CHORUS && line.hasRenderableItems()) {
      current.lines.push(line);
    }

    expanded.push(line);
    if (line.items.some((item) => item instanceof Tag && item.name === CHORUS)) {
      const label = recallLabel(line);
      const target = blocks.findLast((b) => b.label === label) ?? blocks[blocks.length - 1];
      if (target) {
        line.type = CHORUS;
        for (const source of target.lines) {
          const clone = source.clone();
          clone.type = CHORUS;
          expanded.push(clone);
        }
      }
    }
  }

  song.lines = expanded;
  return song;
}

// A pair carries every word up to the next chord anchor, so its last word may
// be a fragment continuing into the next column (`my fears re` before
// `[D]lieved`) — and groupWords, which can only decide per column, then has to
// hold the whole run together to keep that word intact.
//
// Split off just that fragment, while the AST still marks where it starts:
// afterwards a column ends at a word boundary or continues a word, never both,
// so the rule holds per column. Complete words stay in one column on purpose —
// as a box that reflows internally, which is what lets a narrow multi-column
// layout wrap the lyrics rather than displace what follows them.
const TRAILING_FRAGMENT = /^(.*\s)(\S+)$/;

// Lyrics-only mode renders a column's whitespace rather than collapsing it, so
// a run has to be one space wide — a source tab, which legacy songbooks use to
// push a trailing chord run clear of the lyrics, would open to a full tab stop.
const WHITESPACE_RUN = /\s+/g;

function splitWords(song: Song): Song {
  for (const line of song.lines) {
    const items: Line['items'] = [];
    for (const item of line.items) {
      if (!(item instanceof ChordLyricsPair)) {
        items.push(item);
        continue;
      }
      let lyrics = (item.lyrics ?? '').replace(WHITESPACE_RUN, ' ');
      // Leading whitespace (`[C] be happy`) is the tail of the preceding word,
      // and the formatter drops it from the head of a column — hand it back so
      // the boundary survives as trailing whitespace on the word it closes.
      const previous = items[items.length - 1];
      if (lyrics.startsWith(' ') && previous instanceof ChordLyricsPair) {
        const before = previous.lyrics ?? '';
        if (!/\s$/.test(before)) previous.lyrics = `${before} `;
        lyrics = lyrics.slice(1);
      }
      const fragment = TRAILING_FRAGMENT.exec(lyrics);
      const parts = fragment ? [fragment[1] ?? '', fragment[2] ?? ''] : [lyrics];
      parts.forEach((part, index) => {
        if (index > 0) {
          items.push(new ChordLyricsPair('', part));
          return;
        }
        const head = item.clone();
        head.lyrics = part;
        items.push(head);
      });
    }
    line.items = items;
  }
  return song;
}

export function isTrailing(song: Song): boolean {
  return song.metadata.get('chord_style') === 'trailing';
}

const OPENING_BRACKET = /[([{]$/;
const CLOSING_BRACKETS = /[)\]}]+$/;
const BRACKET_PAIR = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/g;
const PUNCTUATION = /^[^\p{L}\p{N}\s]+$/u;

// In a trailing chord run, brackets and punctuation enclose chords rather than
// anchor them (`[C] ([Em] [G]), [D]`). An opening bracket binds to the chord
// after it, so it sheds the space that would close its word; punctuation after
// a chord moves to a column of its own beside it.
function splitTrailingPunctuation(song: Song): Song {
  if (!isTrailing(song)) return song;
  for (const line of song.lines) {
    const items: Line['items'] = [];
    for (const item of line.items) {
      const previous = items[items.length - 1];
      items.push(item);
      if (!(item instanceof ChordLyricsPair)) continue;
      if (previous instanceof ChordLyricsPair && OPENING_BRACKET.test(previous.lyrics ?? '')) {
        item.lyrics = (item.lyrics ?? '').trimStart();
      }
      const lyrics = item.lyrics ?? '';
      if (item.chords && PUNCTUATION.test(lyrics.trimEnd())) {
        item.lyrics = '';
        items.push(new ChordLyricsPair('', lyrics));
      }
    }
    line.items = items;
  }
  return song;
}

const NO_CHORD_MARK = /^N\.C\.$/;

function isMarked(item: Line['items'][number]): boolean {
  return (
    item instanceof ChordLyricsPair &&
    (item.chords.trim() !== '' || NO_CHORD_MARK.test((item.annotation ?? '').trim()))
  );
}

function isSung(line: Line): boolean {
  return line.items.some(
    (item) => item instanceof ChordLyricsPair && (item.lyrics ?? '').trim() !== '',
  );
}

// Drops balanced bracket pairs, nested ones too, and the space before the
// closing brackets that stay.
function withoutBracketPairs(text: string): string {
  let rest = text;
  for (let before = ''; before !== rest;) {
    before = rest;
    rest = rest.replaceAll(BRACKET_PAIR, '');
  }
  return rest.trimEnd();
}

// The chords of a line, from the first mark on, with the opening bracket that
// stands before it. Words are dropped; spaces, punctuation and the closing
// brackets stuck to a word stay.
function chordRun(line: Line): Line['items'] {
  const first = line.items.findIndex(isMarked);
  if (first === -1) return [];
  const before = line.items[first - 1];
  const opener =
    before instanceof ChordLyricsPair ? OPENING_BRACKET.exec(before.lyrics ?? '')?.[0] : undefined;
  const marks = line.items.slice(first).map((item) => {
    const copy = item.clone();
    if (copy instanceof ChordLyricsPair) {
      const lyrics = (copy.lyrics ?? '').trim();
      if (lyrics !== '' && !PUNCTUATION.test(lyrics.replaceAll(/\s+/g, ''))) {
        copy.lyrics = CLOSING_BRACKETS.exec(withoutBracketPairs(lyrics))?.[0] ?? '';
      }
    }
    return copy;
  });
  return [...(opener ? [new ChordLyricsPair('', opener)] : []), ...marks];
}

// Puts a copy of a recorded run after a line, one space past its lyrics.
function appendChordRun(line: Line, run: Line['items'] = []): void {
  if (run.length === 0) return;
  const last = line.items.findLast((item) => item instanceof ChordLyricsPair);
  if (last && !/\s$/.test(last.lyrics ?? '')) last.lyrics = `${last.lyrics ?? ''} `;
  line.items.push(...run.map((item) => item.clone()));
}

const REPEAT_MARK = ':';

// Removes the `[:]` mark of a line, which the parser reads as a chord; true
// when the line had one.
function takeRepeatMark(line: Line): boolean {
  const at = line.items.findIndex(
    (item) => item instanceof ChordLyricsPair && item.chords.trim() === REPEAT_MARK,
  );
  if (at === -1) return false;
  line.items.splice(at, 1);
  return true;
}

// Each `{start_of_*}` section: its `pattern` attribute, and its lines that
// carry lyrics or a chord mark, in order. Lines outside any section form a
// section of their own, with no pattern.
function sections(lines: Line[]): { name: string | undefined; rows: Line[] }[] {
  const found: { name: string | undefined; rows: Line[] }[] = [];
  let open: Line[] | undefined;
  for (const line of lines) {
    const tag = line.items.find((item): item is Tag => item instanceof Tag);
    if (tag?.name.startsWith('start_of_')) {
      open = [];
      found.push({ name: tag.attributes.pattern, rows: open });
    } else if (tag?.name.startsWith('end_of_')) {
      open = undefined;
    } else if (isSung(line) || line.items.some(isMarked)) {
      if (!open) {
        open = [];
        found.push({ name: undefined, rows: open });
      }
      open.push(line);
    }
  }
  return found;
}

// Chord recall in a trailing song. ChordPro's own recall (`cc` and `[^]`) needs
// one mark per chord, so neither form is ChordPro's.
// - `[:]` on a line with chords: each later line of the section with no chord
//   of its own gets that line's run.
// - `{start_of_verse: pattern="A"}`: the first section of a pattern keeps the
//   run of each of its lines. In a later section of that pattern, a line with no
//   chord of its own gets the run of the line at the same position; past the
//   first section's length, the run its last `[:]` set.
// Lines are changed in place, never added, so line numbers stay the file's.
function replayChordPatterns(song: Song): Song {
  if (!isTrailing(song)) return song;
  const patterns = new Map<
    string,
    { runs: (Line['items'] | undefined)[]; repeat: Line['items'] | undefined }
  >();
  for (const { name, rows } of sections(song.lines)) {
    const recorded = name === undefined ? undefined : patterns.get(name);
    let repeat: Line['items'] | undefined;
    const runs = rows.map((line, position) => {
      const repeats = takeRepeatMark(line);
      if (!line.items.some(isMarked)) {
        const run = repeat ?? recorded?.runs[position] ?? recorded?.repeat;
        appendChordRun(line, run);
        return run;
      }
      const run = chordRun(line);
      if (repeats) repeat = run;
      return run;
    });
    if (name !== undefined && !recorded) patterns.set(name, { runs, repeat });
  }
  return song;
}

export function parseSong(source: string): Song {
  return splitWords(
    splitTrailingPunctuation(
      expandChorusRecalls(replayChordPatterns(new ChordProParser().parse(isolateGrids(source)))),
    ),
  );
}

// A mid-word chord (`e[A]xist`) still splits one word across columns, and each
// column wraps independently. Wrap each run of columns belonging to one word in
// a `.word` span (kept together via CSS) so lines wrap between words but never
// inside one. Given splitWords' invariant, a word ends at the column whose
// lyrics end in whitespace, or at a row/paragraph boundary (any non-column
// markup between two columns). The mark over the lyrics has a class per kind:
// `chord`, `no-chord`, `annotation`, `barline`, ….
const COLUMN =
  /<div class="column"><div class="[^"]*">.*?<\/div><div class="lyrics">(.*?)<\/div><\/div>/g;
const COLUMN_START = /<div class="column[ "]/g;

function groupWords(html: string): string {
  let result = '';
  let pos = 0;
  let inWord = false;
  for (const match of html.matchAll(COLUMN)) {
    const between = html.slice(pos, match.index);
    if (between.length > 0 && inWord) {
      result += '</span>';
      inWord = false;
    }
    result += between;
    if (!inWord) {
      result += '<span class="word">';
      inWord = true;
    }
    result += match[0];
    if (/\s$/.test(match[1] ?? '')) {
      result += '</span>';
      inWord = false;
    }
    pos = match.index + match[0].length;
  }
  if (inWord) result += '</span>';
  result += html.slice(pos);
  return result;
}

function hasColumns(song: Song): boolean {
  return song.lines.some((line) =>
    line.items.some((item) => item instanceof ChordLyricsPair && item.isRenderable()),
  );
}

export function renderSong(song: Song): string {
  // Recalls already expanded in parseSong; chordsheetjs's expandChorusDirective
  // stays off — it replays only the last chorus, ignores `{chorus: Label}`.
  const html = new HtmlDivFormatter().format(song);
  // COLUMN hardcodes HtmlDivFormatter's div nesting: a chordsheetjs bump that
  // changes it for some columns would silently leave them out of word grouping.
  // One that renames `column` itself leaves none to count, so ask the song.
  const grouped = html.match(COLUMN)?.length ?? 0;
  const total = html.match(COLUMN_START)?.length ?? 0;
  if (grouped !== total || (total === 0 && hasColumns(song))) {
    throw new Error('groupWords missed a column — HtmlDivFormatter markup changed');
  }
  return groupWords(html);
}

interface RenderedSheet {
  html: string;
  key?: string | undefined;
}

// chordsheetjs spells a transposed key by direction, sharp going up and flat
// going down, so some land in a key full of Cb and Fb, or B# and E#.
// Each such key, with the accidental that spells its practical twin.
const RESPELL: Record<string, '#' | 'b'> = {
  'C#': 'b',
  'D#': 'b',
  'G#': 'b',
  'A#': 'b',
  'A#m': 'b',
  Gb: '#',
  Dbm: '#',
  Ebm: '#',
  Gbm: '#',
  Abm: '#',
};

function transposeSong(song: Song, semitones: number): Song {
  const transposed = song.transpose(semitones, { normalizeChordSuffix: true });
  const accidental = RESPELL[transposed.key ?? ''];
  return accidental
    ? song.transpose(semitones, { accidental, normalizeChordSuffix: true })
    : transposed;
}

export function renderTransposed(source: string, semitones: number): RenderedSheet {
  let song = parseSong(source);
  if (semitones !== 0) song = transposeSong(song, semitones);
  return { html: renderSong(song), key: song.key ?? undefined };
}

/** Thrown by `requireChords`; the CLI prints its message alone, without a stack. */
export class ChordlessLinesError extends Error {
  override name = 'ChordlessLinesError';
}

/** The 1-based numbers of the lyric lines that carry neither a chord, their own or their pattern's, nor an N.C. mark, `[N.C.]` or `[*N.C.]`. */
export function chordlessLines(source: string): number[] {
  // The parser's own lines: parseSong inserts and replays lines, so its numbers are not the file's.
  return replayChordPatterns(new ChordProParser().parse(source)).lines.flatMap((line) => {
    return isSung(line) && !line.items.some(isMarked) && line.lineNumber !== null
      ? [line.lineNumber + 1]
      : [];
  });
}

/** Throws, listing every `path:line`, when a song file has a lyric line with neither a chord nor an N.C. mark. */
export function requireChords(files: SongFile[]): void {
  const chordless = files.flatMap(({ path, source }) =>
    chordlessLines(source).map((line) => `${path}:${line}`),
  );
  if (chordless.length > 0) {
    throw new ChordlessLinesError(
      `Lyric lines with neither a chord nor an N.C. mark ([N.C.]):\n${chordless.join('\n')}`,
    );
  }
}

function single(value: string | string[] | null | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

/** The metadata of a song file; throws, naming the file, on a directive that no longer exists. */
export function songMeta({ path, source }: SongFile): SongMeta {
  const song = parseSong(source);
  // chordsheetjs would drop the old directive silently, leaving a link-only song an empty sheet.
  if (song.metadata.get('link') !== null) {
    throw new Error(`${path}: {meta: link} was renamed to {meta: redirect}.`);
  }
  return extractMeta(song);
}

export function extractMeta(song: Song): SongMeta {
  const meta = song.metadata;
  const tags = single(meta.get('tags'));

  return {
    title: single(meta.get('title')) ?? 'Untitled',
    artist: single(meta.get('artist')) ?? 'Unknown',
    album: single(meta.get('album')),
    language: single(meta.get('language')),
    key: single(meta.get('key')),
    capo: maybeNumber(single(meta.get('capo'))),
    copyright: single(meta.get('copyright')),
    redirect: single(meta.get('redirect')),
    // A repeated directive arrives as an array.
    urls: [meta.get('url') ?? []].flat().map(songUrl),
    tags: tags
      ? tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
  };
}

/** `{meta: url https://… Optional label}`; without a label, the host names the button. */
function songUrl(value: string): SongUrl {
  const [href = '', ...words] = value.trim().split(/\s+/);
  const label = words.join(' ') || (URL.parse(href)?.hostname.replace(/^www\./, '') ?? href);
  return { href, label };
}

function maybeNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}
