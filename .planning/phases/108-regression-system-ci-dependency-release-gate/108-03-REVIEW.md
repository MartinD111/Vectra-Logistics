# 108-03 inline execution review

2026-10-22. Per the installed skill adapter, review performed inline; no independent peer or hosted CI result is claimed.

PASS after repair:

- Actual compiled deployment CLI, not a test reimplementation, performs every installation/upgrade under test. API build precedes the public command.
- Four separate databases in a new uniquely labeled PostgreSQL 15 container. Generated password stays in environment/memory; inherited bogus DATABASE_URL was deliberately supplied and ignored. Connection names/loopback port are validated. Cleanup checks immutable container ID and exact ownership label before removing the owned container and its anonymous volumes. No existing API/development database was reset or changed by the harness.
- Fresh/base-only expected ledger includes all 64 release files, both 081 filenames and no 017 development admin. Reruns preserve exact ledger rows/timestamps and schema; no retired credentials table is recreated. Schema dump comparison includes functions, defaults, indexes, constraints and triggers; only dump comments, empty lines and random restrict tokens are normalized.
- Legacy fixture provenance checked byte-for-byte against Git history. Existing old 021 row and every committed timestamp survive; 087 applies under its current name. Two tenants' full representative rows, over-limit credit amounts, opaque synthetic current/retired connector credentials and tender/EDI links survive. Intended workspace defaults/module union are asserted, then user-customized settings survive rerun.
- Negative path uses a test-only ledger trigger: actual 088 DDL executes but ledger insertion fails. CLI must exit 1 with the exact injected error; neither new table nor ledger row survives; 087 remains committed. Removing injection allows a normal retry without reapplying 087.
- Concurrent case observes two actual CLI connections waiting on the advisory lock before release; exactly one full application and one no-pending completion. Final schema equals fresh install.
- Regression exposed a real bootstrap replay bug. Narrow runner fix skips obsolete extensions only after 034 is recorded. It preserves fresh/base-only bootstrap and historical SQL, adds no schema deletion and leaves existing data untouched. It does not remove legacy tables already recreated by old runner versions.
- CI has an independent migration job with the same command. Parsed locally; no needs dependency or alternative execution path. Existing API/frontend/Python jobs retained.

Validation: final migration command 4 passed / 0 failed/skipped/cancelled, natural exit; 60 installer/connector/API focused tests passed; API build and CI YAML parse passed. No owned migration containers remain. Broader historical production upgrade/restore, business concurrency, dependency remediation, browser/provider UAT and hosted CI remain outside this evidence.
