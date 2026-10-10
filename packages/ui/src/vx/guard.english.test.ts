import assert from 'node:assert/strict';
import test from 'node:test';
import { ALLOWED_ENGLISH, findHardcodedEnglish, listVxSources } from './sourceScan';

test('no vx or i18n source contains hard-coded user-visible English', () => {
  const offenders: string[] = [];
  for (const { file, text } of listVxSources()) {
    for (const finding of findHardcodedEnglish(text, file)) {
      offenders.push(`${file}:${finding.line} ${JSON.stringify(finding.text)}`);
    }
  }
  assert.deepEqual(offenders, [], `hard-coded English:\n${offenders.join('\n')}`);
});

test('the English allow-list is empty and the scan covers enough files', () => {
  assert.equal(ALLOWED_ENGLISH.length, 0);
  assert.ok(listVxSources().length >= 20, `only ${listVxSources().length} files scanned`);
});

test('synthetic: bad samples are flagged', () => {
  assert.equal(findHardcodedEnglish('const a = <div aria-label="Close">Hello</div>;', 'bad.tsx').length, 2);
  assert.equal(findHardcodedEnglish("const a = <span title={'Over limit'} />;", 'bad.tsx').length, 1);
  assert.equal(findHardcodedEnglish("const a = <b>{'Blocked'}</b>;", 'bad.tsx').length, 1);
  assert.equal(findHardcodedEnglish('const a = <input placeholder="Search" alt={`Logo`} />;', 'bad.tsx').length, 2);
});

test('synthetic: good samples are not flagged', () => {
  assert.equal(findHardcodedEnglish("const a = <div aria-label={t('common.action.closePanel')}>{label}</div>;", 'good.tsx').length, 0);
  assert.equal(findHardcodedEnglish('const a = <span aria-hidden="true">×</span>;', 'good.tsx').length, 0);
  assert.equal(findHardcodedEnglish('const a = <div className="px-2" role="dialog" />;', 'good.tsx').length, 0);
});
