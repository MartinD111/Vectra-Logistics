import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = path.resolve(__dirname, '../../..');
const navbarSrc = readFileSync(path.join(__dirname, 'Navbar.tsx'), 'utf8');
const cmrNavbarSrc = readFileSync(path.join(repoRoot, 'apps/cmr/src/components/Navbar.tsx'), 'utf8');
const marketplaceNavbarSrc = readFileSync(path.join(repoRoot, 'apps/marketplace/src/components/Navbar.tsx'), 'utf8');

test('SharedNavbar exposes optional profileHref, billingHref, and settingsHref props with defaults', () => {
  assert.match(navbarSrc, /profileHref\?:\s*string;/);
  assert.match(navbarSrc, /billingHref\?:\s*string;/);
  assert.match(navbarSrc, /settingsHref\?:\s*string;/);
  assert.match(navbarSrc, /profileHref\s*=\s*'\/profile'/);
  assert.match(navbarSrc, /billingHref\s*=\s*'\/billing'/);
  assert.match(navbarSrc, /settingsHref\s*=\s*'\/settings'/);
});

test('SharedNavbar applies profileHref, billingHref, and settingsHref across desktop, mobile avatar, and mobile drawer', () => {
  assert.equal((navbarSrc.match(/href=\{profileHref\}/g) ?? []).length, 3);
  assert.equal((navbarSrc.match(/href=\{billingHref\}/g) ?? []).length, 2);
  assert.equal((navbarSrc.match(/href=\{settingsHref\}/g) ?? []).length, 2);
  assert.doesNotMatch(navbarSrc, /href="\/(?:profile|billing|settings)"/);
  assert.doesNotMatch(navbarSrc, /href=""/);
});

test('SharedNavbar brand logo links include no-underline', () => {
  assert.match(navbarSrc, /<Link href=\{homeHref\} className="flex items-center no-underline">/);
  assert.match(navbarSrc, /className="-m-1\.5 p-1\.5 no-underline"/);
});

test('CMR and Marketplace Navbars point profile, billing, and settings links to Workspaces', () => {
  for (const src of [cmrNavbarSrc, marketplaceNavbarSrc]) {
    assert.match(src, /profileHref=\{crossAppUrl\("workspaces",\s*"\/profile"\)\}/);
    assert.match(src, /billingHref=\{crossAppUrl\("workspaces",\s*"\/billing"\)\}/);
    assert.match(src, /settingsHref=\{crossAppUrl\("workspaces",\s*"\/settings"\)\}/);
  }
});
