-- Migration: 088_shipment_archive_and_settlements.sql
-- Purpose: Create the shipment archive and settlement tables used by Logistics Archive.
-- Idempotent so development and release databases can safely apply it once.

CREATE TABLE IF NOT EXISTS archive_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id),
  company_id UUID NOT NULL,
  carrier_company_id UUID,
  pickup_address TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  cargo_type TEXT,
  cargo_weight_kg NUMERIC,
  final_status TEXT NOT NULL,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  cmr_document_url TEXT,
  final_rate_eur NUMERIC,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS archive_logs_shipment_id_idx
  ON archive_logs (shipment_id);

CREATE TABLE IF NOT EXISTS settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id),
  company_id UUID NOT NULL,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  gross_amount_eur NUMERIC(12,2) NOT NULL,
  driver_share_pct NUMERIC(5,2) NOT NULL DEFAULT 85,
  settlement_amount NUMERIC(12,2) NOT NULL,
  platform_fee NUMERIC(12,2) NOT NULL,
  settlement_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (settlement_status IN ('pending', 'approved', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS settlements_shipment_id_idx
  ON settlements (shipment_id);
