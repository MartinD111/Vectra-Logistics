# Vectra UI Redesign 2026-10 - Design Reference

## Source

- Prototype: "Complete program redesign brief"
- File: `Vectra.dc.html` (Claude Design project f5eb8a3b-989b-4ed0-ab2d-5004ac5ffae2)
- Date received: 2026-10-11

## How to open

Read `Vectra.dc.html` as text: it is the `<x-dc>` template (`sc-if`, `sc-for`, `sc-camel-on-*`, `style-hover`) plus the `Component` script with the mock data. Opening it in a browser needs `assets/support.js` (the DC runtime) and loads React from unpkg. It is a static reference, not part of any app build.

## Status of this folder

- `Vectra.dc.html` is the unbundled export: text is verbatim, only the bundler's asset UUIDs were replaced by relative paths.
- `assets/` holds what the export embeds: `truck-hero.jpg`, `vectra-wordmark.png`, `support.js` (DC runtime), `leaflet/` (Leaflet 1.9.4 and its three images), `fonts/` (Geist and Geist Mono variable woff2 subsets) and `icons/` (lucide-static v0.294.0 SVGs, the same version as the repo's lucide-react). The icon file names are the exact lucide names the prototype uses.
- `TOKEN-AUDIT.md` reconciles the proposed token contract with the prototype values (RECONCILIATION PENDING; open decisions are listed there).

## Rules

- The prototype file is a READ-ONLY reference. It is never edited.
- Application code never imports from `docs/`.

## Screens to phases

| Phase | Title |
|-------|-------|
| 97.2 | UI Redesign: App shell, Auth, Launch and Cmd-K palette (workspace kind + list API) |
| 97.3 | UI Redesign: Dispatch Today (KPIs, load queue, needs attention, LTL card, tender funnel) |
| 97.4 | UI Redesign: Control tower map (live loads, load detail, credit block, LTL match) |
| 97.5 | UI Redesign: CRM clients list and risk drawer (DSO, last email, open loads, emails fix) |
| 97.6 | UI Redesign: Fleet vehicles and drivers (telematics merge, health) |
| 97.7 | UI Redesign: Settings (General, Modules, Team invites and roles, Integrations) |
| 97.8 | UI Redesign: Programs AI chat builder |
| 97.9 | UI Redesign: Automations step builder (extended triggers, logic, actions, on-off) |
| 97.10 | UI Redesign: Projects and pages restyle |
| 97.11 | UI Redesign: Spedition pipeline (modes, stages, required documents) |
| 97.12 | UI Redesign: Rail terminal (trains, wagons, AI intent, rules, CIM-CUV docs) |
| 97.13 | UI Redesign: Delivery roadmap preview, Microsoft SSO login and global search |
