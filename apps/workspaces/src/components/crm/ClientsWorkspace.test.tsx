import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ClientDashboardProjection, ClientRiskTier } from '@/lib/api/crm.api';
import { ClientRiskStatus, formatClientMoney } from './ClientRiskStatus';

const read = (name: string) => readFileSync(path.join(__dirname, name), 'utf8');

function client(tier: ClientRiskTier, name: string): ClientDashboardProjection {
  return {
    client: {
      id: name, company_id: 'workspace', name, country: 'SI', vat_id: null, email: null,
      credit_limit: 1000, outstanding_balance: 999.99, default_rate_eur: null, notes: null,
      address: null, responsible_employee_id: null, created_at: '', updated_at: '',
    },
    metrics: { dso_days: null, last_email_at: null, open_load_count: 2 },
    risk: {
      tier, reason: 'Reason for ' + name, blocked: tier === 'red', utilization_pct: null,
      over_limit: null, has_overdue_invoices: null, overdue_invoice_count: null,
    },
  };
}

const rows = [client('green', 'Alpha'), client('red', 'Zulu'), client('unavailable', 'Missing'), client('amber', 'Delta')];

// Replace only CRM requests. The list, evidence and shared UI render normally.
const modules = require('node:module') as { _load: (id: string, parent: unknown, main: boolean) => unknown };
const originalLoad = modules._load;
function loadComponents() {
  modules._load = (id, parent, main) => id === '@/lib/hooks/useCrm'
    ? { useClientDashboards: () => ({ data: rows }) }
    : originalLoad(id, parent, main);
  try {
    return {
      ...require('./ClientsWorkspace') as typeof import('./ClientsWorkspace'),
      ...require('./ClientEvidence') as typeof import('./ClientEvidence'),
    };
  } finally {
    modules._load = originalLoad;
  }
}
const { ClientsWorkspace, ClientCreditOverview } = loadComponents();

test('client list uses one dialog trigger per client and connects it to the server reason', () => {
  const html = renderToStaticMarkup(<ClientsWorkspace slug="acme" />);
  assert.match(html, /aria-label="Search clients"/);
  assert.match(html, /aria-label="Credit risk"/);
  assert.match(html, /aria-label="Email activity"/);
  assert.doesNotMatch(html, /role="listbox"|aria-selected/);
  const items = html.match(/<li\b[\s\S]*?<\/li>/g) ?? [];
  assert.equal(items.length, 4);
  ['Zulu', 'Delta', 'Missing', 'Alpha'].forEach((name, index) => {
    const item = items[index];
    assert.equal(item.match(/<button\b/g)?.length, 1);
    assert.ok(item.includes('aria-haspopup="dialog"'));
    const id = item.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(id && item.includes(`id="${id}"`));
    assert.ok(item.includes('Reason for ' + name));
  });
  assert.equal(rows[0].client.name, 'Alpha');
});

test('server tiers have distinct visible labels, an icon, a reason and no extra tab stop', () => {
  const labels = { green: 'Low risk', red: 'Blocked', unavailable: 'Unavailable', amber: 'Warning' };
  for (const { risk } of rows) {
    const html = renderToStaticMarkup(<ClientRiskStatus risk={risk} />);
    assert.ok(html.includes(labels[risk.tier]));
    assert.ok(html.includes(risk.reason));
    assert.match(html, /<svg[^>]+aria-hidden="true"/);
    assert.doesNotMatch(html, /tabindex|role="tooltip"/i);
    if (risk.tier === 'unavailable') assert.doesNotMatch(html, /Blocked|Low risk/);
  }
});

test('credit values keep cents and unavailable evidence never implies available credit', () => {
  const eur = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' });
  assert.equal(formatClientMoney(0), eur.format(0));
  assert.equal(formatClientMoney(0.01), eur.format(0.01));
  assert.equal(formatClientMoney(null), 'Unavailable');
  assert.equal(formatClientMoney(NaN), 'Unavailable');
  const current = renderToStaticMarkup(<ClientCreditOverview client={rows[0]} />);
  const blocked = renderToStaticMarkup(<ClientCreditOverview client={rows[1]} />);
  assert.match(blocked, /Assignments are blocked/);
  assert.doesNotMatch(blocked, /Credit available/);
  const unknown = renderToStaticMarkup(<ClientCreditOverview client={rows[2]} />);
  assert.ok(current.includes(eur.format(0.01)));
  assert.match(unknown, /Credit available<\/dt><dd[^>]*>Unavailable<\/dd>/);
  assert.doesNotMatch(unknown, /Blocked/);
});

test('the drawer and full page share read-only credit, email and load evidence', () => {
  const drawer = read('ClientRiskDrawer.tsx');
  const detail = read('../../app/w/[slug]/clients/[clientId]/page.tsx');
  const evidence = read('ClientEvidence.tsx');
  assert.match(drawer, /VxDrawer/);
  assert.match(drawer, /VxSheet/);
  assert.match(drawer, /VxTabs/);
  for (const view of [drawer, detail]) {
    assert.match(view, /<ClientCreditOverview /);
    assert.match(view, /<EmailEvidence /);
    assert.match(view, /<LoadEvidence /);
  }
  assert.match(evidence, /useClientEmails/);
  assert.match(evidence, /useClientLoads/);
  assert.match(evidence, /Email evidence could not load/);
  assert.match(evidence, /No synced sent mail/);
  assert.match(evidence, /Load evidence could not load/);
  assert.match(evidence, /No linked loads/);
  assert.match(evidence, /email\.body_preview/);
  assert.match(evidence, /load\.collection_id/);
  assert.doesNotMatch(drawer + detail + evidence, /Request limit change|Email contact|assignLoad|approveCredit/);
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
  assert.match(legacyList, /router\.replace/);
  assert.match(legacyDetail, /router\.replace/);
  assert.match(api, /'created' \| 'skipped' \| 'failed'/);
  assert.match(api, /source_row: number/);
  assert.match(importModal, /source_row: row/);
  assert.match(importModal, /missing required column/);
  assert.match(importModal, /skipped \(duplicate\)/);
});
