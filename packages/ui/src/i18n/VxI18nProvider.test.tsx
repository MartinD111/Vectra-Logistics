import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxI18nProvider, useT } from './VxI18nProvider';

function Saver(): React.ReactElement {
  const { t } = useT();
  return React.createElement('span', null, t('common.action.saveChanges'));
}

function Counter(): React.ReactElement {
  const { tn, locale } = useT();
  return React.createElement('span', null, `${locale}:${tn('common.items.count', 2)}`);
}

test('useT works with no provider', () => {
  assert.equal(renderToStaticMarkup(React.createElement(Saver)), '<span>Save changes</span>');
});

test('useT works inside VxI18nProvider locale en', () => {
  const html = renderToStaticMarkup(
    React.createElement(VxI18nProvider, { locale: 'en', children: React.createElement(Saver) }),
  );
  assert.equal(html, '<span>Save changes</span>');
});

test('useT works inside VxI18nProvider locale sl', () => {
  const html = renderToStaticMarkup(
    React.createElement(VxI18nProvider, { locale: 'sl', children: React.createElement(Saver) }),
  );
  assert.equal(html, '<span>Shrani spremembe</span>');
  const countHtml = renderToStaticMarkup(
    React.createElement(VxI18nProvider, { locale: 'sl', children: React.createElement(Counter) }),
  );
  assert.equal(countHtml, '<span>sl:2 elementov</span>');
});

test('tn pluralizes and locale is en', () => {
  assert.equal(renderToStaticMarkup(React.createElement(Counter)), '<span>en:2 items</span>');
});

test('t and tn are referentially stable for the same locale', () => {
  const seen: Array<ReturnType<typeof useT>> = [];
  function Probe(): null {
    seen.push(useT());
    return null;
  }
  renderToStaticMarkup(React.createElement(VxI18nProvider, { locale: 'en', children: React.createElement(Probe) }));
  renderToStaticMarkup(React.createElement(VxI18nProvider, { locale: 'en', children: React.createElement(Probe) }));
  assert.equal(seen[0].locale, 'en');
  assert.equal(seen[0].t, seen[1].t);
  assert.equal(seen[0].tn, seen[1].tn);
});
