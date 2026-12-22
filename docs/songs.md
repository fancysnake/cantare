# Adding a song

Create a [ChordPro](https://www.chordpro.org/chordpro/chordpro-introduction/)
file in `songs/`, e.g. `songs/my-song.cho`:

```text
{title: My Song}
{artist: Jane Doe}
{album: Campfire Classics}
{key: G}
{capo: 2}
{meta: tags folk, campfire}

{start_of_verse}
A [G]line of lyrics with [C]inline [D]chords
{end_of_verse}

{start_of_chorus}
The [Em]chorus gets an [C]accent [G]bar
{end_of_chorus}
```

That's it — rebuild and the song appears in the alphabetical list, its
artist/album/tag pages, and the search index. The filename becomes the URL
slug (`/songs/my-song/`).

Notes:

- `title` and `artist` are recommended; omitted, they fall back to
  "Untitled"/"Unknown". `album`, `key`, `capo`, `copyright`, and `tags` are
  optional. A `{copyright: ...}` notice is displayed under the chord sheet.
- Tags are comma-separated in a `{meta: tags ...}` directive.
- `{meta: redirect https://...}` makes the song open that page in a new tab
  instead of its own sheet — a quick way to list a song hosted elsewhere (e.g. Ultimate Guitar)
  without copying it. Only a title, artist and redirect are needed:

  ```text
  {title: Wonderwall}
  {artist: Oasis}
  {meta: redirect https://tabs.ultimate-guitar.com/tab/oasis/wonderwall-chords-27596}
  ```

  The song still shows up in lists, artist/tag pages, search and the random
  pick. A search result leads to the song's own page, with a button to the
  redirect target.

- `{meta: url https://...}` adds a button to the song's own page without
  redirecting lists away from it. Repeat the directive for more buttons. Unlike
  `redirect`, it suits a song with its own sheet, and the two can be combined.
  Text after the URL labels the button; without it, the button reads the URL's
  host minus `www.`, so label each one when two share a host:

  ```text
  {meta: url https://www.youtube.com/watch?v=abc Live, 1994}
  {meta: url https://www.youtube.com/watch?v=def Acoustic}
  ```

- Chord names use English notation (C D E F G A B).
- `{chord_style: trailing}` suits songbooks converted from documents, where a
  line's chords are listed after the lyrics instead of anchored to a syllable:

  ```text
  {chord_style: trailing}

  Are you going to Scarborough Fair	[Am] [G] [Am]
  ```

  Those chords render on the lyric line rather than in a row above it, and are
  still real chords — transposition and diagrams work as usual.

  In a trailing song, verses that share their chords need them written once.
  Give the sections the same `pattern`:

  ```text
  {start_of_verse: pattern="A"}
  Hello, darkness, my old friend	[Bm] [E]
  I've come to talk with you again	[D]
  {end_of_verse}

  {start_of_verse: pattern="A"}
  In restless dreams, I walked alone
  Narrow streets of cobblestone
  {end_of_verse}
  ```

  The first section of a pattern sets the chords. In each later section of that
  pattern, a line without chords takes the chords of the line at the same
  position: the first line from the first line, the second from the second. A
  line with its own chords keeps them. `pattern` works on any section, a chorus
  or a bridge too, and combines with a label:
  `{start_of_verse: label="Verse 2" pattern="A"}`.

  When every line of a section has the same chords, write them on one line and
  end that line with `[:]`:

  ```text
  {start_of_verse: pattern="B"}
  What shall we do with a drunken sailor	[Dm] [C] [Dm] [:]
  What shall we do with a drunken sailor
  Early in the morning
  {end_of_verse}

  {start_of_verse: pattern="B"}
  Shave his belly with a rusty razor
  Shave his belly with a rusty razor
  Shave his belly with a rusty razor
  Early in the morning
  {end_of_verse}
  ```

  Each later line of the section without chords takes the chords of the marked
  line. The mark stops at the end of its section, or at the end of the song when the song has no sections, and needs no `pattern`. With a
  `pattern`, a later section that is longer than the first takes the marked
  chords on its extra lines too. A line with its own chords keeps them, and a
  new `[:]` takes over for the rest of its section.

  `pattern` and `[:]` belong to cantare, not to ChordPro: other ChordPro
  programs show the later lines without chords, and `[:]` as a chord named `:`.

## Check the songs

```sh
npx cantare check ./songs
```

`check` reads every `.cho` file as the build does, and builds nothing. It
fails on a song the build would reject. It also fails on a lyric line that has
no chord, and prints each such line as `file:line`. Mark a line that is sung
without accompaniment with `[N.C.]` (or the annotation `[*N.C.]`):

```text
[Am]A line with a chord
[N.C.]A line sung without one
```

Lines without lyrics — directives, comments, tabs, grids — need no chord.
