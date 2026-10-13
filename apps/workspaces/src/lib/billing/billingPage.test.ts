import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type LoadParent = { filename?: string } | null;
type ModuleApi = {
  _load: (request: string, parent: LoadParent, isMain: boolean) => unknown;
};

type AuthState = {
  user: { subscription: 'active' | 'inactive' | 'none' } | null;
  isLoading: boolean;
};

const moduleApi = require('node:module') as ModuleApi;
const originalLoad = moduleApi._load;
let authState: AuthState = { user: null, isLoading: true };

moduleApi._load = function loadBillingPageDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (parentFilename.endsWith('/app/w/[slug]/billing/page.tsx') && request === '@/context/AuthContext') {
    return { useAuth: () => authState };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { default: BillingPage } = require('../../app/w/[slug]/billing/page') as typeof import('../../app/w/[slug]/billing/page');
moduleApi._load = originalLoad;

function renderBilling(subscription: 'active' | 'inactive' | 'none' | null, isLoading = false) {
  authState = {
    user: subscription ? { subscription } : null,
    isLoading,
  };
  return renderToStaticMarkup(React.createElement(BillingPage));
}

function assertNoUnsupportedBillingControls(markup: string) {
  assert.doesNotMatch(markup, /Next billing cycle|Nov 1, 2026|Downgrade Plan|Upgrade Plan/);
  const buttons = markup.match(/<button\b[^>]*>/g) ?? [];
  assert.ok(buttons.length > 0);
  assert.ok(buttons.every((button) => /\bdisabled\b/.test(button)));
}

test('Billing reflects an active subscription without inventing a billing date', () => {
  const markup = renderBilling('active');

  assert.match(markup, /Current Plan/);
  assert.match(markup, /Subscriber/);
  assert.match(markup, /Plan changes unavailable/);
  assertNoUnsupportedBillingControls(markup);
});

test('Billing treats an inactive subscription as Free Tier', () => {
  const markup = renderBilling('inactive');

  assert.match(markup, /Free Tier/);
  assert.match(markup, /Plan changes unavailable/);
  assertNoUnsupportedBillingControls(markup);
});

test('Billing treats no subscription as Free Tier', () => {
  const markup = renderBilling('none');

  assert.match(markup, /Free Tier/);
  assert.match(markup, /Plan changes unavailable/);
  assertNoUnsupportedBillingControls(markup);
});

test('Billing keeps its loading state neutral until account status is known', () => {
  const markup = renderBilling(null, true);

  assert.match(markup, /Checking subscription/);
  assert.match(markup, /Checking…/);
  assertNoUnsupportedBillingControls(markup);
});

test('Billing asks signed-out users to sign in without claiming a current plan', () => {
  const markup = renderBilling(null, false);

  assert.match(markup, /Sign in to view your plan/);
  assert.match(markup, /Sign in to see which plan is active/);
  assertNoUnsupportedBillingControls(markup);
});
