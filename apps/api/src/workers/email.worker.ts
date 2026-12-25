import { Worker, Job } from 'bullmq';
import { queueConnection } from '../core/queue';
import { outlookRepository } from '../domains/outlook/outlook.repository';
import { outlookService } from '../domains/outlook/outlook.service';

interface EmailSyncPayload {
  // Empty — this is a system-triggered sweep job, no input needed.
}

// Extracted from the Worker processor callback so it is directly testable
// without spinning up a real BullMQ Worker/Redis connection (mirrors
// telematics.worker.ts's exported fetchActiveIntegrations/extractApiKey
// convention). CR-03: every Promise.allSettled result is now inspected —
// a rejected per-company sync is logged instead of silently vanishing.
export async function runEmailSyncSweep(): Promise<void> {
  const mailboxes = await outlookRepository.listConnectedMailboxes();

  if (mailboxes.length === 0) {
    console.log('[EmailSync] No connected mailboxes — skipping sweep');
    return;
  }

  const results = await Promise.allSettled(
    mailboxes.map((mb) => outlookService.syncEmails(mb.company_id, null)),
  );

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const companyId = mailboxes[index].company_id;
      console.error(
        `[EmailSync] Sync failed for company ${companyId}:`,
        result.reason instanceof Error ? result.reason.message : String(result.reason),
      );
    }
  });

  console.log(`[EmailSync] Sweep complete — processed ${mailboxes.length} mailbox(es)`);
}

export const startEmailWorker = (): Worker => {
  const worker = new Worker<EmailSyncPayload>(
    'email-sync',
    async (_job: Job<EmailSyncPayload>) => {
      console.log('[EmailSync] Starting mailbox sweep…');
      await runEmailSyncSweep();
    },
    {
      connection: queueConnection,
      concurrency: 1,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[EmailSync] Job ${job.id} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[EmailSync] Job ${job?.id ?? 'unknown'} failed: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error('[EmailSync] Worker-level error:', err.message);
  });

  console.log('[EmailSync] Worker started — listening on queue "email-sync"');
  return worker;
};

export async function scheduleEmailSync(): Promise<void> {
  const { getQueue, pruneLegacyJobSchedulers } = await import('../core/queue');
  const queue = getQueue('email-sync');
  const pruned = await pruneLegacyJobSchedulers(queue, 'email-sync-repeatable');
  if (pruned > 0) {
    console.log(`[EmailSync] Pruned ${pruned} legacy repeatable scheduler(s)`);
  }

  await queue.upsertJobScheduler(
    'email-sync-repeatable',
    { every: 15 * 60 * 1000 }, // every 15 minutes
    {
      name: 'sync',
      data: {},
      opts: {
        removeOnComplete: { count: 10 },
        removeOnFail: { count: 5 },
      },
    },
  );

  console.log('[EmailSync] Repeatable sync job scheduled (every 15 min)');
}
