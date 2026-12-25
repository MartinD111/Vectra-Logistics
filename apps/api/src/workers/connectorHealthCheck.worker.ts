import { Worker, Job } from 'bullmq';
import { queueConnection, getQueue, pruneLegacyJobSchedulers } from '../core/queue';
import { connectorsService } from '../domains/connectors/connectors.service';

interface ConnectorHealthCheckPayload {
  limit?: number;
}

const QUEUE_NAME = 'connector-health-check';
const REPEAT_JOB_ID = 'connector-health-check-repeatable';

export const startConnectorHealthCheckWorker = (): Worker => {
  const workerId = `connector-health-check-${process.pid}`;
  const worker = new Worker<ConnectorHealthCheckPayload>(
    QUEUE_NAME,
    async (job: Job<ConnectorHealthCheckPayload>) => {
      const limit = job.data.limit ?? 25;
      const result = await connectorsService.runHealthCheckSweep(workerId, limit);
      if (result.claimed > 0) {
        console.log(
          `[ConnectorHealthCheck] Job ${job.id} claimed=${result.claimed} ` +
          `succeeded=${result.succeeded} failed=${result.failed}`,
        );
      }
    },
    {
      connection: queueConnection,
      concurrency: 1,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[ConnectorHealthCheck] Job ${job.id} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[ConnectorHealthCheck] Job ${job?.id ?? 'unknown'} failed: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error('[ConnectorHealthCheck] Worker-level error:', err.message);
  });

  console.log(`[ConnectorHealthCheck] Worker started - listening on queue "${QUEUE_NAME}"`);
  return worker;
};

export async function scheduleConnectorHealthCheckDispatch(): Promise<void> {
  const queue = getQueue(QUEUE_NAME);
  const pruned = await pruneLegacyJobSchedulers(queue, REPEAT_JOB_ID);
  if (pruned > 0) {
    console.log(`[ConnectorHealthCheck] Pruned ${pruned} legacy repeatable scheduler(s)`);
  }

  // The 60-second repeat interval below is only the *poll* frequency — it
  // decides how often we check for due work, not when any given connection
  // is actually health-checked. Actual per-connection timing is jittered via
  // connections.next_health_check_at (set by connectorsService, Plan 40-03),
  // so most poll ticks find zero-to-few connections due and this stays cheap
  // even as the connection count scales up.
  await queue.upsertJobScheduler(
    REPEAT_JOB_ID,
    { every: 60 * 1000 },
    {
      name: 'dispatch',
      data: { limit: 25 },
      opts: {
        removeOnComplete: { count: 10 },
        removeOnFail: { count: 10 },
      },
    },
  );

  console.log('[ConnectorHealthCheck] Repeatable dispatch job scheduled (every 60 sec poll)');
}
