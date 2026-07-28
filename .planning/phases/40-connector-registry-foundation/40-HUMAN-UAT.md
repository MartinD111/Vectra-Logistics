---
status: partial
phase: 40-connector-registry-foundation
source: [40-VERIFICATION.md]
started: 2026-07-28T16:33:37Z
updated: 2026-07-28T16:33:37Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Disconnect-then-sweep resurrection (CR-01 fix, post-checkpoint)
expected: Disconnect the Test Connector connection, then wait for (or manually trigger) the next scheduled health-check sweep tick. The connection must stay `status='disconnected'`, `enabled=false` — it must NOT silently flip back to `'connected'`, and no new `connection_logs` row with `kind='health_check', status='succeeded'` should appear for it.
result: [pending]

### 2. Decrypt-failure handling (WR-02 fix, post-checkpoint)
expected: Force a `credentials_json` decrypt/parse failure (corrupt the envelope, or simulate an `ENCRYPTION_KEY` mismatch) on a connected connection, then trigger `testConnection` or a scheduled sweep on it. Server should log `[Connectors] failed to decrypt credentials for <id>` and the connection should proceed through the refresh-attempt path (a new `connection_logs` row with `kind='refresh'`) instead of silently reporting "still fresh" indefinitely.
result: [pending]

## Summary

total: 2
passed: 0
issues: 0
pending: 2
skipped: 0
blocked: 0

## Gaps
