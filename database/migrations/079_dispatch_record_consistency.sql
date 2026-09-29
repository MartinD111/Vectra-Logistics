-- Restore dispatch fields lost by older whole-schema replacements.
-- Apply after 074. Additive and idempotent: existing/custom property definitions are preserved.
-- The collection insert trigger also covers companies created after this migration.

CREATE OR REPLACE FUNCTION dispatch_schema_additions(collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE lower(collection_name)
    WHEN 'loads' THEN '[
      {"id":"client","name":"Client","type":"relation"},
      {"id":"agreed_rate","name":"Agreed Freight Rate","type":"number"},
      {"id":"carrier_email","name":"Carrier Email","type":"email"},
      {"id":"driver_email","name":"Driver Email","type":"email"},
      {"id":"tractor_plate","name":"Tractor Plate","type":"text"},
      {"id":"trailer_plate","name":"Trailer Plate","type":"text"},
      {"id":"assigned_at","name":"Assigned At","type":"text"},
      {"id":"assigned_by","name":"Assigned By","type":"text"},
      {"id":"dispatched_at","name":"Dispatched At","type":"text"},
      {"id":"completed_at","name":"Completed At","type":"text"},
      {"id":"status_updated_at","name":"Status Updated At","type":"text"},
      {"id":"status_note","name":"Status Note","type":"text"},
      {"id":"tender_status","name":"Tender Status","type":"select","options":["none","tendered","accepted","declined","cancelled"]},
      {"id":"tender_carrier_scac","name":"Tendered SCAC","type":"text"},
      {"id":"tender_response_at","name":"Tender Response At","type":"text"},
      {"id":"tender_rejection_reason","name":"Tender Rejection Reason","type":"text"},
      {"id":"tracking_milestones","name":"Tracking Milestones","type":"json"},
      {"id":"last_status_code","name":"Last Status Code","type":"text"},
      {"id":"last_status_at","name":"Last Status At","type":"text"},
      {"id":"last_location","name":"Last Location","type":"text"},
      {"id":"exception_flag","name":"Exception Flag","type":"checkbox"},
      {"id":"exception_reason","name":"Exception Reason","type":"text"},
      {"id":"fuel_surcharge_pct","name":"Fuel Surcharge (%)","type":"number"},
      {"id":"fuel_surcharge_amount","name":"Fuel Surcharge Amount","type":"number"},
      {"id":"detention_fee","name":"Detention Fee","type":"number"},
      {"id":"tolls_fee","name":"Tolls Fee","type":"number"},
      {"id":"layover_fee","name":"Layover Fee","type":"number"},
      {"id":"other_accessorial_fees","name":"Other Accessorials","type":"number"},
      {"id":"total_freight_amount","name":"Total Freight Amount","type":"number"},
      {"id":"invoice_id","name":"Invoice ID","type":"text"},
      {"id":"invoice_number","name":"Invoice Number","type":"text"},
      {"id":"invoice_date","name":"Invoice Date","type":"text"},
      {"id":"invoice_status","name":"Invoice Status","type":"select","options":["unbilled","drafted","invoiced","paid"]},
      {"id":"edi_210_status","name":"EDI 210 Status","type":"select","options":["none","generated","sent","processed","error"]},
      {"id":"edi_210_control_number","name":"EDI 210 Control Number","type":"text"}
    ]'::jsonb
    WHEN 'stops' THEN '[{"id":"status_updated_at","name":"Status Updated At","type":"text"}]'::jsonb
    ELSE '[]'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION merge_dispatch_schema(existing_schema JSONB, collection_name TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT COALESCE(existing_schema, '[]'::jsonb) || COALESCE((
    SELECT jsonb_agg(addition)
    FROM jsonb_array_elements(dispatch_schema_additions(collection_name)) AS addition
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(existing_schema, '[]'::jsonb)) AS existing
      WHERE existing->>'id' = addition->>'id'
    )
  ), '[]'::jsonb);
$$;

UPDATE data_collections
SET schema = merge_dispatch_schema(schema, name)
WHERE lower(name) IN ('loads', 'stops');

CREATE OR REPLACE FUNCTION ensure_dispatch_collection_schema()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.schema := merge_dispatch_schema(NEW.schema, NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_ensure_dispatch_collection_schema ON data_collections;
CREATE TRIGGER trigger_ensure_dispatch_collection_schema
  BEFORE INSERT ON data_collections
  FOR EACH ROW EXECUTE FUNCTION ensure_dispatch_collection_schema();
