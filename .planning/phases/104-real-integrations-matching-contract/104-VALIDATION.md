# SPOT validation strategy

Status: automated and component-browser verification passed, 2026-11-05. Slice
MVP-SPOT-01 only; actual workspace/operator acceptance and wider Phase 104
integration gates remain open.

1. API: independent explicit 1,000km/2-day costs, component sum, 20% cost markup
   and its 16.67% selling-price margin; fractional units, zero costs, defaults,
   finite/range/blank/unknown/ambiguous/duplicate-city errors; planning-day boundary.
2. UI: actual field events submit typed override data, zero versus blank, invalid
   values block calls, pending/error/retry keep input, edits suppress old/late
   results, session and block-default changes cannot reuse preceding results.
3. Integration: current existing controller invokes this service; auth/role routes
   unchanged. No new writes, packages, migration, provider or enforcement path.
4. Compile API/frontend contracts; focused web/API regression suites, lint and
   Workspaces production build. Browser fixture checks visible controls, result
   context, provenance and 360px overflow; record limits versus actual product UAT.

## Final evidence

- API 28/28, zero failures/skips, ordinary focused runner; API build passes.
- Frontend 7 new behavioral checks pass; broader 11-file project-page/hook/player
  selection passes 24/24 (includes those 7). All-three frontend typecheck passes.
- Scoped lint passes without warnings; Workspaces production build passes.
- `verify-spot-browser.mjs`: real Edge/React/current component, compiled app CSS
  and Geist font; real pure calculator via loopback HTTP. Exact CSS iframe
  viewports 360 and 1280 each pass 8 scenario checks, four requests including
  injected failure/late response and retry. Native labels/disclosure/form,
  entered costs, achieved margin, provenance and no page overflow observed.
- The first harness used the outer browser size, but Windows enforced 492px.
  That failed assertion was corrected using real iframe viewport dimensions;
  both final runs assert actual innerWidth. Screenshots visually inspected after
  adding the actual fixture font. Controlled auth/mutation hooks are seams;
  this is not authenticated product/React Query network/operator acceptance.
- No DB setup/migration/container restart/deployment was needed. Temporary
  browser profiles and loopback server were cleaned. No external providers called.
- Source commits: `ea5c2ed` (API), `0cdd436` (UI); summary commits `7424c72`, `78f9e18`.
- Local logs: `%TEMP%/vectra-104-{web,regressions,types,lint,build,browser}.log`.
  No full-suite or live-price validation claim is inferred from focused checks.
