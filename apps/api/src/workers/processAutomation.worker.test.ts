import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runProcessAutomationSweep,scheduleProcessAutomation} from './processAutomation.worker';

test('queue delivery failure does not replace or prevent independent SQL reconciliation',async()=>{
  await assert.rejects(scheduleProcessAutomation({upsertJobScheduler:async()=>{throw new Error('Redis unavailable');}}),/Redis unavailable/);
  let count=0;
  const result=await runProcessAutomationSweep({sweep:async()=>{count++;return {publications:1,completed:1,errors:0};}},async()=>true);
  assert.equal(count,1);assert.equal(result.completed,1);
});
test('a worker on a database awaiting migrations does not query missing process tables',async()=>{
  let called=false;
  const result=await runProcessAutomationSweep({sweep:async()=>{called=true;throw new Error('Should not run');}},async()=>false);
  assert.equal(called,false);assert.deepEqual(result,{publications:0,completed:0,errors:0});
});
test('scheduleProcessAutomation prunes legacy BullMQ v5 hashed schedulers while keeping the active scheduler ID',async()=>{
  const removed:string[]=[];
  let upsertedId='';
  await scheduleProcessAutomation({
    getJobSchedulers:async()=>[
      {key:'da4fc49f3cb0109bd764cb4a79a25cfb'},
      {key:'process-automation-sweep'},
    ],
    removeJobScheduler:async(id)=>{removed.push(id);return true;},
    upsertJobScheduler:async(id)=>{upsertedId=id;},
  });
  assert.deepEqual(removed,['da4fc49f3cb0109bd764cb4a79a25cfb']);
  assert.equal(upsertedId,'process-automation-sweep');
});
