# Phase 76 Context: LTL Optimization API & Dispatch Synchronization

## Canonical References
- ROADMAP.md (Phase 76: LTL Optimization API & Dispatch Synchronization)
- REQUIREMENTS.md (LTL-06, LTL-07)
- pps/api/src/domains/ltl/ltl.routes.ts (API route definitions)
- pps/api/src/domains/ltl/ltl.controller.ts (HTTP handler implementations)
- pps/api/src/domains/ltl/ltl.service.ts (LTL business logic & candidate extraction)
- pps/api/src/domains/credit/credit.service.ts (Client credit evaluation & limit checks)
- pps/api/src/core/events/outbox.ts (Transactional outbox event emitter)
- services/matching-engine/core/bundler.py (Combinatorial multi-shipment freight bundler)
- services/matching-engine/main.py (FastAPI matching engine server)

## Code Context
- **FastAPI Matching Engine (services/matching-engine)**: Currently exposes /ltl-match for single-route partial insertions. Needs to expose /ltl-bundle calling uild_bundles(partials, **kwargs) implemented in Phase 75.
- **Node.js LTL Service (pps/api/src/domains/ltl)**: Already extracts candidate partials (extractCandidatePartials) and active routes (extractCandidateRoutes) from collection_records. Has single-route scan() and ccept() which updates suggestion status.
- **Credit Evaluation (pps/api/src/domains/credit)**: Existing credit risk service provides credit limit and overdue checks. All clients linked to bundled shipments must be verified prior to creating or mutating dispatch records.
- **Collection Records Bridge**: Loads, Shipments, and Stops are managed via 
ecordsRepository. When applying an insertion or bundle, Loads and Stops records must be created/updated with correct sequence indices and coordinates, and Shipments must be linked to the load with status updated to ssigned.
- **Transactional Outbox (pps/api/src/core/events/outbox.ts)**: Used across domains to guarantee atomic event persistence (e.g. dispatch.ltl.consolidated).

## Implementation Decisions

### 1. Bundling Trigger & Search Scope (POST /api/v1/ltl/bundle)
- **Decision:** Global scan with optional corridor filters.
- **Behavior:** Defaults to scanning all unassigned draft partial shipments within the tenant workspace (capped at top 50 candidates sorted by recency/value to guarantee fast latency).
- **Parameters:** Accepts optional query parameters or request body for origin/destination radius and corridor filtering, targeting bundles of 2 to 5 partial shipments.

### 2. Dispatch Record Mutation & Stop Sequencing (/apply)
- **Decision:** Explicit collection record creation and sequential stop ordering.
- **Single Suggestion Apply (POST /suggestions/:id/apply):** Mutates an existing active load by appending the partial pickup and delivery stops into the route sequence at the engine optimal insertion indexes, linking the shipment record, and setting shipment status to ssigned.
- **Bundle Apply (POST /bundle/apply):** Creates a brand new Loads record in draft status (or ssigned if vehicle/driver IDs are supplied). Creates sequential Stops records with numbered sequence_index (1..N), lat/lng, and address. Updates all bundled shipments with load = new_load.id and status ssigned.

### 3. Credit-Risk Guard & Outbox Eventing
- **Decision:** Atomic strict rejection (HTTP 403) and structured outbox eventing.
- **Credit Check:** Verifies credit risk for every client involved in the bundle/suggestion. If any client is over their credit limit or has overdue invoices, the request immediately halts with HTTP 403, returning details on the blocked client, credit limit, and overdue balance. No partial fallback or silent bypass.
- **Outbox Emission:** Upon successful load creation/mutation, writes a durable outbox event dispatch.ltl.consolidated within the transaction, containing load_id, shipment_ids, stop_ids, total revenue, operating cost, and net profit margin.

### 4. Matching Engine API Communication
- **Decision:** Synchronous HTTP to FastAPI (/ltl-bundle).
- **Pattern:** Node.js backend calls POST /ltl-bundle directly via Axios (matching the existing /ltl-match pattern). The Python bundler runs in <100ms, satisfying sub-second API latency requirements.
- **Real-time Updates:** On completion, updates are also broadcasted to the workspace room via Socket.IO (ltl:bundle_created, ltl:bundle_applied).

## The Agent's Discretion
- Request/response DTO schemas and validation using Zod for /bundle and /apply.
- Specific transaction rollback handling across collection_records and ltl_suggestions.
- Formatting of the dispatch.ltl.consolidated event payload structure.
- Status caching and cache invalidation hooks for bundling candidates.

## Deferred Ideas
- Pre-configured dispatcher corridor templates saved in workspace settings (noted for future enhancement).
- Partial bundle salvaging (auto-pruning over-limit clients) if requested by dispatchers in future iterations.
