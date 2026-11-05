# Dependency triage — 2026-11-05

Scope: root workspace lockfile, local Node 24.14.0/npm 11.9.0. The root lockfile
is consumed by CI and the current API Dockerfile. The obsolete standalone
`apps/api/package-lock.json` still describes `vectra-backend` and is not the
installation authority for this monorepo; no independent install claim is made.

`npm-audit-before.json`: 25 affected package entries (3 critical, 18 high,
4 moderate). `npm-audit-after.json`: 7 (1 critical, 5 high, 1 moderate).
These are npm package-entry counts, including propagated findings, not counts of
independently exploitable application bugs. The reports retain exact advisory
URLs and affected ranges. `dependency-changes.json` retains the 28 changed or
removed version paths; no dependency changed major version.

## Compatible changes and source reachability

| Dependencies | Actual use / exposure qualification | Action |
|---|---|---|
| DOMPurify 3.4.11 → 3.4.17 | `EditableRichText.tsx`, `pageBlockViews.tsx`, `miniProgramBlockViews.tsx`, `EmailCampaignBlock.tsx` sanitize user-authored HTML. Current callers use default string output plus mention attributes; the reported IN_PLACE/custom-element/shadow-root/XHTML options are not configured. Package presence is not proof those configurations are exploitable here. | Updated and raised Workspaces manifest floor. All reported DOMPurify entries cleared. [Upstream release](https://github.com/cure53/DOMPurify/releases/tag/3.4.17). |
| Axios 1.18.1 → 1.21.0; follow-redirects 1.16.0 → 1.16.2 | API AI provider calls, integrations/spot adapters, local installer probes and matching worker use Axios. Most URLs are configured/provider-defined; no HTTP/2 opt-in was found in these callers. Prototype pollution is a prerequisite for several advisories; a remote pollution chain was not demonstrated. | Updated both; raised Axios floor. [Upstream releases](https://github.com/axios/axios/releases). |
| Express 4.22.2 → 4.22.3; body-parser 1.20.5 → 1.20.9; qs 6.15.3 → 6.16.2 | `server.ts` accepts network JSON with explicit process/snapshot limits and a global raw-body verification hook; Express also parses query strings. Compressed-body parsing is an exposed parser surface. Invalid configured size limits were not observed. | Updated within Express 4, preserving routes and parser limits. |
| proxy-addr 2.0.7 → 2.0.8 | `server.ts` uses numeric `TRUST_PROXY_HOPS`, default 0. Advisory requires a malformed IPv4-mapped IPv6 trust subnet; that configuration is not the current application path. | Updated despite conditional exposure. Direct probe confirms malformed mapped subnet no longer trusts arbitrary IPv4. [Advisory](https://github.com/advisories/GHSA-jqcg-44mw-7w3h). |
| Multer 2.2.0 → 2.5.0 | Document, process-source/template and POD uploads accept multipart requests, with route authentication/ownership and size limits as implemented. Parser resource handling is reachable independently of document business semantics. | Updated and raised floor; real multipart process-source HTTP regressions are included in API tests. |
| Zod 4.4.3 → 4.6.7 | API DTOs validate client and provider data. `processes.contract.ts` exposes `RowsSchema.max(2000)`; older Zod could perform row validation before rejecting the limit. No unrestricted production OOM attempt was made. | Updated and raised floor. Added two real-schema regressions: reject 2,001 rows before reading any row fields, accept 2,000 valid rows and reject invalid allowed-size contents. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). |
| engine.io 6.6.9 → 6.6.11; socket.io-parser 4.2.6 → 4.2.7 | Network socket handshake/packet parsing happens alongside application socket authentication in `core/realtime/socket.ts`. Parser DoS surfaces merit a fix even where membership checks reject business access. | Updated; existing realtime membership/session tests remain enabled. |
| ip-address 10.2.0 → 10.7.6 | `express-rate-limit@8.5.2` depends on it for client-address handling, making it relevant to network rate limiting. No application exploit was demonstrated. | Compatible update; existing auth-rate-limit regressions remain enabled. |
| js-yaml 4.3.0 → 4.3.2; brace-expansion 1.1.15/2.1.1 → 1.1.21/2.1.7 | Tooling config/glob parsing. Current build configuration is repository-authored; remote users do not directly supply ESLint patterns. | Compatible patch updates. |
| browserslist 4.28.4 → 4.29.5; baseline-browser-mapping 2.10.40 → 2.11.35 | Build target calculation. No user-selected custom stats/query files are exposed through product flows. | Updated; associated browser data packages refreshed. |
| top-level PostCSS 8.5.16 → 8.5.32; source-map-js 1.2.1 → 1.2.2; postcss-selector-parser 6.1.4 → 6.1.5; nanoid 3.3.15 → 3.3.20 | CSS build and source-map processing. Repository CSS is trusted input; runtime CSS/source-map ingestion from arbitrary users was not demonstrated. | Compatible updates. Next's separately pinned PostCSS remains unresolved below. |

Removed concat-stream, its nested readable-stream and typedarray are consequences
of Multer's current dependency graph, not manual removal of application features.

## Remaining findings and concrete next work

| Finding | Source / current reachability | Required follow-up |
|---|---|---|
| Next 14.0.3 — critical, multiple advisories | All three applications expose Next servers. `packages/ui/src/Navbar.tsx` uses next/image; checked Next configs do not enable remote image patterns or dangerouslyAllowSVG. Specific image RCE advisories have platform/native-decoder prerequisites; Windows and App Router/Server Action findings have different prerequisites. No active exploit or blanket non-reachability claim. | Plan a coordinated supported Next migration across three app manifests, both shared peer declarations, matching ESLint config, Node/Docker and async route APIs. Select a current patched release at execution time; 15.5.29/16.4.5 were current November security targets when researched. Do not accept npm's suggested 14.2.35 as closure. Repeat auth/redirect/save/run/browser and build tests. [Next advisory](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [release](https://github.com/vercel/next.js/releases/tag/v15.5.29). |
| Next's PostCSS 8.4.31 — high | Next pins this exact nested version, so updating root PostCSS does not replace it. Build-time CSS/source-map handling, not demonstrated as an anonymous runtime endpoint. | Resolve with framework migration or separately review a narrowly scoped compatible override and rebuild all surfaces. |
| minimatch 9.0.3 — high; propagated to @typescript-eslint/parser and typescript-estree | The old Next ESLint toolchain's typescript-estree pins minimatch exactly. Development/build tooling; inspected product routes do not expose its glob input. These three entries represent one underlying dependency chain. | Upgrade matching framework lint tooling. A scoped patched 9.x override can clear the high ReDoS issues but leaves the newer moderate amplification issue (<11.0.1); do not represent that as full remediation. |
| SheetJS xlsx 0.18.5 — high | Actual user-selected spreadsheet imports in CRM, CMR, ExcelAutomationTool, Mini Programs/programBuilder and process inputs. Prototype pollution and ReDoS therefore cannot be dismissed as build-only. Browser parsing limits attacker impact to that context; do not infer a server-side pollution chain. | Preserve existing XLSX API and test import/export behavior using the authoritative upstream 0.20.3 distribution. Vendor/pin official tarball with integrity and reproducible installation rather than an unofficial fork. Compare XLS/XLSX/CSV, IDs with leading zeros, merged sheets, formulas/styles and CMR import. [Official installation guide](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/). |
| uuid 9.0.1 — moderate | `authController.ts` imports v4 without caller-supplied output buffers. The reported out-of-bounds API concerns v3/v5/v6 with a buffer. No matching application call was found. | Record conditional non-reachability for current use; replace with native randomUUID or review compatible migration separately. Do not force an ESM-only major into the CommonJS API. |

SAFE-06 and Phase 108 remain open. This slice does not deploy containers, mutate
operational databases, enable sources or waive actual-process acceptance for
97.11-09. Browser/provider acceptance and hosted CI remain distinct evidence.
