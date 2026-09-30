---
phase: 93
slug: 93-tendering-schema-ranking-config-bridge
status: approved
shadcn_initialized: false
preset: none
created: 2026-09-29
---

# Phase 93 — UI Design Contract

> Visual and interaction contract for frontend tendering preset configuration and waterfall preview components.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | Tailwind CSS |
| Preset | Vectra Logistics Dark/Light Slate |
| Component library | `@vectra/ui` / standard React 18 |
| Icon library | `lucide-react` 0.294.0 |
| Font | Inter (sans-serif) |

---

## Spacing Scale

Declared values (multiples of 4):

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps, badge padding (`gap-1`, `p-1`) |
| sm | 8px | Button inline gap, form field margins (`gap-2`, `p-2`) |
| md | 16px | Card body padding, modal padding (`p-4`, `gap-4`) |
| lg | 24px | Drawer sections, table header container (`p-6`, `gap-6`) |
| xl | 32px | Modal outer padding (`p-8`) |

---

## Typography

| Role | Size | Weight | Line Height | Usage |
|------|------|--------|-------------|-------|
| Display | 20px | 700 (bold) | 1.25 | Drawer / Modal Title |
| Heading | 16px | 600 (semibold) | 1.35 | Section Headers ("Ranking Presets", "Carrier Order") |
| Body | 14px | 400 (regular) | 1.5 | Carrier names, descriptions, metric values |
| Label | 12px | 500 (medium) | 1.4 | Preset pills, sub-score tags, table headers |
| Caption | 11px | 500 (medium) | 1.2 | Weight percentages, tooltips, timestamps |

---

## Color & Token Mapping

| Role | Value / Class | Usage |
|------|---------------|-------|
| Dominant (60%) | `bg-white dark:bg-slate-900` | Modal / Drawer surfaces and backdrop |
| Secondary (30%) | `bg-slate-50 dark:bg-slate-800/60` | Candidate carrier cards, preset pill containers |
| Border | `border-slate-200 dark:border-slate-700/60` | Card borders, dividers, inputs |
| Text Primary | `text-slate-900 dark:text-slate-100` | Headings, active values, carrier names |
| Text Muted | `text-slate-500 dark:text-slate-400` | Helper text, sub-score labels |
| Accent — Balanced | `bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30` | Balanced preset badge |
| Accent — Cost | `bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30` | Cost preset badge & rate savings |
| Accent — Reliability | `bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30` | Reliability preset badge & OTD scores |
| Accent — Speed | `bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30` | Speed preset badge |
| Accent — Custom | `bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30` | Custom preset badge |
| Primary CTA | `bg-primary-600 hover:bg-primary-700 text-white` | Launch button |

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA | "Launch Waterfall (Offer #1)" |
| Secondary CTA | "Cancel" / "Save Preset Only" |
| Modal Title | "Configure & Preview Waterfall" |
| Modal Subtitle | "Select a ranking preset or customize criteria weights to generate the sequential carrier offering order." |
| Preset Options | "Balanced (40/35/25)", "Cost Priority (20/20/60)", "Reliability Priority (50/40/10)", "Speed Priority (30/60/10)", "Custom Weights" |
| Candidate List Header | "Ranked Carrier Sequence ({count} Candidates)" |
| Sub-score Badges | "OTD: {score}%", "Accept: {score}%", "Cost: {score}%" |
| Empty State Title | "No Eligible Carriers Found" |
| Empty State Body | "No active carriers matched the equipment and ADR requirements for this load corridor. Please adjust load constraints or review carrier onboarding." |
| Launch Confirmation Toast | "Waterfall launched: Offer #1 dispatched to {carrier_name} (SCAC: {scac})" |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-09-29
