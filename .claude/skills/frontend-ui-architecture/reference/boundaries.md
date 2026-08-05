# Layers, boundaries, and enforcement

## Contents

- Two layouts: feature-based and FSD
- Choosing between them
- The dependency rule
- Enforcement: ESLint configs to copy
- Public API of a module
- Barrel files in detail
- Migration path: flat → feature-based

## Two layouts

### Feature-based (bulletproof-react style)

```
src/
  app/          routes, providers, router config
  assets/       static files
  components/   shared components (ui/ = design system, layout/ = shells)
  config/       env vars, global config
  features/     the bulk of the code
  hooks/        shared hooks
  lib/          preconfigured third-party libraries
  stores/       global state stores
  testing/      test utils and mocks
  types/        shared types
  utils/        shared pure modules (name them by domain)
```

A feature contains only the segments it needs:

```
features/reviews/
  api/          requests + query hooks for this feature
  components/   components only this feature renders
  hooks/        stateful logic only this feature uses
  stores/       feature-local state
  types/        feature types
  utils/        feature pure functions
```

### FSD (Feature-Sliced Design)

Layers, top to bottom: `app → pages → widgets → features → entities → shared`.
Each layer (except `app` and `shared`) splits into **slices** by business domain;
each slice splits into **segments** by technical purpose:

| Segment | Holds |
|---|---|
| `ui` | components, styling |
| `api` | backend calls and their data types |
| `model` | store, schemas, business logic |
| `lib` | internal helper code for the slice |
| `config` | configuration, feature flags |

A slice may import only from layers strictly **below** it, and never from another
slice on the same layer. `app` and `shared` skip the slice level.

## Choosing between them

| Situation | Layout |
|---|---|
| Product app, one or two teams, < ~200 components | feature-based |
| Framework routing owns the top level (Next.js App Router) | feature-based + route colocation |
| Many teams, long-lived platform, need a shared vocabulary for review | FSD |
| Library or design system | neither — public API surface drives structure |

Both are valid. Mixing their vocabularies in one repo is not: pick one and use its
names everywhere.

## The dependency rule

The one invariant both layouts share:

> Code flows in one direction: **shared → features → app**.

Consequences:

- `features/a` cannot import `features/b`. Need both? Compose them in the route
  that renders both, passing data down as props.
- Shared code (`components`, `hooks`, `lib`, `types`, `utils`) cannot import from
  `features` or `app`. If a shared component needs domain data, it takes props.
- Deleting a feature folder must not break anything outside the routes that
  rendered it. If it does, the boundary was already broken.

The reason is replaceability and blast radius, not purity: a boundary you can't
delete across is a boundary that isn't there.

## Enforcement: ESLint configs to copy

### `import/no-restricted-paths` (eslint-plugin-import)

```js
'import/no-restricted-paths': [
  'error',
  {
    zones: [
      // 1. no cross-feature imports (repeat per feature)
      { target: './src/features/auth',    from: './src/features', except: ['./auth'] },
      { target: './src/features/reviews', from: './src/features', except: ['./reviews'] },

      // 2. features may not import the app layer
      { target: './src/features', from: './src/app' },

      // 3. shared may not import features or app
      {
        target: ['./src/components', './src/hooks', './src/lib', './src/types', './src/utils'],
        from: ['./src/features', './src/app'],
      },
    ],
  },
]
```

Note the inverted reading: `target` is the code being protected, `from` is what it
may not pull in.

### `eslint-plugin-boundaries`

Use when the zone list above stops scaling (many features, several layers).
Elements are declared once by path pattern, then rules are written between element
types instead of between directories:

```js
settings: {
  'boundaries/elements': [
    { type: 'app',      pattern: 'src/app/*' },
    { type: 'feature',  pattern: 'src/features/*', capture: ['name'] },
    { type: 'shared',   pattern: 'src/(components|hooks|lib|types|utils)/*' },
  ],
},
rules: {
  'boundaries/element-types': ['error', {
    default: 'disallow',
    rules: [
      { from: 'app',     allow: ['feature', 'shared'] },
      { from: 'feature', allow: ['shared', ['feature', { name: '${from.name}' }]] },
      { from: 'shared',  allow: ['shared'] },
    ],
  }],
}
```

Nx and Sheriff solve the same problem at monorepo scale. Whatever the tool: an
unenforced boundary decays within a quarter.

## Public API of a module

Every feature/folder exposes one entry point. Outside code imports that path and
nothing deeper:

```ts
// features/reviews/index.ts — the whole public surface, explicit
export { ReviewsPanel } from './components/ReviewsPanel';
export { useReviewRun } from './hooks/use-review-run';
export type { ReviewFilter } from './types';
```

```ts
// ✅ outside the feature
import { ReviewsPanel } from '@/features/reviews';

// 🔴 outside the feature — reaches past the entry point
import { formatSeverity } from '@/features/reviews/utils/format';
```

Keep the entry point a hand-written list, not `export *`. The list is the review
surface: adding a line to it is a deliberate act.

## Barrel files in detail

The problems, concretely:

- **Module graph explosion.** Importing one symbol through a barrel pulls in every
  module the barrel re-exports. A reported Next.js app dropped from ~11,000 to
  ~3,500 modules per page after internal barrels were removed; CI build time fell
  ~25%.
- **Circular imports.** Files behind a barrel that import *through* their own
  barrel create cycles. JS tolerates them; bundlers fail with unrelated-looking
  errors.
- **Broken optimization.** `optimizePackageImports` only rewrites *pure* barrels.
  One non-re-export line (`export const foo = 5`) disables it.
- **Weaker tree-shaking**, especially with `export *`.

The working compromise:

| Barrel | Verdict |
|---|---|
| Package / feature public API, one level, explicit named re-exports | keep |
| `components/index.ts` re-exporting every component in the tree | remove |
| Sibling imports going through the folder's own `index.ts` | always wrong — import `./helpers` |

## Migration path: flat → feature-based

Do it incrementally; a big-bang move stalls.

1. Add the ESLint boundary rules first, with existing violations `warn`.
2. Create `features/<name>/` for the next feature you touch. New code only.
3. When a shared file turns out to have one consumer, move it *down* into that
   feature. This is where most of the win is.
4. When a feature imports another feature, move the shared part *down* to `lib/`
   or `components/` — never sideways.
5. Flip the rules to `error` once the count reaches zero. Do not skip this.
