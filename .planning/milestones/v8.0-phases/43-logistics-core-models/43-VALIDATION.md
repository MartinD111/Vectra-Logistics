---
phase: 43
slug: logistics-core-models
date: 2026-08-12
---

# Phase 43 Validation Architecture

## Core Dimensions

**Dimension 1: State**
- Postgres schema (`data_collections`) is correctly seeded for all existing companies and all newly created companies.

**Dimension 2: Interfaces**
- Backend endpoints for records read/write work correctly without any custom Logistics controllers (reusing generic core).

**Dimension 3: Error Handling**
- Invalid properties inserted into Shipments/Loads records must throw schema validation errors natively from `records.service.ts`.

## Test Cases

### 1. Global Seeding
- **Action**: Run migrations.
- **Assertion**: Query `data_collections` to ensure 'Shipments' and 'Loads' exist for every `company_id`.

### 2. Auto-provisioning
- **Action**: Create a new company via the test helper or `authController.ts`.
- **Assertion**: New company automatically gets 'Shipments' and 'Loads' collections.

### 3. Record Insertion
- **Action**: Call `recordsService.createRecord` for a Shipment collection.
- **Assertion**: Record is created correctly and properties are validated against the schema.
