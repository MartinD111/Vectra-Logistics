# 261223-j6l | Dispatch Today and Quick Assign

2026-12-23 | Global 107 UX-01/02, bounded correction to 94.1 credit inputs. Local changes only.

## Findings and changes

- Reproduced on Chromium at 360 px before the change. The queue first mounted Quick Assign without a load and the dialog retained that missing ID while displaying LD-0. The drawer now mounts a fresh form on every opening, keyed to the selected load. The request keeps the persisted UUID and omits blank optional contact fields that the action schema rejects as null.
- Three pre-fix credit tests reached a mocked update instead of returning 403. The locked rate preserved on assignment now feeds the existing assertLoadCredit policy and the outbox amount. Zero/omitted replacements retain the saved rate. The shared resolver still handles legacy numeric strings and offered rates. No second credit policy, changes to waiver logic, grants or migrations.
- The existing VxDrawer provides keyboard focus management, scroll locking and Escape. Queue shortcuts yield to controls. A request locks fields and suppresses repeat submissions while pending. A dismissed success refreshes the list without closing another form. CRM warnings and server failures have explicit text. Estimates exclude the projected sum until a positive replacement amount is entered. The English copy matches Dispatch Today.
- Source and planning changes are in the worktree. Git denied creation of .git/index.lock. No commit, push or deployment.

## Evidence

- 41/41 API tests using ts-node in apps/api. Suites cover actions.handlers, actions.service, fleet.today, dispatch-credit.service and dispatch-outbox.service. Transaction mocks assert 403, rollback and zero writes for retained, offered and replacement rates.
- 38/38 frontend tests with node scripts/test-web.mjs QuickAssign DispatchToday VxDrawer focusTrap scrollLock overlayStack dispatch/ crm/ CreditRisk.
- API and Workspaces tsc --noEmit passed. ESLint --max-warnings 0 passed on all six changed frontend files.
- From the root, run node .planning/quick/261223-j6l-fix-quick-assign-load-identity-and-acces/verify-quick-assign.mjs with @playwright/test on NODE_PATH. Chromium passed 360/768/1440 light and 390/1280 dark. Real React queue, drawer, form, shared credit UI and compiled Tailwind. Simulated touch, Enter, Escape, Tab wrap, return focus, scroll restoration, long client, credit failure, invalid ID, stale success, retry, running and successful responses, repeat-submit guard and horizontal overflow. All captured requests passed the real action envelope and input schemas.
- Query, auth context, navigation and action responses were controlled. No authenticated database-backed dispatch, real customer operation, hardware touch or screen-reader acceptance. Full 107, SPOT operator walkthrough and 97.11-09 remain open.

Next independent target is keyboard and responsive behavior of the CRM list and client risk drawer. Confirm the full dispatch flow in an isolated signed-in workspace before operator sign-off.
