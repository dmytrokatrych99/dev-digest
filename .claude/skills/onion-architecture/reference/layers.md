# Rings: the full placement catalogue

Expands the ring table in [../SKILL.md](../SKILL.md). Where the two disagree,
SKILL.md wins.

## Contents

- [The catalogue](#the-catalogue)
- [Ports vs adapters](#ports-vs-adapters)
- [Driving vs driven ports](#driving-vs-driven-ports)
- [Where a new port goes](#where-a-new-port-goes)
- [Where a new adapter goes](#where-a-new-adapter-goes)
- [Rule 15 in practice: a pure function under `adapters/`](#rule-15-in-practice-a-pure-function-under-adapters)
- [Unsure between two rings](#unsure-between-two-rings)

## The catalogue

| Thing | Ring · default home | May import |
|---|---|---|
| HTTP handler | driving adapter · `modules/<f>/routes.ts` | the service, contracts, Fastify |
| Request/response contract | ports · `vendor/shared/contracts/<area>.ts` | `zod`, other contracts |
| Business rule / use case | application · `modules/<f>/service.ts` | ports, domain, `platform/errors` |
| Pure transform (map, derive, format, parse a URL) | application · `modules/<f>/helpers.ts` | domain, row **types** |
| Business rule reused by two modules | domain · a module under `reviewer-core/src/` | `zod` |
| Magic value | application · `modules/<f>/constants.ts` | nothing |
| SQL query | infrastructure · `modules/<f>/repository.ts` | `drizzle-orm`, `db/schema` |
| Table definition | infrastructure · `db/schema/<area>.ts` | `drizzle-orm` |
| Row type | infrastructure · `db/rows.ts`, re-exported by its repository | `db/schema` |
| Migration | infrastructure · `db/migrations/` — **generated**, never hand-written | — |
| External API client (GitHub, LLM, git, embedder) | infrastructure · `adapters/<capability>/<vendor>.ts` | its SDK, the port it implements |
| The interface for that client | ports · `vendor/shared/adapters.ts` | `zod`, contracts |
| Facade over several of our own modules | ports · `modules/<f>/types.ts` | contracts |
| In-process job handler | application · registered from `modules/<f>/service.ts` | ports |
| The job runner itself | infrastructure · `platform/jobs.ts` | `drizzle-orm`, the queue lib |
| SSE / event bus | infrastructure · `platform/sse.ts` | — |
| Config and env reading | infrastructure · `platform/config.ts` — the only reader of `process.env` | — |
| Secret lookup | ports + infrastructure · interface in `vendor/shared`, impl in `adapters/secrets/` | — |
| Prompt assembly | domain · `reviewer-core/src/prompt.ts` | `zod`, contracts |
| Pricing / cost table | infrastructure · `platform/price-book.ts`, `adapters/llm/pricing.ts` | — |
| Error class | infrastructure · `platform/errors.ts` (imported inward by convention) | — |
| Fake port for a test | test · beside the test, or `ContainerOverrides` | the port |
| Integration test | test · `test/<name>.it.test.ts` | everything |
| Wiring: who gets what | composition root · `platform/container.ts` | everything |
| Route registration | composition root · `modules/index.ts` (one line per module) | the module |

Anything not on this list: decide by rule 15 — what does the file *do*?

## Ports vs adapters

A **port** is, in Cockburn's words, a purposeful conversation between the
application and something outside it, defined by an API. An **adapter** converts
technology-specific signals into calls that fit that API.

The consequence for placement is one sentence: **the port belongs to the ring
that uses it, the adapter to the ring further out.** A service that needs to
clone a repository declares "I need something that clones"; `simple-git` is a
detail that arrives later and from further out.

The reviewer's one-line test: **files may import ports, never adapters.** Arrows
point inward — business logic does not reach out to an adapter, an adapter fits a
shape the business logic already defined. The only exception is the composition
root, whose whole job is to know both.

## Driving vs driven ports

| | Driving (primary) | Driven (secondary) |
|---|---|---|
| Who starts the conversation | something outside us | us |
| Examples here | an HTTP request, a job trigger, the CI runner | GitHub, an LLM, git, Postgres, the embedder |
| Needs an interface in this codebase? | **No** | **Yes** |

Driving ports need no hand-written interface because Fastify already is one: a
route *is* the adapter for the HTTP driving port. Inventing an
`IHttpController` on top of it buys nothing and rule 13 forbids it.

Driven ports always get an interface, because that interface is what lets a test
replace the outside world.

## Where a new port goes

Answer in order; stop at the first yes.

1. **Is it an external system or service?** → `vendor/shared/adapters.ts`. It
   will be resolved through `Container` and overridable in tests.
2. **Is it a facade over several of our own modules,** so features stop importing
   each other? → `modules/<f>/types.ts`, exposed via a `Container` getter. This
   is what the repo-intel facade is for.
3. **Is it a narrow contract between two files in the same module?** → declare it
   in the consuming file. It does not need to travel.
4. **Does it have exactly one implementation and no test double?** → **do not
   create it.** Rule 13. Take the concrete thing as a parameter; extract the port
   the day a second implementation or a test needs one.

## Where a new adapter goes

`adapters/<capability>/<vendor>.ts` — capability first, vendor second, so a
second vendor for the same capability is a sibling file rather than a rewrite.
Then, in `platform/container.ts`:

- add a field to `ContainerOverrides` so tests can inject a fake;
- add a lazy getter that returns the override when present, otherwise constructs
  the real thing;
- if construction needs a secret, resolve it inside the getter and throw a
  `ConfigError` when it is missing, so a missing key is a clear failure rather
  than a crash later.

Nothing outside the composition root may name the concrete class.

## Rule 15 in practice: a pure function under `adapters/`

`adapters/**` is for things that talk to the outside world. A module in there
with no I/O and no client is misfiled — it is domain code.

The test: **does it perform I/O, hold a connection, or need a credential?** If
no, it is domain code wearing an infrastructure coat.

When a feature imports such a module directly, `only-root-constructs-adapters`
fires, and there are two different fixes:

- **Pure function** → move the module inward. Threading a pure function through
  the container adds a port with one implementation and no test double, which
  rule 13 forbids. The rule and the guard would contradict each other if the
  answer were always "inject it".
- **Stateful client** → inject it. It is a real adapter and belongs behind a
  port.

Which of the flagged files are which, in this repo:
[devdigest.md](devdigest.md).

## Unsure between two rings

Pick the **inner** ring only if the code needs no I/O. Otherwise pick the outer
one.

Moving code inward later is a rename. Discovering that a "domain" module secretly
opens a socket is a refactor nobody scheduled.

And remember rule 14: the ring is a property of the file. Deciding a file is
domain code does not mean creating a `domain/` folder for it — it means putting
it where domain code already lives, or leaving it where it is and keeping its
imports honest.
