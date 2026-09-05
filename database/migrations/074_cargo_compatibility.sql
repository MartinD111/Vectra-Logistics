-- Migration: 074_cargo_compatibility.sql
-- Phase 74: Matching Engine v2: Cargo Compatibility & Multi-Stop Heuristics
-- Expands Shipments and Loads data_collections schemas with temperature and ADR fields.
-- Expands ltl_suggestions with multi-stop insertion indexes and remaining capacities.
-- Idempotent.

-- 1. Update Shipments schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "reference", "name": "Reference", "type": "text"},
  {"id": "origin", "name": "Origin", "type": "text"},
  {"id": "destination", "name": "Destination", "type": "text"},
  {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
  {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
  {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
  {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
  {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
  {"id": "weight", "name": "Weight (kg)", "type": "number"},
  {"id": "pallets", "name": "Pallets", "type": "number"},
  {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
  {"id": "temp_regime", "name": "Temperature Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
  {"id": "temp_min_c", "name": "Min Temp (°C)", "type": "number"},
  {"id": "temp_max_c", "name": "Max Temp (°C)", "type": "number"},
  {"id": "adr_class", "name": "ADR Class", "type": "select", "options": ["none", "class_1", "class_2", "class_3", "class_4", "class_5", "class_6", "class_7", "class_8", "class_9"]},
  {"id": "is_food_grade", "name": "Food Grade", "type": "checkbox"},
  {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
  {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "load", "name": "Load", "type": "relation"},
  {"id": "client", "name": "Client", "type": "relation"}
]'::jsonb
WHERE name = 'Shipments';

-- 2. Update Loads schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "load_number", "name": "Load Number", "type": "text"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
  {"id": "equipment_type", "name": "Equipment Type", "type": "select", "options": ["ambient_curtainsider", "reefer_single", "reefer_multi", "dry_van"]},
  {"id": "adr_certified", "name": "ADR Certified", "type": "checkbox"},
  {"id": "current_temp_regime", "name": "Current Temp Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
  {"id": "temp_setpoint_c", "name": "Temp Setpoint (°C)", "type": "number"},
  {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
  {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
  {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
  {"id": "carrier", "name": "Carrier", "type": "relation"},
  {"id": "driver", "name": "Driver", "type": "relation"},
  {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
  {"id": "shipments", "name": "Shipments", "type": "relation"},
  {"id": "stops", "name": "Stops", "type": "relation"}
]'::jsonb
WHERE name = 'Loads';

-- 3. Update seed_logistics_collections trigger function for new companies
CREATE OR REPLACE FUNCTION seed_logistics_collections()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert Shipments with Phase 74 expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Shipments',
    '[
      {"id": "reference", "name": "Reference", "type": "text"},
      {"id": "origin", "name": "Origin", "type": "text"},
      {"id": "destination", "name": "Destination", "type": "text"},
      {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
      {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
      {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
      {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "weight", "name": "Weight (kg)", "type": "number"},
      {"id": "pallets", "name": "Pallets", "type": "number"},
      {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
      {"id": "temp_regime", "name": "Temperature Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
      {"id": "temp_min_c", "name": "Min Temp (°C)", "type": "number"},
      {"id": "temp_max_c", "name": "Max Temp (°C)", "type": "number"},
      {"id": "adr_class", "name": "ADR Class", "type": "select", "options": ["none", "class_1", "class_2", "class_3", "class_4", "class_5", "class_6", "class_7", "class_8", "class_9"]},
      {"id": "is_food_grade", "name": "Food Grade", "type": "checkbox"},
      {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
      {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "client", "name": "Client", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Carriers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Carriers',
    '[
      {"id": "name", "name": "Carrier Name", "type": "text"},
      {"id": "mc_number", "name": "MC Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Drivers
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Drivers',
    '[
      {"id": "name", "name": "Driver Name", "type": "text"},
      {"id": "phone", "name": "Phone", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Loads with Phase 74 expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[
      {"id": "load_number", "name": "Load Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
      {"id": "equipment_type", "name": "Equipment Type", "type": "select", "options": ["ambient_curtainsider", "reefer_single", "reefer_multi", "dry_van"]},
      {"id": "adr_certified", "name": "ADR Certified", "type": "checkbox"},
      {"id": "current_temp_regime", "name": "Current Temp Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
      {"id": "temp_setpoint_c", "name": "Temp Setpoint (°C)", "type": "number"},
      {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
      {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
      {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
      {"id": "carrier", "name": "Carrier", "type": "relation"},
      {"id": "driver", "name": "Driver", "type": "relation"},
      {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
      {"id": "shipments", "name": "Shipments", "type": "relation"},
      {"id": "stops", "name": "Stops", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Stops
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Stops',
    '[
      {"id": "location_name", "name": "Location Name", "type": "text"},
      {"id": "address", "name": "Address", "type": "text"},
      {"id": "lat", "name": "Latitude", "type": "number"},
      {"id": "lng", "name": "Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
      {"id": "sequence_index", "name": "Sequence", "type": "number"},
      {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
      {"id": "eta", "name": "ETA", "type": "text"},
      {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "shipment", "name": "Shipment", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Expand ltl_suggestions table with multi-stop insertion columns
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS pickup_stop_idx INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS dropoff_stop_idx INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS detour_cost_eur NUMERIC(12, 2);
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_kg NUMERIC(10, 1);
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_pallets INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_volume_m3 NUMERIC(10, 1);
