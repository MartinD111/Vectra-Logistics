// Run from the repository root. Uses a disposable browser profile, never a user session.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = process.env.VECTRA_TEST_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);
assert.ok(browser, 'Set VECTRA_TEST_BROWSER to a Chromium-based browser executable');
const directory = mkdtempSync(path.join(tmpdir(), 'vectra-sanitizer-'));
try {
  copyFileSync('node_modules/dompurify/dist/purify.min.js', path.join(directory, 'purify.js'));
  const payload = '<p>Hello <strong>world</strong><span data-mention-type="client" data-mention-id="001">Client</span></p>'
    + '<img src="invalid" onerror="window.executed=true"><script>window.executed=true</script>'
    + '<a href="javascript:window.executed=true">unsafe</a><svg onload="window.executed=true"></svg>';
  writeFileSync(path.join(directory, 'check.html'), `<!doctype html><html><body><script src="purify.js"></script><script>
    const payload = ${JSON.stringify(payload).replaceAll('<', '\\u003c')};
    const results = [undefined, { ADD_ATTR: ['data-mention-type', 'data-mention-id'] }].map(config => {
      const html = DOMPurify.sanitize(payload, config), container = document.createElement('div');
      container.innerHTML = html; document.body.appendChild(container);
      return { clean: !container.querySelector('script,[onerror],[onload],[href^="javascript:"]'),
        strong: container.querySelector('strong')?.textContent === 'world',
        mention: container.querySelector('span')?.getAttribute('data-mention-id') === '001' };
    });
    setTimeout(() => document.body.textContent = 'RESULT:' + JSON.stringify({ results, executed: !!window.executed }), 20);
  </script></body></html>`);
  const result = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
    `--user-data-dir=${path.join(directory, 'profile')}`, '--virtual-time-budget=1000', '--dump-dom',
    pathToFileURL(path.join(directory, 'check.html')).href], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr.slice(-500));
  const match = result.stdout.match(/RESULT:(\{.*\})<\/body>/);
  assert.ok(match, `Browser did not return the sanitizer result: ${result.stdout.slice(-500)}`);
  const output = JSON.parse(match[1]);
  assert.equal(output.executed, false);
  assert.deepEqual(output.results, Array(2).fill({ clean: true, strong: true, mention: true }));
  console.log(`PASS: real browser DOMPurify ${JSON.parse(readFileSync('node_modules/dompurify/package.json')).version}; both product configurations strip executable markup and retain text/mentions.`);
} finally {
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
  assert.ok(path.basename(directory).startsWith('vectra-sanitizer-'));
  rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
}
