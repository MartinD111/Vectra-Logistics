# Phase 80: Margin Rules & Dispatch Packets - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-27  
**Phase:** 80-margin-rules-dispatch-packets  
**Areas discussed:** Margin Threshold Configuration, Document Packaging, Transmission Triggers, Outlook Fallback Strategy  

---

## Margin Threshold Configuration

| Option | Description | Selected |
|--------|-------------|----------|
| Configurable Default (15%) with Workspace Override | Default 15% margin gate, configurable in company settings with optional per-corridor/client overrides | ✓ |
| Strict Fixed 15% System-Wide | Hardcoded 15% margin threshold across all loads without tenant overrides | |
| Two-Tier Margin Rules | Auto-approve >15%, soft-warning queue for 10-15%, hard-block <10% | |

**User's choice:** Configurable Default (15%) with Workspace Override  
**Notes:** Provides standard 15% threshold while supporting tenant business customization.

---

## Document Packaging

| Option | Description | Selected |
|--------|-------------|----------|
| Separate PDFs for Rate Confirmation and BOL | Generates distinct Rate_Confirmation_{load}.pdf and BOL_{load}.pdf attached to the same dispatch email | ✓ |
| Unified Single Dispatch Packet PDF | Merges Rate Confirmation terms and BOL waybill into a single multi-page PDF document | |

**User's choice:** Separate PDFs for Rate Confirmation and BOL  
**Notes:** Standard industry format expected by carrier accounting and dispatch teams.

---

## Dispatch Packet Transmission Triggers

| Option | Description | Selected |
|--------|-------------|----------|
| Trigger immediately on Carrier Acceptance | Dispatches packet as soon as carrier accepts via EDI 990 or UI tender acceptance, with manual re-send button for dispatchers | ✓ |
| Two-Stage Transmission | Send tender summary during offer, then full Rate Con + BOL upon carrier acceptance | |

**User's choice:** Trigger immediately on Carrier Acceptance  
**Notes:** Prevents sending contractual rate confirmations before a carrier agrees to take the load.

---

## Outlook Integration Fallback Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Simulated Outbox & Dispatcher Notification | If Outlook is disconnected or in demo mode, generate PDFs, save packet to outbox audit trail, and display a warning banner | ✓ |
| Strict Integration Guard | Hard-block automatic tendering if Microsoft Graph is not actively connected | |

**User's choice:** Simulated Outbox & Dispatcher Notification  
**Notes:** Ensures autonomous workflow does not crash in demo/testing environments or when email provider is temporarily unavailable.
