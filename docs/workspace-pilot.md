# Workspace pilot 110A

## Local regression

Use the local validation PostgreSQL container and a separate Workspaces server. The server must use the URLs below at build time. Keep a running host dev server out of the same `.next` directory. Docker Compose uses a separate volume. Use Node 24, the installed monorepo dependencies, Docker and Playwright Test with Chromium available locally or via NODE_PATH.

Run in PowerShell from the repository root.

```powershell
npm run test:setup
npm run build:api
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8086'
$env:NEXT_PUBLIC_WORKSPACES_URL = 'http://127.0.0.1:3012'
npm run build:workspaces
Set-Location apps/workspaces
node ../../node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3012
```

In another terminal at the root, run the browser check. Set NODE_PATH only if Playwright is installed globally.

```powershell
$env:NODE_PATH = npm root -g
node scripts/test-workspace-pilot.mjs --restore
```

The script starts its own loopback API, creates two synthetic companies and three test users, signs in through the UI and cleans up its own fixtures. The base case uses deterministic AI responses in the browser so that spreadsheet calculations have a fixed reference. Add `--local-ai` to also request a fresh page from an existing Ollama server on loopback with `qwen3:4b`. This model is configured only for the disposable test company.

`--restore` exercises pg_dump and pg_restore inside the labelled validation container. It checks the recovered page, program link and final calculation in a fresh database and drops only that temporary database. It never writes to the original database during restore. This covers database content for the selected flow. Uploaded document recovery and a production disaster recovery rehearsal are separate checks.

Stop the test server with Ctrl+C. Build again with the intended environment before using the build outside the pilot.

## Operator acceptance

Use a test company with its own configured AI provider. Sign in as an operator with project creation, page editing, program build/run and workflow build/run permissions.

The [Odstrelek](../scripts/fixtures/workspace-pilot/Odstrelek.xlsx) and [Loadingplan](../scripts/fixtures/workspace-pilot/Loadingplan.xlsx) files contain synthetic data. Use this brief in the project launcher to repeat the example.

> Ustvari mini program za kontrolo naklada. Vhod Odstrelek.xlsx ima stolpca VIN in Wagon. Loadingplan.xlsx ima Vehicle in Weight v kg. Poveži VIN in Vehicle po odstranitvi presledkov na robovih. Podvojeni ali manjkajoči ključi morajo povzročiti jasno napako. Prikaži število vozil in vsoto kilogramov po vagonih ter skupaj. Izvozi Excel s stolpci Wagon, Vehicles in Weight ter skupno težo.

1. Create a project and choose **New page with Vectra AI**. Ask for a loading handover heading and an unconfigured mini program space. Reject once, regenerate, accept, undo, redo, edit the heading and save. Reopen after a new login and compare the content.
2. In the same project's overview, select **New program**. Ask AI to join the Odstrelek VIN and Wagon columns to Loadingplan Vehicle and Weight by trimmed VIN. Require an error for duplicate or missing matches, counts and summed kilograms by wagon, a grand total and Excel export. Review, accept and save the draft.
3. Use **Edit block** on the page's mini program space to select that program. Open the full player, upload both spreadsheets and compare the page and workbook to independently calculated totals. With the synthetic data the weights are 2,500 and 1,200 kg for three vehicles on two wagons. The total is 3,700 kg.
4. Save an execution draft under **Execution history**. In Automations create a manual trigger with one program action, select the saved program and publish. Choose the saved input and run with the tab open. Check history, reopen, pause and verify that prior results remain available and a new run is disabled.
5. Record the operator, build, provider, dataset description, discrepancies, recovery result and acceptance decision. Keep private records and secrets out of the repository. Approval requires no open critical or high-priority pilot defects.
