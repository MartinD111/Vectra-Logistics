---
phase: 42-gmail-connector-end-to-end
plan: 03
subsystem: connectors
tags: [frontend, connectors-api, hooks, integrations-hub, gmail]
requires: [42-02]
provides: [frontend-connect-redirect-handling, gmail-card-mounted]
affects: [connectorsApi, useConnectors, integrationsPage]
tech-stack.added: []
patterns: [discriminated-union-api-client, mutation-redirect-on-success]
key-files.created: []
key-files.modified:
  - apps/workspaces/src/lib/api/connectors.api.ts
  - apps/workspaces/src/lib/hooks/useConnectors.ts
  - apps/workspaces/src/app/integrations/page.tsx
key-decisions:
  - "Raw ConnectResult union in frontend API: connectorsApi.connect returns ConnectResult union directly so useConnectConnector can handle both mode:'redirect' and mode:'connected'."
  - "Zero ConnectorCard modifications: Mounted <ConnectorCard connectorId=\"gmail\" /> without modifying ConnectorCard.tsx (D-04)."
requirements-completed: [CMIG-04]
duration: "5 min"
completed: "2026-08-12"
---

# Phase 42 Plan 03: Generic Frontend Redirect & Integrations Hub Gmail Card Summary

Frontend connect API and hook updated to handle OAuth2 redirect mode, and Gmail connector card mounted on Integrations Hub.

## Self-Check: PASSED

- All key files modified and verified
- `useConnectConnector` branches on `result.mode === 'redirect'`
- Gmail card mounted on Integrations Hub page
- `ConnectorCard.tsx` completely untouched (D-04 satisfied)
