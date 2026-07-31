---
status: partial
phase: 41-outlook-webhooks-migration
source: [41-VERIFICATION.md]
started: 2026-07-31T11:21:43Z
updated: 2026-07-31T11:21:43Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Full DB-backed test suite (CR-01 real-HTTP pipeline test + CMIG-02 cross-tenant negative test) against a real dev Postgres instance
expected: Run `node --require ts-node/register --test src/domains/integrations/webhook.http-pipeline.integration.test.ts src/domains/integrations/webhook.connection-secret.integration.test.ts` (and ideally the full `npm test`) against a real, reachable dev Postgres instance (e.g. `docker compose up postgres` with valid credentials). All 3 CR-01 tests should pass (200 for a valid Samsara signature, 401 for a forged or missing one, none hanging); all 3 CMIG-02 cross-tenant tests should pass (company B's secret rejected against company A's connection with 401, company A's own secret succeeds, unknown connection id returns 404).
result: [pending]

## Summary

total: 1
passed: 0
issues: 0
pending: 1
skipped: 0
blocked: 0

## Gaps
