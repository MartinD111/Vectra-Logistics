import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShellOverlaysProvider, useShellOverlays } from './ShellOverlaysContext';

function Probe() {
  const o = useShellOverlays();
  o.openPalette();
  o.closePalette();
  o.togglePalette();
  o.setLaunchPickHandler(null);
  return <span>{`open=${o.paletteOpen};handler=${o.launchPickHandler === null}`}</span>;
}

test('default value is inert without a provider', () => {
  assert.match(renderToStaticMarkup(<Probe />), /open=false;handler=true/);
});

test('provider honours initial state', () => {
  assert.match(
    renderToStaticMarkup(
      <ShellOverlaysProvider initialPaletteOpen>
        <Probe />
      </ShellOverlaysProvider>,
    ),
    /open=true;handler=true/,
  );
  assert.match(
    renderToStaticMarkup(
      <ShellOverlaysProvider>
        <Probe />
      </ShellOverlaysProvider>,
    ),
    /open=false/,
  );
});
