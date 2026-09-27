# Phase 76 Research: LTL Optimization API & Dispatch Synchronization

## Context & Objectives
The goal of Phase 76 is to implement the orchestration layer for the multi-shipment LTL bundling (Phase 75) and single-route partial insertion (Phase 74). This requires creating new API endpoints, handling real-time synchronization between the Node.js backend and the Python matching engine, enforcing strict credit-risk constraints, and writing to the transactional outbox upon success.

## Component Breakdown

### 1. Python Matching Engine (`services/matching-engine/main.py`)
- **New Endpoint:** Expose `POST /ltl-bundle` to handle bundle generation requests.
- **Implementation:** 
  - Define a new request model `LtlBundleRequest` containing a list of `partials` (and optional parameters like `max_detour_pct`).
  - Pass the received partials to the existing `build_bundles(partials, **kwargs)` function from `core.bundler`.
  - Return the computed bundles to the caller.

### 2. Node.js Backend Routing (`apps/api/src/domains/ltl/`)
- **Routes (`ltl.routes.ts`):**
  - Add `POST /bundle` to trigger a global scan and return bundles.
  - Add `POST /bundle/apply` to commit a bundle proposal.
  - Add `POST /suggestions/:id/apply` to commit a single-route insertion proposal (which expands on the current `/suggestions/:id/accept` endpoint).
- **Controller (`ltl.controller.ts`):**
  - Add corresponding handlers (`bundle`, `applyBundle`, `applySuggestion`), extracting the tenant/company context via `requireCompany(req)` and passing arguments to `ltl.service.ts`.

### 3. Node.js LTL Service (`apps/api/src/domains/ltl/ltl.service.ts`)
- **Bundling Logic (`bundle`):**
  - Fetch candidate partial shipments using the existing `extractCandidatePartials`.
  - Send the partials to the Python engine's new `/ltl-bundle` endpoint via synchronous HTTP (Axios).
  - Broadcast the results to the dispatcher UI via `emitToRoom(..., 'ltl:bundle_created', ...)`.
  - Return the bundles.
- **Dispatch Record Mutation (`applySuggestion` and `applyBundle`):**
  - Use `recordsRepository` to fetch, mutate, or create collection records.
  - **Single Suggestion Apply:** Fetch the suggestion, the target `Load`, and target `Shipment`. Insert new pickup/delivery `Stops` at the optimal indices provided by the engine, re-sequencing the subsequent stops. Link the shipment to the load and set the shipment status to `assigned`.
  - **Bundle Apply:** Create a new `Loads` record. Create sequential `Stops` records based on the engine's bundle stops. Link all bundled `Shipments` to the new load and set their status to `assigned`.

### 4. Credit-Risk Guard (`apps/api/src/domains/fleet/dispatch-credit.service.ts`)
- **Strict Enforcement:** Before creating or mutating records, evaluate the credit limits for all clients involved in the shipments using `assertLoadCredit` or `assertRecordAssignmentCredit`.
- **Rejection:** The service must fail atomically if any client breaches their credit limit or has overdue balances (HTTP 403). There is no silent fallback.

### 5. Transactional Outbox Eventing (`apps/api/src/core/events/outbox.ts`)
- **Outbox Emission:** Once a bundle or suggestion is successfully applied (and records created/updated), emit a durable outbox event named `dispatch.ltl.consolidated`.
- **Payload:** Include `load_id`, `shipment_ids`, `stop_ids`, `total_revenue`, `operating_cost`, and `net_profit_margin`.
- **Event Projectors:** Note that `EVENT_PROJECTORS` in `outbox.ts` handles projecting side effects. You may need to map `dispatch.ltl.consolidated` to an existing projector (like `projectDispatchEvent`) if required by the system, or just ensure the event is reliably persisted via `insertDurableEvent`.

## Implementation Plan

1. **Update Matching Engine:** Add `/ltl-bundle` in `main.py` referencing `core.bundler`.
2. **Implement Node API Endpoints:** Define the request/response schemas (Zod) and add routes/controllers for `/bundle` and the `/apply` actions.
3. **Draft the Service Logic:** 
   - Write `ltlService.bundle()` leveraging cached partials or extracting new ones.
   - Write `ltlService.applySuggestion(id, companyId)` integrating the credit check, updating the existing `Loads` and `Stops`, creating the missing `Stops`, linking the `Shipment`, generating the `dispatch.ltl.consolidated` outbox event, and marking the suggestion as accepted.
   - Write `ltlService.applyBundle(bundlePayload, companyId)` performing identical credit checks, creating a new `Loads` entity, creating new `Stops`, updating the `Shipments`, generating the outbox event, and broadcasting to Socket.IO.
4. **Transaction & Integrity Safety:** Ensure the mutation of collection records and the insertion of the durable outbox event occur transactionally where possible, or with appropriate rollback compensation.

## RESEARCH COMPLETE
