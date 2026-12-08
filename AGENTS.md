# sharexflare: notes for agents

A ShareX custom uploader on one Cloudflare Worker. `PUBLIC_HOST` serves uploads, files and
deletion links; `CONSOLE_HOST` serves the file browser and device management, behind Cloudflare
Access. README.md covers what it does and how to deploy it. This file covers the rules that are
easy to break.

## Toolchain

- Node, pnpm and Vite+ are pinned in `mise.toml`; run tools through `mise exec --` if the shell
  has not activated mise.
- Vite+ (`vp`) is the toolchain: `vp check` (oxfmt, oxlint, type-check), `vp test`,
  `vp build`, `vp dev`. There is no ESLint or Prettier. Import test APIs from `vite-plus/test`.
- Every dependency is pinned to an exact version, and kept at the latest release.
- After changing `wrangler.jsonc` or `secrets.types.env`, run `pnpm cf-typegen`. CI fails when
  `worker-configuration.d.ts` is stale.
- **Only the hostnames are `vars` in `wrangler.jsonc`** (empty, so the Deploy to Cloudflare button
  asks for them). Everything else is set in the dashboard and kept across deploys by `keep_vars`;
  never add those names to `vars`, which would wipe the dashboard values on every deploy and make
  the button demand values people don't have yet (`ACCESS_AUD` exists only after Access is set
  up). Every setting may be missing at runtime: read them through `src/server/settings.ts`, never
  `env.X` directly. Until the required ones are set, the Worker answers with a setup page listing
  the missing names (never values).
- Never write to `/tmp`; use `$TMPDIR`.

## UI rules

- **`src/components/ui/` is shadcn registry output, byte for byte.** Never edit, reformat or
  lint-fix those files: add components with `pnpm dlx shadcn@<version> add <name>`, and compose
  them elsewhere. They are excluded from `vp fmt` and `vp lint` in `vite.config.ts`. Style is
  `base-nova` (Base UI, so triggers take `render={...}`, not `asChild`).
- **Nothing may scroll horizontally**, at any width from 320px to 3840px. Tables go through
  `src/components/data-table.tsx` (TanStack Table v9): a fixed-layout table from `md` up and
  cards below it, switched by CSS alone.
- **Pagination** is shadcn's, through `src/components/data-pagination.tsx`: real links in the
  URL's search params. Every filter lives in the URL too (`src/lib/schemas.ts`).
- **Files and Trash are one component** (`src/components/file-browser.tsx`) in two modes, sharing
  one search schema; update search params through `useSetFilesSearch`.
- **Theme**: light, dark or system (the default). The `dark` class on `<html>` is the only
  switch: `styles.css` has no `prefers-color-scheme` query, and `color-scheme` follows the
  class. "System" is resolved in script (`src/lib/theme.tsx` and its head script). Do not add
  media-query-based dark styles.
- **Dates are shown in the browser's time zone.** Format with `useTimeZone()` and
  `src/lib/time.ts`, never with the runtime's default zone (the server's is UTC).
- The console shows thumbnails and previews from its own `/_file/<id>` route (behind Access, and
  serving trashed files too), never from the public `/f/` links.

## Server rules

- **Everything on the console host is authenticated by the Worker itself**
  (`src/server/auth.ts`): an Access JWT is verified against the team's keys, issuer and
  `ACCESS_AUD`. Fail closed: if config is missing, refuse. People only, no service tokens.
- `src/server.ts` refuses cross-site requests on its own (`Origin`, `Sec-Fetch-Site`, and the
  `x-tsr-serverfn` header for server functions). Keep that, whatever the framework does.
- **The public host authenticates per route** (`src/server/public.ts`): a device's bearer token
  for uploads, the unguessable id for files, the file's own secret for deletion links.
- **No secret is stored**: upload tokens and deletion secrets are kept as SHA-256 only. A device's
  config can't be downloaded twice; each download rotates its token.
- **Uploaded content is hostile.** Every file response carries the sandbox CSP and `nosniff`.
- **Deleting means trashing.** Only `purgeFiles`/`purgeTrash` (and the daily cron) remove bytes
  from R2, and they only touch files already in the trash.
- D1 migrations are applied before the new Worker is deployed (`pnpm run deploy`), so once
  deployed they must be additive (expand/contract).
- `.dev.vars.sample` is deliberately not named `.dev.vars.example`: the Deploy to Cloudflare
  button would ask for every name in that file as a production secret.
- `ACCESS_TEAM`/`ACCESS_AUD` missing means fail closed: the console shows the setup page and
  serves nothing else.

## Local development

`cp .dev.vars.sample .dev.vars`, `pnpm db:migrate:local`, `pnpm dev`. The console is
`http://localhost:3000`, files are `http://i.localhost:3000/f/<id>`. `DEV_ACCESS_EMAIL` stands
in for Access, and only when the host is `localhost` or `*.localhost`.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
