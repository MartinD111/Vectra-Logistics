import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Migration 036_logistics_collections.sql exists and contains valid SQL for Logistics schemas and trigger', () => {
  const migrationPath = path.join(__dirname, '../../../../../database/migrations/036_logistics_collections.sql');
  assert.ok(fs.existsSync(migrationPath), 'Migration 036 file must exist');

  const sql = fs.readFileSync(migrationPath, 'utf-8');

  // Verify Shipments seeding
  assert.match(sql, /INSERT INTO data_collections/i);
  assert.match(sql, /'Shipments'/i);
  assert.match(sql, /"reference"/i);
  assert.match(sql, /"origin"/i);
  assert.match(sql, /"destination"/i);
  assert.match(sql, /"weight"/i);

  // Verify Loads seeding
  assert.match(sql, /'Loads'/i);
  assert.match(sql, /"load_number"/i);
  assert.match(sql, /"shipments"/i);
  assert.match(sql, /"relation"/i);

  // Verify Trigger setup for new companies
  assert.match(sql, /CREATE OR REPLACE FUNCTION seed_logistics_collections\(\)/i);
  assert.match(sql, /CREATE TRIGGER trigger_seed_logistics_collections/i);
  assert.match(sql, /AFTER INSERT ON companies/i);
});

test('Migration 037_carrier_driver_dispatching.sql exists and contains valid SQL for Stops and Loads updates', () => {
  const migrationPath = path.join(__dirname, '../../../../../database/migrations/037_carrier_driver_dispatching.sql');
  assert.ok(fs.existsSync(migrationPath), 'Migration 037 file must exist');

  const sql = fs.readFileSync(migrationPath, 'utf-8');

  // Verify Loads update
  assert.match(sql, /UPDATE data_collections/i);
  assert.match(sql, /'Loads'/i);
  assert.match(sql, /"carrier_name"/i);
  assert.match(sql, /"driver_name"/i);
  assert.match(sql, /"stops"/i);

  // Verify Stops seeding
  assert.match(sql, /INSERT INTO data_collections/i);
  assert.match(sql, /'Stops'/i);
  assert.match(sql, /"location_name"/i);
  assert.match(sql, /"stop_type"/i);
  assert.match(sql, /"sequence_index"/i);

  // Verify Trigger updates
  assert.match(sql, /CREATE OR REPLACE FUNCTION seed_logistics_collections\(\)/i);
});

test('Migration 062_logistics_core_lifecycle.sql exists and contains valid SQL for complete lifecycle schemas', () => {
  const migrationPath = path.join(__dirname, '../../../../../database/migrations/062_logistics_core_lifecycle.sql');
  assert.ok(fs.existsSync(migrationPath), 'Migration 062 file must exist');

  const sql = fs.readFileSync(migrationPath, 'utf-8');

  // Verify Shipments schema update
  assert.match(sql, /UPDATE data_collections/i);
  assert.match(sql, /'Shipments'/i);
  assert.match(sql, /"dispatched"/i);
  assert.match(sql, /"in_transit"/i);
  assert.match(sql, /"delivered"/i);

  // Verify Loads schema update
  assert.match(sql, /'Loads'/i);
  assert.match(sql, /"vehicle_plate"/i);
  assert.match(sql, /"stops"/i);

  // Verify Stops schema update
  assert.match(sql, /'Stops'/i);
  assert.match(sql, /"manual_override"/i);
  assert.match(sql, /"sequence_index"/i);

  // Verify trigger replacement
  assert.match(sql, /CREATE OR REPLACE FUNCTION seed_logistics_collections\(\)/i);
  assert.match(sql, /CREATE TRIGGER trigger_seed_logistics_collections/i);
});

