---
status: awaiting_human_verify
trigger: "Approved audit implementation"
created: 2026-10-04
updated: 2026-10-04
---

# Intake baseline stabilization

## Symptoms
- Intake API lacks authentication, persists publicly served uploads, returns fabricated success on provider errors.
- IntakeChatBox accepts unsupported PDF and can submit stale spreadsheet rows after file replacement/removal.

## Current Focus
hypothesis: missing authenticated request boundaries and asynchronous upload session guards.
next_action: integration owner can verify configured-company analysis and file replacement/removal in a live browser; code changes and isolated tests are complete.
reasoning_checkpoint:
  hypothesis: disk uploads execute without authentication and provider errors become fabricated success; FileReader callbacks lack a request identity.
  confirming_evidence:
    - intake.routes.ts uses diskStorage and upload before any authentication.
    - intake.service.ts calls mockAnalysis both without env keys and on provider failure.
    - IntakeChatBox keeps previous rows during a new read and accepts every old onload callback.
  falsification_test: exercise unauthenticated multipart, failed completion, invalid output, and delayed file replacement in isolated regression tests.
  fix_rationale: enforce authenticated company boundaries before memory upload, use company provider with validated output, invalidate stale browser reads and block unfinished submissions.
  blind_spots: no live configured company provider or browser session; existing public uploads are outside bounded source scope.

## Scope
- Own apps/api/src/domains/intake/** and apps/workspaces/src/components/intake/IntakeChatBox.tsx plus tests.
- Use company AI service; validate payload and authenticate company before bounded memory upload; never persist new attachments publicly.
- Support PDF correctly or remove unsupported frontend options explicitly. No fake fallback results.
- Do not touch STATE.md, phase plans, root session file, other source files, or git commits. Preserve dirty work.
- Tests must not require production DB or external AI.

## Evidence
- timestamp: 2026-10-04
  finding: audit identifies unauthenticated intake and public upload directory plus fabricated confidence fallback.
- timestamp: 2026-10-04
  finding: API regression tests reject unauthenticated/missing-company multipart before upload validation, reject oversized files and unsupported PDF, preserve provider errors, reject malformed output and invented citations; all 5 tests passed without DB/network AI.
- timestamp: 2026-10-04
  finding: frontend hook harness exercises actual callbacks for delayed old/new CSV reads, removal while reading, blocked submit during parsing and unsupported PDF; 1 test passed. API noEmit typecheck and scoped frontend lint passed.
- timestamp: 2026-10-04
  finding: full Workspaces default-target typecheck reports existing Set iteration target errors in actionKindsDrift.test.ts and builtinSnapshot.drift.test.ts, not intake files.

## Resolution
root_cause: missing auth/company upload boundaries, globally keyed provider with mock success fallback, no input/output schemas, and FileReader callbacks without session identity.
fix: authenticated company-scoped rate-limited 2 MB memory upload; strict extension/MIME/text/row budgets; company AI completion; honest errors and evidence-grounded citation validation; cancellable session-guarded lazy spreadsheet parsing; no PDF option and no submit before successful parsing.
files_changed: apps/api/src/domains/intake/intake.routes.ts, intake.controller.ts, intake.service.ts, intake.test.ts; apps/workspaces/src/components/intake/IntakeChatBox.tsx, IntakeChatBox.test.ts
verification: API 5/5 tests and frontend callback harness 1/1 test passed again after final hardening; API tsc noEmit and scoped Next lint passed. No live browser/provider or deployment verification. Historical public uploads remain untouched (outside approved file scope). No commits. Implementation handoff complete; keep session unarchived until live verification.
