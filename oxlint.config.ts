import type { DummyRuleMap, OxlintOverride } from 'oxlint';

import { builtinModules } from 'node:module';
import { defineConfig } from 'oxlint';

// GLIMPSE layers (https://glimpse.fancysnake.dev/). A layer is a folder of
// src/lib/, imported through its `#<layer>/*` alias from package.json; gates
// sit where the framework puts them.
// oxlint sees an import as text, not as a resolved path, so a rule bans the
// alias of each layer the importer may not use, every relative path under
// src/lib/, and the relative paths from a gate into src/lib/.
// Its regex engine has no lookahead and skips such a pattern without an error.

/** Each layer and the layers it may import besides itself. */
export const LAYERS: Record<string, string[]> = {
  pacts: [],
  specs: [],
  mills: ['pacts', 'specs'],
  links: ['pacts'],
  inits: ['pacts', 'specs', 'mills', 'links'],
};
/** Layers that run without the framework and Node. */
const PURE = new Set(['pacts', 'specs', 'mills']);
const GATES = [
  'src/content.config.ts',
  'src/pages/**',
  'src/layouts/**',
  'src/components/**',
  'bin/**',
];
const GATES_MESSAGE = 'Gates import pacts and inits only, through their aliases.';
const GATE_PATHS: Path[] = [
  {
    name: 'astro:content',
    importNames: ['getCollection', 'getEntry', 'getEntries'],
    message: 'Gates read songs through inits, not from the content collection.',
  },
];

interface Path {
  name: string;
  importNames: string[];
  message: string;
}
type Pattern = { message: string } & ({ regex: string } | { group: string[] });

const BUILTINS = builtinModules.filter((name) => !/[:/]/.test(name)).join('|');
const FRAMEWORK_MESSAGE =
  'pacts, specs and mills run without the framework and Node; astro/zod is the one exemption.';
const FRAMEWORK: Pattern[] = [
  {
    regex: `^(astro:|virtual:|node:|@astrojs/|astro-|astro$|(${BUILTINS})(/|$))`,
    message: FRAMEWORK_MESSAGE,
  },
  { group: ['astro/**', '!astro/zod'], message: FRAMEWORK_MESSAGE },
];
const EDGES: Pattern = {
  regex: '(^|/)astro\\.config(\\.mjs)?$',
  message: 'Nothing imports edges.',
};
// One spelling per module. A `..` step inside an alias would leave its layer.
const RELATIVE: Pattern = {
  regex: '^\\.|/\\.\\.(/|$)',
  message: 'Under src/lib/, import through a # alias.',
};

/** Bans the alias of each layer not in `allowed`. */
const aliasesExcept = (allowed: string[], message: string): Pattern[] => {
  const banned = Object.keys(LAYERS).filter((layer) => !allowed.includes(layer));
  return banned.length ? [{ regex: `^#(${banned.join('|')})(/|$)`, message }] : [];
};

const restrict = (files: string[], patterns: Pattern[], paths: Path[] = []): OxlintOverride => ({
  files,
  rules: { 'no-restricted-imports': ['error', { paths, patterns: [...patterns, EDGES] }] },
});

// When two overrides match a file, the later one replaces the rule.
const layerOverrides = Object.entries(LAYERS).map(([name, others]) => {
  const message = others.length
    ? `${name} imports ${others.join(' and ')} only.`
    : `${name} imports no other project code.`;
  return restrict(
    [`src/lib/${name}/**`],
    [RELATIVE, ...aliasesExcept([name, ...others], message), ...(PURE.has(name) ? FRAMEWORK : [])],
  );
});

/**
 * The typescript-eslint strict and stylistic type-checked rules that the
 * categories below leave off.
 */
const STRICT = [
  'adjacent-overload-signatures',
  'array-type',
  'ban-ts-comment',
  'ban-tslint-comment',
  'class-literal-property-style',
  'consistent-generic-constructors',
  'consistent-indexed-object-style',
  'consistent-type-assertions',
  'consistent-type-definitions',
  'dot-notation',
  'no-confusing-void-expression',
  'no-deprecated',
  'no-dynamic-delete',
  'no-empty-object-type',
  'no-explicit-any',
  'no-inferrable-types',
  'no-invalid-void-type',
  'no-misused-promises',
  'no-mixed-enums',
  'no-namespace',
  'no-non-null-assertion',
  'no-require-imports',
  'no-unnecessary-condition',
  'no-unsafe-argument',
  'no-unsafe-assignment',
  'no-unsafe-call',
  'no-unsafe-function-type',
  'no-unsafe-member-access',
  'no-unsafe-return',
  'non-nullable-type-assertion-style',
  'only-throw-error',
  'prefer-find',
  'prefer-for-of',
  'prefer-function-type',
  'prefer-includes',
  'prefer-literal-enum-member',
  'prefer-nullish-coalescing',
  'prefer-optional-chain',
  'prefer-promise-reject-errors',
  'prefer-regexp-exec',
  'prefer-string-starts-ends-with',
  'related-getter-setter-pairs',
  'require-await',
  'restrict-plus-operands',
  'return-await',
  'use-unknown-in-catch-callback-variable',
];

/** The layer rules alone, so `layers.check.ts` can lint a throwaway tree with them. */
export const layers: { rules: DummyRuleMap; overrides: OxlintOverride[] } = {
  rules: { 'no-restricted-imports': ['error', { patterns: [EDGES] }] },
  overrides: [
    ...layerOverrides,
    // Exemption: gates import inits. A static build has no seam that hands
    // `getStaticPaths` or a browser script its services, so they import them.
    restrict(
      GATES,
      [
        ...aliasesExcept(['pacts', 'inits'], GATES_MESSAGE),
        // A gate imports another gate by a relative path; src/lib/ only by an alias.
        { regex: '^\\.{1,2}/(.*/)?lib(/|$)', message: GATES_MESSAGE },
      ],
      GATE_PATHS,
    ),
    restrict(
      ['astro.config.mjs'],
      [{ regex: '^(#|\\.{1,2}/(.*/)?(src|bin)(/|$))', message: 'edges imports no project code.' }],
    ),
    // Checks sit next to the code they assert and may import across layers.
    { files: ['**/*.check.ts'], rules: { 'no-restricted-imports': 'off' } },
  ],
};

export default defineConfig({
  plugins: ['typescript', 'unicorn', 'oxc', 'import'],
  categories: { correctness: 'error', suspicious: 'error', perf: 'warn' },
  options: { typeAware: true, denyWarnings: true, reportUnusedDisableDirectives: 'error' },
  env: { browser: true, node: true, es2024: true },
  ignorePatterns: ['dist', 'site', '.astro'],
  rules: {
    ...layers.rules,
    ...Object.fromEntries(STRICT.map((rule) => [`typescript/${rule}`, 'error'])),
    'no-empty-function': 'error',
    // A stylesheet is imported for its effect alone.
    'import/no-unassigned-import': 'off',
    // The waits in the client scripts are sequential by intent.
    'no-await-in-loop': 'off',
    // The song loader spreads once per song at build time.
    'oxc/no-map-spread': 'off',
    // JSON.parse returns `any`, and the two places that read JSON assert its shape.
    'typescript/no-unsafe-type-assertion': 'off',
    // Numbers stringify deterministically; the SVG renderer interpolates
    // coordinates in nearly every line.
    'typescript/restrict-template-expressions': ['error', { allowNumber: true }],
  },
  overrides: layers.overrides,
});
