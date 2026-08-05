# Next.js App Router — architectural boundaries

Placement and boundary decisions for App Router apps. Not performance, not RSC
mechanics: what is *valid* across the server/client boundary belongs to
`next-best-practices`; what *should live where* is here.

## Contents

- Pick one data-access approach
- The Data Access Layer
- The `"use client"` boundary is a module-graph boundary
- Keeping server UI inside client shells
- Providers
- Where mutations live
- Server Actions vs Route Handlers vs client query hooks
- Layout, page, template: what belongs in each
- Route tree vs feature layer
- Enforcing the boundaries
- Architecture audit checklist

## Pick one data-access approach

Three are legitimate. Mixing them is the actual mistake — it leaves neither
developers nor reviewers with a rule to check.

| Approach | Fits | Shape |
|---|---|---|
| **External HTTP APIs** | existing app with a backend team and established auth | Server Components `fetch` the same endpoints the client used to, forwarding auth; zero-trust |
| **Data Access Layer** | new projects | one internal, server-only library owns all data access |
| **Component-level access** | prototypes only | queries inline in Server Components |

Component-level access is what leaks data: a `SELECT *` in a page flows straight
into a client component's props, and every field goes to the browser.

## The Data Access Layer

A DAL is an internal module — not a folder of "helpers" — with three obligations:

1. runs **only** on the server;
2. performs the **authorization** check itself;
3. returns minimal **DTOs**, never raw records.

```ts
// data/user-dto.ts
import 'server-only';

export async function getProfileDTO(slug: string) {
  const [rows] = await sql`SELECT * FROM user WHERE slug = ${slug}`;
  const viewer = await getCurrentUser();          // cached per request
  return {
    username: canSeeUsername(viewer) ? rows[0].username : null,
    phonenumber: canSeePhoneNumber(viewer, rows[0].team) ? rows[0].phonenumber : null,
  };
}
```

Placement rules that follow from this:

- **Only the DAL reads secrets.** `process.env` for anything non-`NEXT_PUBLIC_`
  appears in the DAL and nowhere else. A DB client imported outside the DAL is a
  boundary violation, and it is the first thing an audit greps for.
- Wrap request-scoped reads (`getCurrentUser`) in `cache()` so call sites read
  them back instead of threading the value through props — passing a user object
  from Server Component to Server Component is how it ends up in a client one.
- The DTO is the contract with the UI. If a component needs a field the DTO does
  not expose, widen the DTO deliberately; do not reach around it.
- Return classes or narrow objects rather than the ORM row; functions and class
  instances are blocked from crossing to the client by default.

`experimental_taint*` is a backstop for accidental exposure, not a substitute for
filtering in the DAL.

## The `"use client"` boundary is a module-graph boundary

`"use client"` does not mark a component. It marks a **file**, and everything that
file imports — and every component it renders directly — joins the client bundle.

Architectural consequences:

- **Push the directive to the leaves.** A layout with a logo, nav links and one
  search box stays a Server Component; only `Search` carries `"use client"`.
  Marking the layout drags the whole subtree across.
- A shared component that imports a client-only library becomes a client entry for
  every consumer. Keep such components in their own file so the boundary is
  visible in the import, not buried three modules deep.
- Never add `"use client"` "to be safe". It is one-way: nothing below it can be a
  Server Component by import.
- For a third-party package with client-only internals and no directive, own a
  one-line wrapper module (`'use client'; export { Carousel } from 'acme-carousel'`)
  rather than marking your page.

## Keeping server UI inside client shells

The exception that makes the whole thing composable: components passed as
`children`/props are **not** in the client component's module graph. They render on
the server and arrive as rendered output.

```tsx
// modal.tsx — client: owns the open/close state
'use client';
export default function Modal({ children }) { return <div>{children}</div>; }

// page.tsx — server: Cart still runs on the server
<Modal>
  <Cart />
</Modal>
```

Design interactive shells (modals, tabs, accordions, drawers) to take `children`
rather than to import their content. That single habit keeps interactivity at the
edges and data on the server.

## Providers

Context is client-only, so a provider is a client component that takes `children`
and is rendered from a server layout.

- Root-level providers (theme, locale, query client, toasts) live in one
  `app/providers.tsx`, rendered inside the root layout's `<body>`.
- Wrap `{children}`, not `<html>` — a provider around the document forces the
  static shell through the client boundary.
- Render each provider **as deep as possible**. A provider that only two routes
  need belongs in those routes' shared layout, not the root.

## Where mutations live

Server Actions are reachable by direct `POST`, whether or not the UI calls them.
That makes each action an entry point, and entry points get their own checks.

- **Actions stay thin.** `'use server'` files validate input and delegate; the auth
  check, the ownership check and the DB call live in the `server-only` DAL.
- **Re-verify inside the action.** A page-level `redirect()` guards which UI
  renders; it does nothing for the action defined on that page.
- Check **authorization**, not only authentication: does *this* user own *this*
  resource. Skipping it is the IDOR bug.
- **Return DTOs**, not the updated row. Return values are serialized to the client.
- Placement: colocate as `_actions.ts` in the route that owns the form, or in the
  feature's `api/` segment when several routes share it. Wherever it lives, it is
  one hop away from the DAL, never the place the query is written.
- Mutations never run during render. No cookie writes, no revalidation from a
  render path.

## Server Actions vs Route Handlers vs client query hooks

| Need | Use | Lives in |
|---|---|---|
| Mutation from your own UI | Server Action | `_actions.ts` beside the route, or `features/<f>/api/` |
| Read for server-rendered UI | Server Component calling the DAL | `page.tsx` / `layout.tsx` |
| Endpoint for a third party: webhooks, OAuth callbacks, non-browser clients | Route Handler | `app/api/**/route.ts` |
| Client-side cache, polling, optimistic UI | query hook | `features/<f>/api/use-*.ts` |

Do not add `app/api/` to be called by your own React tree — that is a Server Action
or a Server Component read with extra transport. Add it when something outside your
app needs a URL.

`proxy.ts` (middleware) and `route.ts` carry the most power per line in the repo:
one file each, thin, and audited deliberately.

## Layout, page, template: what belongs in each

| File | Owns | Must not hold |
|---|---|---|
| `layout.tsx` | chrome shared by a subtree, providers, shell fetches | per-page state or logic; it does not re-render on navigation |
| `page.tsx` | composition: read via the DAL, hand data to components | business rules, formatting, 200 lines of JSX |
| `template.tsx` | the rare shell that must remount per navigation | anything a layout could hold |
| `loading.tsx` / `error.tsx` | the segment's Suspense/Error boundary | anything a route below should own |

A page is a wiring file. When it grows a helper, that helper belongs to a
component, a feature, or the DAL — not to the page.

## Route tree vs feature layer

The App Router already gives a hierarchy; a `features/` folder is a *second* one.
Running both without a rule produces two homes for the same code.

The rule: **the route composes, the feature owns.**

- Rendered by one route → `app/<route>/_components/`. Private `_folders` and route
  groups are how a section stays organized without touching URLs (see
  [placement.md](placement.md)).
- Rendered by a second, unrelated route → promote to `features/<domain>/` (or
  `src/components/` for domain-free UI) and let both routes import it.
- A feature never imports from `app/`. If it needs route data, the page passes it
  down as props.
- Parallel routes (`@slot`) are a *layout composition* tool — a way for one layout
  to render two independent subtrees. They are not a substitute for a feature
  boundary, and each slot still needs its `default.tsx`.

## Enforcing the boundaries

- `import 'server-only'` at the top of every DAL module and anything reading
  secrets — the import turns a leak into a build error. `client-only` marks the
  mirror case (modules touching `window`).
- An ESLint zone that forbids importing the DB client, the ORM, or `data/**` from
  `app/**/*.tsx` and any `"use client"` file.
- Boundary lint for the layer direction itself (see
  [boundaries.md](boundaries.md)).
- Type the DTO explicitly. An inferred return type quietly widens the day someone
  adds a `SELECT` column.

## Architecture audit checklist

- [ ] One data-access approach, used everywhere.
- [ ] No DB client, ORM, or non-public `process.env` read outside the DAL.
- [ ] Every DAL module starts with `import 'server-only'`.
- [ ] `"use client"` sits on leaves; no layout or page carries it without cause.
- [ ] Client shells take `children` instead of importing their content.
- [ ] Providers wrap `{children}` and sit at the shallowest route that needs them.
- [ ] Every Server Action re-checks auth **and** resource ownership.
- [ ] Actions delegate to the DAL and return DTOs, not rows.
- [ ] `app/api/` exists only for callers outside this app.
- [ ] Pages compose; they hold no business rules.
- [ ] `[param]` values are validated — bracket folders are user input.
