/**
 * Tests for the chord diagram: every coordinate is arithmetic on the fret
 * numbers, and a wrong one draws a wrong fingering that still looks like a
 * diagram. Run it with `node --test src/lib/mills/chord-diagram.check.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ChordPosition } from '#pacts/chord';

import { chordDiagramFor, chordDiagramSvg } from '#mills/chord-diagram';

const C_MAJOR: ChordPosition = {
  frets: [-1, 3, 2, 0, 1, 0],
  fingers: [0, 3, 2, 0, 1, 0],
  baseFret: 1,
  barres: [],
};
const F_MAJOR: ChordPosition = {
  frets: [1, 3, 3, 2, 1, 1],
  fingers: [1, 3, 4, 2, 1, 1],
  baseFret: 1,
  barres: [1],
};

const count = (text: string, part: string): number => text.split(part).length - 1;

await test('the frame holds the name, six strings and five fret lines', () => {
  const svg = chordDiagramSvg('C', C_MAJOR, 'chord diagram');
  assert.ok(
    svg.startsWith(
      '<svg viewBox="0 0 85 102" role="img" aria-label="C — chord diagram" xmlns="http://www.w3.org/2000/svg">',
    ),
  );
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(
    svg.includes(
      '<text x="41.5" y="11" text-anchor="middle" font-size="11" font-weight="600" fill="currentColor">C</text>',
    ),
  );
  assert.equal(count(svg, '<line '), 11);
  for (const x of [14, 25, 36, 47, 58, 69]) {
    assert.ok(svg.includes(`<line x1="${x}" y1="26" x2="${x}" y2="94" `), `string at ${x}`);
  }
  for (const y of [26, 43, 60, 77, 94]) {
    assert.ok(svg.includes(`<line x1="14" y1="${y}" x2="69" y2="${y}" `), `fret line at ${y}`);
  }
});

await test('the diagram holds no text but the name, the cross and the fingers', () => {
  const svg = chordDiagramSvg('C', C_MAJOR, 'chord diagram');
  assert.equal(svg.replace(/<[^>]*>/g, ''), 'C✕321');
});

await test('a muted string gets a cross and an open string a ring', () => {
  const svg = chordDiagramSvg('C', C_MAJOR, 'chord diagram');
  assert.equal(count(svg, '✕'), 1);
  assert.ok(
    svg.includes(
      '<text x="14" y="20" text-anchor="middle" font-size="8" fill="currentColor">✕</text>',
    ),
  );
  assert.equal(count(svg, 'r="3"'), 2);
  for (const x of [47, 69]) {
    assert.ok(
      svg.includes(
        `<circle cx="${x}" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1"/>`,
      ),
    );
  }
});

await test('a fretted string gets a dot in its fret, with the finger number', () => {
  const svg = chordDiagramSvg('C', C_MAJOR, 'chord diagram');
  assert.equal(count(svg, 'r="4.5"'), 3);
  for (const [x, y, finger] of [
    [25, 68.5, 3],
    [36, 51.5, 2],
    [58, 34.5, 1],
  ] as const) {
    assert.ok(svg.includes(`<circle cx="${x}" cy="${y}" r="4.5" fill="currentColor"/>`));
    assert.ok(
      svg.includes(
        `<text x="${x}" y="${y + 2.5}" text-anchor="middle" font-size="7" fill="var(--color-surface, #fff)">${finger}</text>`,
      ),
    );
  }
});

await test('a dot with no finger carries no number', () => {
  const svg = chordDiagramSvg('X', { ...C_MAJOR, fingers: [0, 0, 0, 0, 0, 0] }, 'chord diagram');
  assert.equal(count(svg, 'r="4.5"'), 3);
  assert.equal(count(svg, 'font-size="7"'), 0);
  const unlisted = chordDiagramSvg('X', { ...C_MAJOR, fingers: [] }, 'chord diagram');
  assert.equal(count(unlisted, 'font-size="7"'), 0);
});

await test('the first position draws the nut, a higher one names its fret', () => {
  const open = chordDiagramSvg('C', C_MAJOR, 'chord diagram');
  assert.ok(open.includes('<rect x="13.5" y="23" width="56" height="3" fill="currentColor"/>'));
  assert.ok(!open.includes('fr</text>'));
  const high = chordDiagramSvg('C', { ...C_MAJOR, baseFret: 3 }, 'chord diagram');
  assert.ok(!high.includes('<rect'));
  assert.ok(high.includes('<text x="74" y="37.5" font-size="8" fill="currentColor">3fr</text>'));
});

await test('a barre spans its outermost strings', () => {
  const svg = chordDiagramSvg('F', F_MAJOR, 'chord diagram');
  assert.ok(
    svg.includes(
      '<line x1="14" y1="34.5" x2="69" y2="34.5" stroke="currentColor" stroke-width="8" stroke-linecap="round" opacity="0.85"/>',
    ),
  );
  const inner = chordDiagramSvg(
    'X',
    { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barres: [3] },
    'chord diagram',
  );
  assert.ok(
    inner.includes(
      '<line x1="36" y1="68.5" x2="58" y2="68.5" stroke="currentColor" stroke-width="8"',
    ),
  );
});

await test('a barre on one string draws no bar', () => {
  const svg = chordDiagramSvg('X', { ...C_MAJOR, barres: [1] }, 'chord diagram');
  assert.equal(count(svg, 'stroke-width="8"'), 0);
});

await test('the name and the label are escaped', () => {
  const svg = chordDiagramSvg('A<"&>', C_MAJOR, 'x<"&>');
  assert.ok(svg.includes('aria-label="A&lt;&quot;&amp;&gt; — x&lt;&quot;&amp;&gt;"'));
  assert.ok(svg.includes('fill="currentColor">A&lt;&quot;&amp;&gt;</text>'));
  assert.ok(
    chordDiagramSvg('A&&', C_MAJOR, '""<<>>').includes(
      '"A&amp;&amp; — &quot;&quot;&lt;&lt;&gt;&gt;"',
    ),
  );
});

await test('a displayed chord name finds its diagram', () => {
  const data = { 'A|minor': C_MAJOR };
  assert.equal(chordDiagramFor('Am', data, 'label'), chordDiagramSvg('Am', C_MAJOR, 'label'));
  assert.equal(chordDiagramFor('Bm', data, 'label'), null);
  assert.equal(chordDiagramFor('N.C.', data, 'label'), null);
});
