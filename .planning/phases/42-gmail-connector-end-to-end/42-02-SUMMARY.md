---
phase: 42-gmail-connector-end-to-end
plan: 02
subsystem: connectors
tags: [oauth2, gmail, google, callback, refresh, health-check]
requires: [42-01]
provides: [gmail-oauth2-branch, unauthenticated-callback-route, connect-redirect-union]
affects: [connectorsService, connectorsController, connectorsRoutes]
tech-stack.added: []
patterns: [oauth2-callback-handler, discriminated-union-connect-response, per-route-auth-middleware]
key-files.created: []
key-files.modified:
  - apps/api/src/domains/connectors/connectors.service.ts
  - apps/api/src/domains/connectors/connectors.service.test.ts
  - apps/api/src/domains/connectors/connectors.controller.ts
  - apps/api/src/domains/connectors/connectors.routes.ts
key-decisions:
  - "Discriminated union connect response: connect() returns {mode:'connected', connection} or {mode:'redirect', authorizeUrl} to handle both demo mode and real Google OAuth redirects."
  - "Unauthenticated OAuth callback route: GET /api/v1/connectors/callback registered before authenticated routes, using signed state JWT for verification."
  - "Demo-aware profile probe: Gmail health checks use GET https://www.googleapis.com/gmail/v1/users/me/profile for real connections while bypassing network calls for demo mode."
requirements-completed: [CMIG-04]
duration: "10 min"
completed: "2026-08-12"
---

# Phase 42 Plan 02: Gmail OAuth2 Backend Lifecycle & Routes Summary

Generic connectors domain extended with Gmail OAuth2 connect, callback, refresh, profile probe health checks, and unauthenticated callback route.

## Self-Check: PASSED

- All key files modified and verified
- Unit tests (`connectors.service.test.ts` & `oauth2.test.ts`) 17/17 passing
- `tsc --noEmit` clean with zero type errors
