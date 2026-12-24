---
status: complete
completed: 2026-12-24
source_commit: 430bd13
---

# 261224-nn1 | Page save failure and draft recovery

Bounded global 107 UX-01/02 work. Source: `430bd13`.

- One stable, named save region explains clean, pending, saving, failed and recovered states. Its action stays mounted through retry/success, preserving keyboard focus. Error details are expandable, escaped and wrap long values. Recovery and limited-storage messages describe actual same-tab behavior; a successful save hides the obsolete keep-tab-open warning.
- Ctrl/Cmd+S flushes the existing queue, including the currently focused title and block editors that commit on blur. The shortcut ignores IME/Alt combinations and restores editor focus/caret. Repeated save gestures do not overlap requests. Further edits during an in-flight save retain their newer values.
- Toolbar/save controls have at least 44px targets at mobile widths. Initial overflow suspicion was disproved: existing CSS already wraps the toolbar. Actual baseline defects were 36–38px actions and Retry save removal sending focus to body.
- Kept existing queue, identity/project/page ownership, browser recovery format and autosave semantics. A restored draft does not write on opening; explicit Save now or subsequent edits use the same serialized path. No new backend, provider or persistence implementation.

Verification: **37/37** page/session/queue/recovery/header/history tests and **10/10** Chromium layouts (five widths, both themes); all-three frontend types, scoped zero-warning lint and final Workspaces production build passed. See [verification](./261224-nn1-VERIFICATION.md).

The browser fixture uses the actual route, PageHeader, QuoteEditor, queue/recovery and CSS; API/cache/identity and the small canvas host are synthetic. It covers actual same-tab browser reload, failed-save retention, explicit recovery, latest edits during saving, retry focus, title/blur-only editor shortcut commits, caret, unavailable storage and identity/page isolation. This is not authenticated backend/operator or assistive-technology acceptance. Global 107, WS/97.10 recovery acceptance, held 97.11-09, broader 104/operator and 98 decisions remain open.

Prior CRM, dispatch, overlay, icon and planning changes remain untouched and excluded from task commits. Only this task's STATE evidence/row is staged; earlier current-position edits remain in the working copy.

Next independent candidate: global 107 keyboard/mobile review of project-page navigation and page loading/not-found/request-failure states. Reuse actual query state and keep missing/inaccessible pages distinct from transient load errors. Authenticated page/provider/save walkthroughs remain separate acceptance work.
