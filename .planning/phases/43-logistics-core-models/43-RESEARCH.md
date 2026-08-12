# Phase 43 Research: Logistics Core Models

## Technical Findings

### 1. Global Schema Seeding (PostgreSQL)
- The application uses a generic `data_collections` table mapped to a `company_id`.
- The user decision from `/gsd-discuss-phase` mandates a `.sql` database migration.
- **Implementation Strategy:**
  1. For existing companies, run an `INSERT INTO data_collections ... SELECT id ... FROM companies` in a new migration file `036_logistics_collections.sql`.
  2. For new companies, the easiest and most robust solution is to add a PostgreSQL trigger on `companies` after `INSERT`. However, to remain consistent with existing conventions, this can also be handled natively in the migration file. We need to create a function `create_default_logistics_collections()` and map it to an `AFTER INSERT ON companies` trigger, ensuring every newly created company automatically receives the "Shipments" and "Loads" collections.

### 2. Collection Property Definitions (Schema)
- Collections use a `schema` column defined as `CollectionPropertyDef[]`.
- Allowed types: `'text' | 'number' | 'date' | 'select' | 'multi-select' | 'checkbox' | 'person' | 'url' | 'email' | 'phone' | 'files' | 'relation'`
- **Shipment Schema Design:**
  - `reference`: text (Shipment Reference)
  - `origin`: text
  - `destination`: text
  - `weight`: number
  - `status`: select (Draft, Planned, Active, Delivered)
- **Load Schema Design:**
  - `load_number`: text
  - `shipments`: relation (Links to Shipments)
  - `status`: select (Open, Dispatched, In Transit, Delivered)
  - `driver`: text (or person)
  - `truck`: text

### 3. User Interface (Reuse)
- The existing `/records` or `/views` frontend will natively pick up these collections.
- The `body` of records can remain empty (`{"version":1,"blocks":[]}`) per the decision to rely on properties only.
- The user uses standard "Add row" UI.

## Validation Architecture
- **Verification Strategy:** 
  1. The migration file must be syntactically valid and apply cleanly (`npm run db:migrate`).
  2. The trigger for new companies must properly insert the collections.
  3. We can write an integration test (e.g. `logistics-collections.test.ts`) that asserts:
     - Creating a company generates the Shipments and Loads collections.
     - The schemas conform to `CollectionPropertyDef`.
     - Records can be inserted with valid properties.
