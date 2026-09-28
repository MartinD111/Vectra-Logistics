---
phase: 83
slug: spot-market-providers-config
status: draft
shadcn_initialized: false
preset: none
created: 2026-09-28
---

# Phase 83 — UI Design Contract: Spot Market Providers & Config

> Visual and interaction contract for the Spot Freight Exchanges configuration cards and modal in `/integrations` and `/dispatch`.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (Tailwind CSS custom components) |
| Preset | not applicable |
| Component library | @vectra/ui + React custom primitives |
| Icon library | lucide-react (0.294.0) |
| Font | Inter / sans-serif |

---

## Color Palette

| Token | Dark Mode Class | Light Mode Class | Purpose |
|-------|-----------------|------------------|---------|
| Background Main | `dark:bg-dark-bg` | `bg-gray-50/50` | Integrations page body |
| Card Surface | `dark:bg-dark-card` / `saas-card` | `bg-white` / `saas-card` | Exchange card containers |
| Card Border | `dark:border-dark-border` | `border-gray-200` | Card borders |
| Connected Badge | `dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/40` | `bg-emerald-50 text-emerald-700 border-emerald-200` | Active connection verified |
| Simulation Badge | `dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800/40` | `bg-amber-50 text-amber-700 border-amber-200` | Mock / simulation environment |
| Error Badge | `dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800/40` | `bg-rose-50 text-rose-700 border-rose-200` | Failed health check or invalid key |
| Unconfigured Badge | `dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700` | `bg-gray-100 text-gray-500 border-gray-200` | Not yet set up |
| Primary Accent | `dark:bg-primary-600 dark:hover:bg-primary-500` | `bg-primary-600 hover:bg-primary-700` | Primary save/configure buttons |

---

## Component Specifications

### 1. SpotExchangeCard (`apps/workspaces/src/components/integrations/SpotExchangeCard.tsx`)
- **Structure**:
  - Header: Provider name (Timocom / Transporeon), provider logo/icon, status badge, environment pill.
  - Subtitle: Brief description of capabilities (e.g. "Smart Logistics System — European spot freight exchange" / "Ticontract / Shipper & Carrier network").
  - Metadata: Last health check timestamp (relative format: "Checked 5m ago" or "Never verified"), masked client identifier if configured.
  - Actions:
    - Primary "Configure" button (opens `SpotExchangeModal`).
    - Secondary quick "Test" button (with spinner during execution, displays toast or inline checkmark on success).

### 2. SpotExchangeModal (`apps/workspaces/src/components/integrations/SpotExchangeModal.tsx`)
- **Structure**:
  - Backdrop: `fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4`.
  - Container: `bg-white dark:bg-dark-card rounded-2xl border border-gray-200 dark:border-dark-border max-w-lg w-full p-6 shadow-2xl`.
  - Header: Provider title, close button (`X`).
  - Environment Radio Group:
    - `Simulation (Mock)`: Default, with caption "Safe local test mode — returns simulated rates without API contract".
    - `Sandbox (Staging)`: For test tenant accounts.
    - `Production (Live)`: For commercial live dispatch.
  - Dynamic Form Fields:
    - Timocom: Client ID / User ID, API Key / Secret (password input with eye icon toggle), Account ID.
    - Transporeon: Client ID, Client Secret (password input with eye icon toggle), Group ID / Shipper ID.
  - Status Row & Test Action:
    - "Test Connection" button calling `testConnection(provider)`.
    - Live latency & feedback display: `✓ Handshake successful (138ms)` or `✕ Authentication failed: Invalid secret`.
  - Action Bar:
    - Cancel button.
    - Save Changes button (calls mutation, saves encrypted keys, invalidates query cache, closes modal).

### 3. Control Tower Shortcut
- In `ControlTowerView.tsx` top action bar:
  - Button with `Globe` or `ArrowUpRight` icon: "Spot Exchanges"
  - Link leading to `/integrations?tab=tms` or opening the exchange config drawer.
