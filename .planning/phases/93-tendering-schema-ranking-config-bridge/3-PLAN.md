---
wave: 3
depends_on:
  - wave: 2
files_modified:
  - "apps/workspaces/src/lib/api/tendering.api.ts"
  - "apps/workspaces/src/components/tendering/RankingPresetSelector.tsx"
  - "apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx"
autonomous: true
---

# Phase 93 - Wave 3: Frontend Config & Bridge

## requirements
- RANK-01
- RANK-02
- CORE-02

## must_haves
- Dispatcher must be able to select ranking presets.
- Presets must use Tailwind CSS colors (`bg-blue-500/10` for Balanced, `emerald` for Cost, `purple` for Reliability, `amber` for Speed).
- Payload to start waterfall must include the preset and custom weights.

<task>
  <action>
    Update `apps/workspaces/src/lib/api/tendering.api.ts`.
    Add `rankingPreset?: string` and `rankingWeights?: { weight_on_time: number; weight_acceptance: number; weight_cost: number }` to the payload type of `startWaterfall` and include them in the POST request to `/api/v1/tendering/loads/:loadId/waterfall-start`.
  </action>
  <read_first>
    - apps/workspaces/src/lib/api/tendering.api.ts
  </read_first>
  <acceptance_criteria>
    - `grep -q "rankingPreset" apps/workspaces/src/lib/api/tendering.api.ts` exits 0
    - `grep -q "rankingWeights" apps/workspaces/src/lib/api/tendering.api.ts` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Create component `apps/workspaces/src/components/tendering/RankingPresetSelector.tsx`.
    Render a radio group or pill selector with options:
    - Balanced (40/35/25) - Use `text-blue-600` and `bg-blue-500/10`
    - Cost Priority (20/20/60) - Use `text-emerald-600` and `bg-emerald-500/10`
    - Reliability Priority (50/40/10) - Use `text-purple-600` and `bg-purple-500/10`
    - Speed Priority (30/60/10) - Use `text-amber-600` and `bg-amber-500/10`
    - Custom Weights - Use `text-indigo-600` and `bg-indigo-500/10`
    If Custom is selected, render three sliders for On-Time, Acceptance, and Cost weights.
  </action>
  <read_first>
    - apps/workspaces/src/components/tendering/RankingPresetSelector.tsx
  </read_first>
  <acceptance_criteria>
    - `grep -q "Balanced" apps/workspaces/src/components/tendering/RankingPresetSelector.tsx` exits 0
    - `grep -q "bg-blue-500/10" apps/workspaces/src/components/tendering/RankingPresetSelector.tsx` exits 0
    - `grep -q "bg-emerald-500/10" apps/workspaces/src/components/tendering/RankingPresetSelector.tsx` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Create component `apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx`.
    Render a modal titled "Configure & Preview Waterfall" with subtitle "Select a ranking preset or customize criteria weights to generate the sequential carrier offering order.".
    Embed the `RankingPresetSelector` component.
    Provide a primary CTA button labeled "Launch Waterfall (Offer #1)".
    Show a candidate list header: "Ranked Carrier Sequence ({count} Candidates)".
    If no carriers, show empty state: "No Eligible Carriers Found" and "No active carriers matched the equipment and ADR requirements for this load corridor. Please adjust load constraints or review carrier onboarding."
  </action>
  <read_first>
    - apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx
  </read_first>
  <acceptance_criteria>
    - `grep -q "Configure & Preview Waterfall" apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx` exits 0
    - `grep -q "Launch Waterfall (Offer #1)" apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx` exits 0
    - `grep -q "No Eligible Carriers Found" apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx` exits 0
  </acceptance_criteria>
</task>

<task>
  <action>
    Update load row or drawer component (e.g. `LoadRow.tsx` or `LoadDrawer.tsx` in `apps/workspaces/src/components/...`) to implement the dual-mode trigger flow:
    1. Add a quick-launch one-click button labeled something like "Quick Launch Waterfall" that uses the saved or default ranking preset without opening the modal.
    2. Keep the option to open the "Configure & Preview Waterfall" modal.
  </action>
  <read_first>
    - apps/workspaces/src/components/tendering/WaterfallInitiateModal.tsx
  </read_first>
  <acceptance_criteria>
    - `grep -riq "Quick Launch" apps/workspaces/src/components/` exits 0
  </acceptance_criteria>
</task>
