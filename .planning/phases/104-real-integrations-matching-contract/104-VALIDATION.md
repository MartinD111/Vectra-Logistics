# SPOT validation strategy

Status: planned. Slice MVP-SPOT-01 only; all wider Phase 104 integration gates remain open.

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
