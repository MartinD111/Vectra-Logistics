---
wave: 2
depends_on:
  - wave: 1
files_modified:
  - "apps/api/src/domains/tendering/dto/waterfall.dto.ts"
  - "apps/api/src/domains/tendering/carrier-ranking.service.ts"
  - "apps/api/src/domains/tendering/waterfall.service.ts"
  - "apps/api/src/domains/tendering/tendering-phase93.test.ts"
autonomous: true
---

# Phase 93 - Wave 2: Core State Machine & EDI 204 Outbound Trigger

## requirements
- RANK-01
- RANK-02
- CORE-02

## must_haves
- `startWaterfall` must accept `rankingPreset` and `rankingWeights` and persist them.
- Outbound EDI 204 must be synchronously triggered when inserting an 'offered' tender.
- Gracefully handle EDI 204 generation exceptions by recording `error_message`.
- Determine `dispatch_channel` ('edi' or 'email') based on SCAC presence.

<task>
  <action>
    Update `apps/api/src/domains/tendering/dto/waterfall.dto.ts`.
    Add `rankingPreset` (optional string) and `rankingWeights` (optional object with `weight_on_time`, `weight_acceptance`, `weight_cost` numbers) to the `startWaterfall` request DTO schema.
  </action>
  <read_first>
    - apps/api/src/domains/tendering/dto/waterfall.dto.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "rankingPreset" apps/api/src/domains/tendering/dto/waterfall.dto.ts` exits 0
    - `grep -q "rankingWeights" apps/api/src/domains/tendering/dto/waterfall.dto.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/tendering/carrier-ranking.service.ts`.
    Import `resolveAndNormalizeWeights` from `tendering.constants.ts`.
    Update `rankCarriersForLoad` to accept optional `presetName` and `customWeights`, normalize them, and pass the normalized weights to the Python matching engine.
  </action>
  <read_first>
    - apps/api/src/domains/tendering/carrier-ranking.service.ts
    - apps/api/src/domains/tendering/tendering.constants.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "resolveAndNormalizeWeights" apps/api/src/domains/tendering/carrier-ranking.service.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/tendering/waterfall.service.ts`.
    1. Import `resolveAndNormalizeWeights`.
    2. When starting a waterfall, persist the resolved ranking profile on the load record `props.ranking_profile`.
    3. Determine `dispatchChannel`: if `nextCandidate.props?.preferred_channel === 'email'`, set to `'email'`. Else if `nextCandidate.scac` is valid, set to `'edi'`. Otherwise default to `'email'`.
    4. Insert into `load_tenders` using exact SQL columns: `edi_204_transaction_id`, `ranking_score`, `ranking_sub_scores`, `ranking_preset`, `dispatch_channel`.
    5. Broadcast a real-time WebSocket event: `emitToRoom(\`company:\${companyId}\`, 'tendering:offered', { tenderId: newTender.id })` (or equivalent existing broadcast mechanism).
    6. For 'edi' channel, synchronously trigger `edi204Service.generateOutbound204`. If successful, update the tender with `edi_204_transaction_id`.
    7. Wrap EDI generation in a try/catch, if it errors, execute `UPDATE load_tenders SET error_message = $1 WHERE id = $2` and don't halt progression.
  </action>
  <read_first>
    - apps/api/src/domains/tendering/waterfall.service.ts
    - apps/api/src/domains/tendering/tendering.constants.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "edi204Service.generateOutbound204" apps/api/src/domains/tendering/waterfall.service.ts` exits 0
    - `grep -q "UPDATE load_tenders SET error_message" apps/api/src/domains/tendering/waterfall.service.ts` exits 0
    - `grep -q "preferred_channel" apps/api/src/domains/tendering/waterfall.service.ts` exits 0
    - `grep -q "tendering:offered" apps/api/src/domains/tendering/waterfall.service.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Create integration tests in `apps/api/src/domains/tendering/tendering-phase93.test.ts`.
    Assert ranking preset normalization resolves values up to 1.0.
    Mock `edi204Service.generateOutbound204` to ensure it is called when a load tender is created.
  </action>
  <read_first>
    - apps/api/src/domains/tendering/tendering-phase93.test.ts
  </read_first>
  <acceptance_criteria>
    - `cat apps/api/src/domains/tendering/tendering-phase93.test.ts` contains `test(` or `describe(`
    - `grep -q "generateOutbound204" apps/api/src/domains/tendering/tendering-phase93.test.ts` exits 0
  </acceptance_criteria>
</task>
