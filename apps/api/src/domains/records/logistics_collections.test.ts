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
