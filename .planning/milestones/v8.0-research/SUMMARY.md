# Milestone v8.0 Research Summary

**Stack additions:**
- No new heavy frameworks needed. Leaflet and react-leaflet are already in the stack for map views.
- Telematics SDKs or raw REST integration for Samsara/Geotab connectors.

**Feature table stakes & differentiators:**
- **Table stakes:** Shipment creation, load building, carrier/driver assignment, stop sequencing.
- **Differentiators:** Real-time map views of active loads, automated risk-semaphore hard-blocks on load assignment, action-driven workflow dispatch notifications, telematics-driven stop updates.

**Architecture Integration:**
- Must leverage v4 `collection_records` for core entities (shipments, loads, stops, carriers) rather than building bespoke tables.
- Must leverage v7 `actions` domain for dispatch operations (`load.assign`, `stop.arrive`), which enables mini-program notification workflows automatically via the durable event outbox.
- The credit limit hard-block (403) must be integrated directly inside the `load.assign` action handler, reusing the CRM KPI `credit_risk` logic.

**Watch Out For:**
- Building separate data silos instead of using the generic workspace collections.
- Skipping the action framework and building direct CRUD for logistics state mutations.
- Implementing UI components without using the generic `WorkspaceBlockRegistry` where applicable.
