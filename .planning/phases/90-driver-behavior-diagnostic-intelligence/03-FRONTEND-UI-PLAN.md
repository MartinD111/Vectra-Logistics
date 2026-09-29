---
wave: 3
depends_on: ["02-BACKEND-SERVICES-PLAN.md"]
files_modified:
  - apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx
  - apps/workspaces/src/components/fleet/FleetDiagnosticsView.tsx
  - apps/workspaces/src/lib/api/fleet.api.ts
  - apps/workspaces/src/lib/hooks/useFleet.ts
autonomous: true
---

# 03-FRONTEND-UI-PLAN

## Task 1: Update API Client and Hooks
Expose the new backend endpoints to the React frontend.

<read_first>
- `apps/workspaces/src/lib/api/fleet.api.ts`
- `apps/workspaces/src/lib/hooks/useFleet.ts`
</read_first>

<action>
1. In `apps/workspaces/src/lib/api/fleet.api.ts`:
   - Add `getDriverScorecard(driverId: string)` calling `/api/v1/fleet/drivers/${driverId}/scorecard`
   - Add `getVehicleDiagnostics(vehicleId: string)` calling `/api/v1/fleet/vehicles/${vehicleId}/diagnostics`
2. In `apps/workspaces/src/lib/hooks/useFleet.ts`:
   - Add `useDriverScorecard(driverId)` hook wrapping the API call.
   - Add `useVehicleDiagnostics(vehicleId)` hook.
</action>

<acceptance_criteria>
- `apps/workspaces/src/lib/api/fleet.api.ts` exports `getDriverScorecard`
- `apps/workspaces/src/lib/hooks/useFleet.ts` exports `useDriverScorecard`
</acceptance_criteria>

## Task 2: Fleet Telematics Block Vitals
Update the live vehicle drawer / markers to display the safety score and DTCs.

<read_first>
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`
</read_first>

<action>
In `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`:
1. In the `VehicleRow` component (or the drawer displaying vehicle details), consume the updated `TelematicsVehicle` data.
2. Display a new "Safety Score" badge. If score > 90 (Green), > 75 (Yellow), else (Red).
3. Display active DTC pills. Render `critical` DTCs with a red background and `warning` with yellow.
4. Render the `nextServiceDueKm` as a small tracker next to the odometer.
</action>

<acceptance_criteria>
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx` renders a Safety Score element
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx` renders DTC pills based on the `activeDtc` array
</acceptance_criteria>

## Task 3: Fleet Diagnostics & Safety View
Create a dedicated page/view for diagnostics.

<read_first>
- `apps/workspaces/src/components/fleet/FleetDiagnosticsView.tsx` (Will be created)
</read_first>

<action>
1. Create `apps/workspaces/src/components/fleet/FleetDiagnosticsView.tsx`
2. Add a leaderboard table component mapping over the fleet's drivers and rendering their `DriverSafetyScorecard` data (Score, Harsh Braking, Speeding, Acceleration).
3. Add a Maintenance Schedule table listing vehicles and their upcoming service milestones.
4. Export the component and ensure it is wired into the Workspace Sidebar or Fleet routing.
</action>

<acceptance_criteria>
- `apps/workspaces/src/components/fleet/FleetDiagnosticsView.tsx` is created
- The view renders a scorecard leaderboard and a maintenance schedule table
</acceptance_criteria>

## Requirements
SAFE-03, DIAG-03
