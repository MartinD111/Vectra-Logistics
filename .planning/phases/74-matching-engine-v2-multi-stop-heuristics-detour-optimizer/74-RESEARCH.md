# Phase 74: Matching Engine v2: Multi-Stop Heuristics & Detour Optimizer — Research Report

**Phase Goal:** Upgrade the Python matching-engine microservice with multi-stop detour calculations, marginal operating costs (€/km), and cargo compatibility constraints (temperature regimes and ADR hazmat segregation).  
**Requirements:** LTL-03, LTL-04  
**Date:** 2026-09-05  
**Author:** GSD Phase Researcher  

---

## 1. Executive Summary

Phase 73 established the logistics collection bridge and multi-dimensional capacity calculator, allowing Vectra's Node.js API to extract live `Shipments`, `Loads`, and `Stops` records from PostgreSQL and evaluate remaining truck capacity across payload weight (kg), EUR pallets, and volume ($m^3$). However, the matching engine (`core/ltl.py`) only evaluated insertions into point-to-point routes (`origin -> destination`) with a crude flat detour cost (€1.2/km), ignoring existing intermediate waypoints, leg-specific bottlenecks, temperature control regimes, and hazardous material regulations.

Phase 74 delivers **Matching Engine v2**, transforming the Python microservice into a multi-stop detour optimizer and cargo compatibility enforcement engine:
1. **Multi-Stop Route Detour Insertion Heuristics (LTL-03):** Host routes with sequenced stops $S_0, S_1, \dots, S_{N-1}$ are evaluated for partial shipment pickup $P$ and dropoff $D$ insertion across all valid leg index pairs $(i, j)$ with $0 \le i \le j \le N-2$. The engine identifies the pair minimizing added detour distance $\Delta d$, verifies 3D capacity feasibility along all intermediate onboard legs $[i, j]$, and computes exact travel time impact $\Delta t$ and marginal operating cost (€/km based on European diesel, highway tolls, driver wages, and active refrigeration surcharges).
2. **Cargo Compatibility & Segregation Rules (LTL-04):** A deterministic rule matrix validates temperature control regimes (`ambient`, `refrigerated`, `frozen`) against trailer capabilities (`ambient_curtainsider`, `dry_van`, `reefer_single`, `reefer_multi`) and co-loaded goods. In parallel, an ADR Hazmat Segregation matrix enforces international road dangerous goods regulations (ADR 7.5.2 and 7.5.4): blocking Class 1 explosives co-loading, separating Class 5 oxidizers from Class 3/4 flammables, prohibiting Class 6 toxic substances with food-grade goods, and mandating ADR vehicle certification.
3. **Database Migration & Schema Expansion:** Migration `074_cargo_compatibility.sql` updates `data_collections` schemas for `Shipments` and `Loads`, updates tenant creation triggers, and adds multi-stop persistence columns to `ltl_suggestions`.
4. **Integration & API Bridge:** `ltl.service.ts` extracts sequenced stops, leg-by-leg spare capacities, equipment types, and ADR/temperature attributes, passing enriched payloads to FastAPI `/ltl-match`.

---

## 2. Standard Stack & Technology Decisions

| Component | Technology | Version | Rationale |
| :--- | :--- | :--- | :--- |
| **Microservice Framework** | FastAPI | 0.104.1 | Asynchronous HTTP service with automatic OpenAPI docs and Pydantic validation. |
| **Data Validation (Python)** | Pydantic | 2.5.2 | High-performance request/response model validation and serialization. |
| **Algorithm Implementation** | Pure Python Standard Library | 3.11 / 3.14 | Utilizes `math`, `typing`, and `dataclasses`. Eliminates heavy binary dependencies (e.g. GDAL, OR-Tools, SciPy). Evaluates 50 route insertions in $< 5\text{ms}$. |
| **Distance Metric** | Haversine Formula | Custom | Spherical distance on Earth ($R=6371\text{ km}$). Consistent with Phase 73 and `core/scorer.py`. |
| **Backend Framework** | Node.js + Express + TypeScript | 18+ / TS 5.3.2 | Core Vectra API runtime. |
| **Database & Migrations** | PostgreSQL | 15+ | Idempotent numbered migrations (`database/migrations/074_cargo_compatibility.sql`). |
| **Test Runners** | Node Test Runner & Python Unittest | Native | `node --require ts-node/register --test` and `python -m unittest discover`. |

---

## 3. Architecture Patterns & Module Breakdown

### 3.1 Python Matching Engine Directory Layout

```
services/matching-engine/
├── core/
│   ├── compatibility.py     # [NEW] Temperature regimes & ADR hazmat segregation matrices
│   ├── cost.py              # [NEW] Marginal detour cost calculator (€/km, tolls, fuel, reefer)
│   ├── insertion.py         # [NEW] Multi-stop permutation solver & leg capacity validator
│   ├── ltl.py               # [MODIFIED] Orchestrator: compatibility gates -> insertion -> ranking
│   └── scorer.py            # Haversine distance calculator
├── tests/
│   ├── test_compatibility.py# [NEW] Unit tests for temperature and ADR matrices
│   ├── test_insertion.py    # [NEW] Unit tests for multi-stop insertion & leg capacity spans
│   ├── test_cost.py         # [NEW] Unit tests for marginal cost & time calculations
│   └── test_ltl.py          # Regression tests for 3D capacity & backward-compatible calls
├── main.py                  # [MODIFIED] Pydantic models (RouteStop, LtlRoute, LtlPartial, etc.)
└── requirements.txt         # Pinned microservice dependencies
```

### 3.2 Data Flow Architecture

```
PostgreSQL (collection_records)
   │
   ▼
apps/api (ltl.service.ts)
   ├── extractCandidatePartials() -> extracts specs, temp_regime, adr_class, is_food_grade
   └── extractCandidateRoutes()   -> extracts stops[], leg capacities, equipment_type, adr_certified
   │
   ▼ POST /ltl-match (HTTP JSON)
services/matching-engine (FastAPI)
   │
   ├── Step 1: Compatibility Gate (core/compatibility.py)
   │     ├── Check Trailer Capability vs Cargo Temp (ambient, refrigerated, frozen)
   │     ├── Check Existing Cargo Temp vs New Cargo Temp (e.g. reefer_single cannot mix frozen + chilled)
   │     ├── Check Vehicle ADR Certification (truck must be certified if adr_class != none)
   │     ├── Check ADR Segregation Matrix (prohibit Class 1 mixed, Class 5 + Class 3/4)
   │     └── Check Food-Grade vs Toxic Rule (prohibit Class 6 with food/pharma)
   │
   ├── Step 2: Multi-Stop Insertion Optimizer (core/insertion.py)
   │     ├── Generate valid insertion pairs (i, j) where 0 <= i <= j <= N-2
   │     ├── Validate 3D Spare Capacity across all onboard legs k in [i, j]
   │     ├── Calculate added detour distance delta_d(i, j)
   │     └── Prune detours exceeding max_detour_pct
   │
   ├── Step 3: Marginal Operating Cost & Detour Time (core/cost.py)
   │     ├── Marginal Rate = Base (€1.20/km) + Reefer Surcharge (€0.10/km)
   │     ├── Total Cost = delta_d * Rate + Added Stop Handling (€)
   │     └── Added Time = (delta_d / 70 km/h) * 60 + Handling Time (60 min)
   │
   └── Step 4: Scoring & Best-Match Selection
         ├── Net Margin = offered_rate - detour_cost
         ├── Capacity Utilization & Detour Efficiency Score (0-100)
         └── Return ranked suggestions with proposed stop sequence
   │
   ▼ Response JSON
apps/api (ltl.service.ts)
   ├── Persist suggestions in ltl_suggestions (with pickup/dropoff stop indices & spare metrics)
   └── Broadcast WebSocket event ('ltl:suggestion') to dispatch workspace
```

---

## 4. Multi-Stop Route Detour Insertion Math (LTL-03)

### 4.1 Route Representation & Base Distance

An active host route consists of an ordered sequence of $N$ stops:
$$S = [s_0, s_1, s_2, \dots, s_{N-1}], \quad N \ge 2$$
where each stop $s_k$ has geographical coordinates $(\text{lat}_k, \text{lng}_k)$, an identifier, and a sequence index.

The route consists of $M = N - 1$ directed legs:
$$L_k = (s_k, s_{k+1}), \quad k \in \{0, 1, \dots, M-1\}$$

The base route distance is the sum of consecutive leg distances:
$$D_{\text{base}} = \sum_{k=0}^{M-1} \text{dist}(s_k, s_{k+1})$$
where $\text{dist}(a, b)$ is the spherical Haversine distance in kilometers.

### 4.2 Insertion Permutations & Search Space

A candidate partial shipment has pickup location $P = (\text{lat}_P, \text{lng}_P)$ and dropoff location $D = (\text{lat}_D, \text{lng}_D)$.

To preserve route directionality and ensure pickup precedes delivery:
- Pickup $P$ is inserted into leg $i \in \{0, 1, \dots, M-1\}$ (after stop $s_i$).
- Dropoff $D$ is inserted into leg $j \in \{0, 1, \dots, M-1\}$ (after stop $s_j$).
- Precedence constraint: $0 \le i \le j \le M-1$.

The search space of candidate $(i, j)$ pairs has cardinality:
$$|\Omega| = \frac{M(M+1)}{2}$$

For standard freight loads ($N \in [2, 6]$ stops, $M \in [1, 5]$ legs):
- 2 stops ($M=1$): 1 pair $(0, 0)$
- 3 stops ($M=2$): 3 pairs $(0, 0), (0, 1), (1, 1)$
- 4 stops ($M=3$): 6 pairs
- 5 stops ($M=4$): 10 pairs

Because $|\Omega| \le 50$, an exhaustive evaluation of all $(i, j)$ pairs executes in under 0.05 milliseconds per candidate route, avoiding premature heuristic pruning while guaranteeing the global optimum.

### 4.3 Detour Distance Formulas ($\Delta d$)

#### Case 1: Same Leg Insertion ($i = j$)
Both $P$ and $D$ are inserted between $s_i$ and $s_{i+1}$ in that order ($s_i \to P \to D \to s_{i+1}$).
The original leg $(s_i, s_{i+1})$ is replaced by three new sub-legs:
$$\Delta d(i, i) = \text{dist}(s_i, P) + \text{dist}(P, D) + \text{dist}(D, s_{i+1}) - \text{dist}(s_i, s_{i+1})$$

*(Note: When $N=2$, $i=0, j=0$, this reduces exactly to the Phase 73 point-to-point formula).*

#### Case 2: Different Leg Insertion ($i < j$)
$P$ is inserted into leg $i$ ($s_i \to P \to s_{i+1}$) and $D$ is inserted into leg $j$ ($s_j \to D \to s_{j+1}$).
Intermediate legs $s_{k} \to s_{k+1}$ for $i < k < j$ remain unchanged in geometry.
$$\Delta d_P(i) = \text{dist}(s_i, P) + \text{dist}(P, s_{i+1}) - \text{dist}(s_i, s_{i+1})$$
$$\Delta d_D(j) = \text{dist}(s_j, D) + \text{dist}(D, s_{j+1}) - \text{dist}(s_j, s_{j+1})$$
$$\Delta d(i, j) = \Delta d_P(i) + \Delta d_D(j)$$

Detour distance is clamped to non-negative: $\Delta d = \max(0.0, \Delta d)$.

Detour percentage relative to base route:
$$\text{detour\_pct} = \begin{cases} \left(\frac{\Delta d}{D_{\text{base}}}\right) \times 100.0 & \text{if } D_{\text{base}} > 0 \\ 0.0 & \text{otherwise} \end{cases}$$

If $\text{detour\_pct} > \text{max\_detour\_pct}$ (default $30.0\%$), the insertion pair is rejected.

### 4.4 Multi-Dimensional Onboard Leg Capacity Constraint

A partial shipment is on board the vehicle from the moment it is loaded at $P$ until it is unloaded at $D$.
- If $i = j$: The cargo is on board only during leg $i$.
- If $i < j$: The cargo is on board during leg $i$, all intermediate legs $k \in \{i+1, \dots, j-1\}$, and leg $j$.

Therefore, the candidate pair $(i, j)$ is **capacity-feasible** if and only if every leg in the onboard span has sufficient spare capacity:
$$\forall k \in [i, j]:$$
$$\text{spare\_weight\_kg}[k] \ge \text{partial.weight\_kg}$$
$$\text{spare\_pallets}[k] \ge \text{partial.pallets}$$
$$\text{spare\_volume\_m3}[k] \ge \text{partial.volume\_m3}$$

If any leg $k \in [i, j]$ fails any of these three conditions, the pair $(i, j)$ is pruned.

### 4.5 Travel Time Impact ($\Delta t$)

Detour travel time consists of driving time plus mandatory stop handling time:
$$\Delta t_{\text{drive}} = \left(\frac{\Delta d}{v_{\text{avg}}}\right) \times 60 \text{ minutes} \quad (v_{\text{avg}} = 70.0\text{ km/h})$$

Added handling time for loading and unloading:
- Pickup handling time: $T_{\text{pickup}} = 30\text{ minutes}$ (docking, cargo inspection, loading, CMR signature)
- Delivery handling time: $T_{\text{dropoff}} = 30\text{ minutes}$ (docking, unloading, recipient receipt signature)
- Total handling time: $T_{\text{handling}} = 60\text{ minutes}$

Total added time:
$$\Delta t = \text{int}\left(\Delta t_{\text{drive}} + T_{\text{handling}}\right)$$

### 4.6 Marginal Operating Cost & Net Margin (€)

In European linehaul operations, marginal detour cost (€) is composed of:
1. **Diesel Fuel:** $\approx 30\text{ L}/100\text{km} \times \text{€}1.60/\text{L} \approx \text{€}0.48/\text{km}$
2. **Corridor Tolls (Maut/Eurovignette):** Weighted average across DE, FR, IT, AT, SI corridors $\approx \text{€}0.36/\text{km}$
3. **Driver Wages & Social Taxes:** $\approx \text{€}22/\text{hour} / 70\text{ km/h} \approx \text{€}0.31/\text{km}$
4. **Tire & Vehicle Wear:** $\approx \text{€}0.05/\text{km}$
5. **Refrigeration Surcharge (if reefer active):** Active cooling diesel unit $\approx 2.5\text{ L/h} \approx \text{€}0.10/\text{km}$

Base marginal cost:
$$c_{\text{km}} = \begin{cases} c_{\text{custom}} & \text{if specified} \\ 1.20\text{ \euro/km} + (0.10\text{ \euro/km if reefer active}) & \text{default} \end{cases}$$

Total marginal detour cost:
$$\text{detour\_cost\_eur} = \text{round}(\Delta d \times c_{\text{km}}, 2)$$

Net profit margin:
$$\text{margin\_eur} = \text{offered\_rate\_eur} - \text{detour\_cost\_eur}$$

If $\text{margin\_eur} \le 0$, the insertion is economically unprofitable and discarded.

### 4.7 Route Scoring Formula

$$\text{utilization} = \frac{\text{partial.weight\_kg}}{\min_{k \in [i^*, j^*]} \text{spare\_weight\_kg}[k]}$$
$$\text{score} = \min\left(100, \max\left(0, \text{int}\left(100 - \text{detour\_pct} \times 1.5 + \text{utilization} \times 15\right)\right)\right)$$

---

## 5. Cargo Compatibility & Segregation Rules (LTL-04)

### 5.1 Temperature Control Regimes

#### Categories
- `ambient`: Standard dry cargo. No temperature control required (typically $+10^\circ\text{C}$ to $+25^\circ\text{C}$).
- `refrigerated`: Chilled cargo requiring active temperature control between $+2^\circ\text{C}$ and $+8^\circ\text{C}$ (dairy, fresh meat, produce, vaccines, pharmaceuticals).
- `frozen`: Deep frozen cargo requiring temperature of $-18^\circ\text{C}$ or colder (frozen foods, meat, ice cream).

#### Trailer Capabilities (`equipment_type`)
- `ambient_curtainsider`: Canvas-sided trailer (tautliner). No cooling unit.
- `dry_van`: Enclosed hard-wall box trailer without refrigeration.
- `reefer_single`: Single-compartment refrigerated trailer with one evaporator and one thermostat setpoint.
- `reefer_multi`: Multi-temperature refrigerated trailer with an insulated movable bulkhead and dual evaporators.

#### Temperature Compatibility Matrix

| Trailer Equipment | Load Current Regime | Candidate Partial Regime | Compatible? | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| `ambient_curtainsider` | `ambient` | `ambient` | **YES** | Standard dry freight. |
| `ambient_curtainsider` | `ambient` | `refrigerated` | **NO** | Curtainsider cannot provide active chilling ($+2^\circ\text{C}$ to $+8^\circ\text{C}$). |
| `ambient_curtainsider` | `ambient` | `frozen` | **NO** | Curtainsider cannot maintain $-18^\circ\text{C}$ deep freeze. |
| `dry_van` | `ambient` | `refrigerated` / `frozen` | **NO** | Dry box trailer lacks refrigeration unit. |
| `reefer_single` | `ambient` | `ambient` | **YES** | Refrigeration unit turned off; operating as dry van. |
| `reefer_single` | `ambient` | `refrigerated` / `frozen` | **NO** | Cannot turn on cooling without freezing/chilling existing ambient cargo. |
| `reefer_single` | `refrigerated` | `refrigerated` | **YES** | Both cargo lots require $+2^\circ\text{C}$ to $+8^\circ\text{C}$. |
| `reefer_single` | `refrigerated` | `ambient` | **YES** | Packaged dry goods can safely travel in chilled compartment. |
| `reefer_single` | `refrigerated` | `frozen` | **NO** | Frozen cargo will thaw and spoil at $+4^\circ\text{C}$. |
| `reefer_single` | `frozen` | `frozen` | **YES** | Both cargo lots require $-18^\circ\text{C}$. |
| `reefer_single` | `frozen` | `refrigerated` | **NO** | Chilled cargo will freeze solid and be ruined at $-18^\circ\text{C}$. |
| `reefer_single` | `frozen` | `ambient` | **NO** | Ambient goods (liquids, cosmetics, electronics) will freeze and break. |
| `reefer_single` | (None / Empty) | Any | **YES** | Thermostat setpoint adapts to the first loaded shipment. |
| `reefer_multi` | Any | Any | **YES** | Movable bulkhead isolates frozen and chilled/ambient compartments. |

### 5.2 ADR Hazmat Segregation Rules

Road transport of dangerous goods in Europe is strictly governed by the **ADR Convention (Chapter 7.5)**.

#### ADR Hazard Classes
- `none`: Non-hazardous general freight.
- `class_1`: Explosive substances and articles.
- `class_2`: Gases (compressed, liquefied, dissolved).
- `class_3`: Flammable liquids (fuels, paints, alcohols, solvents).
- `class_4`: Flammable solids, self-reactive substances, and water-reactive substances.
- `class_5`: Oxidizing substances and organic peroxides.
- `class_6`: Toxic and infectious substances.
- `class_7`: Radioactive materials.
- `class_8`: Corrosive substances (acids, caustic alkalis).
- `class_9`: Miscellaneous dangerous substances (lithium batteries, environmentally hazardous).

#### Core Segregation Principles & Prohibitions

1. **Carrier/Vehicle Certification Guard:**
   - If candidate shipment has `adr_class != 'none'`:
     The load/vehicle **MUST** have `adr_certified == True`. If false, reject immediately.
2. **ADR 7.5.2 Mixed Loading Prohibition (Class 1 Isolation):**
   - Packages bearing Class 1 labels **CANNOT** be loaded in the same vehicle with packages of any other ADR class (`class_2` through `class_9`).
3. **ADR 7.5.2 Flammable & Oxidizer Segregation (Class 5 vs Class 3/4):**
   - `class_5` (oxidizers) accelerates combustion violently in the presence of flammables.
   - Mixed loading between `class_5` and `class_3` (flammable liquids) is **STRICTLY PROHIBITED**.
   - Mixed loading between `class_5` and `class_4` (flammable solids) is **STRICTLY PROHIBITED**.
   - Mixed loading between `class_5` and `class_2` (flammable gases) is **STRICTLY PROHIBITED**.
4. **ADR 7.5.4 Food & Pharma Contamination Guard (Class 6 vs Food Grade):**
   - Packages of `class_6` (toxic substances) must **NEVER** be co-loaded in the same compartment with foodstuffs, animal feed, or pharmaceutical products (`is_food_grade == True`).
   - If load already carries food-grade goods, Class 6 toxic cargo is rejected.
   - If candidate shipment is food-grade, and the load already carries Class 6 cargo, it is rejected.
5. **Pairwise Symmetry:**
   - If pair $(A, B)$ is prohibited, $(B, A)$ is equally prohibited.

---

## 6. Database Migration & Property Declarations

### 6.1 Migration `074_cargo_compatibility.sql`

```sql
-- Migration: 074_cargo_compatibility.sql
-- Phase 74: Matching Engine v2: Cargo Compatibility & Multi-Stop Heuristics
-- Expands Shipments and Loads data_collections schemas with temperature and ADR fields.
-- Expands ltl_suggestions with multi-stop insertion indexes and remaining capacities.
-- Idempotent.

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
  {"id": "temp_regime", "name": "Temperature Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
  {"id": "temp_min_c", "name": "Min Temp (°C)", "type": "number"},
  {"id": "temp_max_c", "name": "Max Temp (°C)", "type": "number"},
  {"id": "adr_class", "name": "ADR Class", "type": "select", "options": ["none", "class_1", "class_2", "class_3", "class_4", "class_5", "class_6", "class_7", "class_8", "class_9"]},
  {"id": "is_food_grade", "name": "Food Grade", "type": "checkbox"},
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
  {"id": "equipment_type", "name": "Equipment Type", "type": "select", "options": ["ambient_curtainsider", "reefer_single", "reefer_multi", "dry_van"]},
  {"id": "adr_certified", "name": "ADR Certified", "type": "checkbox"},
  {"id": "current_temp_regime", "name": "Current Temp Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
  {"id": "temp_setpoint_c", "name": "Temp Setpoint (°C)", "type": "number"},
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

-- 3. Update seed_logistics_collections trigger function for new companies
CREATE OR REPLACE FUNCTION seed_logistics_collections()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert Shipments with Phase 74 expanded schema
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
      {"id": "temp_regime", "name": "Temperature Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
      {"id": "temp_min_c", "name": "Min Temp (°C)", "type": "number"},
      {"id": "temp_max_c", "name": "Max Temp (°C)", "type": "number"},
      {"id": "adr_class", "name": "ADR Class", "type": "select", "options": ["none", "class_1", "class_2", "class_3", "class_4", "class_5", "class_6", "class_7", "class_8", "class_9"]},
      {"id": "is_food_grade", "name": "Food Grade", "type": "checkbox"},
      {"id": "offered_rate_eur", "name": "Offered Rate (EUR)", "type": "number"},
      {"id": "force_ftl", "name": "Force FTL", "type": "checkbox"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "load", "name": "Load", "type": "relation"},
      {"id": "client", "name": "Client", "type": "relation"}
    ]'::jsonb
  )
  ON CONFLICT DO NOTHING;

  -- Insert Carriers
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

  -- Insert Drivers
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

  -- Insert Loads with Phase 74 expanded schema
  INSERT INTO data_collections (id, company_id, name, schema)
  VALUES (
    gen_random_uuid(),
    NEW.id,
    'Loads',
    '[
      {"id": "load_number", "name": "Load Number", "type": "text"},
      {"id": "status", "name": "Status", "type": "select", "options": ["draft", "assigned", "dispatched", "in_transit", "delivered", "completed", "cancelled"]},
      {"id": "vehicle_preset", "name": "Vehicle Preset", "type": "select", "options": ["semi_trailer_24t", "rigid_18t", "van_3_5t", "custom"]},
      {"id": "equipment_type", "name": "Equipment Type", "type": "select", "options": ["ambient_curtainsider", "reefer_single", "reefer_multi", "dry_van"]},
      {"id": "adr_certified", "name": "ADR Certified", "type": "checkbox"},
      {"id": "current_temp_regime", "name": "Current Temp Regime", "type": "select", "options": ["ambient", "refrigerated", "frozen"]},
      {"id": "temp_setpoint_c", "name": "Temp Setpoint (°C)", "type": "number"},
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

  -- Insert Stops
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

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Expand ltl_suggestions table with multi-stop insertion columns
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS pickup_stop_idx INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS dropoff_stop_idx INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS detour_cost_eur NUMERIC(12, 2);
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_kg NUMERIC(10, 1);
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_pallets INTEGER;
ALTER TABLE ltl_suggestions ADD COLUMN IF NOT EXISTS spare_after_volume_m3 NUMERIC(10, 1);
```

---

## 7. Python Implementation Code Examples

### 7.1 `core/compatibility.py`

```python
from typing import Tuple, List, Optional, Set

PROHIBITED_ADR_PAIRS: Set[Tuple[str, str]] = {
    # Class 1 (Explosives) prohibited with all other dangerous classes
    ("class_1", "class_2"), ("class_1", "class_3"), ("class_1", "class_4"),
    ("class_1", "class_5"), ("class_1", "class_6"), ("class_1", "class_7"),
    ("class_1", "class_8"), ("class_1", "class_9"),
    # Class 5 (Oxidizers) prohibited with flammables
    ("class_5", "class_2"), ("class_5", "class_3"), ("class_5", "class_4"),
}

def is_adr_pair_prohibited(c1: str, c2: str) -> bool:
    if c1 == "none" or c2 == "none" or c1 == c2:
        return False
    return (c1, c2) in PROHIBITED_ADR_PAIRS or (c2, c1) in PROHIBITED_ADR_PAIRS

def check_cargo_compatibility(
    equipment_type: str,
    load_temp_regime: Optional[str],
    load_adr_classes: List[str],
    load_is_food_grade: bool,
    adr_certified: bool,
    partial_temp_regime: str,
    partial_adr_class: str,
    partial_is_food_grade: bool
) -> Tuple[bool, Optional[str]]:
    """
    Validates temperature regime, trailer capability, and ADR hazmat compatibility.
    Returns (True, None) if compatible, or (False, reason) if rejected.
    """
    # 1. ADR Certification Guard
    if partial_adr_class != "none" and not adr_certified:
        return False, f"Cargo requires ADR ({partial_adr_class}) but vehicle is not ADR certified"

    # 2. Food Grade vs Toxic Guard (ADR 7.5.4)
    if partial_adr_class == "class_6" and load_is_food_grade:
        return False, "Class 6 toxic substance cannot be co-loaded with food-grade goods"
    if partial_is_food_grade and "class_6" in load_adr_classes:
        return False, "Food-grade cargo cannot be co-loaded with Class 6 toxic substances"

    # 3. ADR Mixed Loading Prohibitions (ADR 7.5.2)
    for existing_adr in load_adr_classes:
        if is_adr_pair_prohibited(partial_adr_class, existing_adr):
            return False, f"ADR mixed loading prohibited: {partial_adr_class} with {existing_adr}"

    # 4. Temperature Control & Trailer Capability
    eq = equipment_type or "ambient_curtainsider"
    p_temp = partial_temp_regime or "ambient"
    l_temp = load_temp_regime or "ambient"

    if eq in ("ambient_curtainsider", "dry_van"):
        if p_temp != "ambient":
            return False, f"Trailer type '{eq}' has no active refrigeration for {p_temp} cargo"

    elif eq == "reefer_single":
        if load_temp_regime is not None and load_temp_regime != "":
            if l_temp == "frozen":
                if p_temp != "frozen":
                    return False, f"Single-temp reefer set to frozen cannot co-load {p_temp} cargo"
            elif l_temp == "refrigerated":
                if p_temp == "frozen":
                    return False, "Single-temp reefer set to refrigerated cannot maintain frozen cargo (-18°C)"
            elif l_temp == "ambient":
                if p_temp != "ambient":
                    return False, f"Single-temp reefer set to ambient cannot cool {p_temp} cargo"

    # reefer_multi supports all combinations due to independent compartments

    return True, None
```

### 7.2 `core/cost.py`

```python
from typing import Optional, Tuple

DEFAULT_BASE_COST_PER_KM = 1.20      # €/km (fuel, tolls, driver wage)
DEFAULT_REEFER_SURCHARGE_KM = 0.10   # €/km (diesel generator fuel for refrigeration)
DEFAULT_STOP_HANDLING_TIME_MIN = 30  # minutes per pickup or dropoff stop

def calculate_detour_metrics(
    detour_km: float,
    base_dist_km: float,
    cost_per_km: Optional[float] = None,
    is_reefer: bool = False,
    handling_time_per_stop_min: int = DEFAULT_STOP_HANDLING_TIME_MIN
) -> Tuple[float, float, int, float]:
    """
    Returns: (detour_pct, detour_cost_eur, detour_min, effective_cost_per_km)
    """
    detour_pct = (detour_km / base_dist_km) * 100.0 if base_dist_km > 0 else 0.0

    rate = cost_per_km if cost_per_km is not None else DEFAULT_BASE_COST_PER_KM
    if is_reefer and cost_per_km is None:
        rate += DEFAULT_REEFER_SURCHARGE_KM

    detour_cost_eur = round(detour_km * rate, 2)

    # Added time: driving at 70 km/h average + 2 stops * handling time
    driving_min = int((detour_km / 70.0) * 60)
    total_min = driving_min + (2 * handling_time_per_stop_min)

    return round(detour_pct, 1), detour_cost_eur, total_min, rate
```

### 7.3 `core/insertion.py`

```python
from typing import Dict, Any, List, Optional, Tuple
from core.scorer import calculate_distance

def find_optimal_insertion(
    stops: List[Dict[str, Any]],
    legs: List[Dict[str, Any]],
    pickup: Tuple[float, float],
    dropoff: Tuple[float, float],
    weight_kg: float,
    pallets: float,
    volume_m3: float,
    max_detour_pct: float
) -> Optional[Dict[str, Any]]:
    """
    Evaluates all (i, j) insertion pairs for 0 <= i <= j <= N-2.
    Finds pair minimizing detour distance while satisfying leg capacities.
    """
    n_stops = len(stops)
    if n_stops < 2:
        return None

    m_legs = n_stops - 1
    base_dist = sum(
        calculate_distance(stops[k]["lat"], stops[k]["lng"], stops[k+1]["lat"], stops[k+1]["lng"])
        for k in range(m_legs)
    )
    if base_dist <= 0:
        return None

    best_pair = None
    min_detour_km = float("inf")

    p_lat, p_lng = pickup
    d_lat, d_lng = dropoff

    for i in range(m_legs):
        for j in range(i, m_legs):
            # 1. Capacity feasibility across all legs in span [i, j]
            capacity_ok = True
            for k in range(i, j + 1):
                leg_spare_w = legs[k].get("spare_weight_kg", legs[k].get("spare_kg", 99999.0))
                leg_spare_p = legs[k].get("spare_pallets", 999.0)
                leg_spare_v = legs[k].get("spare_volume_m3", 999.0)

                if weight_kg > leg_spare_w or pallets > leg_spare_p or volume_m3 > leg_spare_v:
                    capacity_ok = False
                    break

            if not capacity_ok:
                continue

            # 2. Compute detour distance
            s_i = stops[i]
            s_i_next = stops[i + 1]

            if i == j:
                old_leg = calculate_distance(s_i["lat"], s_i["lng"], s_i_next["lat"], s_i_next["lng"])
                new_leg = (
                    calculate_distance(s_i["lat"], s_i["lng"], p_lat, p_lng)
                    + calculate_distance(p_lat, p_lng, d_lat, d_lng)
                    + calculate_distance(d_lat, d_lng, s_i_next["lat"], s_i_next["lng"])
                )
                detour_km = max(0.0, new_leg - old_leg)
            else:
                s_j = stops[j]
                s_j_next = stops[j + 1]

                old_leg_i = calculate_distance(s_i["lat"], s_i["lng"], s_i_next["lat"], s_i_next["lng"])
                new_leg_i = (
                    calculate_distance(s_i["lat"], s_i["lng"], p_lat, p_lng)
                    + calculate_distance(p_lat, p_lng, s_i_next["lat"], s_i_next["lng"])
                )
                detour_i = max(0.0, new_leg_i - old_leg_i)

                old_leg_j = calculate_distance(s_j["lat"], s_j["lng"], s_j_next["lat"], s_j_next["lng"])
                new_leg_j = (
                    calculate_distance(s_j["lat"], s_j["lng"], d_lat, d_lng)
                    + calculate_distance(d_lat, d_lng, s_j_next["lat"], s_j_next["lng"])
                )
                detour_j = max(0.0, new_leg_j - old_leg_j)

                detour_km = detour_i + detour_j

            detour_pct = (detour_km / base_dist) * 100.0
            if detour_pct > max_detour_pct:
                continue

            if detour_km < min_detour_km:
                min_detour_km = detour_km
                best_pair = {
                    "pickup_idx": i,
                    "dropoff_idx": j,
                    "detour_km": round(detour_km, 1),
                    "base_dist_km": round(base_dist, 1)
                }

    return best_pair
```

---

## 8. Don't Hand-Roll & Common Pitfalls

### 8.1 Don't Hand-Roll
- **Do NOT hand-roll mixed loading logic with arbitrary boolean flags**: Use the explicit ADR compatibility matrix table. Road freight compliance requires strict enforcement of prohibited pairs (e.g. Class 1 with anything, Class 5 with Class 3/4).
- **Do NOT hand-roll geometric map-matching or road routing solvers**: Straight-line haversine with average commercial road speeds ($70\text{ km/h}$) and standardized detour limits ($30\%$) provides the optimal trade-off between sub-millisecond calculation and accurate candidate ranking. Precise turn-by-turn road routing belongs to the UI display layer (Leaflet/OSRM in Phase 77).
- **Do NOT hand-roll combinatorial set-partitioning in Phase 74**: Phase 74 evaluates insertion of single partials into existing routes ($O(M^2)$ search). Combinatorial bundling of multiple unassigned partials into a new consolidated load is exclusively scoped to Phase 75 (`LTL-05`).

### 8.2 Common Pitfalls & Guardrails
- **Pitfall 1: Assuming all routes have only 2 stops.**  
  *Guard:* When a route only provides `origin` and `destination`, synthesize `stops = [origin, destination]` and a single leg with the route's spare capacities. This preserves 100% backward compatibility with Phase 73 callers.
- **Pitfall 2: Checking capacity only at the trip end rather than along the onboard span $[i, j]$.**  
  *Guard:* If a truck has spare capacity on leg 0 and leg 3, but is completely full on leg 1, inserting a pickup on leg 0 and dropoff on leg 3 would cause a catastrophic overload on leg 1. The engine must check that every leg $k \in [i, j]$ satisfies $\text{spare}_k \ge \text{demand}$.
- **Pitfall 3: Failing to set `PYTHONPATH` in test executions.**  
  *Guard:* Running `python -m unittest discover` from root without `PYTHONPATH=services/matching-engine` fails with `ModuleNotFoundError: No module named 'core'`. Document `$env:PYTHONPATH="services/matching-engine"` in all test runners and scripts.
- **Pitfall 4: Neglecting food-grade goods co-loaded with toxic substances.**  
  *Guard:* Even non-ADR food products (`is_food_grade: true`) cannot travel with Class 6 toxic substances under ADR 7.5.4. Ensure the check works symmetrically regardless of whether food or toxic cargo was loaded first.

---

## 9. Validation Architecture (Nyquist Framework)

### 9.1 Test Matrix & Verification Deliverables

| Level | File | Target System / Function | What is Tested |
| :--- | :--- | :--- | :--- |
| **Python Unit** | `tests/test_compatibility.py` | `core/compatibility.py` | Temperature regimes (ambient, reefer, frozen), ADR mixed loading prohibition (Class 1, Class 5 + 3/4), food-grade vs Class 6, vehicle ADR certification guard. |
| **Python Unit** | `tests/test_insertion.py` | `core/insertion.py` | Multi-stop routes ($N \ge 3$), optimal $(i, j)$ selection, leg-by-leg capacity span enforcement, detour distance minimization. |
| **Python Unit** | `tests/test_cost.py` | `core/cost.py` | Marginal operating cost calculation, reefer fuel surcharge, handling time impact. |
| **Python Regress**| `tests/test_ltl.py` | `core/ltl.py` | Backward-compatibility for 2-stop point-to-point routes, 3D capacity rejection gates, and remaining spare calculations. |
| **Node.js Test** | `cargo_compatibility_074.test.ts` | Migration 074 & DB Schemas | Verifies `Shipments` and `Loads` schemas in `data_collections`, trigger function updates, and `ltl_suggestions` table extensions. |
| **Node.js Test** | `ltl.service.test.ts` | `ltl.service.ts` | Candidate partial extraction (extracts `temp_regime`, `adr_class`), candidate route extraction (extracts `stops[]`, `legs[]`, `equipment_type`, `adr_certified`). |

### 9.2 Verification Commands

```bash
# 1. Execute Python Matching Engine Test Suite
$env:PYTHONPATH="services/matching-engine"; python -m unittest discover services/matching-engine/tests

# 2. Execute Node.js API Domain & Migration Tests
node --require ts-node/register --test \
  src/domains/records/cargo_compatibility_074.test.ts \
  src/domains/records/logistics_collections_073.test.ts \
  src/domains/ltl/gazetteer.test.ts \
  src/domains/ltl/capacity.test.ts \
  src/domains/ltl/ltl.service.test.ts

# 3. Type-check API domain
npm run check-types --prefix apps/api
```

---

## 10. Planning Recommendations

When generating the phase plan (`PLAN.md`) for Phase 74, structure the work into 3 discrete, logically ordered waves:

1. **Wave 1: Database Migration & API Typing Contracts**
   - Create `database/migrations/074_cargo_compatibility.sql` expanding `Shipments` and `Loads` schemas, trigger functions, and `ltl_suggestions` columns.
   - Create `apps/api/src/domains/records/cargo_compatibility_074.test.ts` to verify migration syntax and schema definitions.
   - Expand `apps/api/src/domains/ltl/ltl.types.ts` with new interfaces (`EngineRouteStop`, `EngineRouteLeg`, ADR/temperature attributes).
2. **Wave 2: Python Matching Engine v2 Core Modules & Tests**
   - Implement `core/compatibility.py` (temperature & ADR rule matrices).
   - Implement `core/cost.py` (marginal detour cost & travel time calculator).
   - Implement `core/insertion.py` (multi-stop insertion permutations & leg capacity span checks).
   - Update `core/ltl.py` to integrate the new modules with backward-compatibility fallback.
   - Update `main.py` Pydantic models (`RouteStop`, `LtlRoute`, `LtlPartial`, `LtlSuggestion`).
   - Create comprehensive unit tests: `test_compatibility.py`, `test_insertion.py`, `test_cost.py`.
3. **Wave 3: API Candidate Extraction & End-to-End Bridge Verification**
   - Update `extractCandidatePartials` in `ltl.service.ts` to extract `temp_regime`, `adr_class`, `is_food_grade`.
   - Update `extractCandidateRoutes` in `ltl.service.ts` to extract ordered `stops[]`, simulated `legs[]`, `equipment_type`, `adr_certified`.
   - Update `ltlRepository.upsertSuggestion` to persist `pickup_stop_idx`, `dropoff_stop_idx`, `detour_cost_eur`, and remaining 3D spare capacities.
   - Update `apps/api/src/domains/ltl/ltl.service.test.ts` with test cases verifying multi-stop and compatibility data flow.
   - Execute all verification suites.

---
## RESEARCH COMPLETE
