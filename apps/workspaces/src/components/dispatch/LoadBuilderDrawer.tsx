'use client';

import React, { useState } from 'react';
import {
  X,
  Truck,
  Package,
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Send,
  FileCode,
  XCircle,
  Radio,
  Receipt,
} from 'lucide-react';
import {
  dispatchApi,
  LoadLifecycleStatus,
  StopType,
  VALID_LOAD_TRANSITIONS,
} from '@/lib/api/dispatch.api';
import type { CollectionRecord } from '@/lib/api/records.api';
import { useClients } from '@/lib/hooks/useCrm';
import { useDriversCompliance, useTelematics } from '@/lib/hooks/useFleet';
import { useAssignEquipment } from '@/lib/hooks/useDispatchAutomations';
import { CreditRiskSemaphore } from '@/components/projectPage/CreditRiskSemaphore';
import { buildAssignmentErrorPresentation } from '@/components/projectPage/QuickAssignSafety';
import { StopSequenceEditor } from './StopSequenceEditor';
import { EdiTenderModal } from '@/components/edi/EdiTenderModal';
import { EdiResponseModal } from '@/components/edi/EdiResponseModal';
import { Edi214StatusModal } from '@/components/edi/Edi214StatusModal';
import { Edi210InvoiceModal } from '@/components/edi/Edi210InvoiceModal';
import { LoadMilestonesTimeline } from '@/components/edi/LoadMilestonesTimeline';
import { DispatchExceptionModal } from './DispatchExceptionModal';
import { LoadTenderActions } from '@/components/tendering/LoadTenderActions';

interface LoadBuilderDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  load: CollectionRecord | null;
  stops: CollectionRecord[];
  shipments: CollectionRecord[];
  availableShipments: CollectionRecord[];
  onSaveLoad: (loadId: string, patch: Record<string, unknown>) => Promise<void>;
  onAddStop: (stopData: {
    location_name: string;
    address: string;
    stop_type: StopType;
    eta?: string;
  }) => Promise<void>;
  onDeleteStop: (stopId: string) => Promise<void>;
  onAttachShipment: (shipmentId: string) => Promise<void>;
  onDetachShipment: (shipmentId: string) => Promise<void>;
  onReloadData: () => void;
}

export function LoadBuilderDrawer(props: LoadBuilderDrawerProps) {
  if (!props.isOpen || !props.load) return null;
  return <LoadBuilderDrawerContent key={props.load.id} {...props} load={props.load} />;
}

function LoadBuilderDrawerContent({
  isOpen,
  onClose,
  load,
  stops,
  shipments,
  availableShipments,
  onSaveLoad,
  onAddStop,
  onDeleteStop,
  onAttachShipment,
  onDetachShipment,
  onReloadData,
}: LoadBuilderDrawerProps & { load: CollectionRecord }) {
  const loadProps = load.props || {};
  const currentStatus: LoadLifecycleStatus =
    (loadProps.status as LoadLifecycleStatus) || 'draft';

  const [carrier, setCarrier] = useState<string>(String(loadProps.carrier || ''));
  const [carrierEmail, setCarrierEmail] = useState<string>((loadProps.carrier_email as string) || '');
  const [driver, setDriver] = useState<string>(String(loadProps.driver || ''));
  const [driverEmail, setDriverEmail] = useState<string>((loadProps.driver_email as string) || '');
  const [tractorPlate, setTractorPlate] = useState<string>(
    (loadProps.tractor_plate as string) || (loadProps.vehicle_plate as string) || ''
  );
  const [trailerPlate, setTrailerPlate] = useState<string>((loadProps.trailer_plate as string) || '');

  const { data: clients, isLoading: clientsLoading } = useClients();
  const { data: driversCompliance } = useDriversCompliance();
  const { data: telematics } = useTelematics();
  const assignEquipmentMutation = useAssignEquipment();

  const [clientId, setClientId] = useState<string>(String(Array.isArray(loadProps.client) ? (loadProps.client[0] ?? '') : (loadProps.client ?? '')));
  const [loadAmount, setLoadAmount] = useState<string>(
    loadProps.agreed_rate ? String(loadProps.agreed_rate) : ''
  );
  const [vehiclePreset, setVehiclePreset] = useState<string>(
    (loadProps.vehicle_preset as string) || 'semi_trailer_24t'
  );
  const [maxWeightKg, setMaxWeightKg] = useState<number>(
    Number(loadProps.max_weight_kg) || 24000
  );
  const [maxPallets, setMaxPallets] = useState<number>(
    Number(loadProps.max_pallets) || 33
  );
  const [maxVolumeM3, setMaxVolumeM3] = useState<number>(
    Number(loadProps.max_volume_m3) || 90.0
  );

  const handlePresetChange = (preset: string) => {
    setVehiclePreset(preset);
    if (preset === 'semi_trailer_24t') {
      setMaxWeightKg(24000);
      setMaxPallets(33);
      setMaxVolumeM3(90.0);
    } else if (preset === 'rigid_18t') {
      setMaxWeightKg(10000);
      setMaxPallets(18);
      setMaxVolumeM3(45.0);
    } else if (preset === 'van_3_5t') {
      setMaxWeightKg(1200);
      setMaxPallets(4);
      setMaxVolumeM3(14.0);
    }
  };

  const totalAssignedWeight = shipments.reduce((sum, s) => {
    const w = Number(s.props?.weight) || 0;
    return sum + w;
  }, 0);

  const totalAssignedPallets = shipments.reduce((sum, s) => {
    const p = Number(s.props?.pallets) || 0;
    return sum + p;
  }, 0);

  const totalAssignedVolume = shipments.reduce((sum, s) => {
    const sp = s.props || {};
    const explicit = Number(sp.volume_m3);
    if (!isNaN(explicit) && explicit > 0) return sum + explicit;
    const pal = Number(sp.pallets);
    if (!isNaN(pal) && pal > 0) return sum + pal * 2.4;
    const wt = Number(sp.weight);
    if (!isNaN(wt) && wt > 0) return sum + (wt / 1000) * 3.5;
    return sum;
  }, 0);
  const roundedVolume = Math.round(totalAssignedVolume * 10) / 10;

  const weightPct = maxWeightKg > 0 ? Math.round((totalAssignedWeight / maxWeightKg) * 100) : 0;
  const palletPct = maxPallets > 0 ? Math.round((totalAssignedPallets / maxPallets) * 100) : 0;
  const volumePct = maxVolumeM3 > 0 ? Math.round((roundedVolume / maxVolumeM3) * 100) : 0;

  const [isSaving, setIsSaving] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isPulsing, setIsPulsing] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTenderModalOpen, setIsTenderModalOpen] = useState(false);
  const [isResponseModalOpen, setIsResponseModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [isExceptionModalOpen, setIsExceptionModalOpen] = useState(false);

  const tenderStatus = (loadProps.tender_status as string) || 'none';

  const matchedDriverCompliance = driver
    ? driversCompliance?.find(
        (d) =>
          d.driver_name.toLowerCase().includes(driver.trim().toLowerCase()) ||
          d.driver_id === driver.trim()
      )
    : null;

  const selectedClient = clients?.find((c) => c.id === clientId);
  const numAmount = parseFloat(loadAmount) || 0;
  const effectiveAmount = numAmount > 0 ? numAmount : (selectedClient?.default_rate_eur || 0);
  const outstanding = selectedClient?.outstanding_balance || 0;
  const limit = selectedClient?.credit_limit || 0;
  const isOverLimit = selectedClient
    ? (limit > 0 ? outstanding + effectiveAmount > limit : effectiveAmount > 0 || outstanding > 0)
    : false;
  const utilizationPct = selectedClient && limit > 0 ? ((outstanding + effectiveAmount) / limit) * 100 : 100;

  const allowedTransitions = VALID_LOAD_TRANSITIONS[currentStatus] || [];

  const handleStatusTransition = async (nextStatus: LoadLifecycleStatus) => {
    try {
      setTransitioning(true);
      setErrorMessage(null);
      await dispatchApi.transitionLoadStatus(load.id, nextStatus);
      onReloadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update load status');
    } finally {
      setTransitioning(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      setErrorMessage(null);
      await onSaveLoad(load.id, {
        client: clientId.trim() || null,
        agreed_rate: numAmount > 0 ? numAmount : null,
        carrier: carrier.trim() || null,
        carrier_email: carrierEmail.trim() || null,
        driver: driver.trim() || null,
        driver_email: driverEmail.trim() || null,
        tractor_plate: tractorPlate.trim() || null,
        trailer_plate: trailerPlate.trim() || null,
        vehicle_plate: tractorPlate.trim() || null,
        vehicle_preset: vehiclePreset,
        max_weight_kg: Number(maxWeightKg),
        max_pallets: Number(maxPallets),
        max_volume_m3: Number(maxVolumeM3),
      });
      onReloadData();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save load');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAssignLoad = async () => {
    if (!clientId) {
      setErrorMessage('Please select a client before assigning this load.');
      return;
    }
    try {
      setIsAssigning(true);
      setErrorMessage(null);
      setIsPulsing(false);

      await assignEquipmentMutation.mutateAsync({
        loadId: load.id,
        payload: {
          carrier_name: carrier.trim() || undefined,
          carrier_email: carrierEmail.trim() || undefined,
          driver_name: driver.trim() || undefined,
          driver_email: driverEmail.trim() || undefined,
          tractor_plate: tractorPlate.trim() || undefined,
          trailer_plate: trailerPlate.trim() || undefined,
          client_id: clientId.trim() || undefined,
          agreed_rate: numAmount > 0 ? numAmount : undefined,
        },
      });

      onReloadData();
    } catch (err: unknown) {
      const caught = err && typeof err === 'object' ? err as {
        message?: unknown; code?: unknown; details?: unknown; status?: unknown;
      } : {};
      const errorText = typeof caught.message === 'string'
        ? caught.message
        : 'Assignment could not be confirmed. Refresh the load and check its status before assigning again.';
      const presentation = buildAssignmentErrorPresentation(
        typeof caught.code === 'string' ? caught.code : undefined,
        caught.details,
        errorText,
        typeof caught.status === 'number' ? caught.status : undefined,
      );
      setErrorMessage([
        presentation.title,
        presentation.reason,
        ...presentation.facts,
        ...(presentation.nextStep ? [presentation.nextStep] : []),
      ].join(' '));
      setIsPulsing(true);
    } finally {
      setIsAssigning(false);
    }
  };

  const getStatusBadge = (st: LoadLifecycleStatus) => {
    switch (st) {
      case 'draft':
        return 'bg-muted text-muted-foreground border-border';
      case 'assigned':
        return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
      case 'dispatched':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      case 'in_transit':
        return 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';
      case 'delivered':
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
      case 'completed':
        return 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20';
      case 'cancelled':
        return 'bg-destructive/10 text-destructive border-destructive/20';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  const getTenderBadge = (status: string) => {
    switch (status) {
      case 'tendered':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
      case 'accepted':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
      case 'declined':
        return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm flex justify-end">
      <div className="relative w-full max-w-2xl bg-card border-l border-border shadow-2xl h-full flex flex-col">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-foreground">
                  {(loadProps.load_number as string) || 'Load Details'}
                </h3>
                <span
                  className={`px-2 py-0.5 text-xs font-semibold rounded-full border uppercase tracking-wider ${getStatusBadge(
                    currentStatus
                  )}`}
                >
                  {currentStatus}
                </span>
                {tenderStatus !== 'none' && (
                  <span
                    className={`px-2 py-0.5 text-xs font-semibold rounded-full border uppercase tracking-wider ${getTenderBadge(
                      tenderStatus
                    )}`}
                  >
                    EDI: {tenderStatus}
                  </span>
                )}
                {Boolean(loadProps.exception_flag) && (
                  <span className="px-2 py-0.5 text-xs font-semibold rounded-full border border-rose-500/30 bg-rose-500/15 text-rose-500 dark:text-rose-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Exception
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Load Builder & Stop Sequencer
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div role="alert" className="mx-6 mt-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Drawer Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Status Lifecycle Transition Action Bar */}
          <div className="p-4 rounded-lg bg-muted/30 border border-border space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Lifecycle Action
              </span>
              <span className="text-xs text-muted-foreground">
                Current: <strong className="text-foreground">{currentStatus}</strong>
              </span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {allowedTransitions.length === 0 ? (
                <span className="text-xs text-muted-foreground italic">
                  Terminal state — no transitions available.
                </span>
              ) : (
                allowedTransitions.map((nextSt) => (
                  <button
                    key={nextSt}
                    type="button"
                    disabled={transitioning}
                    onClick={() => handleStatusTransition(nextSt)}
                    className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium transition border border-border disabled:opacity-50"
                  >
                    {transitioning && <Loader2 className="w-3 h-3 animate-spin" />}
                    Move to {nextSt}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Load Metadata Form */}
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground border-b border-border pb-2">
              Assignment & Assets
            </h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Shipper / Client</label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  disabled={clientsLoading || isAssigning}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                >
                  <option value="">-- Select Client --</option>
                  {clients?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.credit_limit > 0 ? `(Limit: €${c.credit_limit.toLocaleString()})` : '(No Limit)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Agreed Rate (€)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={loadAmount}
                  onChange={(e) => setLoadAmount(e.target.value)}
                  placeholder={selectedClient?.default_rate_eur ? `Default: €${selectedClient.default_rate_eur}` : 'e.g. 1500'}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
              </div>
            </div>

            {/* Credit Risk Semaphore Display */}
            {selectedClient && (
              <CreditRiskSemaphore
                clientName={selectedClient.name}
                outstandingBalance={outstanding}
                loadAmount={effectiveAmount}
                creditLimit={limit}
                isOverLimit={isOverLimit}
                utilizationPct={utilizationPct}
                isPulsing={isPulsing}
                disabled={isSaving || isAssigning}
                className="my-2"
              />
            )}

            {/* Assignment Audit Callout Card */}
            {Boolean(loadProps.assigned_at) && (
              <div className="p-3.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0" />
                  <div>
                    <div className="font-semibold text-foreground">
                      Equipment & Driver Assigned
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Audited {new Date(loadProps.assigned_at as string).toLocaleString()}
                      {loadProps.assigned_by ? ` · By ${loadProps.assigned_by}` : ''}
                    </div>
                    <div className="text-[11px] text-foreground font-mono mt-1 flex items-center gap-2">
                      <span>Tractor: <strong>{String(loadProps.tractor_plate || loadProps.vehicle_plate || '—')}</strong></span>
                      <span>·</span>
                      <span>Trailer: <strong>{String(loadProps.trailer_plate || '—')}</strong></span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsExceptionModalOpen(true)}
                  className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold border border-rose-500/20 transition"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Report Exception
                </button>
              </div>
            )}

            {/* Carrier Details */}
            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Carrier Name / ID</label>
                <input
                  type="text"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  placeholder="Carrier Name / SCAC"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
              </div>
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Carrier Notification Email</label>
                <input
                  type="email"
                  value={carrierEmail}
                  onChange={(e) => setCarrierEmail(e.target.value)}
                  placeholder="dispatch@carrier.example"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
              </div>
            </div>

            {/* Driver Details */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-muted-foreground font-medium">Driver Name</label>
                  {matchedDriverCompliance && (
                    <span
                      className={`inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.2 rounded-full ${
                        matchedDriverCompliance.status === 'violation'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                          : matchedDriverCompliance.status === 'warning'
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                      }`}
                      title={`Continuous: ${matchedDriverCompliance.continuous_drive_min}/270m · Daily: ${matchedDriverCompliance.daily_drive_min}/540m`}
                    >
                      {matchedDriverCompliance.status === 'violation'
                        ? 'AETR VIOLATION'
                        : matchedDriverCompliance.status === 'warning'
                        ? `Rest in ${matchedDriverCompliance.remaining_continuous_min}m`
                        : 'AETR OK'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={driver}
                  onChange={(e) => setDriver(e.target.value)}
                  placeholder="Driver Name / Phone"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
                {matchedDriverCompliance && matchedDriverCompliance.status !== 'ok' && (
                  <div className="mt-1 flex items-start gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                    <span>
                      {matchedDriverCompliance.warnings?.[0] ||
                        `Driver has ${matchedDriverCompliance.remaining_continuous_min} min remaining before mandatory break.`}
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Driver Notification Email</label>
                <input
                  type="email"
                  value={driverEmail}
                  onChange={(e) => setDriverEmail(e.target.value)}
                  placeholder="driver@transport.example"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
              </div>
            </div>

            {/* Equipment: Tractor & Trailer Plates */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Tractor Plate</label>
                <input
                  type="text"
                  list="tractor-plates"
                  value={tractorPlate}
                  onChange={(e) => setTractorPlate(e.target.value)}
                  placeholder="e.g. LJ-VEC-01"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
                <datalist id="tractor-plates">
                  {telematics?.vehicles?.map((v) => (
                    <option key={v.id} value={v.plate}>
                      {v.plate} ({v.driver_name})
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-muted-foreground mb-1 font-medium">Trailer Plate</label>
                <input
                  type="text"
                  value={trailerPlate}
                  onChange={(e) => setTrailerPlate(e.target.value)}
                  placeholder="e.g. TR-9941-LJ"
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                />
              </div>
            </div>

            {/* Vehicle Preset & 3D Multi-Dimensional Capacity Section */}
            <div className="p-3.5 rounded-lg bg-muted/20 border border-border space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-foreground">
                  Vehicle Preset & Capacity Limits
                </label>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  {vehiclePreset}
                </span>
              </div>

              <div>
                <select
                  value={vehiclePreset}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs font-medium"
                >
                  <option value="semi_trailer_24t">Semi-Trailer (24t / 33 PL / 90m³)</option>
                  <option value="rigid_18t">Rigid 18t (10t / 18 PL / 45m³)</option>
                  <option value="van_3_5t">Van 3.5t (1.2t / 4 PL / 14m³)</option>
                  <option value="custom">Custom Limits</option>
                </select>
              </div>

              {vehiclePreset === 'custom' && (
                <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1 font-medium">Max Weight (kg)</label>
                    <input
                      type="number"
                      min="1"
                      value={maxWeightKg}
                      onChange={(e) => setMaxWeightKg(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1 font-medium">Max Pallets</label>
                    <input
                      type="number"
                      min="1"
                      value={maxPallets}
                      onChange={(e) => setMaxPallets(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1 font-medium">Max Volume (m³)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={maxVolumeM3}
                      onChange={(e) => setMaxVolumeM3(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
                    />
                  </div>
                </div>
              )}

              {/* 3D Capacity Utilization Gauges */}
              <div className="space-y-2.5 pt-2 border-t border-border/60">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-medium text-muted-foreground">Weight Utilization:</span>
                    <span
                      className={`font-mono font-semibold ${
                        weightPct > 100
                          ? 'text-rose-500'
                          : weightPct > 85
                          ? 'text-amber-500'
                          : 'text-foreground'
                      }`}
                    >
                      {totalAssignedWeight.toLocaleString()} / {maxWeightKg.toLocaleString()} kg ({weightPct}%)
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        weightPct > 100
                          ? 'bg-rose-500'
                          : weightPct > 85
                          ? 'bg-amber-500'
                          : 'bg-primary'
                      }`}
                      style={{ width: `${Math.min(weightPct, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-medium text-muted-foreground">Pallet Slots Utilization:</span>
                    <span
                      className={`font-mono font-semibold ${
                        palletPct > 100
                          ? 'text-rose-500'
                          : palletPct > 85
                          ? 'text-amber-500'
                          : 'text-foreground'
                      }`}
                    >
                      {totalAssignedPallets} / {maxPallets} PL ({palletPct}%)
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        palletPct > 100
                          ? 'bg-rose-500'
                          : palletPct > 85
                          ? 'bg-amber-500'
                          : 'bg-primary'
                      }`}
                      style={{ width: `${Math.min(palletPct, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-medium text-muted-foreground">Volume Utilization:</span>
                    <span
                      className={`font-mono font-semibold ${
                        volumePct > 100
                          ? 'text-rose-500'
                          : volumePct > 85
                          ? 'text-amber-500'
                          : 'text-foreground'
                      }`}
                    >
                      {roundedVolume} / {maxVolumeM3} m³ ({volumePct}%)
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        volumePct > 100
                          ? 'bg-rose-500'
                          : volumePct > 85
                          ? 'bg-amber-500'
                          : 'bg-primary'
                      }`}
                      style={{ width: `${Math.min(volumePct, 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-muted-foreground">
                {isOverLimit && (
                  <span className="text-destructive font-semibold flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Projected amount is above the listed limit; server verification is required.
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsExceptionModalOpen(true)}
                  className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-md font-medium transition"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Report Exception
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-border bg-background hover:bg-muted text-foreground rounded-md font-medium disabled:opacity-50 transition"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save Metadata
                </button>
                <button
                  type="button"
                  onClick={handleAssignLoad}
                  disabled={isAssigning || !clientId}
                  title="Assign equipment and let the server verify credit eligibility"
                  className="flex items-center gap-1.5 text-xs px-3.5 py-1.5 rounded-md font-semibold transition bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isAssigning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Truck className="w-3.5 h-3.5" />
                  )}
                  Assign Equipment & Driver
                </button>
              </div>
            </div>
          </form>

          {/* Carrier EDI & Tender Section */}
          <div className="p-4 rounded-lg bg-muted/20 border border-border space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode className="w-4 h-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">
                  Carrier EDI Exchange
                </h4>
                {tenderStatus !== 'none' && (
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-full border uppercase ${getTenderBadge(
                      tenderStatus
                    )}`}
                  >
                    {tenderStatus}
                  </span>
                )}
              </div>
              {Boolean(loadProps.tender_carrier_scac) && (
                <span className="text-[11px] font-mono text-muted-foreground">
                  SCAC: <strong className="text-foreground">{String(loadProps.tender_carrier_scac)}</strong>
                </span>
              )}
            </div>

            {/* Declined warning banner */}
            {tenderStatus === 'declined' && (
              <div className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Carrier Declined Tender: </span>
                  <span>{(loadProps.tender_rejection_reason as string) || 'No reason provided'}</span>
                </div>
              </div>
            )}

            {/* Dual-Mode Automated Waterfall Tendering (Quick Launch + Configure) */}
            <div className="pt-2 pb-1 border-t border-border/50">
              <label className="block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Automated Waterfall Tendering
              </label>
              <LoadTenderActions
                loadId={load.id}
                loadNumber={(loadProps.load_number as string) || (loadProps.reference as string) || load.id}
                corridor={loadProps.origin && loadProps.destination ? `${loadProps.origin} → ${loadProps.destination}` : undefined}
                equipmentRequired={loadProps.equipment_required as string}
                adrRequired={Boolean(loadProps.adr_required)}
                savedPreset={(loadProps.ranking_profile as any)?.preset}
                onSuccess={() => onReloadData()}
              />
            </div>

            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setIsTenderModalOpen(true)}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium transition border border-border"
              >
                <Send className="w-3.5 h-3.5" />
                Tender Load (EDI 204)
              </button>

              {(tenderStatus === 'tendered' || tenderStatus === 'accepted' || tenderStatus === 'declined') && (
                <button
                  type="button"
                  onClick={() => setIsResponseModalOpen(true)}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-background hover:bg-muted text-foreground font-medium transition border border-border"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Carrier Response (EDI 990)
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsStatusModalOpen(true)}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 dark:text-blue-400 font-medium transition border border-blue-500/20"
              >
                <Radio className="w-3.5 h-3.5" />
                Send Status (EDI 214)
              </button>
            </div>
          </div>

          {/* Linked Shipments */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">
                  Linked Shipments ({shipments.length})
                </h4>
              </div>
            </div>

            {shipments.length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-2">
                No shipments linked to this load yet.
              </p>
            ) : (
              <div className="space-y-2">
                {shipments.map((s) => {
                  const sProps = s.props || {};
                  const isUnlocated =
                    sProps.coordinates_status === 'unresolved' ||
                    !sProps.origin_lat ||
                    !sProps.origin_lng ||
                    !sProps.dest_lat ||
                    !sProps.dest_lng;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-card text-xs"
                    >
                      <div>
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          <span>{(sProps.reference as string) || s.id}</span>
                          {isUnlocated && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                              <AlertTriangle className="w-2.5 h-2.5" /> Unlocated
                            </span>
                          )}
                        </div>
                        <div className="text-muted-foreground text-[11px]">
                          {(sProps.origin as string) || 'Origin'} →{' '}
                          {(sProps.destination as string) || 'Destination'} •{' '}
                          {(sProps.weight as number) || 0} kg
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setErrorMessage(null); void onDetachShipment(s.id).catch((error) => setErrorMessage(error instanceof Error ? error.message : 'Failed to detach shipment')); }}
                        className="text-xs text-muted-foreground hover:text-destructive transition"
                      >
                        Detach
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Attach Shipment Selector */}
            {availableShipments.length > 0 && (
              <div className="flex items-center gap-2 pt-1">
                <select
                  id="attach-shipment-select"
                  className="flex-1 text-xs px-2.5 py-1.5 rounded border border-border bg-background text-foreground"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setErrorMessage(null);
                      void onAttachShipment(e.target.value).catch((error) => setErrorMessage(error instanceof Error ? error.message : 'Failed to attach shipment'));
                      e.target.value = '';
                    }
                  }}
                >
                  <option value="" disabled>
                    + Attach unassigned shipment...
                  </option>
                  {availableShipments.map((s) => {
                    const sProps = s.props || {};
                    return (
                      <option key={s.id} value={s.id}>
                        {(sProps.reference as string) || s.id} (
                        {(sProps.origin as string) || 'N/A'} →{' '}
                        {(sProps.destination as string) || 'N/A'})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* Stop Sequencing Section */}
          <StopSequenceEditor
            loadId={load.id}
            stops={stops}
            onStopsChanged={onReloadData}
            onAddStop={onAddStop}
            onDeleteStop={onDeleteStop}
          />

          {/* Tracking Milestones & Checkpoints */}
          <div className="space-y-3 pt-2 border-t border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-blue-500" />
                <h4 className="text-sm font-semibold text-foreground">
                  Tracking Milestones & Checkpoints
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsStatusModalOpen(true)}
                className="text-xs text-blue-500 hover:text-blue-400 font-medium flex items-center gap-1"
              >
                Send 214 Update
              </button>
            </div>
            <LoadMilestonesTimeline
              loadId={load.id}
              milestones={Array.isArray(loadProps.tracking_milestones) ? (loadProps.tracking_milestones as any) : undefined}
              onSendStatusClick={() => setIsStatusModalOpen(true)}
            />
          </div>

          {/* Freight Invoicing & EDI 210 */}
          <div className="space-y-3 pt-4 border-t border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-500" />
                <h4 className="text-sm font-semibold text-foreground">
                  Freight Invoicing (EDI 210)
                </h4>
              </div>
              {loadProps.invoice_status === 'invoiced' ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Invoiced
                </span>
              ) : (
                <span className="text-[11px] font-medium text-muted-foreground">
                  {currentStatus === 'delivered' || currentStatus === 'completed'
                    ? 'Ready to Bill'
                    : 'Pending Delivery'}
                </span>
              )}
            </div>

            {loadProps.invoice_status === 'invoiced' ? (
              <div className="p-3.5 rounded-xl bg-card border border-border space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Invoice Number:</span>
                  <span className="font-mono font-bold text-foreground">
                    {(loadProps.invoice_number as string) || 'INV-DRAFT'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Invoice Date:</span>
                  <span className="font-mono text-foreground">
                    {(loadProps.invoice_date as string) || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Total Freight Amount:</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                    €{Number(loadProps.total_freight_amount || loadProps.agreed_rate || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-border">
                  <span className="text-muted-foreground">EDI 210 Status:</span>
                  <span className="font-mono text-zinc-400 uppercase">
                    {(loadProps.edi_210_status as string) || 'GENERATED'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInvoiceModalOpen(true)}
                  className="w-full mt-2 py-1.5 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-medium text-foreground flex items-center justify-center gap-1.5 transition"
                >
                  <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                  View / Edit Freight Invoice
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-muted/20 border border-border space-y-2.5">
                <p className="text-xs text-muted-foreground">
                  {currentStatus === 'delivered' || currentStatus === 'completed'
                    ? 'Load has been successfully delivered. Ready to generate ANSI ASC X12 210 freight invoice with fuel surcharge, accessorials, and Smart-VAT.'
                    : 'Freight invoice can be generated once the load reaches Delivered or Completed status.'}
                </p>
                <button
                  type="button"
                  disabled={currentStatus !== 'delivered' && currentStatus !== 'completed'}
                  onClick={() => setIsInvoiceModalOpen(true)}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-2 transition shadow-sm"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Generate Freight Invoice (EDI 210)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-muted/20 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-md border border-border hover:bg-muted transition"
          >
            Done
          </button>
        </div>
      </div>

      <EdiTenderModal
        isOpen={isTenderModalOpen}
        onClose={() => setIsTenderModalOpen(false)}
        load={load}
        onTendered={() => {
          onReloadData();
        }}
      />

      <EdiResponseModal
        isOpen={isResponseModalOpen}
        onClose={() => setIsResponseModalOpen(false)}
        load={load}
        onProcessed={() => {
          onReloadData();
        }}
      />

      <Edi214StatusModal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        load={load}
        onStatusSent={() => {
          onReloadData();
        }}
      />

      <Edi210InvoiceModal
        isOpen={isInvoiceModalOpen}
        onClose={() => setIsInvoiceModalOpen(false)}
        load={load}
        onInvoiceGenerated={() => {
          onReloadData();
        }}
      />

      <DispatchExceptionModal
        isOpen={isExceptionModalOpen}
        onClose={() => setIsExceptionModalOpen(false)}
        loadId={load.id}
        loadNumber={(loadProps.load_number as string) || load.id}
        onExceptionReported={() => {
          onReloadData();
        }}
      />
    </div>
  );
}
