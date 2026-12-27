'use client';

import type { ElementType } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Hash,
  Loader2,
  Package,
  Scale,
  Truck,
  Weight,
} from 'lucide-react';
import {
  VxBadge,
  VxButton,
  VxCard,
  VxEmptyState,
  VxInput,
} from '@vectra/ui';
import { useVehicle, useUpdateVehicle, FileUploader, DocumentList } from '@vectra/data';
import type { Vehicle } from '@vectra/data';
import { ApiError } from '@/lib/api/client';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';

export default function VehicleDetailPage() {
  const params = useParams<{ slug?: string | string[]; id: string }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const fleetHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/fleet') : '/fleet';
  const id = params?.id;
  const router = useRouter();
  const { data: v, isLoading, error } = useVehicle(id);
  const update = useUpdateVehicle(id ?? '');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<Vehicle>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <VxCard role="status" className="flex items-center gap-3 text-vx-body text-vx-ink-2">
            <Loader2 className="h-5 w-5 animate-vx-spin text-vx-accent" aria-hidden="true" />
            <span>Loading vehicle…</span>
          </VxCard>
        </div>
      </div>
    );
  }

  if (error || !v) {
    return (
      <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <VxCard variant="raised">
            <VxEmptyState
              variant="error"
              headingAs="h2"
              title="Vehicle not found"
              body="This vehicle record could not be loaded or does not exist."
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
    setSaveError(null);
    try {
      await update.mutateAsync({
        ...form,
        max_weight_kg: form.max_weight_kg !== undefined ? Number(form.max_weight_kg) : undefined,
        max_volume_m3: form.max_volume_m3 !== undefined ? Number(form.max_volume_m3) : undefined,
        max_pallets: form.max_pallets !== undefined ? Number(form.max_pallets) : undefined,
      });
      setEditing(false);
      setForm({});
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : 'Save failed.');
    }
  }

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
            <div className="flex h-12 w-12 items-center justify-center rounded-vx-lg bg-vx-accent-soft text-vx-accent">
              <Truck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-vx-display font-semibold text-vx-ink">{v.license_plate}</h1>
                <VxBadge variant="neutral">{v.vehicle_type}</VxBadge>
              </div>
              <p className="font-mono text-vx-label text-vx-ink-3">{v.id}</p>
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
            <h2 className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">Specifications</h2>
            <Field
              icon={Hash}
              label="Licence plate"
              value={v.license_plate}
              editable={editing}
              onChange={(val) => setForm((p) => ({ ...p, license_plate: val }))}
            />
            <Field
              icon={Truck}
              label="Vehicle type"
              value={v.vehicle_type}
              editable={editing}
              onChange={(val) => setForm((p) => ({ ...p, vehicle_type: val }))}
            />
            <Field
              icon={Weight}
              label="Max weight (kg)"
              type="number"
              value={String(v.max_weight_kg)}
              editable={editing}
              onChange={(val) => setForm((p) => ({ ...p, max_weight_kg: Number(val) }))}
            />
            <Field
              icon={Scale}
              label="Max volume (m³)"
              type="number"
              value={String(v.max_volume_m3)}
              editable={editing}
              onChange={(val) => setForm((p) => ({ ...p, max_volume_m3: Number(val) }))}
            />
            <Field
              icon={Package}
              label="Max pallets"
              type="number"
              value={String(v.max_pallets)}
              editable={editing}
              onChange={(val) => setForm((p) => ({ ...p, max_pallets: Number(val) }))}
            />
          </VxCard>

          <VxCard variant="raised" className="space-y-4">
            <h2 className="text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">Documents</h2>
            <DocumentList subject="vehicle" subjectId={v.id} emptyMessage="No vehicle documents on file yet." />
            <div className="border-t border-vx-line pt-3">
              <FileUploader
                subject="vehicle"
                subjectId={v.id}
                allowedTypes={['registration', 'insurance', 'inspection', 'other']}
                showDates
                label="Upload vehicle document"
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
  type = 'text',
}: {
  icon: ElementType;
  label: string;
  value: string;
  editable: boolean;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <div>
      {editable ? (
        <VxInput
          label={label}
          type={type}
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
