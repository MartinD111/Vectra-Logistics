export interface QuickAssignFields {
  loadId: string | null | undefined;
  clientId: string;
  loadAmount: number;
  carrierName: string;
  carrierEmail: string;
  driverName: string;
  driverEmail: string;
}

export interface AssignmentErrorPresentation {
  title: string;
  reason: string;
  facts: string[];
  nextStep: string | null;
}

export const MISSING_LOAD_ID_MESSAGE =
  'This load could not be verified. Refresh the dispatch list before assigning.';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPersistedLoadId(loadId: string | null | undefined): loadId is string {
  return typeof loadId === 'string' && UUID_PATTERN.test(loadId);
}

export function buildQuickAssignInput(fields: QuickAssignFields): Record<string, unknown> | null {
  if (!isPersistedLoadId(fields.loadId)) return null;
  const input: Record<string, unknown> = {
    load_id: fields.loadId,
    client_id: fields.clientId,
    load_amount: fields.loadAmount,
  };
  // Optional action fields accept strings only. Omission preserves existing details.
  const optional = {
    carrier_name: fields.carrierName,
    carrier_email: fields.carrierEmail,
    driver_name: fields.driverName,
    driver_email: fields.driverEmail,
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value.trim()) input[key] = value.trim();
  }
  return input;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function euro(value: number): string {
  return `€${value.toFixed(2)}`;
}

export function buildAssignmentErrorPresentation(
  code: string | undefined,
  details: unknown,
  reason: string,
  status?: number,
): AssignmentErrorPresentation {
  const safeDetails = details && typeof details === 'object'
    ? details as Record<string, unknown>
    : {};
  const facts: string[] = [];

  if (code === 'credit_overdue' && isFiniteNumber(safeDetails.overdue_count)) {
    facts.push(`Overdue invoices: ${safeDetails.overdue_count}`);
  } else if (code === 'credit_data_unavailable' && typeof safeDetails.field === 'string') {
    facts.push(`Unavailable credit data: ${safeDetails.field}`);
  } else if (code === 'credit_limit_exceeded') {
    if (isFiniteNumber(safeDetails.outstanding_balance)) {
      facts.push(`Outstanding balance: ${euro(safeDetails.outstanding_balance)}`);
    }
    if (isFiniteNumber(safeDetails.proposed_amount)) {
      facts.push(`Proposed amount: ${euro(safeDetails.proposed_amount)}`);
    }
    if (isFiniteNumber(safeDetails.credit_limit)) {
      facts.push(`Credit limit: ${euro(safeDetails.credit_limit)}`);
    }
  }

  const nextStep = code === 'credit_overdue'
    ? 'Settle the overdue invoice or ask an authorized billing/admin user to record a formal waiver, then retry.'
    : code === 'credit_data_unavailable'
      ? 'Ask billing/admin to correct the client\'s credit records, then retry.'
      : null;

  return {
    title: code?.startsWith('credit_') || status === 403 ? 'Assignment blocked' : 'Assignment could not be confirmed',
    reason,
    facts,
    nextStep,
  };
}
