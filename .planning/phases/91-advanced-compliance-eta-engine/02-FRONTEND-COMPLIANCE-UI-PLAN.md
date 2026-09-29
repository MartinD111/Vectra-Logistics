---
wave: 2
depends_on: [ "01-BACKEND-COMPLIANCE-ETA-PLAN" ]
files_modified:
  - apps/workspaces/src/components/maps/LoadMarker.tsx
  - apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx
autonomous: true
---

# 02-FRONTEND-COMPLIANCE-UI-PLAN

## Task 1: Update Dispatch Map Drawer with Tachograph Badges
Surface live driver card and tachograph mode details inside the vehicle drawer.

<read_first>
- `apps/workspaces/src/components/maps/LoadMarker.tsx`
- `.planning/phases/91-advanced-compliance-eta-engine/91-CONTEXT.md`
</read_first>

<action>
1. Edit `LoadMarker.tsx` where the `Drawer` or popup displays vehicle details.
2. Under the driver/vehicle vitals section, render a **Tachograph State Badge**:
   - If `tachograph_mode === 'rest'`, render a Blue/Indigo pill ("Rest").
   - If `'drive'`, render an Emerald pill ("Drive").
   - If `'work'`, render an Amber pill ("Work").
   - If `'available'`, render a Gray pill ("Available").
3. Render a **Driver Card Indicator**:
   - If `driver_card_present === true`, display a green checkmark pill with the ID `Card: [driver_card_id]`.
   - If `driver_card_present === false` and `speed_kmh > 5`, render a flashing red pill `Missing Driver Card!`.
</action>

## Task 2: Expose Dynamic ETA and AETR Rest Breakdown
Enhance the ETA display to clearly communicate regulatory rest delays.

<read_first>
- `apps/workspaces/src/components/maps/LoadMarker.tsx`
- `apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`
</read_first>

<action>
1. In `LoadMarker.tsx` (active load context) and `FleetTelematicsBlock.tsx` (dashboard vehicle cards), locate the ETA rendering logic.
2. If the load/vehicle has `props.calculated_eta` and `props.eta_aetr_delay_min > 0`:
   - Display the new dynamic ETA (formatting the timestamp).
   - Beside or below the ETA, render an informational badge or tooltip (e.g., `<Badge variant="warning">+45m AETR Rest factored in</Badge>`).
   - Show `props.eta_rest_explanation` inside a tooltip or secondary text line for detailed context to the dispatcher.
</action>
