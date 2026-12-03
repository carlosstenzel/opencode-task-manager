# Release Automation, UI Quality, and Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a tag-driven, OIDC-authenticated npm/GitHub release pipeline and regression-tested todo parsing, while polishing the existing panel without changing its native `todowrite` behavior.

**Architecture:** One pure snapshot parser will produce todos and origins together, with compatibility wrappers preserving the current exports. The Solid panel will consume that snapshot and pure count/progress helpers; a small Node release-tag checker and two GitHub Actions workflows will enforce the release contract.

**Tech Stack:** TypeScript, Solid, Node 24's `node:test`, Vite 7, GitHub Actions, npm Trusted Publishing.

**Spec:** `docs/superpowers/specs/2026-12-02-release-ui-quality-design.md`

## Global Constraints

- Use Node 24 in CI/release; Trusted Publishing requires Node `>=22.14.0` and npm `>=11.5.1`, so the release workflow installs npm `^11.5.1`.
- Add no runtime or test-framework dependencies. Tests run with `node --test` against TypeScript source.
- Accept only stable `X.Y.Z` package versions whose tag is exactly `vX.Y.Z`; reject mismatches and prereleases before publishing.
- Do not add automatic version bumps, prerelease channels, retroactive tags, or publish during implementation. `package.json` remains at `0.1.2`.
- Keep prompt-based todo mutation, `currentColor`/`color-mix` theming, and the current panel structure.
- Use no `NODE_AUTH_TOKEN`; use GitHub-hosted runners and `id-token: write` for npm OIDC.
- Do not invoke the git CLI or mutate GitHub/npm from this workspace. Each task ends with a checkpoint for the maintainer, who handles commits, pushes, and tags.

## Review Focus

- A latest completed `todowrite` with malformed `todos` must return an empty snapshot, not resurrect an older valid list.
- A revert boundary id that is absent from the message list must retain the current behavior of reading the full list, not silently returning empty.
- Invalid/empty todo entries and unknown statuses must be filtered/defaulted identically in todos and origins.
- Duplicate task text must remain distinct by array index/object identity so origins and focused rows cannot collapse together.
- Tag/version mismatch, malformed versions, and prereleases must fail the checker with a nonzero exit before any publish step.

## File Structure

- `src/todos.ts`: pure snapshot parsing, compatibility wrappers, filter counts, progress, and current-todo helpers.
- `src/gui.tsx`: panel state/rendering and English/Portuguese copy.
- `src/style.ts`: theme-aware badge, focus, and empty-state styles.
- `test/todos.test.ts`: parser, compatibility, count, progress, and current-task regression tests.
- `test/release-tag.test.ts`: CLI tests for the release-tag contract.
- `test/workflows.test.ts`: source-level release-safety assertions; GitHub validates YAML syntax on push.
- `scripts/verify-release-tag.mjs`: stable version/tag validator used locally and by the release workflow.
- `.github/workflows/ci.yml`: PR/main verification.
- `.github/workflows/release.yml`: OIDC npm publish followed by GitHub Release creation.
- `README.md`, `README-pt-br.md`: test and release instructions.

---

### Task 1: Establish the Node test harness and characterize current behavior

**Files:**
- Modify: `package.json:21-26`
- Modify: `tsconfig.json:12-15`
- Create: `test/todos.test.ts`

**Interfaces:**
- Consumes: existing `sessionTodos(messages, boundary?)`, `originOf(messages, boundary?)`, `progress(todos)`, and `currentTodo(todos)` exports from `src/todos.ts`.
- Produces: `npm test`, TypeScript support for `.ts` test imports, and baseline tests that Task 2 must keep passing.

- [ ] **Step 1: Configure the test command and TypeScript includes**

Add `"test": "node --test \"test/*.test.ts\""` to `package.json`. Add `"allowImportingTsExtensions": true` to `tsconfig.json` and include `test/**/*.ts` alongside the existing source/config includes.

- [ ] **Step 2: Write typed message fixtures and characterization tests**

In `test/todos.test.ts`, import `node:test`, `node:assert/strict`, the type `SessionMessageInfo`, and the four existing helpers. Create local `tool(id, todos, status = "completed")`, `assistant(id, ...content)`, and `user(id)` fixture factories; cast message fixtures through `unknown` rather than importing runtime OpenCode code.

Add these tests with the stated assertions:

```ts
test("sessionTodos uses the latest completed todowrite", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), assistant("m2", tool("t2", [{ content: "new", status: "completed" }]))]
  assert.deepEqual(sessionTodos(messages), [{ content: "new", status: "completed" }])
  assert.deepEqual(originOf(messages).map((origin) => origin.toolID), ["t2"])
})

test("sessionTodos ignores a later incomplete call", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "keep", status: "pending" }])), assistant("m2", tool("t2", [{ content: "ignore" }], "running"))]
  assert.deepEqual(sessionTodos(messages), [{ content: "keep", status: "pending" }])
  assert.deepEqual(originOf(messages).map((origin) => origin.toolID), ["t1"])
})

test("sessionTodos does not fall back when the latest completed input is malformed", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), assistant("m2", tool("t2", { invalid: true }))]
  assert.deepEqual(sessionTodos(messages), [])
  assert.deepEqual(originOf(messages), [])
})

test("sessionTodos stops before a found revert boundary", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "old", status: "pending" }])), user("cut"), assistant("m2", tool("t2", [{ content: "new", status: "pending" }]))]
  assert.deepEqual(sessionTodos(messages, "cut"), [{ content: "old", status: "pending" }])
})

test("sessionTodos treats an absent revert boundary as the full list", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "only", status: "pending" }]))]
  assert.deepEqual(sessionTodos(messages, "missing"), [{ content: "only", status: "pending" }])
})

test("todos and origins apply identical validation and status fallback", () => {
  const input = [null, { content: "" }, { content: 42 }, { content: "pending" }, { content: "odd", status: "blocked" }, { content: "done", status: "completed" }]
  const messages = [assistant("m1", tool("t1", input))]
  const todos = sessionTodos(messages)
  assert.deepEqual(todos, [{ content: "pending", status: "pending" }, { content: "odd", status: "pending" }, { content: "done", status: "completed" }])
  assert.deepEqual(originOf(messages).map((origin) => origin.content), todos.map((todo) => todo.content))
  assert.deepEqual(originOf(messages)[0], { toolID: "t1", messageID: "m1", created: 1, content: "pending" })
})

test("progress counts completed and cancelled items and rounds percentages", () => {
  assert.deepEqual(progress([]), { done: 0, total: 0, percent: 0 })
  assert.deepEqual(progress([{ content: "a", status: "completed" }, { content: "b", status: "cancelled" }, { content: "c", status: "pending" }]), { done: 2, total: 3, percent: 67 })
})

test("currentTodo follows in-progress, pending, then last completed", () => {
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }])?.content, "b")
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "pending" }])?.content, "b")
  assert.equal(currentTodo([{ content: "a", status: "completed" }, { content: "b", status: "completed" }])?.content, "b")
})
```

- [ ] **Step 3: Verify the characterization baseline**

Run: `npm test && npm run typecheck`

Expected: all tests PASS and TypeScript reports no errors. These tests describe existing behavior, so no implementation change is needed in this task.

- [ ] **Step 4: Checkpoint**

Report the test count and command output. Leave commit/push to the maintainer.

---

### Task 2: Parse one aligned snapshot and derive filter counts

**Files:**
- Modify: `test/todos.test.ts`
- Modify: `src/todos.ts:10-78`

**Interfaces:**
- Consumes: `npm test` and fixtures from Task 1.
- Produces:

```ts
export type TodoFilter = "all" | TodoStatus
export type TodoCounts = Record<TodoFilter, number>
export type TodoSnapshot = { todos: Todo[]; origins: TodoOrigin[] }
export function sessionSnapshot(messages: readonly SessionMessageInfo[], boundary?: string): TodoSnapshot
export function todoCounts(todos: readonly Todo[]): TodoCounts
```

`sessionTodos` and `originOf` remain exported compatibility wrappers returning `sessionSnapshot(...).todos` and `.origins`.

- [ ] **Step 1: Add failing tests for the new public helpers**

Add:

```ts
test("sessionSnapshot returns todos and origins from the same tool call", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "same", status: "pending" }, { content: "same", status: "completed" }]))]
  const snapshot = sessionSnapshot(messages)
  assert.deepEqual(snapshot.todos, [{ content: "same", status: "pending" }, { content: "same", status: "completed" }])
  assert.deepEqual(snapshot.origins.map((origin) => origin.content), ["same", "same"])
  assert.notEqual(snapshot.todos[0], snapshot.todos[1])
  assert.equal(snapshot.todos.indexOf(snapshot.todos[0]!), 0)
  assert.equal(snapshot.todos.indexOf(snapshot.todos[1]!), 1)
})

test("sessionTodos and originOf delegate to identical snapshot data", () => {
  const messages = [assistant("m1", tool("t1", [{ content: "a" }, null, { content: "b", status: "cancelled" }]))]
  const snapshot = sessionSnapshot(messages)
  assert.deepEqual(sessionTodos(messages), snapshot.todos)
  assert.deepEqual(originOf(messages), snapshot.origins)
  assert.deepEqual(snapshot.origins.map((origin) => origin.content), snapshot.todos.map((todo) => todo.content))
})

test("todoCounts counts every filter", () => {
  assert.deepEqual(todoCounts([]), { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0 })
  assert.deepEqual(todoCounts([{ content: "a", status: "pending" }, { content: "b", status: "in_progress" }, { content: "c", status: "completed" }, { content: "d", status: "cancelled" }, { content: "e", status: "pending" }]), { all: 5, pending: 2, in_progress: 1, completed: 1, cancelled: 1 })
})
```

Run: `npm test`

Expected: FAIL because `sessionSnapshot` and `todoCounts` are not exported yet.

- [ ] **Step 2: Implement the single-pass snapshot parser**

Replace the duplicated traversal in `sessionTodos`/`originOf` with `sessionSnapshot`. Preserve current semantics exactly:

- Slice before the first message whose id equals `boundary` when that id exists; otherwise use the full list.
- Scan assistant content from newest to oldest and select the newest completed `todowrite`.
- If its `state.input.todos` is not an array, return `{ todos: [], origins: [] }` immediately.
- In one loop over valid entries, push both the normalized `Todo` and its `TodoOrigin`, so their indexes cannot diverge.
- Keep the existing status validation/default and non-empty string requirement.

Implement `todoCounts` by initializing all five keys to zero and incrementing `all` plus the todo's status.

- [ ] **Step 3: Verify the refactor**

Run: `npm test && npm run typecheck`

Expected: all characterization and new snapshot/count tests PASS.

- [ ] **Step 4: Checkpoint**

Report the changed exports and test output. Leave commit/push to the maintainer.

---

### Task 3: Polish the panel using the aligned snapshot

**Files:**
- Modify: `src/gui.tsx:15-25, 31-118, 134-155, 219-222, 278-389`
- Modify: `src/style.ts:75-99, 174-184`

**Interfaces:**
- Consumes: `sessionSnapshot`, `todoCounts`, and `TodoFilter` from Task 2.
- Produces: the visible counts/empty state/accessibility behavior described in the spec; no new exported GUI API.

- [ ] **Step 1: Add the new i18n copy and consume one snapshot**

Add English and Portuguese keys for `todos.progress`, `todos.progressValue`, `todos.filteredEmpty`, and `todos.clearFilter`. Use these exact English values: `Task progress`, `{{percent}}% finished`, `No tasks match this filter.`, `Show all tasks`. Portuguese: `Progresso das tarefas`, `{{percent}}% concluído`, `Nenhuma tarefa corresponde a este filtro.`, `Mostrar todas as tarefas`.

Replace `view()`'s separate `sessionTodos`/`originOf` calls with one `sessionSnapshot(list, cut)`. Extend the memo to return `todos`, `origins`, `stats`, and `counts`. Reuse the exported `TodoFilter` for the local `Filter` type.

- [ ] **Step 2: Implement the rendering and focus changes**

- Change `focused` from a string to `number | undefined`; `focusTodo(todo)` resolves `view().todos.indexOf(todo)`, ignores `-1`, resets the filter, stores the index, and opens the panel.
- In each rendered row, derive `index = view().todos.indexOf(todo)`. Use it for both `origins[index]` and `data-focused={focused() === index}`.
- Render a count badge for every filter from `view().counts[item.id]`; keep the tablist horizontally scrollable.
- Add `aria-busy={busy()}` to `.tm-root`.
- Add `aria-label={ctx.t("todos.progress")}` and `aria-valuetext={ctx.t("todos.progressValue", { percent: view().stats.percent })}` to the progressbar while retaining its numeric ARIA values.
- Replace the filtered-empty fallback with a dedicated state containing `todos.filteredEmpty` and a button that sets the filter to `all`; leave the true empty-session state unchanged.

- [ ] **Step 3: Add theme-aware styles**

Make `.tm-filter` inline-flex with centered items and a small gap. Add `.tm-filter-count` with tabular numerals and a subtle `currentColor` mix. Add `.tm-clear-filter` as a themed button with hover and `:focus-visible` styles matching the existing controls. Do not introduce fixed light/dark background colors.

- [ ] **Step 4: Verify UI compilation and regressions**

Run: `npm test && npm run typecheck && npm run build`

Expected: all tests PASS, TypeScript PASS, Vite emits `dist/gui-experimental.cjs`. Confirm by source inspection that focus comparisons no longer use `todo.content`, filtered-empty no longer renders `todos.emptyHint`, and the progressbar has label/value text.

- [ ] **Step 5: Checkpoint**

Report the visible changes and verification output. Leave commit/push to the maintainer.

---

### Task 4: Add the stable release-tag validator

**Files:**
- Create: `test/release-tag.test.ts`
- Create: `scripts/verify-release-tag.mjs`

**Interfaces:**
- Consumes: Node's `child_process.spawnSync`, `process.execPath`, and `fileURLToPath`.
- Produces: `node scripts/verify-release-tag.mjs <tag> [version]`; when `version` is omitted it reads `package.json`. The release workflow calls it with only the tag.

- [ ] **Step 1: Write failing CLI tests**

Create `test/release-tag.test.ts` with a helper that spawns `process.execPath` with the script path, tag, and explicit version, capturing UTF-8 stdout/stderr. Add these cases:

```ts
// v1.2.3 + 1.2.3 => status 0, stdout contains "matches"
// v1.2.4 + 1.2.3 => status 1, stderr contains "does not match"
// v1.2.3-beta.1 + 1.2.3-beta.1 => status 1, stderr contains "stable"
// 1.2.3 + 1.2.3 => status 1, stderr contains "does not match"
// v1.2 + 1.2 => status 1, stderr contains "stable"
// v01.2.3 + 01.2.3 => status 1, stderr contains "stable"
```

Run: `npm test`

Expected: FAIL because `scripts/verify-release-tag.mjs` does not exist.

- [ ] **Step 2: Implement the checker**

Create the script with a stable-version regex `^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$`. Validate the version first, then require the tag to equal `v${version}`. Print a concise success line and set `process.exitCode = 1` with a useful stderr message on failure. Read `package.json` relative to `import.meta.url` only when the optional version argument is absent.

- [ ] **Step 3: Verify the checker**

Run: `npm test && node scripts/verify-release-tag.mjs v0.1.2`

Expected: all tests PASS; the current package version/tag pair prints a success line.

- [ ] **Step 4: Checkpoint**

Report success/failure cases and output. Leave commit/push to the maintainer.

---

### Task 5: Add CI and OIDC release workflows

**Files:**
- Create: `test/workflows.test.ts`
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`

**Interfaces:**
- Consumes: `scripts/verify-release-tag.mjs` from Task 4 and all npm verification commands from Tasks 1-4.
- Produces: GitHub Actions checks for PRs/main and tag-triggered npm/GitHub releases.

- [ ] **Step 1: Add release-policy tests**

Create a Node test that reads both workflow files as UTF-8 and asserts:

- CI contains `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and `npm pack --dry-run`.
- Release contains `id-token: write`, `registry-url`, `npm publish --access public`, and `gh release create`.
- Release contains no `NODE_AUTH_TOKEN`.
- The tag-validation command appears before `npm publish` in the file.

Run: `npm test`

Expected: FAIL because the workflow files do not exist.

- [ ] **Step 2: Create `.github/workflows/ci.yml`**

Use workflow name `CI`; trigger on pull requests and pushes to `main`; grant `contents: read`; cancel superseded runs by PR/ref. On `ubuntu-latest`, use `actions/checkout@v6`, `actions/setup-node@v6` with Node 24 and npm caching, then run `npm ci`, typecheck, tests, build, and `npm pack --dry-run`.

- [ ] **Step 3: Create `.github/workflows/release.yml` with filename exactly `release.yml`**

Trigger on pushed tags matching `v*`. Add non-cancelling concurrency keyed by the tag ref.

Job `publish`:

- `permissions: { contents: read, id-token: write }`.
- Checkout with `actions/checkout@v6`.
- Setup Node 24 with `actions/setup-node@v6`, `registry-url: https://registry.npmjs.org`, and no cache.
- Install npm `^11.5.1`.
- Run `node scripts/verify-release-tag.mjs "$GITHUB_REF_NAME"` before any publish operation.
- Run `npm ci`, typecheck, tests, build, and `npm pack --dry-run`.
- Run `npm publish --access public` with no token environment variable.

Job `github-release`:

- `needs: publish`, `permissions: { contents: write }`, and no `id-token` permission.
- On Ubuntu, pass `GH_TOKEN: ${{ github.token }}` and `GH_REPO: ${{ github.repository }}` to `gh release create "$GITHUB_REF_NAME" --generate-notes --verify-tag`.

- [ ] **Step 4: Verify workflow policy and all local gates**

Run: `npm test && npm run typecheck && npm run build && npm pack --dry-run`

Expected: all tests PASS; build emits the GUI bundle; npm pack lists `src`, `dist/gui-experimental.cjs`, both READMEs, `docs/images`, and `LICENSE` without publishing.

- [ ] **Step 5: Checkpoint**

Report the workflow permissions/order and local gate output. Note that YAML execution itself requires the maintainer's first GitHub push. Leave commit/push to the maintainer.

---

### Task 6: Document the maintainer release procedure

**Files:**
- Modify: `README.md:78-99`
- Modify: `README-pt-br.md:78-99`

**Interfaces:**
- Consumes: the workflows and checker from Task 5.
- Produces: English and Portuguese instructions that do not require reading the design document.

- [ ] **Step 1: Update development and publishing documentation**

In both READMEs, add `npm test` to Development and replace the manual `npm publish` instructions with the tag-driven flow:

1. Choose a stable version greater than the current npm `latest` (the existing `0.1.2` cannot be republished).
2. In a PR, run `npm version X.Y.Z --no-git-tag-version`, which updates `package.json` and `package-lock.json`; merge only after CI passes.
3. Create and push tag `vX.Y.Z` for the merged commit.
4. The release workflow validates the tag, repeats all checks, publishes through OIDC, and creates the GitHub Release.
5. Verify the npm version/provenance and release notes.

Document the one-time npm Trusted Publisher fields exactly: owner `carlosstenzel`, repository `opencode-task-manager`, workflow `release.yml`, no environment, direct `npm publish` allowed. State that npm versions are immutable and a failed version must not be reused with different source.

- [ ] **Step 2: Run final verification**

Run: `npm test && npm run typecheck && npm run build && npm pack --dry-run`

Expected: all commands pass. Review both README sections for matching steps, exact workflow filename, and no instruction to use a long-lived npm token.

- [ ] **Step 3: Final checkpoint**

Report changed files, test/build/package evidence, and the remaining maintainer actions: push the files, configure npm Trusted Publisher, merge a version-bump PR, and push a matching tag when ready. Do not claim that a tag, GitHub Release, or npm version was created.