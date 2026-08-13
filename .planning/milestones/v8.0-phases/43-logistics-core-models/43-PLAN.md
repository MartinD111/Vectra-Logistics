---
wave: 1
depends_on: []
files_modified:
  - database/migrations/036_logistics_collections.sql
autonomous: true
---

# Phase 43 Plan: Logistics Core Models

<schema_push_requirement>
**[BLOCKING] Schema Push Required**
This phase modifies schema-relevant files (database migrations). The planner MUST include a `[BLOCKING]` task that runs the database schema push command.
- Command: `npm run db:migrate`
</schema_push_requirement>

## Tasks

```xml
<task>
  <description>Create migration 036_logistics_collections.sql to seed Shipment and Load schemas</description>
  <read_first>
    - database/migrations/025_records_views.sql
    - apps/api/src/domains/records/records.types.ts
  </read_first>
  <action>
    Create a new migration file `database/migrations/036_logistics_collections.sql`.
    Add an idempotent INSERT statement for Shipments to `data_collections`:
    `INSERT INTO data_collections (id, company_id, name, schema) SELECT gen_random_uuid(), id, 'Shipments', '[{"id": "reference", "name": "Reference", "type": "text"}, {"id": "origin", "name": "Origin", "type": "text"}, {"id": "destination", "name": "Destination", "type": "text"}, {"id": "weight", "name": "Weight", "type": "number"}, {"id": "status", "name": "Status", "type": "select"}]'::jsonb FROM companies WHERE NOT EXISTS (SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Shipments');`
    
    Add a similar INSERT for Loads:
    `INSERT INTO data_collections (id, company_id, name, schema) SELECT gen_random_uuid(), id, 'Loads', '[{"id": "load_number", "name": "Load Number", "type": "text"}, {"id": "status", "name": "Status", "type": "select"}, {"id": "shipments", "name": "Shipments", "type": "relation"}]'::jsonb FROM companies WHERE NOT EXISTS (SELECT 1 FROM data_collections WHERE company_id = companies.id AND name = 'Loads');`
    
    Add a PostgreSQL trigger on `companies` after INSERT to auto-seed these two collections for any newly created company, ensuring the platform remains consistent going forward.
    Define the function `seed_logistics_collections()` which inserts these two rows for `NEW.id`.
    Attach it via `CREATE TRIGGER trigger_seed_logistics_collections AFTER INSERT ON companies FOR EACH ROW EXECUTE FUNCTION seed_logistics_collections();`
  </action>
  <acceptance_criteria>
    - `database/migrations/036_logistics_collections.sql` exists
    - `database/migrations/036_logistics_collections.sql` contains `INSERT INTO data_collections`
    - `database/migrations/036_logistics_collections.sql` contains `CREATE TRIGGER trigger_seed_logistics_collections`
  </acceptance_criteria>
</task>

<task>
  <description>[BLOCKING] Run database migrations</description>
  <read_first>
    - package.json
  </read_first>
  <action>
    Run `npm run db:migrate` in the terminal to apply the new migration 036.
  </action>
  <acceptance_criteria>
    - `npm run db:migrate` exits with 0
  </acceptance_criteria>
</task>

<task>
  <description>Write validation tests for logistics collections auto-provisioning</description>
  <read_first>
    - apps/api/src/domains/records/records.repository.test.ts
  </read_first>
  <action>
    Create a new test file `apps/api/src/domains/records/logistics_collections.integration.test.ts`.
    Write tests that:
    1. Insert a new company using raw SQL `INSERT INTO companies`.
    2. Query `data_collections` to verify 'Shipments' and 'Loads' were created for that new company.
    3. Verify the schema JSON array matches the expected Logistics definitions.
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/records/logistics_collections.integration.test.ts` exists
    - `npm test -- apps/api/src/domains/records/logistics_collections.integration.test.ts` exits with 0
  </acceptance_criteria>
</task>
```

## Verification
1. `npm run db:migrate` completes without error.
2. The newly written test file `logistics_collections.integration.test.ts` passes.

## Must Haves
- Shipments and Loads collections are correctly seeded for existing and new companies via native PostgreSQL mechanisms.
- Collections strictly reuse `data_collections` schema properties (`CollectionPropertyDef[]`) as specified in Phase 43 context.
