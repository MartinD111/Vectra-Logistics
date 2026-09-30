# Phase 93: Tendering Schema, Ranking Config & Bridge - Research

**Researched:** 2026-09-29
**Domain:** Carrier ranking configuration, ANSI ASC X12 EDI 204 dispatch integration, PostgreSQL schema extensions
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01 (Ranking Presets):** Support 4 standard ranking presets with predefined weight profiles:
  - `Balanced`: 40% On-Time Delivery (OTD), 35% Acceptance Rate, 25% Cost.
  - `Cost`: 20% On-Time Delivery, 20% Acceptance Rate, 60% Cost.
  - `Reliability`: 50% On-Time Delivery, 40% Acceptance Rate, 10% Cost.
  - `Speed`: 30% On-Time Delivery, 60% Acceptance Rate, 10% Cost.
- **D-02 (Interactive Custom Sliders):** Support `Custom` preset with frontend sliders; backend API auto-normalizes custom weights to sum to 1.0 (100%).
- **D-03 (Ranking Profile Persistence):** Persist on the load collection record under `load.props.ranking_profile` as `{ preset, weights: { weight_on_time, weight_acceptance, weight_cost } }`.
- **D-04 (Direct Synchronous Trigger):** In `waterfall.service.ts`, immediately upon inserting a new `load_tenders` row with `status = 'offered'`, invoke `edi204Service.generateOutbound204(companyId, loadId, { carrierScac })`, update the tender record with `edi_204_transaction_id`, and emit a real-time socket event (`tendering:offered`).
- **D-05 (Channel-Aware Dispatch):** If carrier has valid SCAC / active EDI profile, generate ANSI ASC X12 204 and link `edi_204_transaction_id`. If non-EDI, set `dispatch_channel = 'email'`, leave `edi_204_transaction_id = NULL`, and route via email dispatch packet.
- **D-06 (Resilient Error Handling):** Catch EDI generation errors gracefully, record `error_message` on the tender record, and alert dispatchers without blocking waterfall state progression.
- **D-07 (Migration Schema):** Add correlation and score snapshot columns to `load_tenders`:
  - `edi_204_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL`
  - `edi_990_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL`
  - `dispatch_channel TEXT NOT NULL DEFAULT 'edi'` (`'edi'` | `'email'`)
  - `ranking_score NUMERIC(5,2)` (composite score at time of offer)
  - `ranking_sub_scores JSONB` (`{ on_time_score, acceptance_score, cost_score }`)
  - `ranking_preset TEXT` (preset used at time of offer)
  - Dedicated indexes on `(edi_204_transaction_id)` and `(edi_990_transaction_id)`.
- **D-08 (Carrier Collection Props):** Add optional `props.preferred_channel` (`'edi'` | `'email'`) and `props.edi_enabled` (`boolean`) to carrier records with SCAC fallback.
- **D-09 (Dual-Mode UX):** Support both a quick-launch button on load actions and a "Configure & Preview Waterfall" drawer/modal displaying live candidate rankings and sub-scores before starting the sequence.
- **D-10 (Flexible API Payload):** Extend `POST /api/v1/tendering/loads/:loadId/waterfall-start` to accept optional `rankingPreset` and `rankingWeights`, saving them to `load.props.ranking_profile` prior to evaluation.

### The Agent's Discretion
- Exact Tailwind CSS styling, badge colors, and iconography for preset selector pills.
- Redis cache key convention for candidate ranking preview prior to initiation.
- Fallback default values for unconfigured carrier rates or cold-start lane history.

### Deferred Ideas (OUT OF SCOPE)
- Inbound EDI 990 rejection cascade and atomic transition controls (`CORE-01`, `CORE-03`, `CORE-04`) — Phase 94.
- Adaptive TRT urgency calculation and Epsilon-greedy exploration (`RANK-03`, `RANK-04`, `FALL-03`, `FALL-04`) — Phase 95.
- Spot Market auto-fallback (Timocom/Transporeon) & non-EDI interactive email dispatch (`FALL-01`, `FALL-02`, `FALL-05`, `UI-02`) — Phase 96.
- Control Tower visual audit timeline drawer & manual overrides (`CORE-05`, `UI-01`) — Phase 97.
</user_constraints>

<research_summary>
## Summary

Phase 93 builds the foundation for automated waterfall tendering by connecting dispatcher ranking preferences to the algorithmic ranking engine in Python, updating the database schema for EDI transaction correlation, and auto-transmitting outbound ANSI ASC X12 204 load tenders upon tender insertion.

The Python Matching Engine (`services/matching-engine/core/carrier_ranker.py`) already implements the multi-attribute utility function scoring carriers based on On-Time Delivery (OTD), Acceptance Rate, and Cost Ratio. Its `/rank-carriers` endpoint accepts `weight_on_time`, `weight_acceptance`, and `weight_cost`. The Express API service (`carrier-ranking.service.ts`) passes these weights to the Python microservice, falling back to an in-memory heuristic if the microservice is offline.

The missing link is twofold: first, dispatchers must be able to select and persist ranking presets (Balanced, Cost, Reliability, Speed, Custom) on load records, which then drive the weights passed during waterfall evaluation; second, when `waterfall.service.ts` inserts a new tender in `load_tenders`, it must programmatically trigger `edi204Service.generateOutbound204` for EDI-capable carriers and store the resulting `edi_204_transaction_id` on the tender record.

**Primary recommendation:** Introduce a new idempotent migration creating/extending `load_tenders` with correlation columns (`edi_204_transaction_id`, `edi_990_transaction_id`, `dispatch_channel`, `ranking_score`, `ranking_sub_scores`, `ranking_preset`), configure preset constants with auto-normalization in Express, bridge `waterfall.service.ts` to `edi204Service.generateOutbound204`, and provide a modal/drawer in `apps/workspaces` for interactive preset configuration and candidate preview.
</research_summary>

<standard_stack>
## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `pg` | 8.11.3 | PostgreSQL client | Direct SQL queries without ORM overhead; transaction controls |
| `express` | 4.18.2 | REST API routing | Existing backend framework across all domain services |
| `zod` | 4.3.6 | Request schema validation | Type-safe input validation in domain DTOs |
| `fastapi` | 0.104.1 | Python async API | High-performance ranking & optimization microservice |
| ANSI ASC X12 | Release 004010 | Freight EDI standard | Standard 204 Motor Carrier Load Tender format |
| React / Next.js | 18 / 14.0.3 | Web workspaces client | Modern component architecture, server & client components |
| TanStack Query | 5.99.2 | Frontend data fetching | Caches server state, handles optimistic mutations and invalidate |
| Tailwind CSS | 3.3.0 | Utility styling | Standard design system across workspaces and marketplace |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `bullmq` | 5.76.0 | Redis queue worker | Delayed timeout jobs for tenders |
| `socket.io` | 4.7.2 | Realtime events | Emitting `tendering:offered` event to connected clients |
| `node:test` | Node.js built-in | Test runner | Fast, zero-dependency unit and integration testing |
| `node:assert/strict` | Node.js built-in | Test assertions | Strict equality and error validation in test suites |
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Recommended Project Structure
```
apps/api/src/domains/tendering/
├── carrier-ranking.service.ts   # Enriches candidates, passes weights to Python engine
├── waterfall.service.ts         # Waterfall state machine; inserts tender & triggers EDI 204
├── tendering.constants.ts       # Preset definitions (Balanced, Cost, Reliability, Speed) & weight normalizer
├── tendering.types.ts           # LoadTender, RankingPreset, RankingProfile interfaces
├── dto/
│   ├── rank-carriers.dto.ts     # Zod schema for ranking request
│   └── waterfall.dto.ts         # Zod schema for startWaterfall options (preset + weights)
database/migrations/
└── 021_tendering_edi_correlation.sql # Schema migration for correlation & audit columns
apps/workspaces/src/
├── lib/api/tendering.api.ts     # Client methods for ranking preview and waterfall launch
└── components/tendering/
    ├── RankingPresetSelector.tsx # Radio/pill selector for presets with slider modal for Custom
    └── WaterfallInitiateModal.tsx # Drawer/modal previewing ranked carriers and confirming launch
```

### Pattern 1: Ranking Preset Normalization
```typescript
export interface RankingWeights {
  weight_on_time: number;
  weight_acceptance: number;
  weight_cost: number;
}

export const RANKING_PRESETS: Record<string, RankingWeights> = {
  balanced: { weight_on_time: 0.40, weight_acceptance: 0.35, weight_cost: 0.25 },
  cost: { weight_on_time: 0.20, weight_acceptance: 0.20, weight_cost: 0.60 },
  reliability: { weight_on_time: 0.50, weight_acceptance: 0.40, weight_cost: 0.10 },
  speed: { weight_on_time: 0.30, weight_acceptance: 0.60, weight_cost: 0.10 },
};

export function resolveAndNormalizeWeights(
  presetName?: string,
  customWeights?: Partial<RankingWeights>
): { preset: string; weights: RankingWeights } {
  const preset = (presetName || 'balanced').toLowerCase();
  let raw: RankingWeights;

  if (preset === 'custom' && customWeights) {
    raw = {
      weight_on_time: customWeights.weight_on_time ?? 0.40,
      weight_acceptance: customWeights.weight_acceptance ?? 0.35,
      weight_cost: customWeights.weight_cost ?? 0.25,
    };
  } else {
    raw = RANKING_PRESETS[preset] || RANKING_PRESETS.balanced;
  }

  const sum = raw.weight_on_time + raw.weight_acceptance + raw.weight_cost;
  if (sum <= 0) return { preset: 'balanced', weights: RANKING_PRESETS.balanced };

  return {
    preset,
    weights: {
      weight_on_time: Math.round((raw.weight_on_time / sum) * 100) / 100,
      weight_acceptance: Math.round((raw.weight_acceptance / sum) * 100) / 100,
      weight_cost: Math.round((raw.weight_cost / sum) * 100) / 100,
    },
  };
}
```

### Pattern 2: Synchronous EDI 204 Outbound Trigger with Graceful Error Catch
```typescript
// Insert tender record with status = 'offered'
const { rows: insertedRows } = await db.query<LoadTender>(
  `INSERT INTO load_tenders (
     company_id, load_id, carrier_id, carrier_scac, rank_order,
     status, offered_at, expires_at, timeout_minutes,
     ranking_score, ranking_sub_scores, ranking_preset, dispatch_channel
   ) VALUES ($1, $2, $3, $4, $5, 'offered', NOW(), $6, $7, $8, $9, $10, $11)
   RETURNING *`,
  [
    companyId, loadId, nextCandidate.carrier_id, nextCandidate.scac || null,
    nextRank, expiresAt.toISOString(), timeoutMinutes,
    nextCandidate.composite_score, JSON.stringify(nextCandidate.sub_scores),
    resolvedProfile.preset, dispatchChannel
  ]
);

const newTender = insertedRows[0];

// If carrier is EDI-capable, generate Outbound EDI 204
if (dispatchChannel === 'edi' && nextCandidate.scac) {
  try {
    const ediResult = await edi204Service.generateOutbound204(companyId, loadId, {
      carrierScac: nextCandidate.scac,
    });
    if (ediResult?.transaction_id) {
      await db.query(
        `UPDATE load_tenders SET edi_204_transaction_id = $1 WHERE id = $2`,
        [ediResult.transaction_id, newTender.id]
      );
      newTender.edi_204_transaction_id = ediResult.transaction_id;
    }
  } catch (ediErr) {
    console.error(`[WaterfallService] Failed to generate EDI 204 for tender ${newTender.id}:`, ediErr);
    await db.query(
      `UPDATE load_tenders SET error_message = $1 WHERE id = $2`,
      [(ediErr as Error).message, newTender.id]
    );
  }
} else if (dispatchChannel === 'email') {
  // Transmit non-EDI dispatch packet via email
  await dispatchPacketService.generateAndTransmitPacket(companyId, loadId, nextCandidate.scac);
}
```

### Anti-Patterns to Avoid
- **Hardcoded weights in multiple places:** Define weights once in `tendering.constants.ts` and share between API validation and defaults.
- **Rolling back tender creation on EDI serialization error:** An EDI formatting bug must not halt the dispatcher's workflow or crash the database state; record the error on `load_tenders.error_message` and alert the dispatcher.
- **Ignoring non-EDI carriers:** If a carrier does not have an active SCAC or EDI profile, do not attempt to invoke EDI 204 generation with blank codes; route them via `dispatch_channel = 'email'`.
</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Carrier ranking logic | Custom JS scoring in Express | Python Matching Engine `/rank-carriers` | Python engine handles Bayesian cold-start, corridor blending, and SLA disqualification |
| EDI 204 syntax formatting | Custom EDI segment strings | `edi204Service.generateOutbound204` | Handles full ISA/GS envelope, B2/B2A, S5 stop loops, and L3 rate totals |
| Timeout scheduling | `setTimeout` or cron loops | BullMQ delayed jobs (`scheduleTenderTimeout`) | Survives server restarts and cluster worker scaling |
| State persistence | Local variables or cache | Postgres `load_tenders` & `collection_records` | Multi-tenant source of truth with transactional integrity |
</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: Custom Weights Not Normalized
**What goes wrong:** User passes sliders summing to 80% or 120%, distorting composite scores and making them non-comparable to standard presets.
**Why it happens:** Sliders moved independently without a forced 100% constraint.
**How to avoid:** API normalizes weights: `w_i = w_i / (w_1 + w_2 + w_3)`.
**Warning signs:** Composite scores exceeding 100.0 or under-scoring candidates.

### Pitfall 2: Foreign Key Constraint Violation on Cascade
**What goes wrong:** Deleting an EDI transaction row fails because `load_tenders.edi_204_transaction_id` references it with RESTRICT.
**Why it happens:** Missing `ON DELETE SET NULL` on the foreign key definition.
**How to avoid:** Explicitly define `REFERENCES edi_transactions(id) ON DELETE SET NULL` in the migration.
**Warning signs:** Postgres error `23503 update or delete on table "edi_transactions" violates foreign key constraint`.

### Pitfall 3: Missing Channel Distinction
**What goes wrong:** Waterfall offers a load to a carrier with no EDI setup, fails at EDI generation, and the carrier never receives the dispatch notice.
**Why it happens:** Assuming all carriers speak ANSI X12.
**How to avoid:** Implement `dispatch_channel` ('edi' | 'email') based on carrier profile and presence of SCAC.
</common_pitfalls>

<code_examples>
## Code Examples

### Database Migration: 021_tendering_edi_correlation.sql
```sql
-- Migration: Add EDI transaction correlation & ranking audit columns to load_tenders
-- Milestone: v15.0 Automated Load Tendering Waterfall (Phase 93)

CREATE TABLE IF NOT EXISTS load_tenders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    load_id UUID NOT NULL,
    carrier_id UUID,
    carrier_scac TEXT,
    rank_order INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'offered',
    offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,
    timeout_minutes INTEGER NOT NULL DEFAULT 30,
    bullmq_job_id TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_204_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_990_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS dispatch_channel TEXT NOT NULL DEFAULT 'edi';
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_score NUMERIC(5,2);
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_sub_scores JSONB;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_preset TEXT;

CREATE INDEX IF NOT EXISTS idx_load_tenders_company_load ON load_tenders (company_id, load_id, rank_order);
CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_204 ON load_tenders (edi_204_transaction_id);
CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_990 ON load_tenders (edi_990_transaction_id);
```

### Python Matching Engine: Weight Integration
```python
# services/matching-engine/core/carrier_ranker.py
# Normalized weights: Default 40% OTD, 35% Acceptance, 25% Cost
w_otd = float(request_data.get("weight_on_time", 0.40))
w_acc = float(request_data.get("weight_acceptance", 0.35))
w_cost = float(request_data.get("weight_cost", 0.25))

total_w = w_otd + w_acc + w_cost
if total_w > 0:
    w_otd /= total_w
    w_acc /= total_w
    w_cost /= total_w
```
</code_examples>

## Validation Architecture

### Test Infrastructure
| Property | Value |
|----------|-------|
| **Framework** | Node.js Test Runner (`node:test` + `node:assert/strict`) |
| **Config file** | `apps/api/package.json` |
| **Quick run command** | `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts` |
| **Full suite command** | `npm run test` (via `scripts/test-api.mjs tendering`) |
| **Estimated runtime** | ~3.5 seconds |

### Sampling Rate
- **After every task commit:** Run `node --require ts-node/register --test apps/api/src/domains/tendering/tendering-phase93.test.ts`
- **After every plan wave:** Run full test suite for tendering
- **Before `/gsd-verify-work`:** Full suite must pass green

### Wave 0 Requirements
- [ ] `apps/api/src/domains/tendering/tendering-phase93.test.ts` — automated integration test suite validating:
  1. Ranking preset weight resolution and normalization (Balanced, Cost, Reliability, Speed, Custom).
  2. Database migration columns (`edi_204_transaction_id`, `ranking_score`, `ranking_sub_scores`, `ranking_preset`).
  3. `startWaterfall` synchronous trigger of EDI 204 generation and correlation saving.
  4. Non-EDI fallback channel routing.

<sources>
## Sources

### Primary (HIGH confidence)
- `apps/api/src/domains/tendering/waterfall.service.ts` — inspected current tendering sequence and BullMQ integration.
- `apps/api/src/domains/tendering/carrier-ranking.service.ts` — inspected carrier ranking bridge and caching.
- `apps/api/src/domains/edi/edi204.service.ts` — inspected EDI 204 outbound generator and transaction creation.
- `services/matching-engine/core/carrier_ranker.py` — inspected Python scoring weights and normalization logic.
- `database/migrations/` — inspected migration conventions and database schema history.

### Secondary (MEDIUM confidence)
- ANSI ASC X12 204 Release 004010 standard motor carrier load tender specification.
</sources>

<metadata>
## Metadata

**Research scope:**
- Core technology: Carrier ranking, EDI 204 Outbound generation, SQL migrations
- Ecosystem: Express, FastAPI, PostgreSQL, ANSI ASC X12, Next.js
- Patterns: Waterfall state machine, preset weight normalization, transaction correlation

**Confidence breakdown:**
- Standard stack: HIGH — fully matches repository architecture
- Architecture: HIGH — integrates cleanly with existing services without rewrites
- Pitfalls: HIGH — covers all edge cases identified in user discussion

**Research date:** 2026-09-29
**Valid until:** 2026-10-29
</metadata>

---

*Phase: 93-tendering-schema-ranking-config-bridge*
*Research completed: 2026-09-29*
*Ready for planning: yes*
