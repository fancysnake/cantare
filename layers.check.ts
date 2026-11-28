/**
 * Self-check for the GLIMPSE layer rules in oxlint.config.ts. A layer that
 * holds no code passes `mise run lint` whatever its rule says. This writes
 * each case's import line into a throwaway tree and lints the tree once.
 * Run it with `node layers.check.ts`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stdout } from 'node:process';

import { LAYERS, layers } from './oxlint.config.ts';
import manifest from './package.json' with { type: 'json' };

const OXLINT = join(import.meta.dirname, 'node_modules/.bin/oxlint');

/** [importing file, import line, banned] */
const CASES: [string, string, boolean][] = [
  ['src/lib/pacts/a.ts', "import './b';", true],
  ['src/lib/pacts/a.ts', "import '#pacts/b';", false],
  ['src/lib/pacts/a.ts', "import 'astro/zod';", false],
  ['src/lib/pacts/a.ts', "import '#specs/a';", true],
  ['src/lib/pacts/a.ts', "import '#mills/a';", true],
  ['src/lib/pacts/a.ts', "import '../pacts/b';", true],
  ['src/lib/pacts/a.ts', "import '../../../bin/cantare.js';", true],
  ['src/lib/pacts/a.ts', "import '../../../astro.config.mjs';", true],
  ['src/lib/pacts/a.ts', "import 'node:fs';", true],
  ['src/lib/pacts/a.ts', "import 'fs/promises';", true],
  ['src/lib/pacts/a.ts', "import 'astro';", true],
  ['src/lib/pacts/a.ts', "import 'astro/config';", true],
  ['src/lib/pacts/a.ts', "import 'astro:content';", true],
  ['src/lib/pacts/a.ts', "import 'virtual:cantare-config';", true],
  ['src/lib/pacts/a.ts', "import '@astrojs/mdx';", true],
  ['src/lib/pacts/a.ts', "import 'astro-pagefind';", true],
  ['src/lib/pacts/a.ts', "await import('node:fs');", true],
  ['src/lib/specs/a.ts', "import './b';", true],
  ['src/lib/specs/a.ts', "import '#pacts/a';", true],
  ['src/lib/specs/a.ts', "import 'path';", true],
  ['src/lib/mills/a.ts', "import './b';", true],
  ['src/lib/mills/a.ts', "import './sub/b';", true],
  ['src/lib/mills/a.ts', "import '#mills/b';", false],
  ['src/lib/mills/a.ts', "import '#pacts/a';", false],
  ['src/lib/mills/a.ts', "import '#specs/a';", false],
  ['src/lib/mills/a.ts', "import '#linksmith';", false],
  ['src/lib/mills/a.ts', "import '#links/a';", true],
  ['src/lib/mills/a.ts', "import '#links';", true],
  ['src/lib/mills/a.ts', "import '#inits/a';", true],
  ['src/lib/mills/a.ts', "export * from '#links/a';", true],
  ['src/lib/mills/a.ts', "await import('#links/a');", true],
  ['src/lib/mills/a.ts', "await import('astro:content');", true],
  ['src/lib/mills/a.ts', "import '../pacts/a';", true],
  ['src/lib/mills/a.ts', "import '../links/a';", true],
  ['src/lib/mills/a.ts', "import './../links/a';", true],
  ['src/lib/mills/a.ts', "import './x/../../links/a';", true],
  ['src/lib/mills/a.ts', "import '..';", true],
  ['src/lib/mills/a.ts', "import '.';", true],
  ['src/lib/mills/a.ts', "import '#mills/../links/a';", true],
  ['src/lib/mills/a.check.ts', "import '#links/a';", false],
  ['src/lib/mills/a.check.ts', "import '../links/a';", false],
  ['src/lib/links/a.ts', "import '#pacts/a';", false],
  ['src/lib/links/a.ts', "import 'node:fs';", false],
  ['src/lib/links/a.ts', "import '#specs/a';", true],
  ['src/lib/links/a.ts', "import '#mills/a';", true],
  ['src/lib/links/a.ts', "import '#inits/a';", true],
  ['src/lib/links/sub/a.ts', "import './b';", true],
  ['src/lib/links/sub/a.ts', "import '#links/b';", false],
  ['src/lib/links/sub/a.ts', "import '#pacts/a';", false],
  ['src/lib/links/sub/a.ts', "import '../b';", true],
  ['src/lib/links/sub/a.ts', "import '../../pacts/a';", true],
  ['src/lib/links/sub/a.ts', "import '../../../pages/p';", true],
  ['src/lib/links/sub/a.ts', "import '#mills/a';", true],
  ['src/lib/links/sub/deep/a.ts', "import './b';", true],
  ['src/lib/links/sub/deep/a.ts', "import '#pacts/a';", false],
  ['src/lib/links/sub/deep/a.ts', "import '#mills/a';", true],
  ['src/lib/links/sub/deep/a.ts', "import '../../../mills/a';", true],
  ['src/lib/inits/a.ts', "import './b';", true],
  ['src/lib/inits/a.ts', "import '#pacts/a';", false],
  ['src/lib/inits/a.ts', "import '#mills/a';", false],
  ['src/lib/inits/a.ts', "import '#links/sub/a';", false],
  ['src/lib/inits/a.ts', "import 'astro:content';", false],
  ['src/lib/inits/a.ts', "import '../links/a';", true],
  ['src/lib/inits/a.ts', "import '../../pages/p';", true],
  ['src/lib/inits/a.ts', "import '../../../astro.config.mjs';", true],
  ['src/pages/p.ts', "import '#pacts/a';", false],
  ['src/pages/p.ts', "import '#inits/a';", false],
  ['src/pages/p.ts', "import '../components/c';", false],
  ['src/pages/p.ts', "export type { CollectionEntry } from 'astro:content';", false],
  ['src/pages/p.ts', "import '#specs/a';", true],
  ['src/pages/p.ts', "import '#mills/a';", true],
  ['src/pages/p.ts', "import '#links/a';", true],
  ['src/pages/p.ts', "await import('#links/a');", true],
  ['src/pages/p.ts', "import '../lib/pacts/a';", true],
  ['src/pages/p.ts', "import '../lib/inits/a';", true],
  ['src/pages/p.ts', "import '../lib/flat';", true],
  ['src/pages/p.ts', "import '../lib';", true],
  ['src/pages/p.ts', "import '../../src/lib/mills/a';", true],
  ['src/pages/p.ts', "import '../pages/../lib/mills/a';", true],
  ['src/pages/p.ts', "export { getCollection } from 'astro:content';", true],
  ['src/pages/sub/p.ts', "import '#inits/a';", false],
  ['src/pages/sub/p.ts', "import '../../components/c';", false],
  ['src/pages/sub/p.ts', "import '#mills/a';", true],
  ['src/pages/sub/p.ts', "import '../../lib/inits/a';", true],
  ['src/pages/a/b/p.ts', "import './q';", false],
  ['src/pages/a/b/p.ts', "import '#inits/a';", false],
  ['src/pages/a/b/p.ts', "import '../../../layouts/l';", false],
  ['src/pages/a/b/p.ts', "import '#mills/a';", true],
  ['src/pages/a/b/p.ts', "import '../../../lib/mills/a';", true],
  ['src/pages/a/b/p.ts', "export { getCollection } from 'astro:content';", true],
  ['src/components/c.ts', "import '#inits/a';", false],
  ['src/components/c.ts', "import '#mills/a';", true],
  ['src/components/c.ts', "await import('../lib/links');", true],
  ['src/components/sub/c.ts', "import '../../lib/flat';", true],
  ['src/layouts/l.ts', "import '../styles/global.css';", false],
  ['src/layouts/l.ts', "import '#links/a';", true],
  ['src/layouts/l.ts', "import '../lib/flat';", true],
  ['src/content.config.ts', "import '#inits/a';", false],
  ['src/content.config.ts', "export { defineCollection } from 'astro:content';", false],
  ['src/content.config.ts', "import '#links/a';", true],
  ['src/content.config.ts', "import './lib/inits/a';", true],
  ['bin/b.js', "await import('astro');", false],
  ['bin/b.js', "import '#inits/a';", false],
  ['bin/b.js', "import '#links/a';", true],
  ['bin/b.js', "import '../src/lib/links/a';", true],
  ['bin/a/b.js', "import '../../src/lib/links/a';", true],
  ['src/lib/flat.ts', "import '../../astro.config.mjs';", true],
  ['astro.config.mjs', "import 'astro/config';", false],
  ['astro.config.mjs', "import './src/lib/flat';", true],
  ['astro.config.mjs', "import '#inits/a';", true],
];

// A layer missing from LAYERS has an alias that no rule bans.
assert.deepEqual(
  manifest.imports,
  Object.fromEntries(
    Object.keys(LAYERS).map((layer) => [`#${layer}/*`, `./src/lib/${layer}/*.ts`]),
  ),
);

// Case n of a file sits on line n + 1 of it.
const byFile = Map.groupBy(CASES, ([file]) => file);

const root = mkdtempSync(join(tmpdir(), 'layers-'));
try {
  for (const [file, cases] of byFile) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), cases.map(([, code]) => `${code}\n`).join(''));
  }
  writeFileSync(join(root, '.oxlintrc.json'), JSON.stringify(layers));
  const { stdout: report } = spawnSync(OXLINT, ['--format', 'json', '.'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 2 ** 26,
  });
  const { diagnostics } = JSON.parse(report) as {
    diagnostics: { code: string; filename: string; labels: { span: { line: number } }[] }[];
  };
  // A parse error or a bad config reports under another rule; either would
  // pass as a ban.
  assert.deepEqual(
    diagnostics.filter((d) => d.code !== 'eslint(no-restricted-imports)'),
    [],
  );
  const flagged = new Set(diagnostics.map((d) => `${d.filename}:${d.labels[0]?.span.line}`));
  for (const [file, cases] of byFile) {
    for (const [index, [, code, banned]] of cases.entries()) {
      assert.equal(
        flagged.has(`${file}:${index + 1}`),
        banned,
        `${file}: ${code} should be ${banned ? 'banned' : 'allowed'}`,
      );
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}

stdout.write('layer checks passed\n');
