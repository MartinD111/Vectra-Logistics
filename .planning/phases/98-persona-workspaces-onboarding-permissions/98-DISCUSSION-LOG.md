# Phase 98: Persona Workspaces, Onboarding & Permissions - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in `98-CONTEXT.md` — this log preserves the alternatives considered.

**Date:** 2026-10-08
**Phase:** 98-Persona Workspaces, Onboarding & Permissions
**Areas discussed:** Aktivna persona, Vloge in dovoljenja, Onboarding tenanta, Verify/reset e-pošte

---

## Aktivna persona

| Option | Description | Selected |
|--------|-------------|----------|
| Član preklaplja med dodeljenimi pogledi; shrani se zadnja izbira | Član izbira samo dodeljene poglede, zadnja izbira ostane shranjena | ✓ |
| Skrbnik določi en pogled; član ga ne menja | En upravljan pogled na člana | |
| Pogled se predlaga po tipu podjetja, član pa lahko preklopi med dodeljenimi pogledi | Tip podjetja predlaga, vloge omejijo izbiro | |

**User's choice:** Strinjam se s preklapljanjem med dodeljenimi pogledi.
**Notes:** User later confirmed first view follows the primary assigned role, owner/admin chooses that primary role when assigning roles, the switcher is always in the main header, and a revoked active view falls back to the first remaining allowed view with a notice.

## Vloge in dovoljenja

| Option | Description | Selected |
|--------|-------------|----------|
| Owner upravlja lastništvo in finance; admin operativne nastavitve in člane | Različna odgovornost owner/admin | ✓ Temporary planning boundary |
| Owner in admin imata enake pravice | Skupna tenant-admin politika | |
| Samo owner spreminja vloge; admin upravlja ostalo | Vloge upravlja samo owner | |

**User's choice:** Keep the temporary planning boundary: owner handles ownership and finance; admin handles members and operations.
**Notes:** The user explicitly selected this as a temporary boundary, not a final immutable policy. Other policy details, including ordinary role grants and exact capability rows, remain provisional in `98-CONTEXT.md`. The user also confirmed that legacy `carrier`/`shipper` values remain unmapped and gain no new privileges until a mapping is confirmed.

## Onboarding tenanta

| Option | Description | Selected |
|--------|-------------|----------|
| Ena primarna vrsta podjetja, več izbirnih operativnih paketov | Kombinira module brez podvajanja workspacea | Provisional assumption |
| Ena vrsta podjetja in en privzeti paket | Enostaven začetni model | |
| Več vrst podjetja in združeni preseti | Več tipov se sešteje v en tenant | |

**User's choice:** No response; recommended defaults retained provisionally.
**Notes:** The remaining onboarding choices (guided package confirmation, empty collections without demo business records, owner/admin setup, and role-specific landing) are documented as `Claude's Discretion` in `98-CONTEXT.md`.

## Verify/reset e-pošte

| Option | Description | Selected |
|--------|-------------|----------|
| Samo verification gate pred potrditvijo; operativni podatki so blokirani | Omogoči varen ponovni poskus brez dostopa do tenantovih podatkov | Provisional assumption |
| Prijava ni mogoča do potrditve | Uporabnik uporabi samo povezavo v e-pošti | |
| Read-only dostop pred potrditvijo | Dovoli ogled, blokira mutacije | |

**User's choice:** No response; recommended defaults retained provisionally.
**Notes:** Self-service resend, return to sign-in after reset, and neutral retry UI on provider failure remain provisional. The requirements still mandate real delivery, atomic single-use token consumption, old-session revocation, and no account enumeration.

---

## Claude's Discretion

Provisional defaults are clearly separated from user-confirmed decisions in `98-CONTEXT.md`. The user can revise them before implementation.

## Deferred Ideas

None.
