# Phase 47: Telematics & Mapping - Research

**Researched:** 2026-08-12
**Domain:** Telematics Integrations & Leaflet Mapping
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Map Scope: Filtered to current workspace/project (consistent with Workspace Records)
- Geofence Logic: Webhook provides explicit geofence entry/exit events (simpler backend, relies on provider)
- Source of Truth: Manual override wins (dispatcher judgement overrides potentially stale/glitchy GPS)
- Map Interactions: Small popup tooltip with quick info (driver, status, ETA) + link to record detail page

### the agent's Discretion
- Loading skeleton design for the map
- Map marker colors/icons based on status
- Exact layout of the popup tooltip

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| EXEC-03 | System automatically updates stop arrival/departure status based on Samsara/Geotab connector events | Webhook validation, ORM mapping from vehicle/driver to active load, socket.io broadcast |
| EXEC-04 | User can view real-time map displaying active loads and stops | React-leaflet integration, Map container sizing, Socket.io client updates |
</phase_requirements>

## Summary

This phase introduces real-time map tracking and automated stop arrivals. The backend requires a new unauthenticated (but HMAC/token validated) webhook ingest route to receive Samsara and Geotab geofence events. These events map to active loads and update stop statuses, overriding them unless manual intervention has occurred.

On the frontend, `react-leaflet` is used to render active loads and their current known positions within the Workspaces app. The UI must handle graceful degradation when GPS data is missing and provide loading skeletons.

**Primary recommendation:** Use a unified `POST /api/v1/integrations/webhooks/:provider` route that routes to provider-specific validation and parsing logic. Use `react-leaflet` for the frontend map view.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| leaflet | 1.9.4 | Map rendering | Already in stack, lightweight, no API key required for base tiles |
| react-leaflet | 4.2.1 | React bindings for Leaflet | Already in stack, declarative map components |
| socket.io | 4.7.2 | Real-time updates | Already in stack, pushes webhook updates to connected clients |

## Architecture Patterns

### Recommended Project Structure
```
apps/api/src/domains/connectors/
├── webhooks/
│   ├── index.ts           # Webhook router/dispatcher
│   ├── samsara.ts         # Samsara webhook validation & parsing
│   └── geotab.ts          # Geotab webhook validation & parsing
apps/workspaces/src/components/
├── maps/
│   ├── LiveTrackingMap.tsx    # Main map component
│   ├── LoadMarker.tsx         # Marker with popup
│   └── MapSkeleton.tsx        # Loading state
```

### Pattern 1: Webhook Ingestion & Normalization
**What:** Receive provider-specific payloads, validate signatures, normalize to standard `GeofenceEvent`, and pass to business logic.
**When to use:** Handling webhooks from multiple vendors.
**Example:**
```typescript
export async function handleSamsaraWebhook(req: Request, res: Response) {
  // Validate Samsara signature
  // Normalize payload
  const event = { vehicleId: ..., status: 'arrived', timestamp: ... };
  await processGeofenceEvent(event);
  res.status(200).send('OK');
}
```

## Common Pitfalls

### Pitfall 1: Manual vs. Automated Status Conflicts
**What goes wrong:** A dispatcher manually marks a load "Arrived", but a delayed GPS webhook comes in later saying "Departed" or vice-versa, causing UI thrashing.
**Why it happens:** Webhooks can be delayed or out of order.
**How to avoid:** Implement a `manual_override` flag on the stop record. If set to `true`, ignore subsequent webhook events for that stop. (Constraint: Manual override wins).

### Pitfall 2: SSR with React-Leaflet
**What goes wrong:** Next.js throws "window is not defined" errors during server-side rendering.
**Why it happens:** Leaflet interacts directly with the DOM.
**How to avoid:** Dynamically import the map component with `ssr: false` in Next.js.

```typescript
import dynamic from 'next/dynamic';
const LiveTrackingMap = dynamic(() => import('./LiveTrackingMap'), { ssr: false });
```

## Validation Architecture

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| EXEC-03 | Webhook updates stop status and ignores if overridden | unit | `npm run test --workspace @vectra/api -- connectors.webhooks.test.ts` | ❌ Wave 0 |
| EXEC-04 | Live map renders active loads | manual | Deploy to staging | ❌ Wave 0 |

## Sources

### Primary (HIGH confidence)
- `package.json` - Stack dependencies verified.
- `CONTEXT.md` - Phase constraints.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Libraries already exist in package.json.
- Architecture: HIGH - Follows existing domain structure.
- Pitfalls: HIGH - React-leaflet SSR issues are well-documented.

**Research date:** 2026-08-12
**Valid until:** 2026-09-12
