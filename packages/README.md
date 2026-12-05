# Workspace packages

Use the package that owns the behavior. The Angular app composes these packages,
and package code must respect the sync dependency boundaries enforced by lint and
the package tests.

| Package                               | Responsibility / starting point                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| [sync-core](sync-core/README.md)      | Framework-independent sync primitives, conflicts, clocks, compression, encryption |
| [sync-providers](sync-providers/src/) | Provider contracts, transports, credential storage, and platform adapters         |
| [shared-schema](shared-schema/src/)   | Shared schema versions, validation, and migrations                                |
| [plugin-api](plugin-api/README.md)    | Public types consumed by third-party plugins                                      |

## Validation

Run commands from the repository root. Formatting, lint, type checking, and tests
are separate checks; one does not imply the others ran.

- Format changed files with `npm run prettier:file -- <path>`.
- Run `npm run checkFile <path>` for root-ESLint-covered TypeScript (including
  sync-core and sync-providers). Root ESLint intentionally ignores plugin-api
  and shared-schema; use their checks below instead. Do not override those
  ignores to force Angular lint onto them.
- Run relevant package checks below, including focused tests for changed behavior.
  For Vitest packages, append `-- <test-path>` to `npm test` for a focused run.

| Package        | Commands (repository root)                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| sync-core      | `npm run sync-core:build` and `npm run sync-core:test` (includes test type checking)                                  |
| sync-providers | `npm run sync-providers:build` and `npm run sync-providers:test` (includes test type checking)                        |
| shared-schema  | `npm run shared-schema:build` and `npm run shared-schema:test`                                                        |
| plugin-api     | `npm --prefix packages/plugin-api run typecheck`; `npm run plugin-api:build` when consumers need updated declarations |

Root `npm test` covers sync-core, shared-schema, and sync-providers, release
tooling, and Angular specs. It does **not** run the Electron tests. Root
`npm run test:file` selects Angular specs only.

## Building packages

`npm run build:packages` runs [build-packages.js](build-packages.js): it builds
sync-core, sync-providers, shared-schema, and (when present) plugin-api in
dependency order. This is part of `npm run prebuild`.
