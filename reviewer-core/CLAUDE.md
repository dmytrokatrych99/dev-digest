# reviewer-core — `@devdigest/reviewer-core`

The review engine, kept pure: `diff → prompt → LLM → grounded findings`.
No database, no GitHub, no filesystem. The single side effect is one call
through an **injected** `LLMProvider` — that is what makes it mock-testable.

## Map

```
src/prompt.ts      assemblePrompt() — builds the request
src/grounding.ts   groundFindings() — mechanical citation gate against the diff
src/llm/           structured.ts (Zod → JSON Schema, parse-with-repair) · openrouter.ts
src/review/        run.ts (orchestration) · reduce.ts (map-reduce over chunks)
src/output/        to-review.ts — shape the final Review
```

## Conventions

- **Purity is the contract.** Anything needing I/O is injected by the caller.
  If you find yourself importing `pg`, `fs` or Octokit here, the code belongs in
  `server/` instead.
- Untrusted content (the diff, PR text) is fenced by `wrapUntrusted()` plus
  `INJECTION_GUARD` before it reaches the model. Never interpolate raw diff text
  into a prompt.
- Grounding is **mechanical, not prompted**: a finding citing a line absent from
  the diff is dropped by code. Don't replace that gate with prompt instructions.

## Gotchas

- This package installs with **`npm ci`**, not pnpm (it has a `package-lock.json`).
- It never emits JS. `pnpm build` is a typecheck; the server imports the `.ts`
  source through a tsconfig path alias. Nothing here needs compiling before use.
- Model output is parsed with repair, so a malformed response degrades rather
  than throwing — check the returned verdict before assuming a call "worked".

## Read when

- Pipeline diagram and public API → `./README.md`
- Prompt wording and model choice → `../docs/agent-prompts/README.md`
- Spec for the feature in flight → `./specs/<name>.md`
- Deeper design notes for this module → `./docs/<name>.md`
- Lessons already learned here → `./INSIGHTS.md` — read this BEFORE starting work
