-- Development seed for Vectra Platform
BEGIN;

-- 1. Create company
INSERT INTO companies (id, name, vat_number, registration_number, address, city, country, postal_code, status)
VALUES (
  'a0000000-0000-0000-0000-000000000001',
  'Vectra Logistics d.o.o.',
  'SI12345678',
  '8765432100',
  'Dunajska cesta 150',
  'Ljubljana',
  'Slovenia',
  '1000',
  'approved'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  status = EXCLUDED.status;

-- 2. Create admin user (password: Password123!)
INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
VALUES (
  'b0000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000001',
  'admin@vectra.com',
  '$2b$10$fpAJVMeaxPqKvoqrQsU3heAGj1tiU48M5uylO2Rg.3TK11X3PHEVi',
  'Martin',
  'Admin',
  'admin',
  TRUE
)
ON CONFLICT (email) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  password_hash = EXCLUDED.password_hash,
  is_verified = TRUE;

-- 3. Create workspace
INSERT INTO workspaces (id, company_id, name, slug, header_title)
VALUES (
  'c0000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000001',
  'Vectra HQ Operations',
  'vectra-hq',
  'Vectra Cockpit'
)
ON CONFLICT (id) DO UPDATE SET
  company_id = EXCLUDED.company_id,
  name = EXCLUDED.name;

-- 4. Apply all presets to enable full modules in workspace
INSERT INTO workspace_applied_presets (workspace_id, preset_id)
SELECT 'c0000000-0000-0000-0000-000000000001', id FROM workspace_presets
ON CONFLICT DO NOTHING;

COMMIT;
