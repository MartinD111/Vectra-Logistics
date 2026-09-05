# Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity - Research

**Phase:** 73  
**Status:** Complete  
**Date:** 2026-09-05  
**Requirements:** LTL-01, LTL-02  
**Downstream Consumers:** `/gsd-plan-phase 73` (Plan & Wave definition)

---

## Executive Summary

Phase 73 transitions the LTL (Less-Than-Truckload) optimization engine from demo data (`DEMO_ROUTES` and `DEMO_PARTIALS`) to live, operational logistics records stored in the `data_collections` and `collection_records` tables (`Shipments`, `Loads`, and `Stops`).

To enable algorithmic matching and consolidation, logistics entities must be enriched with:
1. **Explicit Geo-Coordinates & Gazetteer Resolution**: Latitude and longitude persisted on shipments (`origin_lat`, `origin_lng`, `dest_lat`, `dest_lng`) and stops (`lat`, `lng`), backed by a high-speed offline European Logistics Gazetteer (30+ freight hubs and ports) with OpenStreetMap Nominatim fallback.
2. **Multi-Dimensional Capacity Tracking**: Moving beyond simple weight checking to a 3-dimensional physical capacity model: Payload Weight ($kg$, max 24,000kg), Pallet Slots (standard EUR 33), and Cubic Volume ($m^3$, max 90m³).
3. **Step-by-Step Route Leg Simulation (Delta Tracking)**: Evaluating multi-stop carrier routes leg-by-leg to calculate intermediate onboard cargo and determine bottleneck spare capacity: $\min(\text{remaining capacity across all transit legs})$.
4. **Real-Time Event-Driven Invalidation**: Sub-50ms candidate pool caching with event hooks listening to record mutations (`records.record.*`) and dispatch lifecycle events, debouncing invalidation signals and auto-expiring stale suggestions.

---

## Standard Stack

| Layer / Component | Standard Library / Module | Purpose | Justification |
|---|---|---|---|
| **Database Migration** | PostgreSQL SQL (`073_ltl_collection_bridge.sql`) | Schema expansion for `data_collections` & `ltl_suggestions` table updates | Zero-ORM convention; schema validation in `records.service.ts` strictly requires declared collection properties |
| **Backend API** | Node.js / Express / TypeScript (`apps/api`) | Core orchestration, repository queries, capacity math, gazetteer | Houses `apps/api/src/domains/ltl` and `records` repositories |
| **Matching Engine** | Python 3.11 / FastAPI (`services/matching-engine`) | Multi-dimensional constraint validation & detour calculations | Hosts `/ltl-match` and `core/ltl.py` |
| **Realtime Bus** | Socket.io (`apps/api/src/core/realtime/bus.ts`) | Emitting `ltl:suggestion`, `ltl:updated`, `ltl:pool_invalidated` | Established realtime broadcast channel to `company:${companyId}` rooms |
| **Event Persistence** | Durable Outbox (`apps/api/src/core/events/outbox.ts`) | Lifecycle projection & audit trail | Guarantees delivery and audit logging across transactions |
| **Frontend Dispatch** | Next.js 14 App Router (`apps/workspaces/src/app/(routes)/dispatch`) | Visualizing unlocated badges, vehicle presets, and capacity gauges | Direct user workflow for load building and dispatch |
| **Unit Testing** | Node.js Test Runner (`node:test`, `node:assert/strict`) | Fast, hermetic unit tests with TypeScript via `ts-node/register` | Sub-second execution; zero test framework bloat |
| **Python Testing** | `unittest` (Standard Library) | Hermetic tests for `core/ltl.py` multi-dimensional capacity | No external pip test dependencies needed |

---

## Architecture Patterns

### 1. Schema-Driven Collection Property Expansion
In Vectra's dynamic collection architecture, `recordsService.validateProps` verifies every key submitted in `props` against `data_collections.schema`. If a property is not declared in `schema`, the API throws `AppError(400, "Unknown property: <key>")`.
Therefore, all new operational fields must be declared directly in `data_collections` schemas via migration:
- **`Shipments`**: `origin_lat`, `origin_lng`, `dest_lat`, `dest_lng`, `coordinates_status`, `volume_m3`, `offered_rate_eur`, `force_ftl`.
- **`Loads`**: `vehicle_preset`, `max_weight_kg`, `max_pallets`, `max_volume_m3`.
- **`Stops`**: `lat`, `lng`, `coordinates_status`, `shipment`.

### 2. Multi-Tier Location Resolution (Gazetteer + OSM Fallback)
Coordinates must be resolved before matching. A three-tier fallback pipeline ensures zero latency for standard freight hubs while supporting arbitrary addresses:
```
Input (City Name / Address)
          │
          ▼
1. Normalize String (strip diacritics, lowercase, trim)
          │
          ▼
2. Check In-Memory / Local Cache (Map / TTL) ──────────────► Hit: Return { lat, lng, resolved }
          │ Miss
          ▼
3. Offline European Freight Gazetteer (Top 30+ Hubs) ──────► Hit: Return { lat, lng, resolved }
          │ Miss
          ▼
4. Remote Geocoding (OSM Nominatim with 2.5s Timeout) ─────► Hit: Cache & Return { lat, lng, resolved }
          │ Fail / Timeout
          ▼
5. Mark Unresolved: Return { lat: 0, lng: 0, status: 'unresolved' }
```

### 3. Step-by-Step Route Leg Simulation (Delta Tracking)
A host load is not a static point-to-point journey; it is an ordered sequence of stops $S_1, S_2, \dots, S_n$.
To determine whether a partial shipment can fit into a host load without overloading the vehicle at any intermediate point along the route:
1. Initialize trailer state: $\text{onboard} = (0\text{ kg}, 0\text{ pallets}, 0\text{ m}^3)$.
2. For each stop $S_i$, compute the cargo delta $(\Delta w_i, \Delta p_i, \Delta v_i)$ based on whether it is a `pickup` ($+$) or `delivery` ($-$).
3. Track the onboard cargo on leg $L_i$ (from $S_i$ to $S_{i+1}$):
   $$\text{onboard}_i = \text{onboard}_{i-1} + \Delta_i$$
4. Compute spare capacity on leg $L_i$:
   $$\text{spare}_i = \text{capacity}_{\text{max}} - \text{onboard}_i$$
5. Overall bottleneck spare capacity is the minimum spare across all transit legs:
   $$\text{bottleneck\_spare} = \min_{1 \le i < n} (\text{spare}_i)$$

### 4. Event-Driven Cache Invalidation & Stale Suggestion Eviction
Candidate pool extraction queries multiple collections (`Shipments`, `Loads`, `Stops`). To prevent repeated heavy database scans during frequent UI re-renders, candidate pools are cached with a 60-second TTL.
- **Cache Invalidation**: Whenever a record in `'Shipments'`, `'Loads'`, or `'Stops'` is created, updated, or deleted, the company's candidate cache is marked dirty, and an `ltl:pool_invalidated` WebSocket event is debounced and broadcast.
- **Suggestion Eviction**: When a shipment is assigned to a load, or a load is moved to `in_transit`, `delivered`, `completed`, or `cancelled`, any pending suggestions in `ltl_suggestions` referencing that shipment or load are updated to `status = 'stale'`, and `ltl:updated` is emitted to immediately remove them from dispatch screens.

---

## Detailed Investigation Findings

### 1. Exact SQL Schema Migration (`073_ltl_collection_bridge.sql`)

#### Migration Structure
The migration file must be idempotent (`IF NOT EXISTS`, safe jsonb updates) and perform three critical actions:

```sql
-- Migration: 073_ltl_collection_bridge.sql
-- Phase 73: Logistics Collection Bridge & Multi-Dimensional Capacity
-- Expands Shipments, Loads, and Stops data_collections schemas.
-- Updates ltl_suggestions to reference collection_records.

-- 1. Update Shipments schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "reference", "name": "Reference", "type": "text"},
  {"id": "origin", "name": "Origin", "type": "text"},
  {"id": "destination", "name": "Destination", "type": "text"},
  {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
  {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
  {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
  {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
  {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
  {"id": "weight", "name": "Weight (kg)", "type": "number"},
  {"id": "pallets", "name": "Pallets", "type": "number"},
  {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
  {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
  {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "load", "name": "Load", "type": "relation"},
  {"id": "client", "name": "Client", "type": "relation"}
]'::jsonb
WHERE name = 'Shipments';

-- 2. Update Loads schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "load_number", "name": "Load Number", "type": "text"},
  {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
  {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
  {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
  {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
  {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
  {"id": "carrier", "name": "Carrier", "type": "relation"},
  {"id": "driver", "name": "Driver", "type": "relation"},
  {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
  {"id": "shipments", "name": "Shipments", "type": "relation"},
  {"id": "stops", "name": "Stops", "type": "relation"}
]'::jsonb
WHERE name = 'Loads';

-- 3. Update Stops schema for existing companies
UPDATE data_collections
SET schema = '[
  {"id": "location_name", "name": "Location Name", "type": "text"},
  {"id": "address", "name": "Address", "type": "text"},
  {"id": "lat", "name": "Latitude", "type": "number"},
  {"id": "lng", "name": "Longitude", "type": "number"},
  {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
  {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
  {"id": "sequence_index", "name": "Sequence", "type": "number"},
  {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
  {"id": "eta", "name": "ETA", "type": "text"},
  {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
  {"id": "load", "name": "Load", "type": "relation"},
  {"id": "shipment", "name": "Shipment", "type": "relation"}
]'::jsonb
WHERE name = 'Stops';

-- 4. Update seed_logistics_collections trigger function for new companies
CREATE OR REPLACE FUNCTION seed_logistics_collections()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert Shipments with expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Shipments',
    '[
      {"id": "reference", "name": "Reference", "type": "text"},
      {"id": "origin", "name": "Origin", "type": "text"},
      {"id": "destination", "name": "Destination", "type": "text"},
      {"id": "origin_lat", "name": "Origin Latitude", "type": "number"},
      {"id": "origin_lng", "name": "Origin Longitude", "type": "number"},
      {"id": "dest_lat", "name": "Destination Latitude", "type": "number"},
      {"id": "dest_lng", "name": "Destination Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "weight", "name": "Weight (kg)", "type": "number"},
      {"id": "pallets", "name": "Pallets", "type": "number"},
      {"id": "volume_m3", "name": "Volume (m3)", "type": "number"},
      {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
      {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "client", "name": "Client", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Loads with expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[
      {"id": "load_number", "name": "Load Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
      {"id": "max_weight_kg", "name": "Max Weight (kg)", "type": "number"},
      {"id": "max_pallets", "name": "Max Pallets", "type": "number"},
      {"id": "max_volume_m3", "name": "Max Volume (m3)", "type": "number"},
      {"id": "carrier", "name": "Carrier", "type": "relation"},
      {"id": "driver", "name": "Driver", "type": "relation"},
      {"id": "vehicle_plate", "name": "Vehicle Plate", "type": "text"},
      {"id": "shipments", "name": "Shipments", "type": "relation"},
      {"id": "stops", "name": "Stops", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Stops with expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Stops',
    '[
      {"id": "location_name", "name": "Location Name", "type": "text"},
      {"id": "address", "name": "Address", "type": "text"},
      {"id": "lat", "name": "Latitude", "type": "number"},
      {"id": "lng", "name": "Longitude", "type": "number"},
      {"id": "coordinates_status", "name": "Coordinates Status", "type": "select", "options": ["resolved", "unresolved", "approximate"]},
      {"id": "stop_type", "name": "Stop Type", "type": "select", "options": ["pickup", "delivery", "relay"]},
      {"id": "sequence_index", "name": "Sequence", "type": "number"},
      {"id": "status", "name": "Status", "type": "select", "options": ["pending", "arrived", "departed", "completed"]},
      {"id": "eta", "name": "ETA", "type": "text"},
      {"id": "manual_override", "name": "Manual Override", "type": "checkbox"},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "shipment", "name": "Shipment", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Carriers and Drivers remain unchanged
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Carriers',
    '[
      {"id": "name", "name": "Carrier Name", "type": "text"},
      {"id": "mc_number", "name": "MC Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Drivers',
    '[
      {"id": "name", "name": "Driver Name", "type": "text"},
      {"id": "phone", "name": "Phone", "type": "text"},
      {"id": "status", "name": "Status", "type": "select"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Adapt ltl_suggestions to link directly to collection_records
ALTER TABLE ltl_suggestions ALTER COLUMN partial_load_id DROP NOT NULL;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS shipment_id UUID REFERENCES collection_records(id) ON DELETE CASCADE;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS load_id UUID REFERENCES collection_records(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ltl_suggestions_shipment_idx ON ltl_suggestions (shipment_id);
CREATE INDEX IF NOT EXISTS ltl_suggestions_load_idx ON ltl_suggestions (load_id);
CREATE UNIQUE INDEX IF NOT EXISTS ltl_suggestions_shipment_uniq ON ltl_suggestions (shipment_id) WHERE status = 'suggested';
```

---

### 2. European Logistics Gazetteer Implementation

The gazetteer must be built into `apps/api/src/domains/ltl/gazetteer.ts` and mirrored/shared with frontend tracking utilities.

#### Hubs Catalog (30+ Major Freight Centers & Ports)
```typescript
export interface FreightHub {
  name: string;
  country: string;
  lat: number;
  lng: number;
  aliases: string[];
}

export const EUROPEAN_FREIGHT_HUBS: Record<string, FreightHub> = {
  // Slovenia
  koper: { name: 'Koper', country: 'SI', lat: 45.548, lng: 13.730, aliases: ['capodistria', 'port of koper', 'luka koper'] },
  ljubljana: { name: 'Ljubljana', country: 'SI', lat: 46.056, lng: 14.505, aliases: ['laibach', 'btc ljubljana'] },
  maribor: { name: 'Maribor', country: 'SI', lat: 46.554, lng: 15.646, aliases: ['marburg'] },
  celje: { name: 'Celje', country: 'SI', lat: 46.231, lng: 15.260, aliases: ['cilli'] },
  novomesto: { name: 'Novo Mesto', country: 'SI', lat: 45.803, lng: 15.168, aliases: ['novo mesto', 'revoz'] },

  // Italy
  trieste: { name: 'Trieste', country: 'IT', lat: 45.649, lng: 13.776, aliases: ['trst', 'porto di trieste'] },
  verona: { name: 'Verona', country: 'IT', lat: 45.438, lng: 10.992, aliases: ['quadrante europa', 'verona interporto'] },
  milan: { name: 'Milan', country: 'IT', lat: 45.464, lng: 9.190, aliases: ['milano', 'interporto milano'] },
  bologna: { name: 'Bologna', country: 'IT', lat: 44.494, lng: 11.342, aliases: ['interporto bologna'] },
  venice: { name: 'Venice', country: 'IT', lat: 45.440, lng: 12.315, aliases: ['venezia', 'marghera'] },
  genoa: { name: 'Genoa', country: 'IT', lat: 44.407, lng: 8.934, aliases: ['genova', 'porto di genova'] },

  // Austria
  vienna: { name: 'Vienna', country: 'AT', lat: 48.208, lng: 16.373, aliases: ['wien', 'freudenau', 'inzersdorf'] },
  graz: { name: 'Graz', country: 'AT', lat: 47.070, lng: 15.439, aliases: ['cargo center graz', 'werndorf'] },
  linz: { name: 'Linz', country: 'AT', lat: 48.306, lng: 14.286, aliases: ['stadthafen linz', 'enns'] },
  salzburg: { name: 'Salzburg', country: 'AT', lat: 47.809, lng: 13.055, aliases: ['salzburg hub'] },
  villach: { name: 'Villach', country: 'AT', lat: 46.611, lng: 13.855, aliases: ['beljak', 'villach sud'] },
  innsbruck: { name: 'Innsbruck', country: 'AT', lat: 47.269, lng: 11.404, aliases: ['brenner hub', 'tirol freight'] },

  // Germany
  munich: { name: 'Munich', country: 'DE', lat: 48.135, lng: 11.582, aliases: ['munchen', 'münchen', 'gvz münchen'] },
  nuremberg: { name: 'Nuremberg', country: 'DE', lat: 49.452, lng: 11.077, aliases: ['nurnberg', 'nürnberg', 'gvz nürnberg'] },
  frankfurt: { name: 'Frankfurt', country: 'DE', lat: 50.110, lng: 8.682, aliases: ['frankfurt am main', 'cargocity'] },
  stuttgart: { name: 'Stuttgart', country: 'DE', lat: 48.775, lng: 9.182, aliases: ['stuttgart hub', 'kornwestheim'] },
  mannheim: { name: 'Mannheim', country: 'DE', lat: 49.487, lng: 8.466, aliases: ['mannheim handelshafen'] },
  duisburg: { name: 'Duisburg', country: 'DE', lat: 51.434, lng: 6.762, aliases: ['duisport', 'ruhr hub'] },
  hamburg: { name: 'Hamburg', country: 'DE', lat: 53.551, lng: 9.993, aliases: ['hafen hamburg', 'port of hamburg'] },
  bremen: { name: 'Bremen', country: 'DE', lat: 53.079, lng: 8.801, aliases: ['bremerhaven', 'gvz bremen'] },

  // Croatia & Hungary
  zagreb: { name: 'Zagreb', country: 'HR', lat: 45.815, lng: 15.981, aliases: ['jankomir', 'zagreb terminal'] },
  rijeka: { name: 'Rijeka', country: 'HR', lat: 45.327, lng: 14.442, aliases: ['fiume', 'luka rijeka'] },
  budapest: { name: 'Budapest', country: 'HU', lat: 47.497, lng: 19.040, aliases: ['bilk', 'budapest intermodal'] },

  // Netherlands & Belgium
  rotterdam: { name: 'Rotterdam', country: 'NL', lat: 51.924, lng: 4.477, aliases: ['port of rotterdam', 'maasvlakte'] },
  amsterdam: { name: 'Amsterdam', country: 'NL', lat: 52.367, lng: 4.904, aliases: ['schiphol cargo'] },
  antwerp: { name: 'Antwerp', country: 'BE', lat: 51.219, lng: 4.402, aliases: ['antwerpen', 'port of antwerp'] },
  brussels: { name: 'Brussels', country: 'BE', lat: 50.850, lng: 4.351, aliases: ['bruxelles', 'brussel'] },

  // Czech Republic & Slovakia
  prague: { name: 'Prague', country: 'CZ', lat: 50.075, lng: 14.437, aliases: ['praha', 'uhrineves'] },
  brno: { name: 'Brno', country: 'CZ', lat: 49.195, lng: 16.607, aliases: ['brno hub'] },
  bratislava: { name: 'Bratislava', country: 'SK', lat: 48.148, lng: 17.107, aliases: ['pressburg', 'danube hub'] }
};
```

#### String Normalization & Nominatim Fallback
```typescript
export function normalizeLocationString(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics (ä->a, č->c, etc.)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function resolveLocationCoordinates(
  query: string,
  options: { allowRemote?: boolean } = { allowRemote: true }
): Promise<{ lat: number; lng: number; status: 'resolved' | 'unresolved'; source: string }> {
  const normalized = normalizeLocationString(query);
  if (!normalized) {
    return { lat: 0, lng: 0, status: 'unresolved', source: 'empty' };
  }

  // 1. Check local cache
  if (locationCache.has(normalized)) {
    return locationCache.get(normalized)!;
  }

  // 2. Gazetteer word-boundary search
  for (const [key, hub] of Object.entries(EUROPEAN_FREIGHT_HUBS)) {
    if (normalized === key || normalized.includes(key) || hub.aliases.some((a) => normalized.includes(a))) {
      const res = { lat: hub.lat, lng: hub.lng, status: 'resolved' as const, source: 'gazetteer' };
      locationCache.set(normalized, res);
      return res;
    }
  }

  // 3. Nominatim Fallback
  if (options.allowRemote && process.env.NODE_ENV !== 'test') {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
      const response = await axios.get(url, {
        timeout: 2500,
        headers: { 'User-Agent': 'VectraPlatform-FreightRouter/1.0' }
      });
      if (Array.isArray(response.data) && response.data.length > 0) {
        const item = response.data[0];
        const res = {
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          status: 'resolved' as const,
          source: 'nominatim'
        };
        locationCache.set(normalized, res);
        return res;
      }
    } catch {
      // Fall through to unresolved on timeout or network error
    }
  }

  const unresolved = { lat: 0, lng: 0, status: 'unresolved' as const, source: 'none' };
  locationCache.set(normalized, unresolved);
  return unresolved;
}
```

---

### 3. Multi-Dimensional Capacity Calculator & Leg Simulation

#### Capacity Presets
```typescript
export interface VehicleCapacityLimits {
  maxWeightKg: number;
  maxPallets: number;
  maxVolumeM3: number;
}

export const VEHICLE_PRESETS: Record<string, VehicleCapacityLimits> = {
  semi_trailer_24t: { maxWeightKg: 24000, maxPallets: 33, maxVolumeM3: 90.0 },
  rigid_18t: { maxWeightKg: 10000, maxPallets: 18, maxVolumeM3: 45.0 },
  van_3_5t: { maxWeightKg: 1200, maxPallets: 4, maxVolumeM3: 14.0 },
};

export function resolveVehicleCapacity(props: Record<string, unknown>): VehicleCapacityLimits {
  const presetKey = (props.vehicle_preset as string) || 'semi_trailer_24t';
  const preset = VEHICLE_PRESETS[presetKey] || VEHICLE_PRESETS.semi_trailer_24t;

  return {
    maxWeightKg: Number(props.max_weight_kg) || preset.maxWeightKg,
    maxPallets: Number(props.max_pallets) || preset.maxPallets,
    maxVolumeM3: Number(props.max_volume_m3) || preset.maxVolumeM3,
  };
}
```

#### Volumetric Derivation
```typescript
export function deriveVolumeM3(props: {
  volume_m3?: unknown;
  pallets?: unknown;
  weight?: unknown;
}): number {
  const explicit = Number(props.volume_m3);
  if (!isNaN(explicit) && explicit > 0) return Math.round(explicit * 10) / 10;

  const pallets = Number(props.pallets);
  if (!isNaN(pallets) && pallets > 0) {
    // 1 EUR Pallet = 2.4 m3 (standard 2.5m ceiling)
    return Math.round(pallets * 2.4 * 10) / 10;
  }

  const weight = Number(props.weight);
  if (!isNaN(weight) && weight > 0) {
    // Density fallback: 1,000 kg ≈ 3.5 m3
    return Math.round((weight / 1000) * 3.5 * 10) / 10;
  }

  return 0;
}
```

#### Step-by-Step Route Leg Simulation Algorithm
```typescript
export interface StopCargoDelta {
  stopId: string;
  sequenceIndex: number;
  stopType: 'pickup' | 'delivery' | 'relay';
  deltaWeightKg: number;
  deltaPallets: number;
  deltaVolumeM3: number;
}

export interface RouteLegSimulation {
  legs: {
    fromStopSeq: number;
    toStopSeq: number;
    onboardWeightKg: number;
    onboardPallets: number;
    onboardVolumeM3: number;
    remainingWeightKg: number;
    remainingPallets: number;
    remainingVolumeM3: number;
    isOverloaded: boolean;
  }[];
  peakOnboardWeightKg: number;
  peakOnboardPallets: number;
  peakOnboardVolumeM3: number;
  bottleneckSpareWeightKg: number;
  bottleneckSparePallets: number;
  bottleneckSpareVolumeM3: number;
  hasOverload: boolean;
}

export function simulateRouteLegCapacity(
  limits: VehicleCapacityLimits,
  stops: CollectionRecordRow[],
  shipments: CollectionRecordRow[]
): RouteLegSimulation {
  // 1. Sort stops by sequence_index
  const sortedStops = [...stops].sort((a, b) => {
    return (Number(a.props?.sequence_index) || 0) - (Number(b.props?.sequence_index) || 0);
  });

  const shipmentMap = new Map<string, CollectionRecordRow>();
  for (const s of shipments) shipmentMap.set(s.id, s);

  // 2. Build cargo deltas per stop
  let currentWeight = 0;
  let currentPallets = 0;
  let currentVolume = 0;

  const legs: RouteLegSimulation['legs'] = [];
  let peakWeight = 0;
  let peakPallets = 0;
  let peakVolume = 0;

  for (let i = 0; i < sortedStops.length; i++) {
    const stop = sortedStops[i];
    const sp = stop.props || {};
    const stopType = (sp.stop_type as string) || 'pickup';
    const isPickup = stopType === 'pickup';
    const isDelivery = stopType === 'delivery';

    // Determine cargo on stop
    let stopWeight = Number(sp.weight) || 0;
    let stopPallets = Number(sp.pallets) || 0;
    let stopVol = deriveVolumeM3(sp);

    // If stop links to a shipment, inherit shipment metrics if stop props empty
    if (sp.shipment && shipmentMap.has(String(sp.shipment))) {
      const sh = shipmentMap.get(String(sp.shipment))!;
      const shp = sh.props || {};
      if (stopWeight === 0) stopWeight = Number(shp.weight) || 0;
      if (stopPallets === 0) stopPallets = Number(shp.pallets) || 0;
      if (stopVol === 0) stopVol = deriveVolumeM3(shp);
    }

    // Apply delta
    if (isPickup) {
      currentWeight += stopWeight;
      currentPallets += stopPallets;
      currentVolume += stopVol;
    } else if (isDelivery) {
      currentWeight = Math.max(0, currentWeight - stopWeight);
      currentPallets = Math.max(0, currentPallets - stopPallets);
      currentVolume = Math.max(0, currentVolume - stopVol);
    }

    peakWeight = Math.max(peakWeight, currentWeight);
    peakPallets = Math.max(peakPallets, currentPallets);
    peakVolume = Math.max(peakVolume, currentVolume);

    // If there is a next stop, record transit leg
    if (i < sortedStops.length - 1) {
      const nextStop = sortedStops[i + 1];
      const remWeight = limits.maxWeightKg - currentWeight;
      const remPallets = limits.maxPallets - currentPallets;
      const remVol = limits.maxVolumeM3 - currentVolume;
      const isOver = remWeight < 0 || remPallets < 0 || remVol < 0;

      legs.push({
        fromStopSeq: Number(sp.sequence_index) || i + 1,
        toStopSeq: Number(nextStop.props?.sequence_index) || i + 2,
        onboardWeightKg: currentWeight,
        onboardPallets: currentPallets,
        onboardVolumeM3: Math.round(currentVolume * 10) / 10,
        remainingWeightKg: remWeight,
        remainingPallets: remPallets,
        remainingVolumeM3: Math.round(remVol * 10) / 10,
        isOverloaded: isOver,
      });
    }
  }

  // Bottleneck spare capacity is the min remaining across legs
  const minSpareWeight = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingWeightKg)) : limits.maxWeightKg;
  const minSparePallets = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingPallets)) : limits.maxPallets;
  const minSpareVolume = legs.length > 0 ? Math.min(...legs.map((l) => l.remainingVolumeM3)) : limits.maxVolumeM3;
  const hasOverload = legs.some((l) => l.isOverloaded);

  return {
    legs,
    peakOnboardWeightKg: peakWeight,
    peakOnboardPallets: peakPallets,
    peakOnboardVolumeM3: Math.round(peakVolume * 10) / 10,
    bottleneckSpareWeightKg: Math.max(0, minSpareWeight),
    bottleneckSparePallets: Math.max(0, minSparePallets),
    bottleneckSpareVolumeM3: Math.max(0, Math.round(minSpareVolume * 10) / 10),
    hasOverload,
  };
}
```

---

### 4. Bridge Implementation in `apps/api/src/domains/ltl/ltl.service.ts`

The hardcoded constants `DEMO_ROUTES` and `DEMO_PARTIALS` are eliminated. The service queries live collection records:

#### Candidate Partial Shipments Extraction
```typescript
async function extractCandidatePartials(companyId: string): Promise<EnginePartial[]> {
  const collections = await recordsRepository.listCollections(companyId);
  const shipCol = collections.find((c) => c.name.toLowerCase() === 'shipments');
  if (!shipCol) return [];

  const records = await recordsRepository.listRecords(shipCol.id, companyId);
  const candidates: EnginePartial[] = [];

  for (const r of records) {
    const p = r.props || {};
    // Qualification filter: status === 'draft', unassigned, not force_ftl
    if (p.status !== 'draft' || p.load || p.force_ftl === true) continue;

    const weight = Number(p.weight) || 0;
    const pallets = Number(p.pallets) || 1;
    // Partial size gate: < 20,000 kg and <= 24 pallets
    if (weight <= 0 || weight >= 20000 || pallets > 24) continue;

    // Coordinate resolution
    let oLat = Number(p.origin_lat);
    let oLng = Number(p.origin_lng);
    let dLat = Number(p.dest_lat);
    let dLng = Number(p.dest_lng);

    if (isNaN(oLat) || isNaN(oLng) || oLat === 0) {
      const geo = await resolveLocationCoordinates(String(p.origin || ''));
      if (geo.status === 'resolved') { oLat = geo.lat; oLng = geo.lng; }
    }
    if (isNaN(dLat) || isNaN(dLng) || dLat === 0) {
      const geo = await resolveLocationCoordinates(String(p.destination || ''));
      if (geo.status === 'resolved') { dLat = geo.lat; dLng = geo.lng; }
    }

    if (!oLat || !dLat) {
      // Flag as unresolved and exclude
      if (p.coordinates_status !== 'unresolved') {
        await recordsRepository.updateRecord(r.id, companyId, {
          props: { ...p, coordinates_status: 'unresolved' }
        });
      }
      continue;
    }

    const volumeM3 = deriveVolumeM3(p);
    const offeredRate = Number(p.offered_rate_eur) || Math.round(calculateDistance(oLat, oLng, dLat, dLng) * 1.6);

    candidates.push({
      id: r.id,
      label: `${String(p.reference || 'Shipment')} (${String(p.origin || '')} → ${String(p.destination || '')})`,
      weight_kg: weight,
      pallets,
      volume_m3: volumeM3,
      rate_eur: offeredRate,
      pickup: { lat: oLat, lng: oLng },
      dropoff: { lat: dLat, lng: dLng }
    });
  }

  return candidates;
}
```

#### Candidate Host Routes Extraction
```typescript
async function extractCandidateRoutes(companyId: string): Promise<EngineRoute[]> {
  const collections = await recordsRepository.listCollections(companyId);
  const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');
  const stopsCol = collections.find((c) => c.name.toLowerCase() === 'stops');
  const shipCol = collections.find((c) => c.name.toLowerCase() === 'shipments');
  if (!loadsCol || !stopsCol) return [];

  const loads = await recordsRepository.listRecords(loadsCol.id, companyId);
  const allStops = await recordsRepository.listRecords(stopsCol.id, companyId);
  const allShipments = shipCol ? await recordsRepository.listRecords(shipCol.id, companyId) : [];

  const routes: EngineRoute[] = [];

  for (const load of loads) {
    const lp = load.props || {};
    const status = (lp.status as string) || 'draft';
    // Candidate host status: draft, assigned, dispatched
    if (!['draft', 'assigned', 'dispatched'].includes(status)) continue;

    // Resolve stops for load
    const loadStops = allStops.filter((s) => s.props && (s.props.load === load.id || (Array.isArray(lp.stops) && lp.stops.includes(s.id))));
    if (loadStops.length < 2) continue;

    loadStops.sort((a, b) => (Number(a.props?.sequence_index) || 0) - (Number(b.props?.sequence_index) || 0));

    // Check stop coordinates
    let hasInvalidCoord = false;
    const resolvedCoords: { lat: number; lng: number }[] = [];
    for (const stop of loadStops) {
      let lat = Number(stop.props?.lat);
      let lng = Number(stop.props?.lng);
      if (isNaN(lat) || isNaN(lng) || lat === 0) {
        const geo = await resolveLocationCoordinates(`${stop.props?.location_name || ''} ${stop.props?.address || ''}`);
        if (geo.status === 'resolved') { lat = geo.lat; lng = geo.lng; }
      }
      if (!lat || !lng) {
        hasInvalidCoord = true;
        break;
      }
      resolvedCoords.push({ lat, lng });
    }
    if (hasInvalidCoord) continue;

    // Attached shipments
    const loadShipments = allShipments.filter((s) => s.props && (s.props.load === load.id || (Array.isArray(lp.shipments) && lp.shipments.includes(s.id))));

    // Multi-dimensional capacity simulation
    const limits = resolveVehicleCapacity(lp);
    const simulation = simulateRouteLegCapacity(limits, loadStops, loadShipments);

    // Qualification threshold: positive spare capacity
    if (
      simulation.hasOverload ||
      simulation.bottleneckSpareWeightKg < 500 ||
      simulation.bottleneckSparePallets < 1 ||
      simulation.bottleneckSpareVolumeM3 < 2.0
    ) {
      continue;
    }

    const firstStop = loadStops[0];
    const lastStop = loadStops[loadStops.length - 1];

    routes.push({
      id: load.id,
      label: `${String(lp.load_number || 'Load')} (${String(firstStop.props?.location_name || firstStop.props?.address || 'Origin')} → ${String(lastStop.props?.location_name || lastStop.props?.address || 'Dest')})`,
      origin: resolvedCoords[0],
      destination: resolvedCoords[resolvedCoords.length - 1],
      spare_kg: simulation.bottleneckSpareWeightKg,
      spare_pallets: simulation.bottleneckSparePallets,
      spare_volume_m3: simulation.bottleneckSpareVolumeM3,
    });
  }

  return routes;
}
```

---

### 5. Python Matching Engine Multi-Dimensional Updates (`services/matching-engine`)

`core/ltl.py` must be upgraded to enforce all 3 dimensions during route insertion evaluation:

```python
def match_partials(routes: List[Dict[str, Any]], partials: List[Dict[str, Any]],
                   max_detour_pct: float = DEFAULT_MAX_DETOUR_PCT,
                   cost_per_km: float = DEFAULT_COST_PER_KM) -> List[Dict[str, Any]]:
    """Return the best profitable route for each partial, sorted by margin desc."""
    best_by_partial: Dict[str, Dict[str, Any]] = {}

    for partial in partials:
        weight = float(partial.get("weight_kg", 0))
        pallets = float(partial.get("pallets", 0))
        volume = float(partial.get("volume_m3", 0))
        rate = float(partial.get("rate_eur", 0))
        p_lat, p_lng = _pt(partial, "pickup")
        d_lat, d_lng = _pt(partial, "dropoff")

        for route in routes:
            spare_kg = float(route.get("spare_kg", 0))
            spare_pallets = float(route.get("spare_pallets", 999))
            spare_volume = float(route.get("spare_volume_m3", route.get("spare_m3", 999)))

            # 3-Dimensional Capacity Check
            if weight <= 0 or weight > spare_kg:
                continue
            if pallets > 0 and spare_pallets < pallets:
                continue
            if volume > 0 and spare_volume < volume:
                continue

            o_lat, o_lng = _pt(route, "origin")
            e_lat, e_lng = _pt(route, "destination")

            base = calculate_distance(o_lat, o_lng, e_lat, e_lng)
            if base <= 0:
                continue
            new_dist = (
                calculate_distance(o_lat, o_lng, p_lat, p_lng)
                + calculate_distance(p_lat, p_lng, d_lat, d_lng)
                + calculate_distance(d_lat, d_lng, e_lat, e_lng)
            )
            detour_km = max(0.0, new_dist - base)
            detour_pct = (detour_km / base) * 100.0
            if detour_pct > max_detour_pct:
                continue

            detour_cost = detour_km * cost_per_km
            margin = rate - detour_cost
            if margin <= 0:
                continue

            utilization = weight / spare_kg if spare_kg else 0
            score = int(max(0, min(100, 100 - detour_pct * 1.5 + utilization * 15)))
            detour_min = int((detour_km / 70.0) * 60) + 30  # + 30 min handling

            suggestion = {
                "route_id": route.get("id"),
                "route_label": route.get("label"),
                "partial_id": partial.get("id"),
                "partial_label": partial.get("label"),
                "detour_km": round(detour_km, 1),
                "detour_pct": round(detour_pct, 1),
                "detour_min": detour_min,
                "detour_cost_eur": round(detour_cost, 2),
                "added_revenue_eur": round(rate, 2),
                "margin_eur": round(margin, 2),
                "score": score,
                "spare_after_kg": round(spare_kg - weight, 0),
                "spare_after_pallets": max(0, int(spare_pallets - pallets)),
                "spare_after_volume_m3": round(max(0.0, spare_volume - volume), 1),
            }
            prev = best_by_partial.get(partial.get("id"))
            if prev is None or suggestion["margin_eur"] > prev["margin_eur"]:
                best_by_partial[partial.get("id")] = suggestion

    return sorted(best_by_partial.values(), key=lambda s: s["margin_eur"], reverse=True)
```

---

### 6. Real-Time Event Invalidation & Lifecycle Synchronization

#### Cache Management in `ltl.service.ts`
```typescript
interface CacheEntry {
  routes: EngineRoute[];
  partials: EnginePartial[];
  timestamp: number;
  dirty: boolean;
}

const candidatePoolCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60000; // 60s TTL

export function invalidateCandidatePool(companyId: string, reason: string): void {
  const entry = candidatePoolCache.get(companyId);
  if (entry) {
    entry.dirty = true;
  }
  // Debounce emission of ltl:pool_invalidated
  debouncedEmitInvalidation(companyId, reason);
}
```

#### Suggestion Stale Invalidation
When a shipment is assigned to a load or a load departs, suggestions must be marked `stale`:
```typescript
async function onRecordUpdated(companyId: string, collectionName: string, record: CollectionRecordRow): Promise<void> {
  const p = record.props || {};

  if (collectionName.toLowerCase() === 'shipments') {
    if (p.load || p.status !== 'draft') {
      // Invalidate suggestions referencing this shipment
      const invalidated = await ltlRepository.setSuggestionsStatusByShipment(companyId, record.id, 'stale');
      for (const s of invalidated) {
        emitToRoom(`company:${companyId}`, 'ltl:updated', s);
      }
    }
  } else if (collectionName.toLowerCase() === 'loads') {
    if (['in_transit', 'delivered', 'completed', 'cancelled'].includes(String(p.status))) {
      // Invalidate suggestions referencing this host route
      const invalidated = await ltlRepository.setSuggestionsStatusByLoad(companyId, record.id, 'stale');
      for (const s of invalidated) {
        emitToRoom(`company:${companyId}`, 'ltl:updated', s);
      }
    }
  }

  invalidateCandidatePool(companyId, `${collectionName} record ${record.id} updated`);
}
```

---

## Don't Hand-Roll

| Problem | Anti-Pattern to Avoid | Standard Pattern to Use Instead |
|---|---|---|
| **Geocoding Distance** | Writing spherical trigonometry from scratch | Use existing `calculate_distance` (Haversine) in `core/scorer.py` and `calculateDistance` in `tracking.utils.ts` |
| **Volumetric Derivation** | Ad-hoc density formulas scattered in frontend components | Centralize in `deriveVolumeM3` in `capacity.ts` and call universally across API and UI |
| **Collection Validation** | Hardcoding custom schema checks in controllers | Add properties to `data_collections.schema` via SQL so `recordsService.validateProps` handles it dynamically |
| **Realtime Pub/Sub** | Raw WebSocket handshakes | Use `emitToRoom` from `apps/api/src/core/realtime/bus.ts` targeting `company:${companyId}` |
| **Durable Audit Trail** | Direct database inserts into `activity_events` | Use `insertDurableEvent` or `recordEvent` to ensure atomic transactional logging |

---

## Common Pitfalls

### 1. `recordsService.validateProps` Throwing on New Fields
- **Pitfall**: Attempting to save `origin_lat`, `volume_m3`, or `vehicle_preset` on `collection_records.props` before `073_ltl_collection_bridge.sql` is applied.
- **Consequence**: Express API immediately responds with `400 "Unknown property: origin_lat"`.
- **Mitigation**: The migration must update `data_collections.schema` for `Shipments`, `Loads`, and `Stops`, AND update `seed_logistics_collections()`.

### 2. Foreign Key Failure on `ltl_suggestions`
- **Pitfall**: Inserting a suggestion where `partial_load_id` points to a `collection_records.id`.
- **Consequence**: PostgreSQL throws `23503 foreign key violation: ltl_suggestions_partial_load_id_fkey`.
- **Mitigation**: In migration 073, `ALTER TABLE ltl_suggestions ALTER COLUMN partial_load_id DROP NOT NULL`, add `shipment_id UUID REFERENCES collection_records(id) ON DELETE CASCADE`, and update queries to join/query on `shipment_id`.

### 3. Missing or NaN Coordinates in Route Legs
- **Pitfall**: Passing `NaN` or unlocated stops to the matching engine causes Python `ValueError` or silent drop of the host route.
- **Mitigation**: Verify that all stops in a route have valid numeric coordinates (`lat`, `lng`). If any stop in a load cannot be resolved, flag it as `unresolved` and exclude the load from candidate host routes.

### 4. Overloading on Intermediate Route Legs
- **Pitfall**: Only checking the total weight of all shipments against the truck's maximum weight, ignoring dropoffs that free up space or intermediate pickups that cause a spike in trailer weight.
- **Mitigation**: Must use Step-by-Step Route Leg Simulation (Delta Tracking). Peak onboard cargo on any transit leg determines spare capacity.

---

## Validation Architecture (Nyquist)

### Test Plan & Commands

```
                                    Nyquist Validation Wave
  ┌─────────────────────────────────────────────────────────────────────────────────────────┐
  │                                                                                         │
  │   [073 Migration] ──► [Gazetteer Unit] ──► [Capacity Math] ──► [LTL Bridge Integration]  │
  │          │                   │                    │                     │               │
  │          ▼                   ▼                    ▼                     ▼               │
  │   logistics_073      gazetteer.test.ts      capacity.test.ts      ltl.service.test.ts   │
  │                                                                                         │
  │   [Matching Engine] ──► test_ltl.py (Multi-Dimensional Capacity in Python)              │
  │                                                                                         │
  └─────────────────────────────────────────────────────────────────────────────────────────┘
```

#### Test 1: Migration Verification
- **File**: `apps/api/src/domains/records/logistics_collections_073.test.ts`
- **Scope**: Asserts `073_ltl_collection_bridge.sql` exists and contains correct schema definitions for `origin_lat`, `volume_m3`, `vehicle_preset`, `shipment_id`, etc.
- **Command**:
  ```powershell
  node --require ts-node/register --test src/domains/records/logistics_collections_073.test.ts
  ```

#### Test 2: European Freight Gazetteer Verification
- **File**: `apps/api/src/domains/ltl/gazetteer.test.ts`
- **Scope**:
  - Resolves top 30 European freight cities/ports (Koper, Ljubljana, Munich, Vienna, Zagreb, Milan, etc.).
  - Normalizes diacritics and aliases (`München` -> `Munich`, `Wien` -> `Vienna`).
  - Gracefully handles unresolvable addresses with status `'unresolved'`.
  - Caches resolution results in memory.
- **Command**:
  ```powershell
  node --require ts-node/register --test src/domains/ltl/gazetteer.test.ts
  ```

#### Test 3: Multi-Dimensional Capacity & Leg Simulation
- **File**: `apps/api/src/domains/ltl/capacity.test.ts`
- **Scope**:
  - Validates presets: Semi-Trailer (24t / 33 PL / 90m³), Rigid (10t / 18 PL / 45m³), Van (1.2t / 4 PL / 14m³).
  - Validates volumetric auto-derivation from pallets ($1\text{ PL} = 2.4\text{ m}^3$) and weight ($1000\text{ kg} = 3.5\text{ m}^3$).
  - Simulates 4-stop route with sequential pickup and dropoff: accurately calculates onboard cargo per leg, peak onboard cargo, and bottleneck spare capacity.
  - Flags intermediate overload condition when a pickup exceeds remaining leg capacity.
- **Command**:
  ```powershell
  node --require ts-node/register --test src/domains/ltl/capacity.test.ts
  ```

#### Test 4: LTL Collection Bridge & Invalidation
- **File**: `apps/api/src/domains/ltl/ltl.service.test.ts`
- **Scope**:
  - Mocks `recordsRepository` to return sample `Shipments`, `Loads`, and `Stops`.
  - Verifies candidate partials filter: excludes assigned shipments, `force_ftl: true`, and oversized shipments.
  - Verifies candidate host routes filter: checks `>= 2` sequenced stops, resolves stop coordinates, and filters out loads with `< 500kg` spare capacity.
  - Mocks matching engine HTTP call and asserts bridged payloads have real coordinates and capacity numbers (not demo constants).
  - Tests suggestion invalidation: when shipment is assigned, pending suggestions are marked `'stale'`.
- **Command**:
  ```powershell
  node --require ts-node/register --test src/domains/ltl/ltl.service.test.ts
  ```

#### Test 5: Python Matching Engine Multi-Dimensional Capacity
- **File**: `services/matching-engine/tests/test_ltl.py`
- **Scope**:
  - Rejects partial if weight exceeds `spare_kg`.
  - Rejects partial if pallets exceed `spare_pallets`.
  - Rejects partial if volume exceeds `spare_volume_m3`.
  - Accepts partial when all 3 dimensions fit within bottleneck spare capacity and detour is profitable.
- **Command**:
  ```powershell
  python -m unittest discover -s tests -p "test_*.py"
  ```

---

## Roadmap & Phase 73 Plan Decomposition Guidance

When `/gsd-plan-phase 73` runs, it should decompose Phase 73 into 3 coherent plans:

1. **Plan 73-01: Schema Migration & European Freight Gazetteer**
   - Create `database/migrations/073_ltl_collection_bridge.sql` with schema expansions for `Shipments`, `Loads`, `Stops`, trigger replacement, and `ltl_suggestions` table updates.
   - Implement `apps/api/src/domains/ltl/gazetteer.ts` (30+ European freight hubs, alias normalization, Nominatim fallback, caching).
   - Write tests: `logistics_collections_073.test.ts` and `gazetteer.test.ts`.

2. **Plan 73-02: Multi-Dimensional Capacity Calculator & Matching Engine v2 Capacity**
   - Implement `apps/api/src/domains/ltl/capacity.ts` (presets, volumetric auto-derivation, step-by-step route leg delta tracking).
   - Update `services/matching-engine/core/ltl.py` and `main.py` to enforce 3D capacity constraints (weight, pallets, volume).
   - Write tests: `capacity.test.ts` and `test_ltl.py`.

3. **Plan 73-03: Logistics Collection Bridge, Invalidation & Dispatch UI Enablers**
   - Refactor `apps/api/src/domains/ltl/ltl.service.ts` and `ltl.repository.ts` to bridge `Shipments`, `Loads`, and `Stops` from `collection_records`, replacing demo constants.
   - Implement candidate pool caching (60s TTL) and event hooks for invalidation and suggestion expiration (`status = 'stale'`).
   - Enhance `LoadBuilderDrawer.tsx` and `dispatch/page.tsx` with Vehicle Capacity Presets, capacity gauges, and amber "Unlocated" badges.
   - Write tests: `ltl.service.test.ts`.

---

## RESEARCH COMPLETE
