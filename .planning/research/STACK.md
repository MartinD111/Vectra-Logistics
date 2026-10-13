# Technology Stack: Automated Load Tendering Waterfall

## Overview
Milestone v15.0 introduces automated load tendering to carriers using sequential waterfall logic, configurable ranking profiles, explicit EDI 990 rejection triggers, and automated fallback to European Spot Market exchanges (Timocom & Transporeon).

No new external libraries or packages are required. All capabilities will be built on the existing, validated Vectra infrastructure.

---

## Existing Stack Components in Use

### 1. Event Queues & Async Triggers
- **`bullmq` (v5.76.0)**:
  - **Delayed Jobs**: Used for tender response expiration (`delay: timeoutMs`, `jobId: 'tender-timeout-${tenderId}'`). Enables atomic cancellation via `job.remove()` when an EDI 990 response is received prior to expiration.
  - **Repeatable Jobs**: Used for periodic polling and background sweeps (`repeat: { every: 30000 }`), avoiding in-memory or uncoordinated cron tasks.
  - **Worker Process**: `apps/api/src/workers/tenderingTimeout.worker.ts` processes expired tenders and delegates to `waterfallTenderingService.handleTimeout`.
- **`redis` (v4.6.10)**:
  - Backing store for BullMQ and distributed cache for carrier ranking scores (`tendering:rank:${companyId}:${loadId}`) with 15-minute TTL.
- **PostgreSQL Transactional Outbox (`event_outbox`)**:
  - `pg` (v8.11.3) with `FOR UPDATE SKIP LOCKED` claims. Guarantees at-least-once delivery for asynchronous dispatch packets and exhaustion alert events.

### 2. Carrier EDI Pipeline
- **ANSI ASC X12 Release 004010 Engine**:
  - `ediParser` & `ediSerializer`: Native TypeScript implementation for EDI 204 (Motor Carrier Load Tender), EDI 990 (Response to a Load Tender), EDI 214 (Transportation Carrier Shipment Status Message), and EDI 210 (Freight Invoice).
  - `edi204Service`: Generates and records outbound tenders for candidate carriers.
  - `edi990Service`: Parses inbound carrier responses (Acceptance `A`, Rejection `D`, Counter `C`).

### 3. Algorithmic Ranking Engine
- **FastAPI / Python Matching Engine (`services/matching-engine`)**:
  - Endpoint `/rank-carriers`: Computes composite scores combining On-Time Delivery (OTD), Historical Acceptance Rate, Lane Experience Credibility, and Quoted vs. Target Cost Ratio.
  - Supports dynamic weightings (`weight_on_time`, `weight_acceptance`, `weight_cost`, `epsilon`).

### 4. Real-Time Bus & Monitoring
- **`socket.io` (v4.7.2)**:
  - Server-side bus (`apps/api/src/core/realtime/bus.ts`) publishing `tendering:offered`, `tendering:accepted`, `tendering:rejected`, `tendering:expired`, and `tendering:exhausted`.
- **`@tanstack/react-query` (v5.99.2) & React 18**:
  - Frontend query cache and live status subscriptions in `/dispatch` Control Tower.

### 5. Document & Communication Layer
- **`pdfkit` (v0.14.0)**: In-memory Rate Confirmation and Bill of Lading (BOL) compilation.
- **Microsoft Graph API via `axios` (v1.6.2)**: Automated transmission of dispatch packets syncing directly to dispatcher's Outlook Sent Items.

---

## Integration Touchpoints for v15.0

1. **Dispatcher Ranking Preferences**:
   - `apps/api/src/domains/tendering/dto/rank-carriers.dto.ts`: Add predefined strategy enums (`cost_optimized`, `otd_optimized`, `balanced`, `custom`) and optional weight mappings.
   - `apps/workspaces/src/app/(routes)/dispatch/control-tower/`: Add ranking strategy dropdown and weight sliders to Control Tower settings drawer.
2. **EDI 990 Rejection to Waterfall Cascade**:
   - `apps/api/src/domains/edi/edi990.service.ts`: When `actionCode === 'D'` or `'C'`, invoke `waterfallTenderingService.rejectTender(companyId, activeTender.id, remarks)`.
3. **Automated EDI 204 Outbound Dispatch**:
   - `apps/api/src/domains/tendering/waterfall.service.ts`: In `startWaterfall`, invoke `edi204Service.generateOutbound204(companyId, loadId, { carrierScac })` to transmit the tender to the offered carrier.
4. **Spot Market Fallback on Exhaustion**:
   - `apps/api/src/domains/tendering/waterfall.service.ts`: In `startWaterfall`, when `eligibleCarriers.length === 0`, call `spotPublishingService.handleWaterfallExhaustion(companyId, loadId)`.
   - Emit multi-channel alerts (`tendering:exhausted` socket event, in-app notification, and outbox alert event).

---

## What NOT to Add (Anti-Patterns)

- **NO external cron daemons (`node-cron`, `agenda`, `bree`)**: Use BullMQ repeatable jobs to maintain cluster coordination and prevent duplicate triggers across API replicas.
- **NO external message brokers (RabbitMQ, Kafka, SQS)**: BullMQ + Redis + PostgreSQL Outbox is the project standard.
- **NO ORMs (Prisma, TypeORM, Drizzle)**: Pure SQL migrations (`database/migrations/NNN_description.sql`) with `pg`.
- **NO heavy cloud/vendor SDKs (`@microsoft/microsoft-graph-client`, `@azure/msal-node`)**: Direct HTTP calls via `axios` with tokens from `outlookService`.
- **NO new frontend state libraries (Redux, Zustand)**: Rely on TanStack React Query and React Context.
