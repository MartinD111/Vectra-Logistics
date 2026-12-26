import { AppError } from '../../core/errors/AppError';
import { crmRepository } from './crm.repository';
import { projectsRepository } from '../projects/projects.repository';
import { teamRepository } from '../team/team.repository';
import { kpiRepository } from '../kpi/kpi.repository';
import { computeCreditRiskDetail } from '../kpi/evaluators/creditRisk.evaluator';
import { outlookRepository } from '../outlook/outlook.repository';
import { CREDIT_ACTIVE_STATUSES, relationIds } from '../fleet/dispatch-credit.service';
import {
  ClientRecord, ResolvedClientProjectView, ClientPageRecord, ClientTimelineEntry, ImportClientsResult, ImportClientRow,
  ImportRowResult, ClientDashboardProjection, ClientEmailsProjection, ClientLoadsProjection,
  ClientRiskDisplay, ClientLoadProjection,
} from './crm.types';
import { CreateClientSchema } from './dto/create-client.dto';
import { UpdateClientSchema } from './dto/update-client.dto';
import { LinkProjectSchema } from './dto/link-project.dto';
import { UpdateClientPageSchema } from './dto/update-client-page.dto';

class CrmService {
  // ── Clients ──
  async listClients(companyId: string): Promise<ClientDashboardProjection[]> {
    const clients = await crmRepository.listClients(companyId);
    return Promise.all(clients.map((client) => this.getDashboardProjection(client, companyId)));
  }

  async getClient(id: string, companyId: string): Promise<ClientRecord> {
    const client = await crmRepository.findClient(id, companyId);
    if (!client) throw new AppError(404, 'Client not found');
    return client;
  }

  async getClientDashboard(id: string, companyId: string): Promise<ClientDashboardProjection> {
    return this.getDashboardProjection(await this.getClient(id, companyId), companyId);
  }

  private async getDashboardProjection(client: ClientRecord, companyId: string): Promise<ClientDashboardProjection> {
    const [dso_days, last_email_at, open_load_count, overdueCount] = await Promise.all([
      crmRepository.getClientDsoDays(client.id, companyId),
      crmRepository.getClientLastEmailAt(client.id, companyId),
      crmRepository.countClientOpenLoads(client.id, companyId),
      kpiRepository.countOverdueInvoices(companyId, client.id),
    ]);
    const risk = Number.isFinite(client.credit_limit) && Number.isFinite(client.outstanding_balance)
      ? this.toRiskDisplay(computeCreditRiskDetail(client, overdueCount))
      : this.unavailableRisk();
    return {
      client,
      metrics: {
        dso_days,
        last_email_at,
        open_load_count,
      },
      risk,
    };
  }

  private toRiskDisplay(detail: ReturnType<typeof computeCreditRiskDetail>): ClientRiskDisplay {
    if (!Number.isFinite(detail.utilization_pct)) {
      return this.unavailableRisk();
    }
    if (detail.over_limit || detail.has_overdue_invoices) {
      const reasons: string[] = [];
      if (detail.over_limit) reasons.push('Credit limit reached or exceeded');
      if (detail.has_overdue_invoices) reasons.push(`${detail.overdue_invoice_count} overdue invoice${detail.overdue_invoice_count === 1 ? '' : 's'}`);
      return { tier: 'red', reason: reasons.join('; '), blocked: true, ...detail };
    }
    if (detail.utilization_pct >= 80) {
      return { tier: 'amber', reason: 'Credit usage is at or above 80% of the limit.', blocked: false, ...detail };
    }
    return { tier: 'green', reason: 'No overdue invoices and credit usage is below 80%.', blocked: false, ...detail };
  }

  private unavailableRisk(): ClientRiskDisplay {
    return { tier: 'unavailable', reason: 'Credit data is unavailable.', blocked: false,
      utilization_pct: null, over_limit: null, has_overdue_invoices: null, overdue_invoice_count: null };
  }

  async createClient(companyId: string, body: unknown): Promise<ClientRecord> {
    const parsed = CreateClientSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const d = parsed.data;
    if (d.responsible_employee_id) {
      await this.assertResponsibleEmployee(d.responsible_employee_id, companyId);
    }
    return crmRepository.createClient(companyId, {
      name: d.name,
      country: d.country.toUpperCase(),
      vat_id: d.vat_id ?? null,
      email: d.email ?? null,
      credit_limit: d.credit_limit ?? 10000,
      default_rate_eur: d.default_rate_eur ?? null,
      notes: d.notes ?? null,
      address: d.address ?? null,
      responsible_employee_id: d.responsible_employee_id ?? null,
    });
  }

  async updateClient(id: string, companyId: string, body: unknown): Promise<ClientRecord> {
    const parsed = UpdateClientSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (parsed.data.responsible_employee_id) {
      await this.assertResponsibleEmployee(parsed.data.responsible_employee_id, companyId);
    }
    const patch = { ...parsed.data, country: parsed.data.country?.toUpperCase() };
    const updated = await crmRepository.updateClient(id, companyId, patch);
    if (!updated) throw new AppError(404, 'Client not found');
    return updated;
  }

  // ── Client-Project Links (D-02: override ?? global) ──
  async listClientProjectLinks(clientId: string, companyId: string): Promise<ResolvedClientProjectView[]> {
    const client = await this.getClient(clientId, companyId);
    const links = await crmRepository.listProjectLinks(clientId, companyId);
    return links.map((l) => ({
      client_id: l.client_id,
      project_id: l.project_id,
      rate_eur: l.override_rate_eur ?? client.default_rate_eur,
      responsible_employee_id: l.override_responsible_employee_id ?? client.responsible_employee_id,
      notes: l.override_notes ?? client.notes,
      is_overridden: {
        rate: l.override_rate_eur !== null,
        responsible_employee: l.override_responsible_employee_id !== null,
        notes: l.override_notes !== null,
      },
    }));
  }

  async upsertClientProjectLink(clientId: string, companyId: string, body: unknown): Promise<ResolvedClientProjectView> {
    const parsed = LinkProjectSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const client = await this.getClient(clientId, companyId);
    await this.assertOwnedProject(parsed.data.project_id, companyId);
    if (parsed.data.override_responsible_employee_id) {
      await this.assertResponsibleEmployee(parsed.data.override_responsible_employee_id, companyId);
    }
    const link = await crmRepository.upsertProjectLink(companyId, {
      client_id: clientId,
      project_id: parsed.data.project_id,
      override_rate_eur: parsed.data.override_rate_eur ?? null,
      override_responsible_employee_id: parsed.data.override_responsible_employee_id ?? null,
      override_notes: parsed.data.override_notes ?? null,
    });
    return {
      client_id: link.client_id,
      project_id: link.project_id,
      rate_eur: link.override_rate_eur ?? client.default_rate_eur,
      responsible_employee_id: link.override_responsible_employee_id ?? client.responsible_employee_id,
      notes: link.override_notes ?? client.notes,
      is_overridden: {
        rate: link.override_rate_eur !== null,
        responsible_employee: link.override_responsible_employee_id !== null,
        notes: link.override_notes !== null,
      },
    };
  }

  async unlinkClientProject(clientId: string, projectId: string, companyId: string): Promise<void> {
    await this.getClient(clientId, companyId);
    await this.assertOwnedProject(projectId, companyId);
    await crmRepository.deleteProjectLink(clientId, projectId, companyId);
  }

  // Cross-domain ownership check (V4 Access Control, T-03-01/T-03-02): mirrors
  // projects.service.ts's private assertOwnedProject, but implemented locally
  // since that method is private to ProjectsService. Reuses the public
  // projectsRepository.findProject export rather than adding a new one.
  private async assertOwnedProject(projectId: string, companyId: string): Promise<void> {
    const p = await projectsRepository.findProjectForCompany(projectId, companyId);
    if (!p) throw new AppError(404, 'Project not found');
  }

  // ── Client Pages (D-07/D-08: idempotent get-or-create, one page per client) ──
  async getOrCreateClientPage(clientId: string, companyId: string, createdBy: string | null): Promise<ClientPageRecord> {
    await this.getClient(clientId, companyId);
    const existing = await crmRepository.findClientPage(clientId, companyId);
    if (existing) return existing;
    return crmRepository.createClientPage(companyId, clientId, createdBy, {});
  }

  async updateClientPage(pageId: string, companyId: string, body: unknown): Promise<ClientPageRecord> {
    const parsed = UpdateClientPageSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const updated = await crmRepository.updateClientPage(pageId, companyId, parsed.data);
    if (!updated) throw new AppError(404, 'Client page not found');
    return updated;
  }

  // ── Client Timeline (merged emails/invoices/kpi feed, date-sorted) ──
  async getClientTimeline(clientId: string, companyId: string): Promise<ClientTimelineEntry[]> {
    await this.getClient(clientId, companyId);
    const [emails, invoices, kpiResults] = await Promise.all([
      crmRepository.listClientEmails(clientId, companyId),
      crmRepository.listClientInvoices(clientId, companyId),
      crmRepository.listClientKpiResults(clientId, companyId),
    ]);

    const entries: ClientTimelineEntry[] = [
      ...emails.map((e) => ({
        type: 'email' as const,
        id: e.id,
        occurred_at: e.received_at,
        summary: `Email: ${e.subject}`,
      })),
      ...invoices.map((i) => ({
        type: 'invoice' as const,
        id: i.id,
        occurred_at: i.issued_at,
        summary: `Invoice ${i.number} — €${i.amount_total}`,
      })),
      ...kpiResults.map((k) => ({
        type: 'kpi' as const,
        id: k.id,
        occurred_at: k.period_start,
        summary: `${k.rule_name}: ${k.status}`,
      })),
    ];

    return entries.sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0));
  }

  // ── Bulk Excel Import (IMP-02/IMP-03/IMP-04, D-03: per-row commit, no batch-wide rollback) ──
  async importClients(companyId: string, body: unknown): Promise<ImportClientsResult> {
    if (!Array.isArray(body)) throw new AppError(400, 'Import payload must be an array of rows');
    const rows = body.map((entry): ImportClientRow => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new AppError(400, 'Each import row must include a source_row and values');
      }
      const { source_row, values } = entry as Record<string, unknown>;
      if (!Number.isInteger(source_row) || (source_row as number) <= 0) {
        throw new AppError(400, 'Each import row source_row must be a positive integer');
      }
      if (!values || typeof values !== 'object' || Array.isArray(values)) {
        throw new AppError(400, 'Each import row values must be an object');
      }
      return { source_row: source_row as number, values: values as Record<string, unknown> };
    });

    const results: ImportRowResult[] = [];

    for (const { source_row: row, values: raw } of rows) {
      try {
        let responsibleEmployeeId: string | null = null;
        const rawEmail = raw.responsible_employee_email;
        if (typeof rawEmail === 'string' && rawEmail.trim() !== '') {
          responsibleEmployeeId = await this.resolveResponsibleEmployee(rawEmail, companyId);
        }

        const rawVatId = raw.vat_id;
        if (typeof rawVatId === 'string' && rawVatId.trim() !== '') {
          const existing = await crmRepository.findClientByVatId(rawVatId, companyId);
          if (existing) {
            results.push({ row, status: 'skipped', reason: 'Client with this VAT ID already exists' });
            continue;
          }
        }

        const { responsible_employee_email: _ignored, ...rest } = raw;
        const candidate = { ...rest, responsible_employee_id: responsibleEmployeeId };

        const parsed = CreateClientSchema.safeParse(candidate);
        if (!parsed.success) {
          results.push({ row, status: 'failed', reason: parsed.error.issues[0].message });
          continue;
        }

        const d = parsed.data;
        const client = await crmRepository.createClient(companyId, {
          name: d.name,
          country: d.country.toUpperCase(),
          vat_id: d.vat_id ?? null,
          email: d.email ?? null,
          credit_limit: d.credit_limit ?? 10000,
          default_rate_eur: d.default_rate_eur ?? null,
          notes: d.notes ?? null,
          address: d.address ?? null,
          responsible_employee_id: d.responsible_employee_id ?? null,
        });
        results.push({ row, status: 'created', client });
      } catch (err) {
        const reason = err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unexpected error importing row';
        results.push({ row, status: 'failed', reason });
      }
    }

    return {
      created: results.filter((r) => r.status === 'created').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      failed: results.filter((r) => r.status === 'failed').length,
      results,
    };
  }

  private async assertResponsibleEmployee(employeeId: string, companyId: string): Promise<void> {
    const member = await teamRepository.findMember(employeeId, companyId);
    if (!member) throw new AppError(404, 'Responsible employee not found');
  }

  private async resolveResponsibleEmployee(email: string, companyId: string): Promise<string> {
    const member = await teamRepository.findMemberByEmail(email, companyId);
    if (!member) throw new AppError(404, 'No team member found with this email');
    return member.id;
  }

  async getClientEmails(clientId: string, companyId: string): Promise<ClientEmailsProjection> {
    await this.getClient(clientId, companyId);
    const [emails, connection] = await Promise.all([
      crmRepository.listClientEmailEvidence(clientId, companyId),
      outlookRepository.find(companyId),
    ]);
    if (!connection || connection.status !== 'connected') {
      return { emails, source: { status: 'disconnected', last_sync_at: null,
        message: 'Outlook is not connected; only previously persisted sent mail can be shown.' } };
    }
    if (connection.creds.demo) {
      return { emails, source: { status: 'demo', last_sync_at: connection.last_sync_at?.toISOString() ?? null,
        message: 'Outlook demo mode does not provide synced sent mail.' } };
    }
    return { emails, source: { status: 'connected', last_sync_at: connection.last_sync_at?.toISOString() ?? null,
      message: emails.length ? 'Synced sent mail from Outlook.' : 'No synced sent mail.' } };
  }

  async getClientLoads(clientId: string, companyId: string): Promise<ClientLoadsProjection> {
    await this.getClient(clientId, companyId);
    const [records, open_count] = await Promise.all([
      crmRepository.listClientLoadEvidence(clientId, companyId),
      crmRepository.countClientOpenLoads(clientId, companyId),
    ]);
    const loads: ClientLoadProjection[] = records
      .filter((row) => relationIds(row.props.client).includes(clientId))
      .map((row) => {
        const rate = Number(row.props.agreed_rate);
        return {
          id: row.id,
          collection_id: row.collection_id,
          load_number: typeof row.props.load_number === 'string' && row.props.load_number.trim() !== '' ? row.props.load_number : row.id,
          status: typeof row.props.status === 'string' ? row.props.status : null,
          agreed_rate: Number.isFinite(rate) ? rate : null,
          updated_at: new Date(row.updated_at).toISOString(),
        };
      });
    return { open_count, loads };
  }

  async getClientRisk(clientId: string, companyId: string): Promise<{
    status: 'ok' | 'at_risk';
    utilization_pct: number;
    over_limit: boolean;
    has_overdue_invoices: boolean;
  }> {
    const client = await this.getClient(clientId, companyId);
    const overdueCount = await kpiRepository.countOverdueInvoices(companyId, clientId);
    const detail = computeCreditRiskDetail(client, overdueCount);
    return {
      status: detail.at_risk ? 'at_risk' : 'ok',
      utilization_pct: detail.utilization_pct,
      over_limit: detail.over_limit,
      has_overdue_invoices: detail.has_overdue_invoices,
    };
  }
}

export const crmService = new CrmService();
