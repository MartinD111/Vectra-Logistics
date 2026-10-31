# Published process execution

An accepted proposal is a design snapshot. `POST /api/v1/processes/:id/publish` separately requires the accepted revision, an explicit activation cutoff, a fresh request key and the previously active publication ID (null for the first publication). The server checks current ownership/capabilities, all source probes, mappings, catalogs and unanswered rules. Publication snapshots and composite binding constraints pin exact dependencies; creating/probing/accepting does not publish.

The optional version-1 `automation` contract supports receipt source bindings and pinned reference catalogs. Single-source mode binds one incoming message batch plus catalogs. Correlated mode explicitly declares the primary source, equal-arity key fields, latest-observed versus as-of-primary selection, replacement review policy and identical-row duplicate policy. Identifiers retain their scalar type and leading zeros. Key grouping does not generate cartesian joins. Missing sources produce a saved waiting job. Unknown identity, field/unit or state rules remain setup questions.

Immutable record events retain receipt IDs, normalized data and observation time. Current inputs select the latest approved event per declared source/key (observation time, receipt creation, then stable event ID break ties). As-of selection excludes secondary observations later than the primary. `updates: review` holds changed records until explicit owner approval. All earlier events/results remain available. A corrected source receipt requiring review is also held independently. Review decisions are audited; no business data is deleted.

Calculations use the existing bounded declarative processor. Optional lifecycle configuration names its dataset, identity columns, state column and exact allowed transitions (including null-to-initial). The server invents no rail stages. A forbidden transition rolls back results, every state head/event and output intent together. Results and pending outputs are distinct: successful calculation does not mean a document has been rendered or delivered. Original-template rendering/finalization is the 97.11-07/08 slice.

## Recovery and authority

- PostgreSQL records pending work before computation. Unique publication/logical-input keys prevent duplicate calculations; original definition/input/provenance snapshots remain unchanged on retry.
- Claims use a lease token, attempt count and publication control revision. Computation runs outside long SQL locks. Final result/state/output-intent commit rechecks the live owner, capability, source and publication state, and requires the current lease.
- Pause/resume uses control-revision CAS and also fences source receipt/assets/cursor commits. Replacing a publication cancels pending work from the old publication. Workers never create administrator contexts.
- A crash after commit/before queue acknowledgement finds the saved result. Stale leases cannot overwrite a newer attempt. Three failed/crashed attempts quarantine work; owner retry resets attempts while preserving the original snapshot. Different mapping/catalog rules require a new reviewed publication.
- Source probes re-read current membership before privileged reads. Incoming Outlook additionally requires current integration administration and a connected mailbox. Downloads/jobs/history remain company AND creator scoped.

BullMQ transports periodic sweep wakeups using the shared queue infrastructure. A coalesced 15-second SQL timer independently reconciles work after lost enqueue, Redis delivery loss or worker restart. Publications rotate by last-sweep time so bounded batches do not starve newer publications. No browser is needed. The API registers this worker, and `node apps/api/dist/workers/processAutomation.worker.js` is also an optional independent process using the same deployment environment. That option avoids relying on the API's existing Redis-dependent bootstrap during a Redis outage; it is not a platform-wide Redis bootstrap fix.

The worker checks for installed schema before querying process tables. Apply numbered migrations through 102 with the normal installer before using these endpoints. The worker reads only explicit active, unpaused publications. It does not send mail, submit portals, assign loads or add another credit guard. Logs use IDs and generic transport/error codes, not message bodies or credentials.

## API review surface

- `GET /processes/:id/automation`: bounded publication/job/receipt/checkpoint/review/output summaries.
- `GET /processes/:id/automation/jobs/:jobId`: one owner-scoped saved snapshot/result.
- `POST /processes/:id/pause`: publication ID, expected control revision and paused boolean.
- `POST /processes/:id/automation/jobs/:jobId/retry`: retry a quarantined job from the same active publication/snapshot.
- `POST /processes/:id/receipts/:receiptId/review`: accept/ignore a held source correction, or a held record replacement with its publication ID.

Automated proof uses isolated PostgreSQL, two tenants/creators, fake source probes and controlled receipts, alongside the earlier actual binary MSG/fake Graph tests. It covers concurrent claims, lease expiry, before/after-commit failures, queue loss, pause/revocation, immutable retries, lifecycle rollback, out-of-order correlated orders, as-of inputs and explicit replacement review. Full real source/template/process acceptance and the broader release gates remain open.

## Connected setup and document completion

The `/pipeline` workspace keeps the conversation, accepted version, setup and saved results together. The server supplies the AI an installed-capability inventory and bounded owner-scoped references; missing connections stay questions rather than invented IDs. AI source/template drafts have strict schemas. User actions save maps and explicitly select a real mailbox or permitted root, cutoff, identity/time/encoding rules and exact catalog versions. Catalog weight meanings and units are explicit; unrelated non-weight catalogs can declare an empty weights list.

`GET /processes/:id/capabilities` supplies scoped setup; `/assets/:assetId/template` inspects originals; `POST /templates` saves a map. `POST /templates/:mapId/preview` runs an explicit unpublished test over selected sample datasets and pinned catalogs, saving its separate definition/input/result/map snapshot and private document. This avoids requiring publication before the first template can be reviewed. It never accepts the process or enables sources. `POST /templates/:mapId/approve` requires a generated preview of that map. Generated previews/outputs are tagged separately and do not enter the AI's original-template inventory.

Saved calculations create durable output intents. Each sweep reconciles at most five missing outputs per publication. Rendering uses a fenced reservation; publication pause/change and current membership are checked again before new bytes become visible. Temporary busy/control conflicts defer work; ordinary failures get at most three automatic attempts with backoff. Explicit retry of a succeeded calculation resets only missing outputs and keeps existing artifacts. Earlier ready files remain downloadable while paused. Bytes and metadata commit atomically; browser polling updates the display and never drives ingestion.

The client uses identity-scoped React Query keys and session-guarded mutations, preserves errors/input, and ignores stale completions after user/company/process changes. Downloads use authenticated blob responses and recheck user/company/token identity before creating a file URL. Mobile forms stack; long document names wrap and tables scroll inside their own container. Actual source/template/provider and operator acceptance remain separate from synthetic browser proof.
