---
phase: 42-gmail-connector-end-to-end
plan: 01
subsystem: connectors
tags: [oauth2, google, gmail, connector_definitions, health-check]
requires: []
provides: [oauth2-extra-params, gmail-catalog-row, gmail-health-check-sweep]
affects: [connectorsRepository, oauth2]
tech-stack.added: []
patterns: [oauth2-provider-config-extension, catalog-seed-migration]
key-files.created:
  - database/migrations/035_gmail_connector.sql
  - apps/api/src/domains/connectors/connectors.repository.gmail-sweep.integration.test.ts
key-files.modified:
  - apps/api/src/domains/connectors/oauth2.ts
  - apps/api/src/domains/connectors/oauth2.test.ts
  - .env.example
  - docker-compose.yml
  - apps/api/src/domains/connectors/connectors.repository.ts
key-decisions:
  - "Google extraAuthorizeParams: Extended OAuth2ProviderConfig with extraAuthorizeParams to support Google's access_type=offline and prompt=consent without disturbing Microsoft OAuth2 flow."
  - "Gmail catalog seed: Inserted 'gmail' connector definition with auth_type='oauth2' and demo_only=false via idempotent migration 035."
  - "Widened health check claim: Updated claimDueConnectionsForHealthCheck WHERE clause to include cd.id = 'gmail' alongside demo_only connectors."
requirements-completed: [CMIG-04]
duration: "5 min"
completed: "2026-08-12"
---

# Phase 42 Plan 01: Gmail Connector Foundation & Contracts Summary

Shared OAuth2 provider-config extended with extraAuthorizeParams, Gmail catalog row seeded via migration 035, and health-check sweep claim query widened to include Gmail connections while keeping Outlook excluded.

## Self-Check: PASSED

- `key-files.created` verified on disk
- `git log` confirms commits for tasks 1, 2, and 3
- Unit tests (`oauth2.test.ts`) 8/8 passing
