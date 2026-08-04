---
name: onion-architecture
description: "Decides which architectural ring backend code belongs to and what it may import — domain, application, or infrastructure. Use when adding or changing a server module, route, service, repository, adapter or port; when deciding where a business rule, transaction boundary, DB access or external call belongs; when a route or service has grown and mixes layers; when introducing a new external dependency and choosing where its interface lives; when wiring something into the DI container; or when reviewing backend code for layer violations. Covers the dependency rule, ports and adapters, the composition root, repository boundaries, transaction propagation, and mechanical enforcement with dependency-cruiser. Trigger terms: onion architecture, clean architecture, hexagonal, ports and adapters, dependency rule, dependency inversion, layer, domain layer, application layer, infrastructure layer, repository pattern, service layer, DI container, composition root, where does this backend code go, new module, new adapter, new port, transaction boundary, unit of work, arch:check."
metadata:
  version: 1.0.0
  updated: 2026-08-05
  tags: architecture, onion-architecture, backend, boundaries, ports-and-adapters, fastify, drizzle
---

# Onion Architecture

Answers one question: **which ring does this code live in, and what may it import?**
Sources and rationale: [README.md](README.md).

## The rule, once

Inner rings define interfaces; outer rings implement them. All coupling points
toward the centre. **The database is not the centre — it is external.**

Everything below is that sentence applied to one stack.

## Scope — and what this skill does NOT cover

| Question | Skill |
|---|---|
| Which ring does this live in? What may it import? | **this skill** |
| How to write a route, plugin, hook, serializer, error handler | `fastify-best-practices` |
| How to write a query, relation, index, migration | `drizzle-orm-patterns` |
| How to design a table, column type, constraint | `postgresql-table-design` |
| How to author a schema, refine, transform | `zod` |
| Where a test goes and what it may mock | **this skill** · how to write it → `TESTING.md` |
| Where frontend code goes | `frontend-ui-architecture` |

Never restate rules from those skills. Placement only.

## The rings

Three rings — the "simplified onion". A fourth or fifth is over-engineering at
this size.

| Ring | Lives in | May import |
|---|---|---|
| **domain (core)** | `reviewer-core/src/**`, contracts in `vendor/shared/contracts/**` | `zod`, itself. Nothing from `server/src` outside `vendor/shared` |
| **ports** | `vendor/shared/adapters.ts`, per-module facade types (`modules/<f>/types.ts`) | domain, `zod` |
| **application** | `modules/<f>/service.ts`, `helpers.ts`, `constants.ts` | domain, ports, `platform/errors` |
| **infrastructure** | `adapters/**`, `db/**`, `modules/<f>/repository*.ts`, `platform/**` | ports (to implement them), domain, its own library |
| **driving adapter** | `modules/<f>/routes.ts` | application, contracts, Fastify |
| **composition root** | `platform/container.ts`, `modules/index.ts`, `app.ts` | everything — the only ring allowed to name concrete classes |

A ring is a property of a **file**, not a directory to create. Do not add
`domain/`, `application/` or `infrastructure/` folders; our folders are named
after features.

## Rules

### Direction

1. **Dependencies point inward only.** A port is declared by the ring that
   *uses* it and implemented by a ring further out.
2. **`reviewer-core` imports nothing from `server/src`** except the contracts in
   `vendor/shared`. Its `package.json` is the proof: two runtime deps, no DB, no
   HTTP, no filesystem.
3. **Module A never imports module B.** Cross-module needs go through the
   composition root — that is why shared repositories hang off `Container`
   instead of one module reaching into another's folder.

### Tool bindings

4. **`drizzle-orm` and `db/schema` are importable only from `db/**` and
   `*/repository*.ts`.** Never a route, never a service, never `reviewer-core`.
   *Deliberate exception:* a **type-only** import of a row type is fine anywhere
   inward. `src/db/rows.ts` exists so cross-cutting consumers can name a row
   shape without importing another module's data layer — it is the repository's
   public *type* contract. The rule targets runtime imports: `import * as t from
   '../../db/schema.js'` in a service or helper is a violation **even when every
   use of `t` sits in a type position**, because the emitted JS still loads the
   schema.
5. **Fastify types are importable only from `routes.ts`, `app.ts` and
   `platform/**` plugins.** A service never sees `request` or `reply`.
6. **A route does exactly four things:** parse input with Zod, call one service
   method, map the result to a contract DTO, choose a status code. No SQL, no
   business branching, no `try/catch` that encodes a business rule.
7. **A service takes the ports it needs as constructor parameters** — not the
   whole `Container` — and never constructs infrastructure with `new`. The
   composition root builds it. *(fix-on-touch: most services here still take the
   `Container`.)*
8. **A repository returns row types or domain values.** Never a query builder,
   and a partial `select` shape never escapes it untyped.
9. **The application ring owns the transaction boundary; a repository only joins
   one.** Repository methods take an optional `tx` and resolve
   `const invoker = tx ?? this.db`.
10. **Zod parses at the boundary**; inward of it, code works with parsed types.
    Contracts live in `vendor/shared/contracts/**` and are never redeclared
    inside a module.
11. **Errors:** services throw domain errors from `platform/errors.ts`; the route
    maps them to HTTP. No status code inward of `routes.ts`.

### Anti-pattern guards

These answer the standard criticisms of onion rather than ignoring them.

12. **Do not add an entity class to have one.** Business rules expressed as pure
    functions are conformant. What is *not* conformant: a business rule that
    moved into a repository or a route.
13. **Do not add a layer, a port or an interface with exactly one implementation
    and no test double.** A port earns its place by being swapped — by a real
    second adapter or by a test.
14. **Do not name a folder after the pattern.** See the rings table.
15. **A file's ring is decided by what it does, not by the folder it sits in.** A
    pure function with no I/O is domain code even when it lives under
    `adapters/`, and when a feature imports it directly the fix is to move the
    module inward, not to route it through the container. `adapters/**` is for
    things that talk to the outside world.

## Module anatomy

```ts
// modules/<f>/routes.ts — driving adapter
app.post('/repos', { schema: { body: AddRepoBody } }, async (req, reply) => {
  const { repo, created } = await svc.add(ctx.workspaceId, ctx.userId, req.body.url);
  return reply.code(created ? 201 : 200).send(repo);   // status lives HERE, only here
});

// modules/<f>/service.ts — application. Explicit ports, no Container, no `new`.
export class RepoService {
  constructor(
    private readonly repos: RepoRepositoryPort,
    private readonly git: GitClient,          // port from vendor/shared
    private readonly jobs: JobQueuePort,
  ) {}

  async add(workspaceId: string, userId: string, url: string) {
    const { owner, name } = parseRepoUrl(url);              // pure helper
    const existing = await this.repos.findByFullName(workspaceId, `${owner}/${name}`);
    if (existing) return { repo: toRepoDto(existing), created: false };
    const row = await this.repos.insert({ workspaceId, owner, name, createdBy: userId });
    await this.jobs.enqueue(workspaceId, CLONE_JOB_KIND, { repoId: row.id, url });
    return { repo: toRepoDto(row), created: true };
  }
}

// modules/<f>/repository.ts — infrastructure. The ORM stops here.
export class RepoRepository {
  constructor(private readonly db: Db) {}
  async insert(values: InsertRepo, tx?: Tx): Promise<RepoRow> {
    const invoker = tx ?? this.db;                          // joins a transaction
    const [row] = await invoker.insert(t.repos).values(values).returning();
    return row;
  }
}
```

Read it as three files with three jobs: the route translates HTTP, the service
decides, the repository persists. Delete any of the three and the other two still
make sense.

## Transactions

A transaction that spans two repositories must not be owned by either of them.

- The **application** ring opens it and passes the handle down.
- Every repository method takes `tx?` and resolves `const invoker = tx ?? this.db`.
- The handle's type must name no ORM, so the application ring stays ORM-free.
- Nesting uses savepoints, not a second connection.

No repository here needs this yet — the rule is what to follow the first time one
does. Full treatment: [reference/tools.md](reference/tools.md).

## Testing per ring

Placement only; how to write the test is `TESTING.md`.

| Ring | Test shape | Mocks |
|---|---|---|
| domain (`reviewer-core`) | plain unit test, no setup | **none** — if it needs a mock, it is not domain |
| application (`service.ts`) | unit test with fake ports via `ContainerOverrides` | ports only |
| infrastructure (`adapters/**`, `repository*.ts`) | `*.it.test.ts`, real Postgres via testcontainers | none |
| driving adapter (`routes.ts`) | route smoke test | the service |

The `*.it.test.ts` suffix is what selects the real-Postgres lane. A repository
test that forgets the suffix silently runs without a database and proves nothing.

## Review checklist

Reject the change when:

- [ ] a route runs SQL, or imports `drizzle-orm` / `db/schema`;
- [ ] a service or helper imports `drizzle-orm` or `db/schema` at runtime (a
      type-only import from `db/rows.ts` is fine);
- [ ] a service imports `fastify`, or names `request` / `reply`;
- [ ] a service constructs infrastructure with `new`, or takes the whole `Container`;
- [ ] module A imports module B;
- [ ] a repository returns a query builder, or opens a transaction the caller
      needed to span;
- [ ] a new port has one implementation and no test double;
- [ ] a business rule sits in a repository or a route;
- [ ] an HTTP status code appears inward of `routes.ts`;
- [ ] a contract is redeclared inside a module instead of imported from `vendor/shared`;
- [ ] a pure, I/O-free module was added under `adapters/`;
- [ ] a folder was named after a layer.

## Enforcement

```bash
cd server && pnpm arch:check
```

Eight dependency-cruiser rules over `src/`: `core-not-to-server`,
`domain-not-to-infra`, `service-not-to-orm`, `service-not-to-fastify`,
`routes-not-to-db`, `service-not-to-composition-root`, `no-inter-module`,
`only-root-constructs-adapters`. Exits 1 on an `error`, 0 when only documented
`warn`s match. Every `warn` names the files holding it open, so graduating one to
`error` is a grep.

Config, graduation list and the two traps that make a rule silently unable to
fire: [reference/enforcement.md](reference/enforcement.md).

## This repo (DevDigest `server/` + `reviewer-core/`)

Much of this is already true here: `reviewer-core` is a genuine pure core, ports
are declared in `vendor/shared/adapters.ts`, and `Container` is a real
composition root whose `overrides` are what make services testable. `repo-intel`
is the reference module — its facade type is a port, a service implements it,
features code against the interface, and tests inject a mock.

What is not yet true — four routes running SQL, services taking the whole
`Container` — plus the exact paths, and the three things that look like
violations but are not:
[reference/devdigest.md](reference/devdigest.md).

Full placement catalogue for every file kind:
[reference/layers.md](reference/layers.md).
