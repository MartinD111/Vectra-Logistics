# Save/recovery verification — 2026-12-24

Result: bounded implementation verified; broader acceptance gates remain open.

| Check | Result |
| --- | --- |
| `node scripts/test-web.mjs lib/projectPage/ LivePageCanvas.test.ts PageHeader.test.ts` | 37 passed; zero failed, cancelled or skipped |
| `npm run typecheck:web` | All three frontends passed |
| `npm run build:workspaces` | Passed on final implementation, including Workspaces types |
| Scoped Workspaces lint, `--max-warnings 0` | Route, PageSaveStatus and pageSession test passed |
| `git diff --cached --check` | Passed for owned source/test changes |
| Chromium 360/390/768/1280/1440, light/dark | 10/10 passed |

Browser reproduction from the repository root in PowerShell using existing global Playwright:

```powershell
$env:NODE_PATH='C:/Users/marti/AppData/Roaming/npm/node_modules'
node .planning/quick/261224-nn1-improve-page-save-failure-and-draft-reco/verify-save-browser.mjs
```

The script compiles actual route, PageHeader, QuoteEditor, queue, recovery and page block definitions against installed React/Lucide and actual Tailwind/tokens/Geist. The canvas host, identity, API/cache and navigation data are controlled. Its `.invalid` origin is intercepted; every other host is blocked. No network backend/provider, database, app containers or package installation is used. `--probe` prints target sizes and retry focus for the current source; recorded pre-fix baseline: 36/38/38px toolbar controls and active element body after Retry save.

At all ten layouts it verifies:

- Failed save retains newest content; retry/progress/success uses the same focused action; extra activation during progress adds no request.
- Editing during an in-flight request produces a serialized latest patch, retaining editor focus. Existing unit regressions cover field merging, history/Undo and leaving/remounting session ordering.
- A real browser reload accepts the synthetic page's beforeunload warning and restores from sessionStorage with module memory reset. Opening recovery does not auto-write after the autosave delay; explicit acceptance saves the recovered content and clears the snapshot.
- Ctrl/Meta+S commits actual focused PageHeader and blur-only QuoteEditor content. Title caret offset and focus survive; retry retains content. A red browser regression first demonstrated missing focused-title content before the shortcut flush was corrected.
- Storage failure exposes the durability warning and retains memory recovery across route remount. Another page and another identity do not receive that draft. Saving successfully removes the warning.
- Keyboard expansion, escaped markup/no image execution, long errors and no clipped feedback/controls, both themes and 44px action sizes. Error/recovery screenshots cover every layout; expanded 360-light and 1440-dark captures were visually inspected.

No claim of authenticated server persistence, cross-account backend authorization, real devices, screen-reader acceptance, provider success or full global 107/WS/97.10 closure. The existing queue/storage implementation was unchanged.
