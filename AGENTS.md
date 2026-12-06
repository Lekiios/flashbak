# AGENTS.md

This is an **Alepha** project.

**Before writing Alepha code, run `npx alepha docs`.** It prints the index of
the Alepha documentation for the version this project installed, word for
word and offline: `npx alepha docs <slug>` prints a page,
`npx alepha docs '$entity'` a primitive's reference, and
`npx alepha docs --grep <text>` searches every page. The same pages are plain
markdown in `node_modules/alepha/docs/` (and `node_modules/@alepha/*/docs/`),
for agents that grep.

**To see the running app, use the `alepha mcp` server**, registered in
`.mcp.json`; an agent that does not read that file starts it with
`npx alepha mcp`. It finds the app `alepha dev` runs, maps its actions and
entities, reads its logs, emails and rows, and calls an action as a test user.

## Structure

Every Alepha project has the same layout. There are no variants: put new
code where this table says it goes. Directories marked `(create)` are not
scaffolded, because there is nothing to put in them yet; create them under
that exact name when you write the first file.

```
src/
├── api/                  # Backend
│   ├── controllers/      # $action endpoints
│   ├── services/         # Business logic            (create)
│   ├── entities/         # $entity definitions       (create)
│   ├── schemas/          # Request/response schemas
│   └── index.ts          # ApiModule ($module)
├── web/                  # Frontend (React, SSR)
│   ├── components/       # React components
│   ├── AppRouter.ts      # $page routes
│   └── index.ts          # WebModule ($module)
├── main.server.ts        # Server entry
├── main.browser.ts       # Browser entry
└── main.css              # Tailwind entry
```

`src/api/` and `src/web/` each have an `index.ts` exporting the `$module`
that groups everything below it: register new services there. The
subdirectories are plain folders; they have no `index.ts` of their own.

Tailwind is already wired up through `vite.config.ts`: style with utility
classes, don't add another CSS framework. The scaffolded home page renders
`GettingStarted` from the framework and carries no classes of its own, so
there is no house style to match: the first component you write sets it.

`vite.config.ts` also holds the Vitest config, under `test`. Don't add a
`vitest.config.ts`: one file keeps plugins and path aliases identical between
the build and the tests.

## Environment

`.env.example` is the committed list of variables; `.env` is gitignored.
`alepha dev` creates `.env` from the example on its first run when there is
none, as on a fresh clone, and never overwrites one: put your local values there.

`APP_SECRET` is not optional in production once the app signs anything
(sessions, tokens, signed cookies): it refuses to start without it, because the
built-in default is public and would let anyone forge authentication tokens.
Generate one with `openssl rand -hex 32`.

## Content Security Policy

The app sends a strict CSP, set in `src/main.server.ts`
(`contentSecurityPolicy: {}` on `helmetOptions`), in `alepha dev` too. The
browser runs no inline script and loads no script, frame, image or connection
from another origin unless the policy allows it; the framework adds what its
own scripts need. A third-party script, a remote image or an API on another
host that is blocked (a `Content Security Policy` error in the console) is
fixed by allowing it, never by adding `'unsafe-inline'`:

```ts
alepha
  .inject(ServerHelmetProvider)
  .addCspSource("img-src", "https://cdn.example.com");
```

An inline script of your own goes in a `$head` given a literal object (it is
allowed by its hash), or reads `ServerHelmetProvider.cspNonce()` when its
content changes per request.

## Rules

- Always check `node_modules/alepha/src/` before suggesting npm packages
- Use `protected` instead of `private` for class members
- Import with file extensions: `import { User } from "./User.ts"`

## Conventions

`alepha check` enforces these over the whole project, and `alepha verify`
runs it between lint and typecheck. Each line is the rule id, what it refuses,
and what to write instead:

- `no-date-now`: Date.now() cannot be travelled in a test. Inject DateTimeProvider and call this.dateTime.nowMillis() (or now()), so a test can travel(). In a component, useInject(DateTimeProvider).
- `no-bare-error`: A bare Error has no name a caller can catch by type. Throw AlephaError from "alepha", or declare an $error when a caller can act on it.
- `no-error-class`: An error class is invisible to the registry the browser rebuilds errors from. Declare it with $error({ name, schema }), or derive one with Parent.extend({ name }).
- `no-zod-import`: A second copy of zod is not type-compatible with the framework's z. Import z from "alepha": it carries the framework's defaults and extensions.
- `no-vi-mock`: A vi mock replaces a module, a method or the clock behind the container's back. Substitute the service: Alepha.create().with({ provide: X, use: MemoryX }). For time, alepha.inject(DateTimeProvider).travel().
- `describe-it`: A test case outside any describe(). Wrap the cases in describe("<unit>", () => { ... }) and write each one as it().
- `no-module-code`: Code outside the class cannot be substituted through the container. Move it onto the class as a protected member, so a test or a subclass can replace it.
- `no-window-dialog`: A browser dialog blocks the page and cannot be styled or tested. const dialog = useDialog() from @alepha/ui, then await dialog.confirm({ title }) (or dialog.alert, dialog.prompt).

A line that is a genuine exception carries an exemption on the line above it,
with its reason, which is mandatory: `// alepha-allow <rule>: <reason>`. This
list was written by `alepha init`; `npx alepha check --list` prints the rules
of the installed version. Run `npx alepha check --json` for the findings as data.

## Commands

```bash
alepha lint              # Format and lint
alepha check             # Alepha's conventions (see Conventions)
alepha typecheck         # Type checking
alepha test              # Run tests
alepha build             # Build
alepha infra plan        # Show planned cloud topology (requires configured infra)
alepha deploy            # Provision + deploy to a configured environment
alepha infra status      # Inspect deployed resources
```

## Testing

- Specs live in `test/`, named `*.spec.ts`.
- Run with `alepha test` (Vitest, embedded in alepha: nothing to install).
- `test/dummy.spec.ts` is the starting example; `Alepha.create()` is the
  entry point and `.inject(...)` resolves providers.

## Cloud deployment (Cloudflare Workers)

Add the `infra` plugin to `alepha.config.ts` to manage cloud
provisioning, deploy, secrets, and DB migrations end-to-end:

```ts
import { defineConfig } from "alepha/cli/config";
import { cloudflare, infra } from "alepha/cli/infra";

export default defineConfig({
  plugins: [
    infra({
      environments: {
        production: cloudflare({
          domain: "yourapp.com",
          // jurisdiction: "eu",       // optional: EU data residency
        }),
      },
    }),
  ],
});
```

Then: `alepha deploy` (production by default). Cloudflare can open login automatically; `alepha infra login --env production` probes credentials explicitly. Environment names are explicit keys, selected with `--env`.

Built-in adapters are `cloudflare` and `bay`; external factories are supported.
Cloudflare provisions D1 (or Hyperdrive for Postgres), KV, R2 and Queues.
Secrets are selected from declared keys and the selected environment files.
`alepha infra deploy` authenticates and deploys an existing artifact only;
Bay's remote provisioning and startup migrations still happen.

`alepha init --infra cf` writes a Cloudflare production config, without
credentials, when the project has no `alepha.config.ts` yet; on an existing
one it refuses and prints the snippet to add. Omit it for local-only
development. Plain `alepha build --runtime workerd` is credential-free, while
`alepha infra build` may look up cloud bindings.

## Builds and local checks

Build runtime slices with `alepha build --runtime node,workerd`. The first
slice is primary. `alepha pack` archives dist/, `alepha compile` creates
a Bun binary, and `alepha image` creates a container image.

Run lint, typecheck, tests and `alepha db migrations check` during development.
Run build and the project's integration checks separately before deployment.
Use the project's configured verification pipeline and read its CI results;
a passing local check does not prove that deployment or SSR works.

## Documentation

- Docs for the installed version: `npx alepha docs`, or the files in
  `node_modules/alepha/docs/`
- Framework source: `node_modules/alepha/src/`
- Site, latest release only: https://alepha.dev/llms.txt
