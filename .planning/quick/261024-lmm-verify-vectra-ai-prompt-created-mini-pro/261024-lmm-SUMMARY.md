---
id: 261024-lmm
status: complete
---

# Real Vectra AI prompt → working saved Mini Program

## Scope and identity

- User requested an actual test of Vectra AI creating the tool from a prompt; manually building the Toyota example would not satisfy this request.
- Normal authenticated browser session; the user completed sign-in. No credentials were read or copied, no auth bypass and no API/config injection.
- Created only `Toyota prompt test — synthetic`, program `03754dc7-f679-45aa-964c-d843071d1e3b`, in the existing Vectra Logistics Spedition workspace. This is synthetic data in an existing development company, not an isolated test tenant.
- Saved player: `http://localhost:3001/w/vectra-logistics-d-o-o-spedition-a0000000/programs/03754dc7-f679-45aa-964c-d843071d1e3b/run`.

## Observed provider and runtime evidence

The initial full Toyota request and a narrowed request returned partial proposals that incorrectly declared lookup unsupported. Inspection found old `joins/lookups between datasets` wording in running Docker frontend chunks, while the mounted source contained the new two-source capability. Restarted only `workspaces` with `docker compose restart workspaces`; no product code or provider configuration changed. A fresh browser tab loaded current code, using the same signed-in session and saved empty test program.

Sent a natural-language Slovenian prompt for two Excel-paste inputs, VIN→Vehicle trim matching, explicit duplicate-key errors, visible unmatched rows, a result table and WAG XLSX export. Vectra AI returned five validated insertions: Odstrelek paste input, Loading plan paste input, lookup, table, export. Inspected the UI review: both source references, mapped Mass/Value/MRN/Damage 1/Damage 2, trim normalization, duplicates=error and unmatched=keep were correctly generated. Accepted with Use this draft. No configuration was authored manually.

- Input order A/C/B/MISSING; reference order B/A/C; whitespace around A/C keys. UI result retained A/C/B/MISSING, wagon 429001/437002/429001/437002, weights 1000/1200/1500/null, values 10000/15000/20000/null and MRN-1/MRN-2/MRN-1/null.
- B retained both damage values Scratch and Dent. Match summary: 3 matched, 1 unmatched; unknown VIN stayed visible with unmatched status.
- Browser export downloaded `C:\Users\marti\Downloads\WAG.xlsx`. Download was observed; this live acceptance did not parse the downloaded workbook. Actual XLSX content roundtrip was separately tested in quick 261024-k1h.
- Appending a normalized duplicate A in reference row 4 stopped execution with `Duplicate reference key at row 4`, cleared the result table and disabled export. Removing it restored the valid output.
- Save draft returned Saved. Reload retained all five configured blocks and their links. Inputs and AI conversation cleared after reload; the definition is persisted, execution inputs/history are not.
- Opened the saved /run page and re-entered fixtures. This tests the saved definition independently of the builder's transient proposal/undo state.
- Asked the real Vectra AI to discuss remaining features without edits. It correctly disclosed that group sum/count, LF/T1 conditional rules, styled Excel workbooks and persistent run history/restore are unsupported. No further proposal was applied.

## Acceptance boundary

PASS for this bounded real-provider/browser path: prompt → AI-generated definition → inspect/accept → two-source execution → negative duplicate case → download → save/reload → saved player. Full Toyota functionality is still incomplete. No proof of broader tenant isolation, concurrency, cancel/late-result matrix, responsive accessibility, durable run history or public production acceptance. Existing 94.1/97.8/97.10 and Phase 108 gaps remain open.

Next development target remains generic aggregate and conditional-rule capabilities, with acceptance performed through Vectra AI prompts. The example is a capability acceptance fixture, not a hardcoded Toyota application.
