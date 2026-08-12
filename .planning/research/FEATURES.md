# Logistics Vertical Slice - Features

## Core Operations
**Table stakes:**
- Shipment creation and lifecycle management
- Load building (grouping shipments)
- Carrier and driver assignment
- Stop sequence definition and reordering

**Differentiators:**
- Credit-limit hard block: Immediate visual and backend rejection (403) when assigning a load to an over-limit client.
- Unified UI: Managing shipments directly inside the `collection-view` tables and boards natively.

## Execution & Telematics
**Table stakes:**
- Driver status updates (dispatched, arrived, loaded, in transit, delivered)
- Manual override of stop statuses by dispatchers

**Differentiators:**
- Telematics Integration: Automated stop arrival/departure via Samsara/Geotab connectors.
- Real-time map views using Leaflet/react-leaflet (already in stack).

## Notifications & Actions
**Table stakes:**
- Basic email notifications for load assignment

**Differentiators:**
- Action-driven workflows: Dispatch actions emit events into the v5 durable outbox, triggering mini-program plugins (e.g. Gmail connector) for reliable notifications.
