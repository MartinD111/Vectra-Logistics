---
id: 261024-k1h
status: complete
---

# Generic two-input lookup

Implemented the first bounded Toyota-reference runtime capability: independent labeled input blocks, explicit left/reference sources, exact/trim/trim-upper keys and explicit right-column mappings. Left row count/order and duplicate left keys are preserved. Duplicate nonblank reference keys stop execution; unmatched/blank left keys are retained with matched/unmatched/empty-key status or rejected by the configured unmatched policy. Blank reference keys never match. Existing left columns cannot be overwritten.

The lookup is available through the AI catalogue and proposal review, including selected-block edits. Both source links are validated on insert/update/reorder/removal and remapped by the legacy generator. Computational edits invalidate evaluation; missing/cleared inputs block fresh outputs and exports. A visible status summary reports only fresh results. Known header aliases and output selection reuse existing columns blocks; output XLSX uses the existing exporter.

## Verification

- 117/117 focused Mini Program/component/programBuilder tests pass after correcting one new projection fixture to explicitly exclude unwanted columns, as required by the existing columns contract.
- 11/11 new lookup/runtime/render/export tests also pass against a snapshot of the staged index, independently of prior uncommitted authoring changes.
- Actual XLSX blob creation and XLSX readback preserve A/C/B order, weights 1000/1200/1500 and both B damage fields. Source inputs remain unchanged.
- Scoped ESLint passes without warnings/errors; Workspaces production build passes, including Next type validation. Standalone Workspaces typecheck rerun after build also passes.
- Full Workspaces browser/provider acceptance was not performed; source/pipeline tests do not prove real-provider generation quality or save/run/reopen UAT.

## Environment and preserved work

Initial full validation was blocked by the already-declared but locally missing pdfjs-dist dependency. Installed pdfjs-dist 4.8.69 with no source/lockfile writes; npm reconciled 57 installed packages. Existing package.json/package-lock edits were preserved and are excluded from this task's commit. Repaired one existing ProgramsWorkspace test resolver alias so the wider component suite can run. A standalone typecheck launched alongside Next build observed transient missing generated .next/types; it must be rerun after build ends.

blocks.ts, validation.ts and aiPatch.ts already had unrelated changes. Staged isolated task-only versions and verified the resulting staged snapshot. Existing authoring/copy/prompt changes remain in the working tree.

## Limits and next work

This is a generic left lookup, not full Toyota functionality. No many-to-many expansion, duplicate-header identity scheme, group totals, LF/T1 conditional rules, sequence splitting, styled workbook definitions or persistent execution history were added. Existing Phase 108 and 94.1/97.8/97.10 acceptance gaps stay open.

Next: plan and implement bounded declarative group/count/sum plus literal/conditional rules. Use the Toyota fixture to verify totals 3700 kg / 45000 USD, per-wagon/MRN groups and LF 10/13/10. Then proceed to presentation, export layout and durable execution snapshots in the recorded reference order.

Example prompt for the supported slice: “Pripravi dva Excel vhoda, Odstrelek in Plan. Poveži VIN iz Odstrelka s stolpcem Vehicle iz Plana po obrezanem ključu. Ohrani vrstni red in Wagon iz Odstrelka, prenesi Mass kot Weight, MRN ter Damage 1 in Damage 2. Podvojeni ključi v Planu naj ustavijo izvajanje. Neujemajoče vrstice naj ostanejo s statusom. Prikaži tabelo in dodaj osnovni Excel izvoz WAG.”

Source commit: `d116346` (task-only staging; 11 new tests also passed against the staged snapshot).
