---
phase: 104
plan: 02
status: complete
completed: 2026-11-05
requirements: [MVP-SPOT-01, UX-02]
---

# Transparent, editable SPOT cost block

Extended the existing block/API/hook with optional actual distance, paid days,
consumption, fuel, toll, driver and overhead inputs. Blank fields use explicitly
illustrative defaults; zeros remain actual overrides. Cost markup is named
precisely, separately from profit and achieved selling-price margin. Result
breakdown shows cents, exact assumptions, per-field sources, unknown reference
price date and an independent calculation timestamp.

All controls have associated unique labels, native form/details behavior and
narrow responsive layout. Numeric validation supports decimal commas, rejects
invalid or out-of-range input before calling the API and keeps inputs on failure.
Editing/scope changes/unmount invalidate old responses; a result without source
metadata fails visibly rather than rendering an unchecked estimate. Company or
block-default changes reset form/result state. Signed-out submission is inert.

Validation: 7 focused behavior tests pass; 24 targeted project-page/hook/player
regressions (including those 7) pass. All three frontend typechecks, scoped lint
(no warnings) and Workspaces production build pass. Real Edge fixture at exact
360px and 1280px CSS iframe viewports passes input/calculate/invalid-no-call/
failure/input-preservation/late-result/retry/overflow scenarios. Screenshots were
visually inspected. The fixture uses the real component, React, compiled app CSS,
Geist font and real calculator over loopback HTTP, with controlled auth/mutation
hooks; it does not prove authenticated full-product or operator acceptance.

The initial browser harness exposed Windows Chromium's minimum outer width
(492px instead of 360px). Corrected it to use exact iframe viewports and assert
their actual innerWidth, then reran successfully. A local TypeScript union-narrowing
error was fixed before final tests/build. Temporary browser profiles and fixture
server were cleaned; no application container or database was changed.

Wider Phase 104 integrations, real pricing/routing provider work and actual pilot
acceptance remain open. Plans 01/02 complete only this independent SPOT slice.
