import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activePublication,publicationBlockers} from './readiness';
import type {ProcessRecord,AutomationStatus} from '../api/processes.api';
const record={revision:3,accepted_revision:3,accepted:{automation:{schemaVersion:1}}} as ProcessRecord;
test('publication requires exact accepted version, explicit valid cutoff and server readiness',()=>{
  assert.deepEqual(publicationBlockers(record,[],'2026-10-29T10:00'),[]);
  assert.ok(publicationBlockers({...record,revision:4},[],'2026-10-29T10:00').length);
  assert.ok(publicationBlockers(record,['Mail.Read manjka'],'2026-10-29T10:00').includes('Mail.Read manjka'));
  assert.ok(publicationBlockers(record,[],'').length);
  assert.ok(publicationBlockers({...record,accepted:{...record.accepted!,automation:undefined}},[],'2026-10-29T10:00').length);
});
test('only persisted active publication can label the process enabled or paused',()=>{
  assert.equal(activePublication(undefined),undefined);
  const active={id:'a',active:true,paused:true},old={id:'b',active:false,paused:false};
  assert.equal(activePublication({publications:[old,active]} as AutomationStatus)?.id,'a');
  assert.equal(activePublication({publications:[old]} as AutomationStatus),undefined);
});
