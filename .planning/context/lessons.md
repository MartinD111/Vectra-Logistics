---
purpose: Hard-won operational context for this repo, captured after executing Phase 39 (Marketplace Publish Review Gate) end-to-end via /gsd:execute-phase. Written to seed a follow-up chat that will build a project-specific Claude Code skill for this repo.
last_updated: 2026-07-27
source_session: Phase 39 execution (10 plans, 7 waves)
---

# Vectra Platform — Operational Lessons

Context that isn't derivable just by reading the code — things that cost real
time to discover during Phase 39's execution. If you're building a
project-specific skill for this repo, read this first.

## 1. Windows worktree cleanup: NEVER `rm -rf` a stale `.claude/worktrees/agent-*` directory

**What happened:** Two `gsd-executor` subagents, running in isolated git
worktrees with no `node_modules` of their own, created Windows directory
junctions pointing back at the main checkout's `node_modules` so they could
run `tsc`/tests. When `git worktree remove --force` failed afterward
("Directory not empty" / "Permission denied" — common on Windows with files
still locked by a lingering process), the fallback was to `rm -rf` the
worktree directory directly. **`rm -rf` in Git Bash recurses through Windows
junctions and deletes the junction's target contents**, not just the
junction pointer. This wiped `node_modules` across every workspace in the
monorepo (root + all `apps/*` + all `packages/*`).

**Fix applied:** A clean `npm install` at the repo root restored everything;
no source files were affected (node_modules is gitignored).

**Rule going forward:**
- If a worktree's `git worktree remove` fails, do NOT `rm -rf` the leftover
  directory. Either leave it (git no longer tracks it once the worktree
  metadata is removed, so it's inert clutter, not a hazard) or investigate
  what's holding the lock first.
- Never create a `node_modules` junction/symlink inside a worktree pointing
  at the main checkout. Instead: run `npm install` inside the worktree
  directly (it has its own `package-lock.json`), or reference the main
  checkout's binaries directly (e.g. `"$MAIN_REPO/node_modules/.bin/tsc"`)
  without creating any symlink inside the worktree's own tree.
- `gsd-sdk query worktree.cleanup-wave` handles the git-level merge+branch
  cleanup correctly and safely — it's the directory-removal fallback that's
  dangerous. When it reports `worktree_remove_failed`, the merge already
  succeeded; only the physical directory is stuck.

## 2. SUMMARY.md files have CRLF line endings — breaks naive `\n`-based regex parsing

Git on this machine is configured to normalize to CRLF on checkout
(`core.autocrlf` or similar). Every `*-SUMMARY.md` file therefore has `\r\n`
line endings. GSD's `code-review.md` workflow tries to extract
`key-files.created`/`key-files.modified` from SUMMARY.md frontmatter using a
Node regex anchored on `\n` (`/^---\n([\s\S]*?)\n---/`) — this **silently
fails to match** against CRLF content, returning zero files with no error.

**Workaround used:** Fell back to the workflow's own Tier-3 git-diff-based
file scoping (`git diff --name-only <phase-base>..HEAD -- . ':!.planning/' ...`)
instead of parsing SUMMARY.md frontmatter. This works reliably regardless of
line endings.

**If building tooling for this repo:** Always account for CRLF when parsing
any Markdown/YAML frontmatter here — either normalize line endings first
(`content.replace(/\r\n/g, '\n')`) or use line-ending-agnostic regexes
(`\r?\n`).

## 3. A recurring test flake: millisecond-boundary timestamp comparisons in mocked unit tests

Several `*.repository.test.ts` files (`actions.repository.test.ts`,
`plugins.repository.test.ts`) build a "mock row" fixture inline with a
literal `new Date()` call, then compare it via `assert.deepStrictEqual`
against an INSERT/UPDATE mock that internally calls `new Date()` again. If
these two calls straddle a millisecond boundary (rare but real under load —
observed 3 separate times across ~7 test runs this session), the assertion
fails on a 1ms `created_at`/timestamp mismatch. It is **not a real bug** —
re-running the specific test file in isolation always passes.

**Signature to recognize this class of flake:**
```
AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
    {
      ...
  +   created_at: 2026-07-27T09:16:11.370Z,
  -   created_at: 2026-07-27T09:16:11.372Z,
      ...
    }
```
If you see this pattern, don't chase it as a regression — just re-run the
affected test file alone to confirm.

## 4. A real (not flaky) pre-existing test failure: `TREEAPI-02` in `folders.reorder-concurrency.integration.test.ts`

`apps/api/src/domains/folders/folders.repository.ts`'s `reorderFolders()`
method fails deterministically with `error: could not determine data type of
parameter $1` (Postgres error code `42P18`) under the concurrent-lock
integration test. This is a genuine Postgres empty-array bind-parameter
type-inference bug from Phase 32 (`ea8318c feat(32-04): wire POST
/folders/tree/reorder + live concurrent-lock integration test`), **not**
something introduced by later phases. It reproduces on every run, not just
under load. Nobody has fixed it yet — it's tracked as a known gap, not
phase-39-specific debt.

## 5. Local dev environment has no `.env` file — only `.env.example`

There is no `.env` at the repo root (only `.env.example`). Running
`apps/api`'s test suite (`npm test`, which is real `node:test` +
`node --require ts-node/register`, hitting a **live** Postgres for
integration tests, not a mock) requires an explicit `DATABASE_URL`:

```
DATABASE_URL="postgres://vectra_user:vectra_password@localhost:5433/vectra_db"
```

Note the port: **5433**, not Postgres's default 5432 — this dev Postgres
container is mapped to a non-default host port. Without `DATABASE_URL` set,
every integration test fails with `SASL: SCRAM-SERVER-FIRST-MESSAGE: client
password must be a string` (a misleading error — it just means the pg client
got an undefined connection string, not a real auth failure).

## 6. `npm test` in `apps/api` runs the ENTIRE suite, unit + live-DB integration tests together

`apps/api/package.json`'s `test` script is
`node --require ts-node/register --test src/**/*.test.ts` — this glob
matches every `*.test.ts` file in the domain tree, including real-Postgres
integration tests (no separate `*.integration.test.ts` exclusion). There is
no fast "unit-only" test command. Budget for live-DB round-trips whenever
running `npm test` in this workspace. Build (`npm run build --workspace
@vectra/api`, i.e. bare `tsc`) is fast and DB-independent — use it as a quick
gate before paying for the full test run.

## 7. npm workspaces hoist aggressively — don't read `node_modules` entry counts as a health signal

`apps/api/node_modules` and `apps/workspaces/node_modules` normally have
only ~3 entries each (just workspace-local bits); almost everything is
hoisted to the root `node_modules` (500+ entries, plus `@vectra/*` symlinks
back to each `packages/*`/`apps/*` workspace). A near-empty per-workspace
`node_modules` is **normal**, not a sign of a broken install — only trust
`node_modules/.bin/tsc` existing (or `npm run build` actually succeeding) as
the real signal.

## 8. The v6.0 milestone archive was left half-done for a week — pattern to watch for

`.planning/milestones/v1.0-phases/` through `v5.0-phases/` each contain a
full copy of that milestone's original phase directories (the
`/gsd:complete-milestone` pattern: archive milestone-level docs, `git mv`
the phase directories into `milestones/vX.0-phases/`, delete them from
`.planning/phases/`). The `v6.0` archive commit (`34cb08b`, 2026-07-20)
rewrote `ROADMAP.md`/`PROJECT.md`/`STATE.md` and added
`milestones/v6.0-{ROADMAP,REQUIREMENTS,MILESTONE-AUDIT}.md`, but the phase
directories 31-34 were deleted from disk **outside git** and the deletion
was never committed — `git status` showed them as pending deletions for a
full week until this was caught and fixed (2026-07-27, commit `a783b03`)
during Phase 39's wrap-up. **If `git status` ever shows a large block of `D`
(deleted) entries under `.planning/phases/`, check whether it's an
interrupted milestone archive before assuming it's accidental data loss** —
confirm via `git log --oneline --all -- .planning/milestones/vX.0-ROADMAP.md`
whether a milestone-archive commit exists without a matching
`vX.0-phases/` directory.

## 9. This session's actual deliverable, for reference

Phase 39 (Marketplace Publish Review Gate) shipped all 5 requirements
(MKT-01–05): review-state lifecycle on `plugin_versions`
(draft→submitted→rejected/published/revoked), a
`MARKETPLACE_REVIEWERS`-email-allow-list reviewer gate, a centralized
`plugin_versions_visible()` cross-tenant catalog function, D-06's
install-from-catalog path (row-id-keyed, not `plugin_id`-string-keyed, to
avoid cross-company collisions), and an on-prem export/import sync pair
gated by `deploymentCapabilities.allowsCatalogImport`. Code review caught
and fixed a real race condition (`markPublished()` missing the status guard
every sibling mutator had) and a cross-tenant version-collision risk in
`getVersion()` before the phase was marked complete — see
`.planning/phases/39-marketplace-publish-review-gate/39-REVIEW.md` for full
detail.

## 10. Dev stack gotchas hit while UAT-ing Phase 97.2 (2026-10-12)

- **The `vectra_api` container runs `dist/` baked into its image** (`docker-compose.yml` api service: `build` + `command: npm run dev`, no source mount). New backend routes 404 until `docker compose up -d --build api`. Symptom was the Launch screen's "Something went wrong"; confirmed by `curl /api/v1/workspaces` → 404 before the rebuild, 200 after.
- **API CORS allow-list is `CORS_ALLOWED_ORIGINS=http://localhost:3000,3001,3002`** (`.env:23`). A dev server on any other port (e.g. 3010) gets a 500 on preflight and the auth page shows "We couldn't reach Vectra". Run the workspaces dev server on 3001 (stop `vectra_workspaces` first).
- **`npm run migrate` applies EVERY pending file** (`apps/api/src/scripts/migrate.ts:34-37`), including the user's untracked `091_*.sql`. When the tree is dirty, apply a single migration by hand in a transaction and insert its row into `schema_migrations`, as done for 092.
- **On Windows, `git mv` of a directory that contains subdirectories fails with "Permission denied"** (97.2-12); move file by file.
- **Committing one hunk of a file with unrelated user edits:** build a temporary index (HEAD version + your lines) and commit that (used for `globals.css` in 893fadc and `layout.tsx` in 76460f3).
