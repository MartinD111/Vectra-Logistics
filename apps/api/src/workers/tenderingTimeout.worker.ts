import { Worker, Job } from 'bullmq';
import { queueConnection, getQueue } from '../core/queue';

export interface TenderTimeoutPayload {
  companyId: string;
  loadId: string;
  tenderId: string;
}

export const TENDERING_TIMEOUT_QUEUE = 'tendering-timeout';

export const startTenderingTimeoutWorker = (): Worker => {
  const worker = new Worker<TenderTimeoutPayload>(
    TENDERING_TIMEOUT_QUEUE,
    async (job: Job<TenderTimeoutPayload>) => {
      const { companyId, loadId, tenderId } = job.data;
      console.log(
        `[TenderingTimeout] Processing timeout for tender ${tenderId} (load=${loadId}, company=${companyId})`,
      );

      // Dynamically import service to prevent any circular dependency at boot
      const { waterfallTenderingService } = await import(
        '../domains/tendering/waterfall.service'
      );

      // The job only requests expiration; PostgreSQL load/tender state decides whether it is stale.
      const result = await waterfallTenderingService.handleTimeout(tenderId, companyId, loadId);
      if (result === null) {
        console.log(`[TenderingTimeout] Tender ${tenderId} was already resolved; skipping timeout expiration.`);
        return;
      }
    },
    {
      connection: queueConnection,
      concurrency: 5,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[TenderingTimeout] Job ${job.id} for tender ${job.data?.tenderId} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(
      `[TenderingTimeout] Job ${job?.id ?? 'unknown'} failed for tender ${job?.data?.tenderId}: ${err.message}`,
    );
  });

  worker.on('error', (err) => {
    console.error('[TenderingTimeout] Worker-level error:', err.message);
  });

  console.log(`[TenderingTimeout] Worker started - listening on queue "${TENDERING_TIMEOUT_QUEUE}"`);
  return worker;
};

/**
 * Enqueues a delayed BullMQ job to trigger tender timeout if not accepted/rejected in time.
 */
export async function scheduleTenderTimeout(
  companyId: string,
  loadId: string,
  tenderId: string,
  delayMs: number,
): Promise<Job<TenderTimeoutPayload>> {
  const queue = getQueue(TENDERING_TIMEOUT_QUEUE);
  const jobId = `tender-timeout-${tenderId}`;

  const job = await queue.add(
    'expire-tender',
    { companyId, loadId, tenderId },
    {
      jobId,
      delay: Math.max(0, delayMs),
      removeOnComplete: true,
      removeOnFail: { count: 20 },
    },
  );

  return job as Job<TenderTimeoutPayload>;
}

/**
 * Attempts to remove a scheduled timeout job if tender was accepted/rejected ahead of expiry.
 */
export async function cancelTenderTimeout(tenderId: string): Promise<boolean> {
  try {
    const queue = getQueue(TENDERING_TIMEOUT_QUEUE);
    const jobId = `tender-timeout-${tenderId}`;
    const job = await queue.getJob(jobId);
    if (job) {
      await job.remove();
      return true;
    }
  } catch (err) {
    console.warn(`[TenderingTimeout] Failed to remove timeout job for tender ${tenderId}:`, err);
  }
  return false;
}
