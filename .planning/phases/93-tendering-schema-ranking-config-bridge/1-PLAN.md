---
wave: 1
depends_on: []
files_modified:
  - "database/migrations/021_tendering_edi_correlation.sql"
  - "apps/api/src/domains/tendering/tendering.constants.ts"
  - "apps/api/src/domains/tendering/tendering.types.ts"
autonomous: true
---

# Phase 93 - Wave 1: Schema & Constants

## requirements
- RANK-01
- RANK-02
- CORE-02

## must_haves
- Database schema must support correlating tenders with EDI 204 and EDI 990 transactions.
- Ranking presets must be normalized to equal 1.0 (100%).
- Types must correctly describe the new schema columns and JSONB preset structures.

<task>
  <action>
    Create migration file `database/migrations/021_tendering_edi_correlation.sql`.
    Add the following schema statements verbatim:
    ```sql
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_204_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_990_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS dispatch_channel TEXT NOT NULL DEFAULT 'edi';
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_score NUMERIC(5,2);
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_sub_scores JSONB;
    ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_preset TEXT;

    CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_204 ON load_tenders (edi_204_transaction_id);
    CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_990 ON load_tenders (edi_990_transaction_id);
    ```
  </action>
  <read_first>
    - database/migrations/021_tendering_edi_correlation.sql
  </read_first>
  <acceptance_criteria>
    - `cat database/migrations/021_tendering_edi_correlation.sql` contains `ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_204_transaction_id`
    - `cat database/migrations/021_tendering_edi_correlation.sql` contains `ON DELETE SET NULL`
    - `cat database/migrations/021_tendering_edi_correlation.sql` contains `idx_load_tenders_edi_204`
  </acceptance_criteria>
</task>

<task>
  <action>
    Create or update `apps/api/src/domains/tendering/tendering.constants.ts`.
    Add the following exact exports:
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

    export function resolveAndNormalizeWeights(presetName?: string, customWeights?: Partial<RankingWeights>): { preset: string; weights: RankingWeights } {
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
  </action>
  <read_first>
    - apps/api/src/domains/tendering/tendering.constants.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "RANKING_PRESETS" apps/api/src/domains/tendering/tendering.constants.ts` exits 0
    - `grep -q "resolveAndNormalizeWeights" apps/api/src/domains/tendering/tendering.constants.ts` exits 0
    - `grep -q "weight_on_time: 0.40, weight_acceptance: 0.35, weight_cost: 0.25" apps/api/src/domains/tendering/tendering.constants.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/tendering/tendering.types.ts`.
    Add new optional fields to the `LoadTender` interface:
    - `edi_204_transaction_id?: string`
    - `edi_990_transaction_id?: string`
    - `dispatch_channel?: 'edi' | 'email'`
    - `ranking_score?: number`
    - `ranking_sub_scores?: { on_time_score: number; acceptance_score: number; cost_score: number }`
    - `ranking_preset?: string`
  </action>
  <read_first>
    - apps/api/src/domains/tendering/tendering.types.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "edi_204_transaction_id" apps/api/src/domains/tendering/tendering.types.ts` exits 0
    - `grep -q "dispatch_channel" apps/api/src/domains/tendering/tendering.types.ts` exits 0
    - `grep -q "ranking_sub_scores" apps/api/src/domains/tendering/tendering.types.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/tendering/tendering.types.ts` (or the file where `Carrier` / `CarrierProps` is defined) to add optional `preferred_channel?: 'edi' | 'email'` and `edi_enabled?: boolean` to the carrier properties.
  </action>
  <read_first>
    - apps/api/src/domains/tendering/tendering.types.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "preferred_channel" apps/api/src/domains/tendering/tendering.types.ts` exits 0
    - `grep -q "edi_enabled" apps/api/src/domains/tendering/tendering.types.ts` exits 0
  </acceptance_criteria>
</task>
