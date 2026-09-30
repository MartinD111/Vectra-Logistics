# Phase 93: Tendering Schema, Ranking Config & Bridge - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-29
**Phase:** 93-tendering-schema-ranking-config-bridge
**Areas discussed:** Ranking Presets & Weight Configurations, EDI 204 Outbound Trigger & Carrier EDI Compatibility, Tender Schema & Ranking Auditability, Dispatcher Tendering Trigger & Preview Flow

---

## Ranking Presets & Weight Configurations

### Preset Weight Distributions
| Option | Description | Selected |
|--------|-------------|----------|
| Standard | Balanced (40% OTD, 35% Acceptance, 25% Cost), Cost (20% OTD, 20% Acceptance, 60% Cost), Reliability (50% OTD, 40% Acceptance, 10% Cost), Speed (60% Acceptance, 30% OTD, 10% Cost) | ✓ |
| Equal Balanced | Balanced (33.3% each), Cost (15% OTD, 15% Acceptance, 70% Cost), Reliability (45% OTD, 45% Acceptance, 10% Cost) | |
| Simplified 3-preset tier | Balanced (40/35/25), Cost (20/20/60), Reliability (50/40/10) — omit Speed preset | |

**User's choice:** Standard presets.
**Notes:** Provides dispatchers with distinct presets matching operational priorities (general freight, budget freight, high-value/JIT, time-sensitive acceptance).

### Custom Weight Handling
| Option | Description | Selected |
|--------|-------------|----------|
| Full Custom support | Dispatcher can select 'Custom' with interactive weight sliders; API automatically normalizes weights if they don't sum to 1.0 | ✓ |
| Strict 100% validation | Dispatcher can customize sliders but form requires explicit sum of 100% before saving | |
| Fixed presets only | Dispatcher can only choose between pre-configured presets | |

**User's choice:** Full Custom support with automatic API normalization.

### Ranking Criteria Persistence
| Option | Description | Selected |
|--------|-------------|----------|
| In load.props.ranking_profile | Object storing `{ preset: string, weights: { weight_on_time, weight_acceptance, weight_cost } }` | ✓ |
| As separate props | `load.props.ranking_preset` and `load.props.ranking_weights` | |
| Persist only preset name | Weights resolved from code constants at runtime | |

**User's choice:** Consolidated `load.props.ranking_profile` object.

---

## EDI 204 Outbound Trigger & Carrier EDI Compatibility

### EDI 204 Trigger Mechanism
| Option | Description | Selected |
|--------|-------------|----------|
| Direct synchronous generation | Call `edi204Service.generateOutbound204` immediately upon inserting tender, update tender with `edi_204_transaction_id`, and emit realtime event | ✓ |
| Outbox-driven async trigger | Emit an outbox event 'tender.offered' which an outbox worker picks up asynchronously | |

**User's choice:** Direct synchronous generation in waterfall service.

### Non-EDI Carrier Compatibility
| Option | Description | Selected |
|--------|-------------|----------|
| Channel-aware dispatch | If carrier has valid SCAC/EDI, generate EDI 204 and link `edi_204_transaction_id`; if non-EDI, mark channel='email', leave `edi_204_transaction_id=NULL`, and dispatch via email packet | ✓ |
| Always generate EDI 204 audit record | Generate EDI 204 for all carriers using fallback SCAC and also deliver email | |
| EDI-only waterfall | Only carriers with active EDI profile / SCAC can be offered via automated waterfall | |

**User's choice:** Channel-aware dispatch.

### EDI 204 Error Handling
| Option | Description | Selected |
|--------|-------------|----------|
| Resilient catch & flag | Catch generation errors, record `error_message` on the `load_tender` record, and alert dispatcher without rolling back tender offer | ✓ |
| Transactional rollback | Roll back tender creation and try next carrier in ranking if EDI 204 fails | |

**User's choice:** Resilient catch & flag.

---

## Tender Schema & Ranking Auditability

### load_tenders Correlation & Audit Columns
| Option | Description | Selected |
|--------|-------------|----------|
| Comprehensive audit schema | Add `edi_204_transaction_id`, `edi_990_transaction_id`, `dispatch_channel`, `ranking_score`, `ranking_sub_scores` (JSONB), and `ranking_preset` to `load_tenders` | ✓ |
| Minimal schema | Add only `edi_204_transaction_id` and `edi_990_transaction_id` | |
| JSONB audit blob | Add `edi_204_transaction_id`, `edi_990_transaction_id`, and a single `ranking_audit` JSONB column | |

**User's choice:** Comprehensive audit schema with dedicated transaction ID foreign keys, score, sub-scores JSONB, and preset columns.

### Carrier Collection Record Preferences
| Option | Description | Selected |
|--------|-------------|----------|
| Explicit carrier props | Add `preferred_channel` ('edi'\|'email') and `edi_enabled` (boolean) to carrier record props to explicitly govern dispatch channel routing | ✓ |
| Derive dynamically | Determine channel strictly by checking whether carrier has non-empty SCAC | |

**User's choice:** Explicit carrier props with SCAC fallback.

---

## Dispatcher Tendering Trigger & Preview Flow

### Dispatcher Trigger UX
| Option | Description | Selected |
|--------|-------------|----------|
| Dual mode | Quick-launch button using saved preset + 'Configure & Preview' modal showing live candidate rank preview and weight sliders before launch | ✓ |
| Always show Preview Modal | Clicking 'Start Waterfall' always opens modal | |
| Instant One-Click only | Directly trigger waterfall using configured preset with toast notification | |

**User's choice:** Dual mode.

### Waterfall-Start API Overrides
| Option | Description | Selected |
|--------|-------------|----------|
| Flexible API payload | Accept optional `rankingPreset` and `rankingWeights` in waterfall-start request; save to `load.props.ranking_profile` if provided, else use saved or 'balanced' default | ✓ |
| Strict separation | Save ranking profile in a separate endpoint first | |

**User's choice:** Flexible API payload.

---

## The Agent's Discretion

- Visual color schemes and iconography for ranking preset pills in the UI.
- Redis cache key convention for candidate ranking preview prior to initiation.
- Heuristic fallback parameters if Python matching engine is temporarily unreachable.

## Deferred Ideas

- Inbound EDI 990 rejection cascade and atomic transition controls — Phase 94.
- Adaptive TRT urgency calculation and Epsilon-greedy exploration — Phase 95.
- Timocom / Transporeon Spot Market auto-fallback — Phase 96.
- Control Tower visual audit timeline drawer — Phase 97.
