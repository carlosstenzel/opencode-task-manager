# Release automation, visual polish, and code quality

## Intent and why

The package is published manually as `@carlosstenzel/opencode-task-manager@0.1.2`, while the GitHub repository has no tags, releases, or Actions workflows. The maintainer wants a repeatable deployment path, repository tags/releases, and npm publishing from GitHub Actions, together with conservative visual and code improvements.

Success means a maintainer can update the package version, push a matching `vX.Y.Z` tag, and let GitHub Actions verify and publish the exact tagged source without a long-lived npm token.

## Goals

- Validate pull requests and `main` with install, typecheck, tests, build, and package checks.
- Publish stable releases from matching `vX.Y.Z` tags using npm Trusted Publishing (OIDC).
- Create a GitHub Release with generated notes for each published tag.
- Make task counts, filtered empty states, and progress semantics clearer in the existing panel.
- Add regression tests around todo extraction, origin alignment, progress, and current-task selection.
- Remove duplicated message traversal without changing the native `todowrite` behavior.

## Non-goals and anti-goals

- No hosted web deployment: this project ships an OpenCode plugin, so deployment means npm publication plus a GitHub Release.
- No automatic version bump, changelog service, prerelease channel, retroactive tag, or publication during this implementation.
- No redesign, new runtime dependency, change to the `todowrite` data model, or direct mutation of server todo state.
- No long-lived npm token in the repository, hard-coded theme colors, or weakening of release checks to make a publish pass.

## Constraints and current state

- `package.json` is at `0.1.2`; npm's `latest` dist-tag is also `0.1.2`.
- The GitHub repository has no tags, releases, or workflows.
- `npm run typecheck` and `npm run build` pass locally with Node 24.21.1 and npm 11.21.1.
- The package intentionally exports `src/index.ts` and the generated `dist/gui-experimental.cjs`; `prepack` builds the GUI.
- The panel uses Solid and theme-aware `currentColor`/`color-mix` CSS.
- Node 24 can run the TypeScript source's erasable types directly, so pure logic tests can use `node:test` without adding a test framework.
- npm Trusted Publishing requires Node `>=22.14.0` and npm `>=11.5.1`, a GitHub-hosted runner, `id-token: write`, and an exact repository/workflow match. Provenance is automatic for a public package published from a public repository.
- The implementation will not invoke the git CLI, following the maintainer's standing preference. Local files are prepared here; pushing commits/tags and npmjs.com configuration require maintainer action unless a separate GitHub API path is explicitly requested.

## Approaches considered

### 1. Tag-driven release with OIDC (selected)

A pull request updates `package.json` and the lockfile version. After merge, a maintainer pushes a tag exactly matching `v` plus the package version. The release workflow validates the tag, repeats all checks, publishes to npm through OIDC, and creates the GitHub Release.

This is the smallest auditable path: the tag identifies the released source, no bot writes to `main`, and no npm write token is stored in GitHub.

### 2. Manually dispatched release workflow

A workflow input would update the package version, commit it, create the tag, and publish. This removes local steps but gives Actions write access to the default branch and adds bot-commit/version-conflict handling. It is more machinery than this package currently needs.

### 3. Changesets or Release Please

These tools automate version selection and changelogs from structured contributions. They are valuable at higher release frequency, but add policy and tooling before the project has tests or a first automated release.

## Selected design

### Continuous integration

Add `.github/workflows/ci.yml`:

- Trigger on pull requests and pushes to `main`.
- Use `actions/checkout@v6` and `actions/setup-node@v6`, Node 24, npm caching, and least-privilege `contents: read`.
- Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and a package dry-run.
- Cancel superseded runs for the same branch/PR.

### Release workflow

Add `.github/workflows/release.yml` with filename exactly `release.yml` (the npm Trusted Publisher configuration depends on it):

- Trigger on pushed tags matching `v*`.
- Use a GitHub-hosted Ubuntu runner and Node 24 with the npm registry URL.
- Verify the tag equals `v${packageJson.version}` before publishing. A small Node script owns this check so failures are explicit and testable.
- Accept stable `X.Y.Z` versions only in this iteration; reject prerelease versions rather than accidentally moving `latest`.
- Run the same checks as CI before `npm publish --access public`. OIDC supplies short-lived credentials and automatic provenance; no `NODE_AUTH_TOKEN` is configured.
- Grant `id-token: write` only to the publishing job and `contents: write` only where the GitHub Release is created.
- Create the GitHub Release from the existing tag with generated release notes after a successful npm publish.

### One-time maintainer setup

On npmjs.com, open the package settings and add a GitHub Actions Trusted Publisher with:

- Organization/user: `carlosstenzel`
- Repository: `opencode-task-manager`
- Workflow filename: `release.yml`
- No GitHub environment
- Allowed action: direct `npm publish`

The existing `package.json` repository URL already matches the GitHub repository. The first trusted publish must be completed while the npm configuration is valid. After a successful migration, npm recommends requiring 2FA and disallowing traditional token publishing.

### Release procedure documentation

Update both READMEs with the automated flow:

1. Update `package.json` and `package-lock.json` to the next stable version in a PR.
2. Merge after CI passes.
3. Create and push the matching `vX.Y.Z` tag.
4. Let the release workflow publish npm and create the GitHub Release.
5. Verify the npm version, provenance, and release notes.

Document that npm versions are immutable and a failed publish must not be retried with a different source under the same version.

### Visual and interaction improvements

Keep the existing structure and theme behavior. The intended compact result is:

```text
Session tasks                         3/5  [sync]
[====================------------] 60%
[All 5] [Pending 1] [In progress 1] [Completed 2] [Cancelled 1]
[ ] In progress   Implement release workflow                    [Go]
```

Implement:

- Derive counts for all five filters and show them as subtle count badges.
- Give the progress bar an accessible name and value text.
- Replace the incorrect filtered empty message with a dedicated “no tasks match this filter” state and a clear-filter action.
- Preserve the existing empty-session explanation when there are no todos at all.
- Expose busy state on the panel while synchronization is running.
- Track the focused row by its index in the complete todo list rather than by task text, avoiding ambiguity when two tasks have the same content.
- Keep horizontal filter scrolling, `currentColor` theming, current status cycling, and all prompt-based mutations unchanged.

### Code structure and tests

- Introduce one snapshot parser that finds the latest completed `todowrite` call before the revert boundary and returns both aligned todos and origins.
- Make `sessionTodos` and `originOf` compatibility wrappers over that parser; use the snapshot once in the GUI memo.
- Add a pure status-count helper for the filter badges.
- Add `test/todos.test.ts` using `node:test` and `node:assert/strict`, with `npm test` running Node's test runner.
- Include tests in TypeScript checking. Node 24 executes the test TypeScript directly, so no test dependency is needed.
- Cover: latest completed call selection, ignoring later incomplete calls, revert boundaries, malformed/empty todo input, status fallback, aligned origins, duplicate task text, progress with cancelled items, and current-task selection.
- Keep all tests independent of the OpenCode GUI runtime by constructing message fixtures only.

## Files expected to change

- `.github/workflows/ci.yml` and `.github/workflows/release.yml`
- `scripts/verify-release-tag.mjs`
- `package.json` and `package-lock.json` for scripts/metadata only
- `src/todos.ts`, `src/gui.tsx`, and `src/style.ts`
- `test/todos.test.ts` and `tsconfig.json`
- `README.md`, `README-pt-br.md`, and this design document

## Verification and acceptance

- Typecheck, unit tests, production build, and `npm pack --dry-run` pass locally.
- Tests demonstrate the previous extraction/origin behavior remains aligned after refactoring.
- The release-tag checker accepts the matching stable version and rejects a mismatch and a prerelease.
- Workflow YAML is reviewed for trigger, permission, and filename correctness.
- No publish, tag, or remote mutation occurs during implementation.
- The final report lists the exact maintainer steps still required: push the prepared files, configure npm Trusted Publisher, update to the next version, and push its matching tag when ready.

## Builder decisions left open

The builder may choose exact CSS spacing, badge markup, test fixture organization, concurrency keys, and workflow step names, provided the behavior and constraints above remain intact.