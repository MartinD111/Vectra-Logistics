import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';

describe('Migration 073 Logistics Collections Schema Bridge', () => {
  const possiblePaths = [
    path.resolve(__dirname, '../../../../database/migrations/073_ltl_collection_bridge.sql'),
    path.resolve(process.cwd(), '../../database/migrations/073_ltl_collection_bridge.sql'),
    path.resolve(process.cwd(), 'database/migrations/073_ltl_collection_bridge.sql'),
  ];
  const migrationPath = possiblePaths.find((p) => fs.existsSync(p));

  it('migration file 073_ltl_collection_bridge.sql exists', () => {
    assert.ok(migrationPath, 'Migration file 073_ltl_collection_bridge.sql must exist');
  });

  it('declares all required coordinate and capacity fields for Shipments schema', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    // Shipments required fields
    const requiredShipmentFields = [
      'origin_lat',
      'origin_lng',
      'dest_lat',
      'dest_lng',
      'coordinates_status',
      'volume_m3',
      'offered_rate_eur',
      'force_ftl',
    ];

    for (const field of requiredShipmentFields) {
      assert.ok(
        sql.includes(`"id": "${field}"`),
        `Shipments schema must include property '${field}'`
      );
    }
  });

  it('declares all vehicle preset and capacity limit fields for Loads schema', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    // Loads required fields
    const requiredLoadFields = [
      'vehicle_preset',
      'max_weight_kg',
      'max_pallets',
      'max_volume_m3',
    ];

    for (const field of requiredLoadFields) {
      assert.ok(
        sql.includes(`"id": "${field}"`),
        `Loads schema must include property '${field}'`
      );
    }
  });

  it('declares coordinates and shipment relation fields for Stops schema', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    // Stops required fields
    const requiredStopFields = [
      'lat',
      'lng',
      'coordinates_status',
      'shipment',
    ];

    for (const field of requiredStopFields) {
      assert.ok(
        sql.includes(`"id": "${field}"`),
        `Stops schema must include property '${field}'`
      );
    }
  });

  it('updates seed_logistics_collections trigger function with expanded schemas', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    assert.ok(
      sql.includes('CREATE OR REPLACE FUNCTION seed_logistics_collections'),
      'Must contain CREATE OR REPLACE FUNCTION seed_logistics_collections'
    );
    assert.ok(
      sql.includes('CREATE TRIGGER trigger_seed_logistics_collections'),
      'Must recreate trigger_seed_logistics_collections'
    );

    // Verify seed function contains expanded properties
    assert.ok(sql.includes('"origin_lat"'), 'Seed function must include origin_lat');
    assert.ok(sql.includes('"vehicle_preset"'), 'Seed function must include vehicle_preset');
    assert.ok(sql.includes('"max_volume_m3"'), 'Seed function must include max_volume_m3');
    assert.ok(sql.includes('"shipment"'), 'Seed function must include shipment relation for Stops');
  });

  it('alters ltl_suggestions to link directly to collection_records', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    assert.ok(
      sql.includes('ALTER TABLE ltl_suggestions ALTER COLUMN partial_load_id DROP NOT NULL;'),
      'Must drop NOT NULL constraint on partial_load_id'
    );
    assert.ok(
      sql.includes('ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS shipment_id UUID REFERENCES collection_records(id) ON DELETE CASCADE;'),
      'Must add shipment_id referencing collection_records'
    );
    assert.ok(
      sql.includes('ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS load_id UUID REFERENCES collection_records(id) ON DELETE SET NULL;'),
      'Must add load_id referencing collection_records'
    );
    assert.ok(
      sql.includes('CREATE INDEX IF NOT EXISTS ltl_suggestions_shipment_idx'),
      'Must create index on shipment_id'
    );
    assert.ok(
      sql.includes('CREATE UNIQUE INDEX IF NOT EXISTS ltl_suggestions_shipment_uniq'),
      'Must create unique index for active suggested shipments'
    );
  });
});
