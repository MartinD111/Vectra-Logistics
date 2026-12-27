'use client';

import type { ElementType } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Loader2,
  Mail,
  Phone,
  User as UserIcon,
} from 'lucide-react';
import { useState } from 'react';
import {
  VxAvatar,
  VxBadge,
  VxButton,
  VxCard,
  VxEmptyState,
  VxInput,
  VxSelect,
} from '@vectra/ui';
import { useDriver, useUpdateDriver, FileUploader, DocumentList } from '@vectra/data';
import type { Driver, UpdateDriverDto } from '@vectra/data';
import { ApiError } from '@/lib/api/client';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';

const STATUS_LABELS: Record<Driver['status'], string> = {
  active: 'Active',
  inactive: 'Inactive',
  on_leave: 'On Leave',
};

const STATUS_TONE: Record<Driver['status'], string> = {
  active: 'bg-vx-risk-g-bg text-vx-risk-g-fg',
  inactive: 'bg-vx-surface-2 text-vx-ink-2',
  on_leave: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
};

export default function DriverDetailPage() {
  const params = useParams<{ slug?: string | string[]; id: string }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const fleetHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/fleet') : '/fleet';
  const id = params?.id;
  const router = useRouter();
  const { data: d, isLoading, error } = useDriver(id);
  const update = useUpdateDriver(id ?? '');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<UpdateDriverDto>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <VxCard role="status" className="flex items-center gap-3 text-vx-body text-vx-ink-2">
            <Loader2 className="h-5 w-5 animate-vx-spin text-vx-accent" aria-hidden="true" />
            <span>Loading driver…</span>
          </VxCard>
        </div>
      </div>
    );
  }

  if (error || !d) {
    return (
      <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <VxCard variant="raised">
            <VxEmptyState
              variant="error"
              headingAs="h2"
              title="Driver not found"
              body="This driver record could not be loaded or does not exist."
              action={
                <Link
                  href={fleetHref}
                  className="inline-flex min-h-11 items-center gap-2 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to fleet
                </Link>
              }
            />
          </VxCard>
        </div>
      </div>
    );
  }

  async function save() {
    if (!id) return;
    setSaveError(null);
    try {
      await update.mutateAsync(form);
      setEditing(false);
      setForm({});
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : 'Save failed.');
    }
  }

  const fullName = `${d.first_name} ${d.last_name}`.trim();

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink animate-vx-fade-in">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <VxButton
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => router.back()}
          >
            Back
          </VxButton>
          <Link
            href={fleetHref}
            className="text-vx-label font-semibold text-vx-ink-2 hover:text-vx-ink hover:underline"
          >
            Fleet overview
          </Link>
        </div>

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <VxAvatar
              name={fullName}
              size={40}
              decorative
              className="h-12 w-12 rounded-vx-lg bg-vx-accent-soft text-vx-accent text-vx-heading"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-vx-display font-semibold text-vx-ink">{fullName}</h1>
                <VxBadge className={`rounded-vx-full px-2.5 py-0.5 ${STATUS_TONE[d.status]}`}>
                  {STATUS_LABELS[d.status]}
                </VxBadge>
              </div>
              <p className="font-mono text-vx-label text-vx-ink-3">{d.id}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editing && (
              <VxButton
                type="button"
                variant="secondary"
                size="lg"
                disabled={update.isPending}
                onClick={() => {
                  setEditing(false);
                  setForm({});
                  setSaveError(null);
                }}
              >
                Cancel edit
              </VxButton>
            )}
            <VxButton
              type="button"
              variant="primary"
              size="lg"
              loading={update.isPending}
              onClick={() => (editing ? void save() : setEditing(true))}
            >
              {editing ? 'Save changes' : 'Edit'}
            </VxButton>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg p-3 text-vx-body text-vx-risk-r-fg"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>{saveError}</p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <VxCard variant="raised" className="space-y-4">
            <h2 className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">Contact</h2>
            <Field
              icon={UserIcon}
              label="First name"
              value={d.first_name}
              editable={editing}
              onChange={(v) => setForm((p) => ({ ...p, first_name: v }))}
            />
            <Field
              icon={UserIcon}
              label="Last name"
              value={d.last_name}
              editable={editing}
              onChange={(v) => setForm((p) => ({ ...p, last_name: v }))}
            />
            <Field
              icon={Phone}
              label="Phone"
              value={d.phone ?? ''}
              editable={editing}
              onChange={(v) => setForm((p) => ({ ...p, phone: v }))}
            />
            <Field
              icon={Mail}
              label="Email"
              value={d.email ?? ''}
              editable={editing}
              onChange={(v) => setForm((p) => ({ ...p, email: v }))}
            />
            <Field
              icon={CreditCard}
              label="Licence number"
              value={d.license_number ?? ''}
              editable={editing}
              onChange={(v) => setForm((p) => ({ ...p, license_number: v }))}
            />
            <div>
              {editing ? (
                <VxSelect
                  label="Status"
                  size="lg"
                  defaultValue={d.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as UpdateDriverDto['status'] }))}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="on_leave">On Leave</option>
                </VxSelect>
              ) : (
                <>
                  <p className="mb-1 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">Status</p>
                  <VxBadge className={`rounded-vx-full px-2.5 py-0.5 ${STATUS_TONE[d.status]}`}>
                    {STATUS_LABELS[d.status]}
                  </VxBadge>
                </>
              )}
            </div>
          </VxCard>

          <VxCard variant="raised" className="space-y-4">
            <h2 className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">Documents</h2>
            <DocumentList subject="driver" subjectId={d.id} emptyMessage="No documents on file for this driver yet." />
            <div className="border-t border-vx-line pt-3">
              <FileUploader
                subject="driver"
                subjectId={d.id}
                allowedTypes={['license', 'adr_certificate', 'tachograph_card', 'medical', 'other']}
                showDates
                label="Upload driver document"
              />
            </div>
          </VxCard>
        </div>
      </div>
    </div>
  );
}

function Field({
  icon: Icon,
  label,
  value,
  editable,
  onChange,
}: {
  icon: ElementType;
  label: string;
  value: string;
  editable: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      {editable ? (
        <VxInput
          label={label}
          size="lg"
          defaultValue={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <>
          <p className="mb-1 flex items-center gap-1.5 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </p>
          <p className="text-vx-body font-semibold text-vx-ink">{value || '—'}</p>
        </>
      )}
    </div>
  );
}
