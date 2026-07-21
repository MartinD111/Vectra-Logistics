import { notificationsService } from '../notifications/notifications.service';

/**
 * Single implementation of "create a workflow-triggered notification".
 * Shared by workflows.service.ts::manualRun and (in a later task within
 * this same plan) ACTION_HANDLERS['action.notification.create'] — do not
 * duplicate this logic elsewhere.
 */
export async function executeNotificationCreateAction(input: {
  userId: string;
  title: string;
  body?: string;
  link?: string;
}): Promise<{ notificationId: string }> {
  const notification = await notificationsService.create({
    userId: input.userId,
    type: 'workflow',
    title: input.title,
    body: input.body,
    link: input.link ?? '/automations',
  });
  return { notificationId: notification.id };
}
