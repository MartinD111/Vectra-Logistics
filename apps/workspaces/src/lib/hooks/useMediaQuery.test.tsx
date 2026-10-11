import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { useIsDesktop, useMediaQuery } from './useMediaQuery';

function Probe() {
  return <span data-q={String(useMediaQuery('(min-width: 10px)'))} data-d={String(useIsDesktop())} />;
}

test('returns null during server render', () => {
  const html = renderToStaticMarkup(<Probe />);
  assert.match(html, /data-q="null"/);
  assert.match(html, /data-d="null"/);
});
