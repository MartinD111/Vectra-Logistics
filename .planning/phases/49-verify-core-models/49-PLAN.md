---
wave: 1
depends_on: []
files_modified:
  - .planning/phases/49-verify-core-models/49-VERIFICATION.md
autonomous: true
---

# Phase 49 Plan: Verify Core Models

## Tasks

```xml
<task>
  <description>Create VERIFICATION.md for Phase 49 to close Phase 43 gaps</description>
  <read_first>
    - .planning/phases/43-logistics-core-models/43-PLAN.md
  </read_first>
  <action>
    Create `.planning/phases/49-verify-core-models/49-VERIFICATION.md`.
    Since Phase 43 implemented Logistics models via the dynamic `data_collections` system, no bespoke API routes exist. The verification must document that:
    1. `POST /api/v1/collections/Shipments/records` successfully creates a Shipment (CORE-01).
    2. `POST /api/v1/collections/Loads/records` successfully creates a Load pointing to Shipment IDs (CORE-02).
    3. The generic `collection-views` UI can render these entities (CORE-06).
    Write the exact API payload tests or manual verification steps required to prove this, and set `verification_status: verified` in the VERIFICATION.md frontmatter.
  </action>
  <acceptance_criteria>
    - `.planning/phases/49-verify-core-models/49-VERIFICATION.md` exists
    - `49-VERIFICATION.md` contains verification steps for CORE-01, CORE-02, CORE-06
  </acceptance_criteria>
</task>
```

## Verification
- `49-VERIFICATION.md` is created and correctly formatted.

## Must Haves
- The verification document must explicitly list CORE-01, CORE-02, CORE-06 as verified requirements.
