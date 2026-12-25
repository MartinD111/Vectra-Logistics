import {Worker} from 'bullmq';
import {getQueue,pruneLegacyJobSchedulers,queueConnection,type JobSchedulerQueue} from '../core/queue';
import {processAutomationService} from '../domains/processes/processes.automation';
import {processAutomationRepository} from '../domains/processes/processes.automation.repository';

interface SweepRunner {sweep():Promise<{publications:number;completed:number;errors:number}>}
interface SweepQueue extends JobSchedulerQueue {upsertJobScheduler(id:string,repeat:{every:number},template:{name:string;data:Record<string,unknown>;opts:{removeOnComplete:{count:number};removeOnFail:{count:number}}}):Promise<unknown>}
export async function runProcessAutomationSweep(runner:SweepRunner=processAutomationService,installed=processAutomationRepository.installed.bind(processAutomationRepository)) {
  if(!await installed()) return {publications:0,completed:0,errors:0};
  return runner.sweep();
}
export async function scheduleProcessAutomation(queue:SweepQueue=getQueue('process-automation')):Promise<void> {
  await pruneLegacyJobSchedulers(queue,'process-automation-sweep');
  await queue.upsertJobScheduler('process-automation-sweep',{every:15000},{name:'sweep',data:{},opts:{removeOnComplete:{count:10},removeOnFail:{count:10}}});
}
export function startProcessAutomationWorker():Worker {
  let active:Promise<unknown>|null=null;
  const sweep=()=>{
    if(!active) active=runProcessAutomationSweep().catch(()=>{console.error('[ProcessAutomation] SQL reconciliation needs attention.');}).finally(()=>{active=null;});
    return active;
  };
  // SQL remains authoritative if Redis delivery is unavailable or loses jobs.
  const interval=setInterval(()=>{void sweep();},15000);interval.unref();
  const worker=new Worker('process-automation',async()=>{await sweep();},{connection:queueConnection,concurrency:1});
  worker.on('error',()=>{console.error('[ProcessAutomation] Queue unavailable; SQL reconciliation remains enabled.');});
  worker.on('failed',job=>{console.error('[ProcessAutomation] Queue delivery failed:',job?.id??'unknown');});
  worker.on('closed',()=>clearInterval(interval));
  void sweep();
  return worker;
}
// Optional independent worker process can recover SQL jobs even when the API's
// existing Redis-dependent bootstrap cannot start. It reads only publications.
if(require.main===module) {
  startProcessAutomationWorker();
  void scheduleProcessAutomation().catch(()=>{console.error('[ProcessAutomation] Repeatable delivery unavailable; SQL sweep remains enabled.');});
}
