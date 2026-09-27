# Vectra LTL Consolidation & Optimization Operational Playbook

## 1. Overview & Core Principles

The Vectra LTL (Less-Than-Truckload) Consolidation Engine maximizes fleet utilization and profit margin by algorithmically matching unassigned partial shipments with active linehaul routes and assembling multi-shipment consolidated loads.

Key capabilities:
- **Detour Insertion Scanner**: Evaluates intermediate waypoint insertions into existing routes with real-time detour kilometers, added driving time, fuel/toll marginal costs, and net margin calculation.
- **Multi-Shipment Freight Bundler**: Employs combinatorial optimization to bundle 2–5 unassigned partial shipments into new consolidated multi-stop trips along shared transport corridors.
- **Dynamic Multi-Dimensional Capacity**: Simulates route leg capacities across payload weight (up to 24,000 kg), Euro-pallet slots (up to 33 EUR-pallets), and volumetric capacity (up to 90 m³).
- **Credit-Risk Semaphore Guard**: Enforces strict financial checks against client credit limits at the API level (HTTP 403 Forbidden) before any load or shipment assignment can be committed.

---

## 2. Capacity Constraints & Leg Simulation

Vehicle capacity is multi-dimensional and non-uniform across transit legs:
- **Semi-Trailer (Default)**: Max 24,000 kg, 33 Pallets, 90.0 m³
- **Rigid 18t**: Max 10,000 kg, 18 Pallets, 45.0 m³
- **Van 3.5t**: Max 1,200 kg, 4 Pallets, 14.0 m³

### Bottleneck Leg Calculation
A load is only legal if **all** intermediate legs remain within capacity limits. For example, if a pickup occurs at Stop 1 and another at Stop 2 before Delivery 1 at Stop 3, the trailer onboard weight on Leg 2 (Stop 2 → Stop 3) is the sum of both pickups. The system automatically rejects suggestions or bundles that cause intermediate overload, even if the final destination leg is empty.

### Cargo Compatibility & Segregation
- **Temperature Regimes**: Ambient, Refrigerated (Chilled), Frozen. Cargo of differing incompatible regimes cannot be co-loaded in a single-compartment vehicle.
- **ADR Hazmat**: Regulated dangerous goods require driver certification and compatible hazard classes; ADR shipments cannot co-load with foodstuffs.
- **Food-Grade Standard**: Food-grade cargo prohibits concurrent transport of industrial chemicals or toxic contaminants.

---

## 3. Resolving Credit-Risk Semaphore Blocks

Vectra enforces financial safety: **Dispatchers must never be able to assign a load to a client who is over their credit limit or has delinquent payment status.**

### Symptoms of a Block
- The LTL Consolidation Hub or Dispatch Board displays a **Red Semaphore** badge (`Blocked / Credit Hold`).
- Attempting to commit the suggestion or bundle triggers an immediate **HTTP 403 Forbidden** with error code `CREDIT_LIMIT_EXCEEDED`.

### Unblocking Procedure
1. Navigate to the **CRM Workspaces Module** (`/crm` or client profile in a new tab).
2. Review the client's current outstanding balance against their authorized credit limit.
3. If outstanding invoices are paid or approved by Finance/Risk management, update the client's status or increase the authorized credit limit in their profile.
4. Return to the Dispatch Hub and re-scan (`POST /api/v1/ltl/scan`). The semaphore will turn **Green**, permitting 1-click assignment.

---

## 4. Operational Dispatch Workflow

### Step 1: Scan for Suggestions & Bundles
1. Open the `/dispatch` dashboard.
2. In the top toolbar, click **Consolidation Hub** to open the side drawer.
3. Click **Scan Corridor** to trigger a real-time matching engine run across active routes and unassigned partials.

### Step 2: Route Preview & Waypoint Verification
1. Click **Preview Route** on any ranked suggestion or bundle.
2. The main Leaflet map highlights the base route (blue dashed) vs. the proposed consolidated route (purple solid) with numbered waypoint markers.
3. Verify the detour kilometers, added driving time, and net margin (€).
4. In the Stop Sequence Editor, reorder waypoints if necessary to accommodate depot opening hours or driver rest breaks (ensuring pickups precede deliveries).

### Step 3: 1-Click Commit to Dispatch
1. Click **Commit to Dispatch**.
2. The backend executes an atomic transaction:
   - Updates the target `Loads` record.
   - Creates sequential `Stops` records with explicit pickup/delivery indices.
   - Links the partial `Shipments` collection records.
   - Emits a durable outbox event `dispatch.ltl.consolidated` for telematics, carrier EDI, and notifications.
3. The load appears in the active dispatch board ready for carrier tendering or telematics dispatch.
