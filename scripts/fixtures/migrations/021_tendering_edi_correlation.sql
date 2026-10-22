-- Migration: Add EDI transaction correlation & ranking audit columns to load_tenders
-- Milestone: v15.0 Automated Load Tendering Waterfall (Phase 93)
-- Requirements: RANK-01, CORE-02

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

-- Extensions for EDI correlation, routing, and ranking auditability
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_204_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS edi_990_transaction_id UUID REFERENCES edi_transactions(id) ON DELETE SET NULL;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS dispatch_channel TEXT NOT NULL DEFAULT 'edi';
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_score NUMERIC(5,2);
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_sub_scores JSONB;
ALTER TABLE load_tenders ADD COLUMN IF NOT EXISTS ranking_preset TEXT;

-- Performance & Correlation Indexes
CREATE INDEX IF NOT EXISTS idx_load_tenders_company_load ON load_tenders (company_id, load_id, rank_order);
CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_204 ON load_tenders (edi_204_transaction_id);
CREATE INDEX IF NOT EXISTS idx_load_tenders_edi_990 ON load_tenders (edi_990_transaction_id);
