'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Plus, RefreshCw, Satellite, Truck, X } from 'lucide-react';
import { fleetApi } from '@/lib/api/fleet.api';
import type { CreateFleetVehicleInput, FleetVehicle } from '@/lib/api/fleet.api';
import { isFleetVehicleFormValid, toCreateFleetVehicleInput, type FleetVehicleFormValues } from '@/lib/fleet/fleetVehicleForm';

const EMPTY_FORM: FleetVehicleFormValues = {
  license_plate: '',
  vehicle_type: '',
  max_weight_kg: '',
  max_volume_m3: '',
  max_pallets: '',
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function AddVehicleForm({
  saving,
  onCancel,
  onSave,
}: {
  saving: boolean;
  onCancel: () => void;
  onSave: (vehicle: CreateFleetVehicleInput) => Promise<void>;
}) {
  const [values, setValues] = useState(EMPTY_FORM);
  const [validationError, setValidationError] = useState<string | null>(null);
  const canSave = isFleetVehicleFormValid(values);

  const setField = (field: keyof FleetVehicleFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setValidationError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await onSave(toCreateFleetVehicleInput(values));
    } catch (error) {
      setValidationError(errorMessage(error, 'Check the vehicle details and try again.'));
    }
  };

  const inputClass = 'saas-input !py-2.5 text-sm';

  return (
    <form onSubmit={submit} className="saas-card space-y-5" aria-label="Add vehicle">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">Add vehicle</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Save a vehicle to this workspace&apos;s fleet.</p>
        </div>
        <button type="button" onClick={onCancel} disabled={saving} aria-label="Close form" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-slate-700">
          <X size={18} />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>Registration / plate <span className="text-red-500">*</span></span>
          <input required value={values.license_plate} onChange={(event) => setField('license_plate', event.target.value)} placeholder="e.g. LJ-123" className={inputClass} />
        </label>
        <label className="space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>Vehicle type <span className="text-red-500">*</span></span>
          <input required value={values.vehicle_type} onChange={(event) => setField('vehicle_type', event.target.value)} placeholder="e.g. Curtainsider" className={inputClass} />
        </label>
        <label className="space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>Max weight (kg)</span>
          <input type="number" min="0" step="any" value={values.max_weight_kg} onChange={(event) => setField('max_weight_kg', event.target.value)} placeholder="0" className={inputClass} />
        </label>
        <label className="space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>Volume (m³)</span>
          <input type="number" min="0" step="any" value={values.max_volume_m3} onChange={(event) => setField('max_volume_m3', event.target.value)} placeholder="0" className={inputClass} />
        </label>
        <label className="space-y-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>Pallet capacity</span>
          <input type="number" min="0" step="1" value={values.max_pallets} onChange={(event) => setField('max_pallets', event.target.value)} placeholder="0" className={inputClass} />
        </label>
      </div>

      {validationError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{validationError}</p>}

      <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 dark:border-slate-700">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-slate-700">Cancel</button>
        <button type="submit" disabled={saving || !canSave} className="saas-button !w-auto inline-flex items-center gap-2 px-4 disabled:cursor-not-allowed disabled:opacity-60">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
          {saving ? 'Saving…' : 'Save vehicle'}
        </button>
      </div>
    </form>
  );
}

function VehicleTable({ vehicles }: { vehicles: FleetVehicle[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-sm">
        <thead>
          <tr className="border-b border-gray-100 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:border-slate-700 dark:text-gray-400">
            <th scope="col" className="px-4 py-3">Registration</th>
            <th scope="col" className="px-4 py-3">Type</th>
            <th scope="col" className="px-4 py-3 text-right">Max weight</th>
            <th scope="col" className="px-4 py-3 text-right">Volume</th>
            <th scope="col" className="px-4 py-3 text-right">Pallets</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
          {vehicles.map((vehicle) => (
            <tr key={vehicle.id} className="text-gray-700 dark:text-gray-300">
              <th scope="row" className="whitespace-nowrap px-4 py-3.5 font-semibold text-gray-900 dark:text-white">{vehicle.license_plate}</th>
              <td className="px-4 py-3.5">{vehicle.vehicle_type}</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{vehicle.max_weight_kg.toLocaleString()} kg</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{vehicle.max_volume_m3.toLocaleString()} m³</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{vehicle.max_pallets.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MyFleetTab() {
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setVehicles(await fleetApi.listVehicles());
      setLoaded(true);
    } catch {
      setLoadError('We could not load your fleet. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVehicles();
  }, [loadVehicles]);

  const saveVehicle = async (vehicle: CreateFleetVehicleInput) => {
    setSaving(true);
    setNotice(null);
    try {
      await fleetApi.createVehicle(vehicle);
      setFormOpen(false);
      setNotice({ type: 'success', text: 'Vehicle added to your fleet.' });
      await loadVehicles();
    } catch (error) {
      setNotice({ type: 'error', text: errorMessage(error, 'We could not save this vehicle.') });
    } finally {
      setSaving(false);
    }
  };

  const totalWeight = vehicles.reduce((total, vehicle) => total + vehicle.max_weight_kg, 0);
  const totalVolume = vehicles.reduce((total, vehicle) => total + vehicle.max_volume_m3, 0);
  const countLabel = loading && !loaded ? 'Loading…' : loadError && !loaded ? 'Unavailable' : `${vehicles.length} ${vehicles.length === 1 ? 'vehicle' : 'vehicles'}`;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-400">Fleet</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">My Fleet</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Saved vehicles for this workspace. Live location and utilization are not available here.</p>
        </div>
        <button type="button" onClick={() => { setNotice(null); setFormOpen((open) => !open); }} className="saas-button !w-auto inline-flex items-center justify-center gap-2 px-4">
          <Plus size={16} />
          {formOpen ? 'Close form' : 'Add vehicle'}
        </button>
      </header>

      {notice && (
        <p role={notice.type === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${notice.type === 'error' ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300' : 'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300'}`}>
          {notice.text}
        </p>
      )}

      {formOpen && (
        <AddVehicleForm saving={saving} onCancel={() => setFormOpen(false)} onSave={saveVehicle} />
      )}

      <section aria-label="Fleet summary" className="grid gap-3 sm:grid-cols-3">
        <div className="saas-card !p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Registered vehicles</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{loaded ? vehicles.length : '—'}</p>
        </div>
        <div className="saas-card !p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Combined payload capacity</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{loaded ? `${totalWeight.toLocaleString()} kg` : '—'}</p>
        </div>
        <div className="saas-card !p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Combined volume</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{loaded ? `${totalVolume.toLocaleString()} m³` : '—'}</p>
        </div>
      </section>

      <section className="saas-card overflow-hidden !p-0" aria-labelledby="fleet-inventory-heading">
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700">
          <div>
            <h3 id="fleet-inventory-heading" className="text-base font-semibold text-gray-900 dark:text-white">Vehicle inventory</h3>
            <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{countLabel}</p>
          </div>
          <button type="button" onClick={() => void loadVehicles()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-gray-300 dark:hover:bg-slate-700">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {loadError && (
          <div role="alert" className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            <span className="inline-flex items-center gap-2"><AlertCircle size={16} />{loadError}</span>
            <button type="button" onClick={() => void loadVehicles()} disabled={loading} className="font-semibold underline disabled:opacity-50">Try again</button>
          </div>
        )}

        {loading ? (
          <div role="status" className="flex items-center justify-center gap-2 px-5 py-14 text-sm text-gray-500 dark:text-gray-400">
            <Loader2 size={18} className="animate-spin" /> Loading saved vehicles…
          </div>
        ) : vehicles.length > 0 ? (
          <VehicleTable vehicles={vehicles} />
        ) : loaded && !loadError ? (
          <div className="px-5 py-14 text-center">
            <Truck size={30} className="mx-auto text-gray-400" aria-hidden="true" />
            <h4 className="mt-3 text-sm font-semibold text-gray-900 dark:text-white">No vehicles yet</h4>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Add a vehicle to start building your fleet inventory.</p>
            <button type="button" onClick={() => setFormOpen(true)} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary-600 hover:underline dark:text-primary-400">
              <Plus size={15} /> Add your first vehicle
            </button>
          </div>
        ) : null}
      </section>

      <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 dark:border-amber-900/60 dark:bg-amber-950/20">
        <Satellite size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">Telematics not connected</h3>
          <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">Live location, trip status, and utilization will appear here when a provider integration is available. No provider is connected in this workspace.</p>
        </div>
      </section>
    </div>
  );
}
