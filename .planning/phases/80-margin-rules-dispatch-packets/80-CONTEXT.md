# Phase 80: Margin Rules & Dispatch Packets - Context

**Gathered:** 2026-09-27  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Implementing automated load profit margin validation against configurable thresholds (TENDER-01) and automated Rate Confirmation & BOL/CMR compilation and transmission upon carrier acceptance via Microsoft Graph API and EDI (DISPATCH-01).

This phase links the ranking engine from Phase 79 to the upcoming Waterfall Tendering State Machine (Phase 81), ensuring only profitable loads (>15% margin) enter the autonomous tendering pipeline, while low-margin loads are routed to a dispatcher review queue. Once a carrier accepts a tender, professional dispatch packets are instantly generated and sent to the carrier with full Outlook Sent folder synchronization.

</domain>

<decisions>
## Implementation Decisions

### Margin Evaluation & Routing (TENDER-01)
- **D-01: Configurable Margin Gate with 15% Default**:
  - Default threshold is 15.0% profit margin:
    $$\text{Margin \%} = \frac{\text{Revenue} - \text{Carrier Cost}}{\text{Revenue}} \times 100$$
  - Stored in company settings (`default_margin_threshold_pct`, default: 15.0).
  - Can be overridden per customer/client or per corridor.
- **D-02: Autonomous Routing vs Review Queue**:
  - If $\text{Margin \%} \ge \text{threshold}$: `approval_status` advances to `'approved'` and the load is cleared for autonomous tendering.
  - If $\text{Margin \%} < \text{threshold}$: `approval_status` is set to `'pending_review'` with `review_reason = 'LOW_MARGIN'` and routed to the manual dispatcher review queue.
  - Dispatchers can review margin breakdown and manually approve low-margin loads (`POST /api/v1/tendering/loads/:id/margin-approve`), transitioning them to `'approved'`.

### Document Compilation & Packaging (DISPATCH-01)
- **D-03: Separate PDF Generation for Rate Con and BOL**:
  - Compiled in-memory using `pdfkit` (streaming to buffer, zero temporary disk files).
  - **Rate Confirmation (`Rate_Confirmation_{load_number}.pdf`)**:
    - Header with company branding and load identifier.
    - Carrier information (Name, SCAC, MC Number, Contact).
    - Rate breakdown (Base agreed freight rate, fuel surcharge, detention/accessorial terms).
    - Sequential stop schedule (Pickup/Delivery locations, appointment windows, reference numbers).
    - Carrier requirements, payment terms, and signature/acknowledgment section.
  - **Bill of Lading / CMR (`BOL_{load_number}.pdf`)**:
    - Shipper, consignee, and carrier party blocks.
    - Cargo specifications (Pallets, weight in kg, volume in m³, package count).
    - Hazardous goods declaration (ADR class or "Non-hazardous") and temperature regime.
    - Special handling notes and carrier receipt declaration.

### Transmission & Microsoft Graph Synchronization (DISPATCH-01)
- **D-04: Immediate Trigger on Carrier Acceptance**:
  - Packet compilation and transmission triggers automatically when:
    1. An inbound EDI 990 with `actionCode === 'A'` (Accept) is processed.
    2. A carrier accepts an active tender via API or UI (`POST /tendering/offers/:id/accept`).
  - Dispatchers can manually trigger re-transmission anytime (`POST /api/v1/tendering/loads/:id/dispatch-packet/resend`).
- **D-05: Microsoft Graph API SendMail with Sent Folder Sync**:
  - If the company has connected Microsoft Outlook via Microsoft Graph API:
    - Sends message via `POST https://graph.microsoft.com/v1.0/me/sendMail` with `saveToSentItems: "true"`.
    - Attaches both `Rate_Confirmation_{load_number}.pdf` and `BOL_{load_number}.pdf` (Base64 file attachments).
    - Guarantees the dispatched email appears in the dispatcher's official Outlook Sent folder.
- **D-06: Simulated Outbox Fallback when Outlook is Unconnected**:
  - If Microsoft Graph credentials are not configured or in demo mode:
    - Generates full PDFs and persists the dispatch packet record to the database outbox.
    - Emits a real-time notification (`dispatch:packet_simulated`) and logs an audit trail event.
    - Does not block the load's lifecycle progression.

### Database & Schema Consistency
- **D-07: Migration `081_margin_rules_dispatch_packets.sql`**:
  - Updates `Loads` collection schema:
    - `approval_status` (select: `approved`, `pending_review`, `rejected`).
    - `approval_reason` (text).
    - `margin_pct` (number).
    - `approved_by` (relation / user ID).
    - `approved_at` (timestamp).
    - `dispatch_packet` (json containing document URLs/hashes, sent timestamp, recipient, message ID).
  - Creates table `dispatch_packets` for immutable audit history of transmitted rate confirmations and BOLs.

</decisions>

<canonical_refs>
## Canonical References

### Project & Roadmap
- `.planning/PROJECT.md` — Autonomous Dispatch & Load Tendering vision and values.
- `.planning/REQUIREMENTS.md` — Requirements TENDER-01 and DISPATCH-01.
- `.planning/ROADMAP.md` § Phase 80 — Margin Rules & Dispatch Packets scope and criteria.

### Prior Phase Foundations
- `.planning/phases/79-algorithmic-carrier-ranking/79-RESEARCH.md` — Carrier ranking and tendering domain structure.
- `apps/api/src/domains/outlook/outlook.service.ts` — Microsoft Graph OAuth and fresh token exchange.
- `apps/api/src/domains/edi/edi990.service.ts` — Carrier tender acceptance handler.
- `apps/api/src/services/cmrGenerator.ts` — Existing `pdfkit` document generation.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/outlook/outlook.service.ts`: `getFreshAccessToken(companyId)` retrieves valid bearer tokens for Graph API calls.
- `pdfkit`: Already in `apps/api/package.json` (`^0.14.0`).
- `apps/api/src/core/events/outbox.ts`: `insertDurableEvent` and `publishDurableEvent` for reliable side-effect orchestration.
- `apps/api/src/domains/tendering/`: Domain created in Phase 79; margin and packet services fit cleanly alongside ranking.

### Integration Points
- `apps/api/src/domains/tendering/margin.service.ts`: Margin evaluation and review queue logic.
- `apps/api/src/domains/tendering/dispatch-packet.service.ts`: PDF generation and Graph API / simulated transmission.
- `apps/api/src/domains/edi/edi990.service.ts`: Trigger packet generation upon acceptance.
- `apps/api/src/domains/tendering/tendering.routes.ts`: Add `/loads/:id/margin-approve` and `/loads/:id/dispatch-packet/resend`.

</code_context>

<specifics>
## Specific Ideas

- In-memory PDF generation avoids temp-file collisions in multi-tenant containerized environments.
- `saveToSentItems: "true"` in Graph API provides automatic synchronization with zero secondary API calls.
- Clear reason codes (`LOW_MARGIN`, `BELOW_CORRIDOR_BENCHMARK`) improve dispatcher review velocity.

</specifics>

<deferred>
## Deferred Ideas

- **Waterfall Tendering State Machine**: Automated delayed re-routing upon timeout — deferred to Phase 81 (TENDER-03).
- **Control Tower UI & Real-Time Funnel**: Websocket UI for active tenders — deferred to Phase 82 (MONITOR-01).

</deferred>

---

*Phase: 80-margin-rules-dispatch-packets*  
*Context gathered: 2026-09-27*
