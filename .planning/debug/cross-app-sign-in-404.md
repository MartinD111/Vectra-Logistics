---
status: resolved
trigger: "User reported that the Sign In page could not be found (404)."
created: 2026-10-10
updated: 2026-10-10
---

# Cross-app Sign In link returns 404

## Symptoms

- Expected: The Sign In action in Marketplace and CMR opens the shared sign-in page.
- Actual: It opens `/auth` on the current app's host, where neither app defines an auth route.

## Evidence

- `packages/ui/src/Navbar.tsx` defaults `authHref` to the relative path `/auth`.
- The only `/auth` page is `apps/workspaces/src/app/auth/page.tsx`.
- Marketplace and CMR use the shared Navbar without overriding `authHref`.
- `packages/ui/src/appUrls.ts` already provides `crossAppUrl` for configured cross-app URLs.
- The API client's expired-session handler also redirected to local `/auth`, affecting Marketplace and CMR after a 401.

## Resolution

- root_cause: Marketplace and CMR inherited the shared Navbar's local `/auth` default, and the shared API client repeated that bad local redirect after an expired session.
- fix: Both app Navbar wrappers now set `authHref` to Workspaces `/auth`; API 401 redirects now use the configured Workspaces base URL outside that app.
- verification: Restarted Marketplace and CMR; `/board` on Marketplace and `/` on CMR both returned HTTP 200 and rendered `http://localhost:3001/auth` for Sign In. Workspaces `/auth` returned HTTP 200 and, with an active session, redirected to `/dashboard`. Marketplace and Workspaces browser consoles and recent container logs showed no errors. The focused Workspaces transport test passed (1/1), including the cross-app 401 redirect. `git diff --check` reported no whitespace errors in the changed files.
- files_changed: `apps/marketplace/src/components/Navbar.tsx`, `apps/cmr/src/components/Navbar.tsx`, `packages/api-client/src/client.ts`.
