---
status: awaiting_human_verify
trigger: "Continue"
created: 2026-10-04
updated: 2026-10-04
---

# Performance: bounded lazy file and document imports

## Symptoms
- Eager XLSX/ZIP/PDF-related imports inflate first-load program/page bundle.
- Root measured project page 671 kB, builder 480 kB, runner 460 kB.

## Current Focus
hypothesis: moving heavy imports inside existing async APIs removes startup dependencies without changing parsing/export behavior.
next_action: parent integrates production bundle verification and browser smoke checks; owned source and isolated checks complete.
reasoning_checkpoint:
  hypothesis: parse.ts static XLSX/JSZip imports force heavyweight modules into any consumer, including paste/inference paths.
  confirming_evidence:
    - parse.ts imports XLSX and JSZip at module scope; only async file entry points actually need them.
    - docExport.ts already loads html2canvas and jsPDF dynamically inside htmlToPdfBlob; pure EML/print functions have no external imports.
  falsification_test: import modules in an isolated test process and inspect module cache before running file parsing; parse tiny CSV/XLSX/ZIP fixtures and compare rows.
  fix_rationale: async entry points can defer loading without changing their return contracts; synchronous helpers remain unchanged.
  blind_spots: production bundle impact requires root integrated build; Node fixtures do not verify browser PDF rendering.

## Ownership
- Only apps/workspaces/src/lib/programBuilder/parse.ts and apps/workspaces/src/lib/miniProgram/docExport.ts plus associated tests.
- Keep parseFile/parseSpreadsheet/extractZip async, synchronous parsePaste/matrix/inference unchanged, document APIs compatible.
- Root owns runtime, registries, exporter call sites and program route; do not touch those.
- No packages, commits, STATE or roadmap writes; preserve dirty tree.
- Do not edit exporter.ts unless root explicitly agrees after type-only dependency finding.
- Worker migration/navigation summaries/full phase remain later scope.

## Evidence
- timestamp: 2026-10-04
  finding: production first-load measured by root; eager parser/export imports identified in audit.
- timestamp: 2026-10-04
  finding: docExport.ts already uses Promise.all dynamic imports for html2canvas/jsPDF, so no additional source change is required there.
- timestamp: 2026-10-04
  finding: node scripts/test-web.mjs parse.test docExport.test passes 5/5, including empty module cache before pure helper use, real CSV/two-sheet XLSX, nested ZIP filtering/merge, and EML/SSR print behavior. First attempt revealed fixture Uint8Array BlobPart generic incompatibility; changed fixture generation to arraybuffer and reran successfully.
- timestamp: 2026-10-04
  finding: scoped next lint for parse.ts/docExport.ts passes without warnings/errors; scoped git diff --check passes.

## Resolution
root_cause: parser module-scope XLSX/JSZip imports make synchronous helper consumers depend on heavy libraries. Document export was already lazy (original hypothesis eliminated for that file).
fix: Promise.all lazy XLSX/file reads in parseFile/parseSpreadsheet; lazy JSZip/file reads in extractZip with ArrayBuffer input. Pure helpers and public API unchanged; docExport source unchanged and guarded with regressions.
files_changed: apps/workspaces/src/lib/programBuilder/parse.ts, parse.test.ts; apps/workspaces/src/lib/miniProgram/docExport.test.ts
verification: isolated frontend regressions 5/5, scoped Next lint and git diff --check passed. Production bundle integration, browser parsing and PDF rendering remain parent/live checks; no worker migration or full performance phase completion claimed. No commits/packages/exporter edits.
