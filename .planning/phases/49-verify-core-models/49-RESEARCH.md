# Research: Verifying Core Models

## RESEARCH COMPLETE

### Verification Strategy for Phase 43 (Core Models)

Phase 43 implemented the logistics core models by leveraging the existing dynamic `collection_records` system. It added a database migration (`036_logistics_collections.sql`) that inserts schema definitions for `Shipments` and `Loads` into the `data_collections` table, and created a trigger to auto-provision these for new companies.

Because it relies on the generic collections system, there are no bespoke API routes or frontend pages for Shipments/Loads. The verification relies on proving that the generic system successfully handles the new Logistics collections.

To properly verify CORE-01, CORE-02, and CORE-06, we need to create a `VERIFICATION.md` (specifically `49-VERIFICATION.md`) that documents how the generic collection records API and UI fulfill these requirements.

## Validation Architecture

- **CORE-01 (Create Shipments):** Verify that POST `/api/v1/collections/{id}/records` works for the Shipments collection ID.
- **CORE-02 (Build Loads):** Verify that a Load record can be created with the `shipments` relation pointing to existing Shipment record IDs.
- **CORE-06 (Unified Views):** Verify that the frontend `collection-views` can render these records. This can be verified by checking the generic API responses for collection views.

**Conclusion:** The plan for Phase 49 should be to manually test the API or write an integration test script that proves Shipments and Loads can be created via the generic collections API, and document this in `49-VERIFICATION.md`.
