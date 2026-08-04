# The rings, per tool

Where each tool in this stack sits, and what that forbids. This file answers
*where*, never *how* — the how belongs to `fastify-best-practices`,
`drizzle-orm-patterns`, `postgresql-table-design` and `zod`.

## Contents

- [Fastify](#fastify)
- [Drizzle](#drizzle)
- [Transactions: the unit of work](#transactions-the-unit-of-work)
- [Zod](#zod)
- [Vitest](#vitest)
- [The hand-written `Container`](#the-hand-written-container)

## Fastify

Fastify is a **detail**. It lives in the outermost ring and the domain must be
able to forget it exists.

- `modules/<f>/routes.ts` is the adapter for the HTTP driving port. It is the
  only file in a feature allowed to name `request`, `reply`, or a status code.
- **`register` creates a new context**, so the plugin tree is a real boundary and
  not just a loading mechanism. That makes plugin scoping an *infrastructure*
  decision: shared plugins belong in `platform/`, never inside a feature folder.
- A hook that authenticates, rate-limits or logs is infrastructure and belongs
  with the plugin that owns it. A hook that decides a **domain** outcome —
  whether a review may run, whether a repo is stale — is a misplaced service
  call. Move the decision into the service and let the hook ask.
- Error mapping happens here and nowhere else. The service throws
  `NotFoundError`; the route decides that means 404.
- `app.ts` and `modules/index.ts` are composition root, not driving adapter: they
  wire, they do not handle.

## Drizzle

The repository is the ORM's outer wall. `drizzle-orm` and `db/schema` are
importable from `db/**` and `*/repository*.ts` — nowhere else.

**The row-type exception, and why it is not a loophole.** `src/db/rows.ts` says
of itself:

> Shared row types inferred from the Drizzle schema. They live here — next to the
> schema — rather than inside a module's `repository.ts`, so cross-cutting
> consumers can reference a row shape **WITHOUT** importing another module's data
> layer.

That makes it the repository's public *type* contract, and a `import type { ... }
from '../../db/rows.js'` is conformant anywhere inward.

What is **not** conformant is a value import used only for types:

```ts
// violation — the emitted JS loads the schema into the application ring
import * as t from '../../db/schema.js';
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo { … }

// conformant — erased at compile time, nothing is loaded at runtime
import type { RepoRow } from './repository.js';
export function toRepoDto(row: RepoRow): Repo { … }
```

Both spell the same type. Only one of them ships a dependency. This is the
distinction `arch:check` encodes with `dependencyTypesNot: ["type-only"]`.

Two more placement rules:

- A repository never returns a query builder. It returns rows or domain values,
  so the caller cannot append a `where` and reach around the wall.
- A partial `select` needs a named type. An anonymous projection escaping the
  repository leaks column names into the application ring.

## Transactions: the unit of work

A transaction spanning two repositories cannot be owned by either. If each opens
its own, a later failure leaves the earlier writes committed.

The shape:

1. **Application ring opens the boundary** and passes the handle down.
2. **Every repository method takes `tx?`** and resolves
   `const invoker = tx ?? this.db`. It participates; it does not manage.
3. **The handle's type names no ORM.** The application ring declares something
   like a `Tx` port and the infrastructure ring supplies the concrete Drizzle
   transaction, so the application ring never imports the ORM to describe it.
4. **Nesting uses savepoints** — calling the opener again with a parent handle
   creates a nested boundary that can roll back on its own.

Consequences worth stating, because they are the ones people get wrong:

- Do not put a transaction inside a repository method that the caller needed to
  span two repositories. That is the bug this pattern exists to prevent.
- Do not read a value, decide something from it, and then open a transaction to
  act on the decision. The read must happen **inside** the boundary, under a row
  lock, or two concurrent callers will compute the same "next" value.
- Do not swallow a constraint violation to make a concurrent write "work". A
  primary-key collision inside a transaction is the database telling you the
  invariant broke; discarding it corrupts data quietly.

No repository in this module needs a transaction yet. This is the shape to follow
the first time one does.

## Zod

Zod is a boundary tool. Schemas parse where untrusted data arrives; inward of
that, code works with the parsed type and never re-checks.

- A schema describing an HTTP payload is a **driving-adapter** concern and is
  declared with the contract it validates.
- A schema describing a domain value is **domain** and lives with it — that is
  why `reviewer-core` depends on `zod` and nothing else.
- Contracts live in `vendor/shared/contracts/**` and are imported. A module that
  redeclares a contract has forked it, and the two copies will drift.
- **Two vendor mirrors.** `server/src/vendor/shared/` is a superset of
  `client/src/vendor/shared/`. A contract change on one side does not appear on
  the other; deciding whether the client copy needs it is a deliberate step, not
  an automatic one.
- `reviewer-core/tsconfig.json` aliases `@devdigest/shared` into the server tree,
  so the domain core reads contracts that physically sit inside `server/`. That
  is conformant — contracts are the innermost ring — but it is the one place the
  physical layout disagrees with the logical one.

## Vitest

The ring decides the test's shape, and the shape is a check on the ring.

| Ring | Shape | Mocks |
|---|---|---|
| domain | plain unit test | none |
| application | unit test, fake ports | ports only |
| infrastructure | `*.it.test.ts`, real Postgres | none |
| driving adapter | route smoke test | the service |

- **A domain test that needs a mock is evidence the code is not domain.** Take the
  mock as the signal, not as the solution.
- **The `.it.test.ts` suffix selects the real-Postgres lane.** A repository test
  without it runs hermetically, passes, and proves nothing about SQL. Run one
  lane at a time.
- An application test that needs a database is testing the repository through the
  service. Either inject a fake repository port, or move the test down a ring and
  admit it is an integration test.

## The hand-written `Container`

`Container` is a **composition root**, not a service locator. The difference is
not the class — it is who holds it:

- a composition root is referenced by **one place**, the app's edge, and hands
  finished objects to everything else;
- a service locator is **passed around** and asked for things, so every consumer
  depends on the whole graph and nothing declares what it actually needs.

`ContainerOverrides` is the mechanism that makes ports swappable in tests, and it
is therefore what earns a port its place under rule 13. A port with no override
and no second implementation has not proven itself.

**Fix-on-touch direction.** Most services here still take the whole container:

```ts
// before — the service depends on the composition root and builds its own infra
export class RepoService {
  private repo: RepoRepository;
  constructor(private container: Container) {
    this.repo = new RepoRepository(container.db);
  }
}

// after — the service declares exactly what it needs; the root supplies it
export class RepoService {
  constructor(
    private readonly repos: RepoRepositoryPort,
    private readonly git: GitClient,
    private readonly jobs: JobQueuePort,
  ) {}
}
```

The `after` form makes the constructor a readable list of dependencies, and makes
a test able to supply three fakes instead of a whole container. Do this to the
service you are already editing — not as a sweep.

No DI library. `awilix`, `tsyringe` and `InversifyJS` are all absent on purpose:
an IoC container is frequently mistaken for part of the onion pattern, and the
hand-written class is both smaller and easier to read than any of them here.
