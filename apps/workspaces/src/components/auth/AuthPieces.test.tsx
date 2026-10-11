import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthField } from './AuthField';
import { AuthSplitScreen } from './AuthSplitScreen';
import { AuthSsoButton } from './AuthSsoButton';

test('SSO button is aria-disabled, not natively disabled, and has no handler', () => {
  const html = renderToStaticMarkup(<AuthSsoButton />);
  assert.match(html, /aria-disabled="true"/);
  assert.doesNotMatch(html, /\sdisabled(=|\s|>)/);
  assert.match(html, /Continue with Microsoft SSO/);
  assert.match(html, />Soon</);
});

test('AuthField label, error and aria wiring', () => {
  const noop = () => undefined;
  const ok = renderToStaticMarkup(<AuthField id="f" label="Work email" value="" onChange={noop} />);
  assert.match(ok, /<label[^>]*for="f"/);
  assert.match(ok, /<input[^>]*id="f"/);
  assert.doesNotMatch(ok, /aria-invalid/);
  assert.doesNotMatch(ok, /aria-describedby/);
  const bad = renderToStaticMarkup(<AuthField id="f" label="Work email" value="" onChange={noop} error="Nope" />);
  assert.match(bad, /aria-invalid="true"/);
  assert.match(bad, /aria-describedby="f-error"/);
  assert.match(bad, /id="f-error"[^>]*><svg[\s\S]*Nope/);
});

test('AuthSplitScreen hero, wordmark, new-tab links and children', () => {
  const html = renderToStaticMarkup(
    <AuthSplitScreen>
      <p>child-slot</p>
    </AuthSplitScreen>,
  );
  assert.match(html, /<img src="\/brand\/truck-hero\.jpg" alt=""/);
  assert.match(html, /Fill every truck\./);
  assert.match(html, /Move every load\./);
  assert.match(html, /alt="Vectra"/);
  assert.match(html, /Marketplace/);
  assert.match(html, /CMR Manager/);
  assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, 2);
  assert.equal((html.match(/\(opens in a new tab\)/g) ?? []).length, 2);
  assert.match(html, /child-slot/);
});
