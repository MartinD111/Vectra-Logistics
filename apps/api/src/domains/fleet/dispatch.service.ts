import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import {
  LoadLifecycleStatus,
  StopStatus,
  VALID_LOAD_TRANSITIONS,
  StopRecordProps,
  LoadRecordProps,
} from './dispatch.types';

export class DispatchService {
  async reorderStops(companyId: string, loadId: string, stopIdsInOrder: string[]) {
    if (!Array.isArray(stopIdsInOrder) || stopIdsInOrder.length === 0) {
      throw new AppError(400, 'stop_ids must be a non-empty array of IDs');
    }

    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    // Update sequence_index on each stop record
    for (let i = 0; i < stopIdsInOrder.length; i++) {
      const stopId = stopIdsInOrder[i];
      const stop = await recordsRepository.findRecord(stopId, companyId);
      if (!stop) {
        throw new AppError(404, `Stop ${stopId} not found`);
      }
      const existingProps = (stop.props as StopRecordProps) || {};
      await recordsRepository.updateRecord(stopId, companyId, {
        props: {
          ...existingProps,
          sequence_index: i + 1,
          load: loadId,
        },
      });
    }

    // Also update the load's stops property array
    const existingLoadProps = (load.props as LoadRecordProps) || {};
    await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...existingLoadProps,
        stops: stopIdsInOrder,
      },
    });

    return {
      success: true,
      load_id: loadId,
      reordered_count: stopIdsInOrder.length,
      stop_ids: stopIdsInOrder,
    };
  }

  async updateStopStatus(
    companyId: string,
    stopId: string,
    status: StopStatus,
    manualOverride: boolean = true
  ) {
    const validStatuses: StopStatus[] = ['pending', 'arrived', 'departed', 'completed'];
    if (!validStatuses.includes(status)) {
      throw new AppError(400, `Invalid stop status: ${status}. Must be one of: ${validStatuses.join(', ')}`);
    }

    const stop = await recordsRepository.findRecord(stopId, companyId);
    if (!stop) {
      throw new AppError(404, `Stop ${stopId} not found`);
    }

    const existingProps = (stop.props as StopRecordProps) || {};
    const updated = await recordsRepository.updateRecord(stopId, companyId, {
      props: {
        ...existingProps,
        status,
        manual_override: manualOverride,
        status_updated_at: new Date().toISOString(),
      },
    });

    return updated;
  }

  async transitionLoadStatus(
    companyId: string,
    loadId: string,
    nextStatus: LoadLifecycleStatus,
    note?: string
  ) {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const existingProps = (load.props as LoadRecordProps) || {};
    const currentStatus: LoadLifecycleStatus = existingProps.status || 'draft';

    if (currentStatus === nextStatus) {
      return load;
    }

    const allowedNext = VALID_LOAD_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new AppError(
        400,
        `Invalid status transition from '${currentStatus}' to '${nextStatus}'. Allowed transitions: ${allowedNext.join(', ') || 'none'}`
      );
    }

    const updated = await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...existingProps,
        status: nextStatus,
        status_updated_at: new Date().toISOString(),
        status_note: note || existingProps.status_note,
      },
    });

    return updated;
  }
}

export const dispatchService = new DispatchService();
