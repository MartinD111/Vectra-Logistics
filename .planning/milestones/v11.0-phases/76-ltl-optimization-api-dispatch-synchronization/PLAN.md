---
version: 1.0
status: "draft"
dependencies: []
autonomous: true
files_modified:
  - services/matching-engine/main.py
  - apps/api/src/core/events/outbox.ts
  - apps/api/src/domains/ltl/ltl.routes.ts
  - apps/api/src/domains/ltl/ltl.controller.ts
  - apps/api/src/domains/ltl/ltl.service.ts
---

# Phase 76: LTL Optimization API & Dispatch Synchronization

## Goal
Implement backend API endpoints and business logic to trigger scans, fetch suggestions/bundles, and commit proposals into active dispatch records while enforcing strict credit-risk checks and emitting durable outbox events.

## Requirements
LTL-06, LTL-07

## Tasks

<task>
  <id>engine-bundle-endpoint</id>
  <title>Add /ltl-bundle endpoint to Matching Engine</title>
  <description>Expose the multi-shipment freight bundler via a FastAPI endpoint.</description>
  <wave>1</wave>
  <read_first>
    - services/matching-engine/main.py
    - services/matching-engine/core/bundler.py
  </read_first>
  <action>
    Add a `LtlBundleRequest` Pydantic model to `main.py`:
    ```python
    class LtlBundleRequest(BaseModel):
        partials: List[Dict[str, Any]]
        max_detour_pct: Optional[float] = 30.0
        max_shipments_per_bundle: Optional[int] = 5
    ```
    Add a new route `@app.post("/ltl-bundle")` that takes `request: LtlBundleRequest`.
    Import `build_bundles` from `core.bundler`.
    Inside the route, return:
    ```python
    bundles = build_bundles(
        partials=request.partials,
        max_detour_pct=request.max_detour_pct,
        max_shipments_per_bundle=request.max_shipments_per_bundle
    )
    return {"bundles": bundles}
    ```
  </action>
  <acceptance_criteria>
    - `services/matching-engine/main.py` contains `class LtlBundleRequest(BaseModel):`
    - `services/matching-engine/main.py` contains `@app.post("/ltl-bundle")`
    - `services/matching-engine/main.py` contains `from core.bundler import build_bundles`
  </acceptance_criteria>
</task>

<task>
  <id>outbox-projector</id>
  <title>Register dispatch.ltl.consolidated outbox projector</title>
  <description>Add the outbox projector map for the new LTL consolidation event.</description>
  <wave>1</wave>
  <read_first>
    - apps/api/src/core/events/outbox.ts
  </read_first>
  <action>
    In `apps/api/src/core/events/outbox.ts`, locate the `EVENT_PROJECTORS` map.
    Add the key `'dispatch.ltl.consolidated'` and map it to the imported `projectDispatchEvent` function.
    ```typescript
    const EVENT_PROJECTORS: Record<string, (client: PoolClient, event: EventOutboxRow) => Promise<void>> = {
      'records.collection.created': projectActivityEvent,
      'dispatch.load.assigned': projectDispatchEvent,
      'dispatch.load.dispatched': projectDispatchEvent,
      'dispatch.load.completed': projectDispatchEvent,
      'dispatch.exception.alert': projectDispatchEvent,
      'dispatch.ltl.consolidated': projectDispatchEvent,
    };
    ```
  </action>
  <acceptance_criteria>
    - `apps/api/src/core/events/outbox.ts` contains `'dispatch.ltl.consolidated': projectDispatchEvent` inside `EVENT_PROJECTORS`.
  </acceptance_criteria>
</task>

<task>
  <id>api-routes</id>
  <title>Add LTL API routes</title>
  <description>Add Express routes for bundling and applying proposals.</description>
  <wave>2</wave>
  <depends_on>engine-bundle-endpoint, outbox-projector</depends_on>
  <read_first>
    - apps/api/src/domains/ltl/ltl.routes.ts
    - apps/api/src/domains/ltl/ltl.controller.ts
  </read_first>
  <action>
    1. In `apps/api/src/domains/ltl/ltl.routes.ts`, import `bundle`, `applyBundle`, and `applySuggestion` from `./ltl.controller`.
    2. Add the following routes to the router:
       - `router.post('/bundle', bundle);`
       - `router.post('/bundle/apply', applyBundle);`
       - `router.post('/suggestions/:id/apply', applySuggestion);`
       (Note: `/suggestions/:id/apply` replaces or complements the existing `/accept` logic, expanding it with mutation and credit checks.)
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/ltl/ltl.routes.ts` contains `router.post('/bundle', bundle)`
    - `apps/api/src/domains/ltl/ltl.routes.ts` contains `router.post('/bundle/apply', applyBundle)`
    - `apps/api/src/domains/ltl/ltl.routes.ts` contains `router.post('/suggestions/:id/apply', applySuggestion)`
  </acceptance_criteria>
</task>

<task>
  <id>api-controllers</id>
  <title>Add LTL API controllers</title>
  <description>Add controller handlers for the new LTL routes.</description>
  <wave>2</wave>
  <depends_on>api-routes</depends_on>
  <read_first>
    - apps/api/src/domains/ltl/ltl.controller.ts
    - apps/api/src/domains/ltl/ltl.service.ts
  </read_first>
  <action>
    In `apps/api/src/domains/ltl/ltl.controller.ts`, add the following exported handlers wrapped in `asyncHandler`:
    
    ```typescript
    export const bundle = asyncHandler(async (req: AuthRequest, res: Response) => {
      res.status(200).json(await ltlService.bundle(requireCompany(req)));
    });

    export const applyBundle = asyncHandler(async (req: AuthRequest, res: Response) => {
      res.status(200).json(await ltlService.applyBundle(req.body, requireCompany(req), req.user?.id ?? null));
    });

    export const applySuggestion = asyncHandler(async (req: AuthRequest, res: Response) => {
      res.status(200).json(await ltlService.applySuggestion(req.params.id, requireCompany(req), req.user?.id ?? null));
    });
    ```
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/ltl/ltl.controller.ts` exports `bundle`, `applyBundle`, and `applySuggestion`.
    - Handlers extract company via `requireCompany(req)`.
  </acceptance_criteria>
</task>

<task>
  <id>api-service-bundle</id>
  <title>Implement bundle service logic</title>
  <description>Implement the LtlService.bundle method.</description>
  <wave>3</wave>
  <depends_on>api-controllers</depends_on>
  <read_first>
    - apps/api/src/domains/ltl/ltl.service.ts
  </read_first>
  <action>
    In `apps/api/src/domains/ltl/ltl.service.ts`, add the `bundle` method to the `LtlService` class:
    
    ```typescript
    async bundle(companyId: string): Promise<{ bundles: any[] }> {
      const partials = await this.extractCandidatePartials(companyId);
      if (partials.length === 0) return { bundles: [] };
      
      try {
        const { data } = await axios.post(
          `${ENGINE_URL}/ltl-bundle`,
          { partials, max_detour_pct: 30.0, max_shipments_per_bundle: 5 },
          { timeout: 15000 }
        );
        
        emitToRoom(`company:${companyId}`, 'ltl:bundle_created', { count: data?.bundles?.length ?? 0 });
        
        return { bundles: data?.bundles ?? [] };
      } catch (err) {
        throw new AppError(502, `Matching engine unavailable: ${(err as Error).message}`);
      }
    }
    ```
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/ltl/ltl.service.ts` contains `async bundle(companyId: string)`
    - Method calls `${ENGINE_URL}/ltl-bundle`
    - Method broadcasts `ltl:bundle_created`
  </acceptance_criteria>
</task>

<task>
  <id>api-service-apply</id>
  <title>Implement apply service logic (Suggestion and Bundle)</title>
  <description>Implement LtlService.applySuggestion and applyBundle.</description>
  <wave>3</wave>
  <depends_on>api-service-bundle</depends_on>
  <read_first>
    - apps/api/src/domains/ltl/ltl.service.ts
    - apps/api/src/domains/fleet/dispatch-credit.service.ts
    - apps/api/src/core/events/outbox.ts
  </read_first>
  <action>
    In `apps/api/src/domains/ltl/ltl.service.ts`:
    
    1. Import dependencies at the top:
    ```typescript
    import { assertLoadCredit, assertRecordAssignmentCredit } from '../fleet/dispatch-credit.service';
    import { createDurableEventEnvelope, insertDurableEvent, publishDurableEvent } from '../../core/events/outbox';
    import { db } from '../db';
    ```
    
    2. Add `applySuggestion(id: string, companyId: string, userId: string | null)`:
       - Find suggestion via `ltlRepository.findSuggestion(id, companyId)`. If not found, throw 404.
       - Verify credit for the involved load and shipment. Fetch the shipment record and the load record (`s.load_id`).
       - Call `assertRecordAssignmentCredit(companyId, 'shipments', { ...shipment.props, load: s.load_id, status: 'assigned' })`.
       - *Important: Transactional Atomicity*. Open a DB transaction:
         ```typescript
         const client = await db.connect();
         let outboxRow;
         try {
           await client.query('BEGIN');
           
           // Use this client for all mutations:
           // 1. Create missing Stops and re-sequence existing ones. Collect the new stop_ids.
           // 2. Update the shipment record (status = 'assigned', load = s.load_id).
           // 3. Mark suggestion as accepted in ltl_suggestions.
           
           // Create and insert outbox event:
           const event = createDurableEventEnvelope({
             eventName: 'dispatch.ltl.consolidated',
             tenantId: companyId,
             actorId: userId,
             objectType: 'ltl_consolidation',
             objectId: id,
             payload: {
               load_id: s.load_id,
               shipment_ids: [s.shipment_id],
               stop_ids: newStopIds, // Extracted from created stop records
               total_revenue: s.added_revenue_eur,
               operating_cost: s.detour_cost_eur,
               net_profit_margin: s.margin_eur
             }
           });
           outboxRow = await insertDurableEvent(client, event);
           
           await client.query('COMMIT');
         } catch (err) {
           await client.query('ROLLBACK');
           throw err;
         } finally {
           client.release();
         }
         await publishDurableEvent(outboxRow);
         ```

    3. Add `applyBundle(bundlePayload: any, companyId: string, userId: string | null)`:
       - Validate bundle format (must have `shipment_ids`, `stops`, `metrics`).
       - Iterate over `shipment_ids`, fetch shipments, verify credit for each. (E.g. construct a dummy load props object and call `assertLoadCredit`).
       - Open a DB transaction (`const client = await db.connect(); await client.query('BEGIN');`).
       - Generate a new Load record via `recordsRepository.createRecord(..., client)`.
       - Generate new Stops records for each stop in `bundlePayload.stops`, ordered sequentially via `recordsRepository.createRecord(..., client)`. Collect their IDs into `stop_ids`.
       - Update each shipment record via `recordsRepository.updateRecord(..., client)` setting `load: newLoadId` and `status: 'assigned'`.
       - Emit outbox event `dispatch.ltl.consolidated` via `insertDurableEvent(client, event)` using the payload:
         - `load_id`: newLoadId
         - `shipment_ids`: bundlePayload.shipment_ids
         - `stop_ids`: the collected Stop IDs
         - `total_revenue`: bundlePayload.metrics.total_revenue
         - `operating_cost`: bundlePayload.metrics.operating_cost
         - `net_profit_margin`: bundlePayload.metrics.net_profit_margin
       - `COMMIT`, publish the durable event, and handle `ROLLBACK`/`release()` appropriately.
       - Broadcast `ltl:bundle_applied` to Socket.IO.
       - Return the new load record.
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/ltl/ltl.service.ts` contains `async applySuggestion(id: string, companyId: string, userId: string | null)`
    - `apps/api/src/domains/ltl/ltl.service.ts` contains `async applyBundle(bundlePayload: any, companyId: string, userId: string | null)`
    - Both methods call credit evaluation functions from `dispatch-credit.service`
    - Both methods call `insertDurableEvent` and `publishDurableEvent` with `dispatch.ltl.consolidated`
  </acceptance_criteria>
</task>

## Verification
- Run backend lint/type-check
- Inspect matching-engine to ensure `/ltl-bundle` works.
- Check `outbox.ts` to verify event registry.

## Must Haves
- Synchronous credit checks preventing creation of unpayable freight.
- Durable outbox event emission upon consolidation.
- `LtlService` handles `bundle`, `applyBundle`, and `applySuggestion`.
