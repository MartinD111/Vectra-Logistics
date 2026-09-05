import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';

describe('Migration 074 Cargo Compatibility & Multi-Stop Schema', () => {
  const possiblePaths = [
    path.resolve(__dirname, '../../../../database/migrations/074_cargo_compatibility.sql'),
    path.resolve(process.cwd(), '../../database/migrations/074_cargo_compatibility.sql'),
    path.resolve(process.cwd(), 'database/migrations/074_cargo_compatibility.sql'),
  ];
  const migrationPath = possiblePaths.find((p) => fs.existsSync(p));

  it('migration file 074_cargo_compatibility.sql exists', () => {
    assert.ok(migrationPath, 'Migration file 074_cargo_compatibility.sql must exist');
  });

  it('declares all required cargo compatibility fields for Shipments schema', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    // Shipments compatibility required fields
    const requiredShipmentFields = [
      'temp_regime',
      'temp_min_c',
      'temp_max_c',
      'adr_class',
      'is_food_grade',
    ];

    for (const field of requiredShipmentFields) {
      assert.ok(
        sql.includes(`"id": "${field}"`),
        `Shipments schema must include property '${field}'`
      );
    }
  });

  it('declares all equipment and temperature fields for Loads schema', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    // Loads compatibility required fields
    const requiredLoadFields = [
      'equipment_type',
      'adr_certified',
      'current_temp_regime',
      'temp_setpoint_c',
    ];

    for (const field of requiredLoadFields) {
      assert.ok(
        sql.includes(`"id": "${field}"`),
        `Loads schema must include property '${field}'`
      );
    }
  });

  it('updates seed_logistics_collections trigger function with expanded compatibility schemas', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    assert.ok(
      sql.includes('CREATE OR REPLACE FUNCTION seed_logistics_collections'),
      'Must contain CREATE OR REPLACE FUNCTION seed_logistics_collections'
    );

    // Verify seed function contains expanded compatibility properties
    assert.ok(sql.includes('"temp_regime"'), 'Seed function must include temp_regime');
    assert.ok(sql.includes('"adr_class"'), 'Seed function must include adr_class');
    assert.ok(sql.includes('"is_food_grade"'), 'Seed function must include is_food_grade');
    assert.ok(sql.includes('"equipment_type"'), 'Seed function must include equipment_type');
    assert.ok(sql.includes('"adr_certified"'), 'Seed function must include adr_certified');
    assert.ok(sql.includes('"current_temp_regime"'), 'Seed function must include current_temp_regime');
    assert.ok(sql.includes('"temp_setpoint_c"'), 'Seed function must include temp_setpoint_c');
  });

  it('alters ltl_suggestions with multi-stop insertion and capacity columns', () => {
    const sql = fs.readFileSync(migrationPath!, 'utf-8');

    const expectedAlterColumns = [
      'pickup_stop_idx',
      'dropoff_stop_idx',
      'detour_cost_eur',
      'spare_after_kg',
      'spare_after_pallets',
      'spare_after_volume_m3',
    ];

    for (const col of expectedAlterColumns) {
      assert.ok(
        sql.includes(`ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS ${col}`),
        `Must add column ${col} to ltl_suggestions`
      );
    }
  });
});
