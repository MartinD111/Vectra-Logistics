import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';

const here = __dirname;
const read = (name: string) => readFileSync(path.join(here, name), 'utf8');

test('CRM workspace keeps risk-first filtering and a responsive selectable list', () => {
  const source = read('ClientsWorkspace.tsx');
  assert.match(source, /riskOrder\[a\.risk\.tier\] - riskOrder\[b\.risk\.tier\]/);
  assert.match(source, /Search clients/);
  assert.match(source, /All risks/);
  assert.match(source, /All activity/);
  assert.match(source, /role="listbox"/);
  assert.match(source, /md:hidden/);
  assert.match(source, /aria-selected/);
  assert.match(source, /No clients match these filters/);
});

test('risk drawer renders evidence states without local policy actions', () => {
  const source = read('ClientRiskDrawer.tsx');
  assert.match(source, /VxDrawer/);
  assert.match(source, /VxSheet/);
  assert.match(source, /VxTabs/);
  assert.match(source, /Email evidence could not load/);
  assert.match(source, /No synced sent mail/);
  assert.match(source, /Load evidence could not load/);
  assert.match(source, /No linked loads/);
  assert.match(source, /Assignment policy is enforced by the backend at action time/);
  assert.match(source, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(source, /Request limit change|Email contact|assignLoad|approveCredit/);
});

test('typed CRM transport preserves authoritative read projections and cache refresh', () => {
  const api = read('../../lib/api/crm.api.ts');
  const hooks = read('../../lib/hooks/useCrm.ts');
  assert.match(api, /ClientDashboardProjection/);
  assert.match(api, /ClientEmailsProjection/);
  assert.match(api, /ClientLoadsProjection/);
  assert.match(hooks, /useClientDashboards/);
  assert.match(hooks, /useClientLoads/);
  assert.match(hooks, /invalidateClientViews/);
});

test('canonical CRM routes, compatibility bridge, and import outcomes are explicit', () => {
  const drawer = read('ClientRiskDrawer.tsx');
  const api = read('../../lib/api/crm.api.ts');
  const importModal = read('../projectPage/ImportClientsModal.tsx');
  const legacyList = read('../../app/w/[slug]/records/page.tsx');
  const legacyDetail = read('../../app/w/[slug]/records/[clientId]/page.tsx');
  const canonicalList = read('../../app/w/[slug]/clients/page.tsx');
  const canonicalDetail = read('../../app/w/[slug]/clients/[clientId]/page.tsx');
  assert.match(drawer, /\/w\/\$\{encodeURIComponent\(slug\)\}\/clients/);
  assert.match(drawer, /target="_blank" rel="noopener noreferrer"/);
  assert.match(canonicalList, /ClientsWorkspace/);
  assert.match(canonicalDetail, /useClientDashboard/);
  assert.match(canonicalDetail, /useClientEmails/);
  assert.match(canonicalDetail, /useClientLoads/);
  assert.match(canonicalDetail, /Email evidence could not load/);
  assert.match(canonicalDetail, /Load evidence could not load/);
  assert.match(canonicalDetail, /email\.body_preview/);
  assert.match(canonicalDetail, /load\.collection_id/);
  assert.match(legacyList, /router\.replace/);
  assert.match(legacyDetail, /router\.replace/);
  assert.match(api, /'created' \| 'skipped' \| 'failed'/);
  assert.match(api, /source_row: number/);
  assert.match(importModal, /source_row: row/);
  assert.match(importModal, /missing required column/);
  assert.match(importModal, /skipped \(duplicate\)/);
});
