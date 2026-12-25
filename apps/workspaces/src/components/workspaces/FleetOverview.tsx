'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Plus, RefreshCw, Smartphone } from 'lucide-react';
import { VxButton, VxCard, VxEmptyState, VxMeter, VxSkeleton, VxTabs, useT } from '@vectra/ui';
import { fleetApi, type CreateFleetVehicleInput, type FleetOverviewDriver, type FleetOverviewVehicle } from '@/lib/api/fleet.api';
import { isFleetVehicleFormValid, toCreateFleetVehicleInput, type FleetVehicleFormValues } from '@/lib/fleet/fleetVehicleForm';
import { presentDriverCompliance, presentDriverSafety, presentDriverWarnings, presentFleetHealth, presentFleetOverview } from '@/lib/fleet/fleetOverviewPresentation';
import { useFleetOverview } from '@/lib/hooks/useFleet';

const EMPTY_FORM: FleetVehicleFormValues = { license_plate: '', vehicle_type: '', max_weight_kg: '', max_volume_m3: '', max_pallets: '' };

function reason(value: string | null | undefined, fallback: string): string { return value || fallback; }

function Evidence({ state, detail }: { state: string; detail: string }) {
  const { t } = useT();
  const label = state === 'live' ? t('fleet.state.live') : state === 'demo' ? t('fleet.state.demo') : state === 'empty' ? t('fleet.state.empty') : state === 'stale' ? t('fleet.state.stale') : state === 'failed' ? t('fleet.state.failed') : state === 'loading' ? t('fleet.state.loading') : t('fleet.state.unavailable');
  return <p data-fleet-state={state} className="text-vx-label text-vx-ink-2"><strong>{label}.</strong> {t('fleet.state.detail', { reason: detail })}</p>;
}

function AddVehicleForm({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const client = useQueryClient();
  const [values, setValues] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const set = (field: keyof FleetVehicleFormValues, value: string) => setValues((current) => ({ ...current, [field]: value }));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setFeedback(null);
    try {
      await fleetApi.createVehicle(toCreateFleetVehicleInput(values));
      await client.invalidateQueries({ queryKey: ['fleet-overview'] });
      setFeedback({ error: false, text: t('fleet.add.success') });
      setValues(EMPTY_FORM);
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : t('fleet.add.error') });
    } finally { setSaving(false); }
  };
  const input = 'saas-input !py-2.5 text-sm';
  return <VxCard padding="md" className="space-y-4" aria-label={t('fleet.add.title')}>
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-vx-heading font-semibold">{t('fleet.add.title')}</h2><p className="text-vx-body text-vx-ink-2">{t('fleet.add.body')}</p></div><VxButton variant="ghost" onClick={onDone} aria-label={t('fleet.action.closeForm')}>{t('fleet.action.closeForm')}</VxButton></div>
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-vx-label font-semibold">{t('fleet.add.plate')}<input required value={values.license_plate} onChange={(e) => set('license_plate', e.target.value)} placeholder={t('fleet.add.platePlaceholder')} className={input} /></label>
        <label className="text-vx-label font-semibold">{t('fleet.add.type')}<input required value={values.vehicle_type} onChange={(e) => set('vehicle_type', e.target.value)} placeholder={t('fleet.add.typePlaceholder')} className={input} /></label>
        <label className="text-vx-label font-semibold">{t('fleet.add.weight')}<input type="number" min="0" value={values.max_weight_kg} onChange={(e) => set('max_weight_kg', e.target.value)} className={input} /></label>
        <label className="text-vx-label font-semibold">{t('fleet.add.volume')}<input type="number" min="0" value={values.max_volume_m3} onChange={(e) => set('max_volume_m3', e.target.value)} className={input} /></label>
        <label className="text-vx-label font-semibold">{t('fleet.add.pallets')}<input type="number" min="0" value={values.max_pallets} onChange={(e) => set('max_pallets', e.target.value)} className={input} /></label>
      </div>
      {feedback ? <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p> : null}
      <div className="flex justify-end gap-2"><VxButton variant="secondary" onClick={onDone}>{t('fleet.action.cancel')}</VxButton><VxButton type="submit" variant="primary" loading={saving} disabled={!isFleetVehicleFormValid(values)}>{t('fleet.action.save')}</VxButton></div>
    </form>
  </VxCard>;
}

function VehicleCard({ vehicle, slug }: { vehicle: FleetOverviewVehicle; slug: string }) {
  const { t, formatNumber } = useT(); const [expanded, setExpanded] = useState(false);
  const health = presentFleetHealth(vehicle); const diagnosticReason = reason(vehicle.diagnostics.reason, t('fleet.state.unavailable'));
  const service = vehicle.maintenance.state ? t(`fleet.service.${vehicle.maintenance.state}`) : t('fleet.service.unavailable', { reason: reason(vehicle.maintenance.reason, t('fleet.state.unavailable')) });
  return <VxCard padding="md" className="min-w-0">
    <div className="flex items-start justify-between gap-3"><div><Link className="text-vx-heading font-semibold underline" href={`/w/${slug}/vehicles/${vehicle.id}`} aria-label={t('fleet.vehicle.details', { plate: vehicle.license_plate })}>{vehicle.license_plate}</Link><p className="text-vx-body text-vx-ink-2">{t('fleet.vehicle.type')}: {vehicle.vehicle_type}</p></div><span className="text-vx-label text-vx-ink-2">{t('fleet.vehicle.status')}: {health.label}</span></div>
    <dl className="mt-4 grid gap-3 text-vx-body sm:grid-cols-2"><div><dt className="text-vx-label text-vx-ink-2">{t('fleet.vehicle.assignment')}</dt><dd>{t('fleet.vehicle.unassigned', { reason: vehicle.assignment.reason })}</dd></div><div><dt className="text-vx-label text-vx-ink-2">{t('fleet.vehicle.fuel')}</dt><dd>{vehicle.telemetry.provenance === 'live' && vehicle.telemetry.fuel_pct !== null ? `${formatNumber(vehicle.telemetry.fuel_pct)}%` : t('fleet.vehicle.fuelUnavailable', { reason: reason(vehicle.telemetry.reason, t('fleet.state.unavailable')) })}</dd></div></dl>
    <div className="mt-4 space-y-2"><p className="text-vx-label font-semibold">{t('fleet.vehicle.health')}</p>{health.meterEligible ? <VxMeter value={health.meterValue ?? 0} max={100} variant="neutral" label={t('fleet.vehicle.health')} valueText={`${health.meterValue}%`} /> : null}<Evidence state={health.state} detail={health.meterEligible ? health.detail : t('fleet.vehicle.healthUnavailable', { reason: health.detail })} /></div>
    <button type="button" className="mt-4 inline-flex min-h-11 items-center gap-2 text-vx-body font-semibold underline" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}{expanded ? t('fleet.action.collapse') : t('fleet.action.expand')}</button>
    {expanded ? <div className="mt-3 space-y-2 rounded-vx-md bg-vx-surface-2 p-3"><p><strong>{t('fleet.vehicle.service')}:</strong> {service}</p><p><strong>{t('fleet.vehicle.dtc')}:</strong> {vehicle.diagnostics.active_dtcs.length ? vehicle.diagnostics.active_dtcs.map((dtc) => t('fleet.dtc.item', dtc)).join(', ') : t('fleet.dtc.none')}</p><Evidence state={vehicle.diagnostics.provenance} detail={diagnosticReason} /></div> : null}
  </VxCard>;
}

function DriverValue({ label, value, state, detail }: { label: string; value: number | null; state: string; detail: string }) { const { t } = useT(); return <>{value !== null ? t('fleet.driver.value', { label, value }) : t('fleet.driver.unavailable', { label, reason: detail })}<span className="sr-only"> {state}</span></>; }
function DriverRows({ drivers, slug, mobile = false }: { drivers: FleetOverviewDriver[]; slug: string; mobile?: boolean }) {
  const { t } = useT();
  return <>{drivers.map((driver) => { const compliance = presentDriverCompliance(driver); const safety = presentDriverSafety(driver); const warnings = presentDriverWarnings(driver); const name = `${driver.first_name} ${driver.last_name}`.trim(); const cells = <><Link className="font-semibold underline" href={`/w/${slug}/drivers/${driver.id}`} aria-label={t('fleet.driver.details', { name })}>{name}</Link><span>{driver.status}</span><DriverValue label={t('fleet.driver.compliance')} value={compliance.value} state={compliance.state} detail={compliance.detail} /><DriverValue label={t('fleet.driver.safety')} value={safety.value} state={safety.state} detail={safety.detail} /><DriverValue label={t('fleet.driver.warnings')} value={warnings.warningCount} state={warnings.state} detail={warnings.detail} /><span>{driver.email || driver.phone || t('fleet.state.unavailable')}</span></>;
    return mobile ? <VxCard key={driver.id} padding="md" className="space-y-2"><div className="grid gap-2">{cells}</div></VxCard> : <tr key={driver.id} className="border-b border-vx-line align-top"><th scope="row" className="p-3 text-left">{cells}</th></tr>;
  })}</>;
}

function Drivers({ drivers, slug }: { drivers: FleetOverviewDriver[]; slug: string }) {
  const { t } = useT(); if (!drivers.length) return <VxEmptyState variant="empty" title={t('fleet.driver.none')} body={t('fleet.state.empty')} />;
  return <><div className="hidden overflow-x-auto md:block"><table className="w-full text-vx-body"><thead><tr className="text-left text-vx-label text-vx-ink-2">{[t('fleet.driver.name'), t('fleet.driver.status'), t('fleet.driver.compliance'), t('fleet.driver.safety'), t('fleet.driver.warnings'), t('fleet.driver.contact')].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead><tbody>{drivers.map((driver) => { const name = `${driver.first_name} ${driver.last_name}`.trim(); const c = presentDriverCompliance(driver); const s = presentDriverSafety(driver); const w = presentDriverWarnings(driver); return <tr key={driver.id} className="border-t border-vx-line"><th scope="row" className="p-3 text-left"><Link className="underline" href={`/w/${slug}/drivers/${driver.id}`} aria-label={t('fleet.driver.details', { name })}>{name}</Link></th><td className="p-3">{driver.status}</td><td className="p-3"><DriverValue label={t('fleet.driver.compliance')} value={c.value} state={c.state} detail={c.detail} /></td><td className="p-3"><DriverValue label={t('fleet.driver.safety')} value={s.value} state={s.state} detail={s.detail} /></td><td className="p-3"><DriverValue label={t('fleet.driver.warnings')} value={w.warningCount} state={w.state} detail={w.detail} /></td><td className="p-3">{driver.email || driver.phone || t('fleet.state.unavailable')}</td></tr>; })}</tbody></table></div><div className="grid gap-3 md:hidden"><DriverRows drivers={drivers} slug={slug} mobile /></div></>;
}

export default function FleetOverview({ slug }: { slug: string }) {
  const { t, tn } = useT(); const query = useFleetOverview(); const [tab, setTab] = useState('vehicles'); const [formOpen, setFormOpen] = useState(false); const view = presentFleetOverview(query); const data = query.data;
  const retry = () => { void query.refetch(); };
  const content = view.state === 'loading' ? <div role="status" className="grid gap-3"><VxSkeleton className="h-36" /><VxSkeleton className="h-36" /></div> : view.state === 'failed' ? <VxCard padding="md"><p role="alert">{t('fleet.state.failed')}</p><VxButton className="mt-3" onClick={retry}>{t('fleet.action.retry')}</VxButton></VxCard> : <VxTabs aria-label={t('fleet.tabs.label')} value={tab} onValueChange={setTab} tabs={[{ id: 'vehicles', label: t('fleet.tabs.vehicles'), panel: data?.vehicles.length ? <div className="grid gap-3 lg:grid-cols-2">{data.vehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} slug={slug} />)}</div> : <VxEmptyState variant="empty" title={t('fleet.vehicle.none')} body={t('fleet.state.empty')} /> }, { id: 'drivers', label: t('fleet.tabs.drivers'), panel: <Drivers drivers={data?.drivers ?? []} slug={slug} /> }]} />;
  return <div className="space-y-5 pb-10"><header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h1 className="text-vx-title font-semibold">{t('fleet.title')}</h1><div className="mt-1 flex flex-wrap gap-3 text-vx-body text-vx-ink-2">{data ? <><span>{tn('fleet.summary.vehicles', data.summary.vehicles, { count: data.summary.vehicles })}</span><span>{tn('fleet.summary.drivers', data.summary.drivers, { count: data.summary.drivers })}</span>{data.summary.attention_vehicles > 0 ? <span>{tn('fleet.summary.attention', data.summary.attention_vehicles, { count: data.summary.attention_vehicles })}</span> : null}</> : <span>{t(`fleet.state.${view.state}`)}</span>}</div></div><div className="flex flex-wrap gap-2"><Link href={`/w/${slug}/driver`} className="inline-flex min-h-11 items-center gap-2 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2"><Smartphone size={16} aria-hidden="true" />{t('fleet.action.driverPwa')}</Link><VxButton variant="secondary" loading={query.isFetching} onClick={retry} aria-label={query.isFetching ? t('fleet.action.refreshing') : t('fleet.action.refresh')} leftIcon={<RefreshCw size={16} />}>{query.isFetching ? t('fleet.action.refreshing') : t('fleet.action.refresh')}</VxButton><VxButton variant="primary" onClick={() => setFormOpen(true)} leftIcon={<Plus size={16} />}>{t('fleet.action.add')}</VxButton></div></header>{formOpen ? <AddVehicleForm onDone={() => setFormOpen(false)} /> : null}<Evidence state={view.state} detail={view.detail} />{content}</div>;
}
