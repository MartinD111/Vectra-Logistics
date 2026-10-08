'use client';

import React, { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  Truck,
  Package,
  Plus,
  Search,
  Filter,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  Layers,
  Navigation,
  MapPin,
  FileUp,
  FileCode,
  Send,
  Radio,
  AlertTriangle,
  Receipt,
  Zap,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import {
  useCollections,
  useRecords,
  useCreateRecord,
  useUpdateRecord,
} from '@/lib/hooks/useRecords';
import { recordsApi, type CollectionRecord } from '@/lib/api/records.api';
import {
  LoadLifecycleStatus,
  StopType,
  dispatchApi,
} from '@/lib/api/dispatch.api';
import type { RoutePreviewData } from '@/lib/api/ltl.api';
import { useClients } from '@/lib/hooks/useCrm';
import { useTelematics } from '@/lib/hooks/useFleet';
import { LoadAssignmentModal } from '@/components/projectPage/LoadAssignmentModal';
import { LoadBuilderDrawer } from '@/components/dispatch/LoadBuilderDrawer';
import { DispatchAutomationsDrawer } from '@/components/dispatch/DispatchAutomationsDrawer';
import { ConsolidationHubDrawer } from '@/components/dispatch/ConsolidationHubDrawer';
import { LtlPlaybookDrawer } from '@/components/ltl/LtlPlaybookDrawer';
import { filterUnlocatedLoads } from '@/components/maps/tracking.utils';
import { EdiImportModal } from '@/components/edi/EdiImportModal';
import { EdiTransactionsDrawer } from '@/components/edi/EdiTransactionsDrawer';
import { EdiTenderModal } from '@/components/edi/EdiTenderModal';
import { EdiResponseModal } from '@/components/edi/EdiResponseModal';
import { Edi214ImportModal } from '@/components/edi/Edi214ImportModal';
import { Edi214StatusModal } from '@/components/edi/Edi214StatusModal';
import { Edi210InvoiceModal } from '@/components/edi/Edi210InvoiceModal';
import { Edi210ImportModal } from '@/components/edi/Edi210ImportModal';
import { ControlTowerView } from '@/components/dispatch/control-tower/ControlTowerView';

const LiveTrackingMap = dynamic(
  () => import('@/components/maps/LiveTrackingMap'),
  {
    ssr: false,
    loading: () => (
      <div className="h-full min-h-[450px] w-full rounded-xl bg-muted/40 animate-pulse flex items-center justify-center text-xs text-muted-foreground">
        Loading fleet tracking map...
      </div>
    ),
  }
);

export default function DispatchPage() {
  const { data: collections, isLoading: collectionsLoading } = useCollections();

  // Find Logistics collections
  const loadsCollection = collections?.find((c) => c.name.toLowerCase() === 'loads');
  const shipmentsCollection = collections?.find((c) => c.name.toLowerCase() === 'shipments');
  const stopsCollection = collections?.find((c) => c.name.toLowerCase() === 'stops');

  const loadsQuery = useRecords(loadsCollection?.id || '');
  const shipmentsQuery = useRecords(shipmentsCollection?.id || '');
  const stopsQuery = useRecords(stopsCollection?.id || '');

  const createLoadMutation = useCreateRecord(loadsCollection?.id || '');
  const createShipmentMutation = useCreateRecord(shipmentsCollection?.id || '');
  const createStopMutation = useCreateRecord(stopsCollection?.id || '');

  // UI state
  const [activeTab, setActiveTab] = useState<'loads' | 'shipments' | 'control-tower' | 'map'>('loads');
  const [isSplitView, setIsSplitView] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedLoadId, setSelectedLoadId] = useState<string | null>(null);
  const [drawerLoadId, setDrawerLoadId] = useState<string | null>(null);
  const [isCreatingLoad, setIsCreatingLoad] = useState(false);
  const [isCreatingShipment, setIsCreatingShipment] = useState(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [assigningLoad, setAssigningLoad] = useState<CollectionRecord | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isTransactionsDrawerOpen, setIsTransactionsDrawerOpen] = useState(false);
  const [tenderModalLoad, setTenderModalLoad] = useState<CollectionRecord | null>(null);
  const [responseModalLoad, setResponseModalLoad] = useState<CollectionRecord | null>(null);
  const [isStatusImportModalOpen, setIsStatusImportModalOpen] = useState(false);
  const [statusModalLoad, setStatusModalLoad] = useState<CollectionRecord | null>(null);
  const [invoiceModalLoad, setInvoiceModalLoad] = useState<CollectionRecord | null>(null);
  const [isInvoiceImportModalOpen, setIsInvoiceImportModalOpen] = useState(false);
  const [isAutomationsDrawerOpen, setIsAutomationsDrawerOpen] = useState(false);
  const [isHubOpen, setIsHubOpen] = useState(false);
  const [isPlaybookOpen, setIsPlaybookOpen] = useState(false);
  const [previewRoute, setPreviewRoute] = useState<RoutePreviewData | null>(null);
  const { data: clients } = useClients();
  const { data: telematicsData } = useTelematics();

  // New Shipment Form State
  const [newShipmentRef, setNewShipmentRef] = useState('');
  const [newShipmentOrigin, setNewShipmentOrigin] = useState('');
  const [newShipmentDest, setNewShipmentDest] = useState('');
  const [newShipmentWeight, setNewShipmentWeight] = useState('');
  const [newShipmentPallets, setNewShipmentPallets] = useState('');
  const [newShipmentVolume, setNewShipmentVolume] = useState('');

  const loads = loadsQuery.data || [];
  const shipments = shipmentsQuery.data || [];
  const stops = stopsQuery.data || [];

  // Metrics
  const activeLoadsCount = loads.filter((l) =>
    ['assigned', 'dispatched', 'in_transit'].includes(
      (l.props?.status as string) || ''
    )
  ).length;
  const deliveredLoadsCount = loads.filter((l) =>
    ['delivered', 'completed'].includes((l.props?.status as string) || '')
  ).length;
  const unassignedShipmentsCount = shipments.filter(
    (s) => !s.props?.load
  ).length;
  const activeVehiclesCount = telematicsData?.vehicles?.length || 0;

  // Selected load for builder drawer
  const targetLoadId = drawerLoadId || selectedLoadId;
  const selectedLoad = loads.find((l) => l.id === targetLoadId) || null;
  const selectedLoadStops = useMemo(() => {
    if (!targetLoadId) return [];
    return stops.filter(
      (st) =>
        st.props?.load === targetLoadId ||
        ((selectedLoad?.props?.stops as string[]) || []).includes(st.id)
    );
  }, [stops, targetLoadId, selectedLoad]);

  const selectedLoadShipments = useMemo(() => {
    if (!targetLoadId) return [];
    return shipments.filter(
      (s) =>
        s.props?.load === targetLoadId ||
        ((selectedLoad?.props?.shipments as string[]) || []).includes(s.id)
    );
  }, [shipments, targetLoadId, selectedLoad]);

  const availableShipments = useMemo(() => {
    return shipments.filter((s) => !s.props?.load || s.props?.load === '');
  }, [shipments]);

  // Handlers for Drawer
  const handleSaveLoadProps = async (loadId: string, patch: Record<string, unknown>) => {
    const target = loads.find((l) => l.id === loadId);
    if (!target) return;
    const existing = target.props || {};
    await recordsApi.updateRecord(loadId, {
      props: {
        ...existing,
        ...patch,
      },
    });
    await loadsQuery.refetch();
  };

  const handleAddStopToLoad = async (stopData: {
    location_name: string;
    address: string;
    stop_type: StopType;
    eta?: string;
  }) => {
    if (!targetLoadId) return;
    await dispatchApi.addStop(targetLoadId, {
      ...stopData,
      eta: stopData.eta ? new Date(stopData.eta).toISOString() : undefined,
    });
    await Promise.all([stopsQuery.refetch(), loadsQuery.refetch()]);
  };

  const handleDeleteStop = async (stopId: string) => {
    if (!targetLoadId) return;
    await dispatchApi.deleteStop(targetLoadId, stopId);
    await Promise.all([stopsQuery.refetch(), loadsQuery.refetch()]);
  };

  const handleAttachShipment = async (shipmentId: string) => {
    if (!targetLoadId) return;
    await dispatchApi.attachShipment(targetLoadId, shipmentId);
    await Promise.all([shipmentsQuery.refetch(), loadsQuery.refetch()]);
  };

  const handleDetachShipment = async (shipmentId: string) => {
    if (!targetLoadId) return;
    await dispatchApi.detachShipment(targetLoadId, shipmentId);
    await Promise.all([shipmentsQuery.refetch(), loadsQuery.refetch()]);
  };

  const handleCreateNewLoad = async () => {
    if (!loadsCollection) return;
    try {
      setIsCreatingLoad(true);
      setOperationError(null);
      const loadNum = `LD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const created = await createLoadMutation.mutateAsync({
        props: {
          load_number: loadNum,
          status: 'draft',
          carrier: null,
          driver: null,
          vehicle_plate: null,
          stops: [],
          shipments: [],
        },
      });
      await loadsQuery.refetch();
      setSelectedLoadId(created.id);
    } catch (err) {
      console.error('Failed to create load:', err);
      setOperationError(err instanceof Error ? err.message : 'Failed to create load');
    } finally {
      setIsCreatingLoad(false);
    }
  };

  const handleCreateNewShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipmentsCollection || !newShipmentRef.trim()) return;
    try {
      setIsCreatingShipment(true);
      setOperationError(null);
      await createShipmentMutation.mutateAsync({
        props: {
          reference: newShipmentRef.trim(),
          origin: newShipmentOrigin.trim() || 'Ljubljana',
          destination: newShipmentDest.trim() || 'Munich',
          weight: Number(newShipmentWeight) || 1000,
          pallets: newShipmentPallets ? Number(newShipmentPallets) : 2,
          volume_m3: newShipmentVolume ? Number(newShipmentVolume) : undefined,
          status: 'draft',
          load: null,
        },
      });
      setNewShipmentRef('');
      setNewShipmentOrigin('');
      setNewShipmentDest('');
      setNewShipmentWeight('');
      setNewShipmentPallets('');
      setNewShipmentVolume('');
      await shipmentsQuery.refetch();
    } catch (err) {
      console.error('Failed to create shipment:', err);
      setOperationError(err instanceof Error ? err.message : 'Failed to create shipment');
    } finally {
      setIsCreatingShipment(false);
    }
  };

  const getStatusBadge = (st: string) => {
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
        return 'bg-muted/60 text-muted-foreground border-border';
    }
  };

  const filteredLoads = useMemo(() => {
    return loads.filter((l) => {
      const p = l.props || {};
      const loadNum = String(p.load_number || '');
      const carrier = String(p.carrier || '');
      const driver = String(p.driver || '');
      const matchesSearch =
        loadNum.toLowerCase().includes(searchQuery.toLowerCase()) ||
        carrier.toLowerCase().includes(searchQuery.toLowerCase()) ||
        driver.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [loads, searchQuery, statusFilter]);

  const filteredShipments = useMemo(() => {
    return shipments.filter((s) => {
      const p = s.props || {};
      const ref = String(p.reference || '');
      const orig = String(p.origin || '');
      const dest = String(p.destination || '');
      const matchesSearch =
        ref.toLowerCase().includes(searchQuery.toLowerCase()) ||
        orig.toLowerCase().includes(searchQuery.toLowerCase()) ||
        dest.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [shipments, searchQuery, statusFilter]);

  const isLoading =
    collectionsLoading || loadsQuery.isLoading || shipmentsQuery.isLoading;

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-background text-foreground">
      {operationError && <div role="alert" className="mx-8 mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{operationError}</div>}
      {/* Page Header */}
      <div className="border-b border-border bg-card px-8 py-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                Dispatch & Load Operations
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Shipment coordination, multi-stop load builder, and fleet assignment.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsHubOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition shadow-sm"
              title="Open LTL Consolidation Hub"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              <span>LTL Consolidation Hub</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPlaybookOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition shadow-sm"
              title="Open LTL Consolidation Operational Playbook & Runbook"
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              <span>LTL Playbook</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAutomationsDrawerOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition shadow-sm"
              title="Configure Dispatch Workflows, Webhooks & Outbox Stream"
            >
              <Zap className="w-3.5 h-3.5 text-indigo-500" />
              <span>Automations & Webhooks</span>
            </button>

            <button
              type="button"
              onClick={() => setIsTransactionsDrawerOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition shadow-sm"
              title="View EDI Transactions Audit History"
            >
              <FileCode className="w-3.5 h-3.5 text-primary" />
              <span>EDI History</span>
            </button>

            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition shadow-sm"
              title="Import Inbound EDI 204 Tender"
            >
              <FileUp className="w-3.5 h-3.5 text-primary" />
              <span>Import EDI 204</span>
            </button>

            <button
              type="button"
              onClick={() => setIsStatusImportModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition shadow-sm"
              title="Import Inbound EDI 214 Shipment Status"
            >
              <Radio className="w-3.5 h-3.5 text-blue-500" />
              <span>Import EDI 214</span>
            </button>

            <button
              type="button"
              onClick={() => setIsInvoiceImportModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-medium transition shadow-sm"
              title="Import Inbound EDI 210 Carrier Freight Bill"
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-500" />
              <span>Import EDI 210</span>
            </button>

            <button
              type="button"
              disabled={isCreatingLoad}
              onClick={handleCreateNewLoad}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 transition shadow-sm"
            >
              {isCreatingLoad ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              Create Load
            </button>
          </div>
        </div>

        {/* Operational Metrics Cards */}
        <div className="grid grid-cols-4 gap-4 mt-6">
          <div className="p-4 rounded-xl bg-card border border-border">
            <div className="text-xs text-muted-foreground font-medium">
              Total Loads
            </div>
            <div className="text-2xl font-bold text-foreground mt-1">
              {loads.length}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-card border border-border">
            <div className="text-xs text-muted-foreground font-medium">
              Active / In Transit
            </div>
            <div className="text-2xl font-bold text-primary mt-1">
              {activeLoadsCount}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-card border border-border">
            <div className="text-xs text-muted-foreground font-medium">
              Delivered
            </div>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {deliveredLoadsCount}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-card border border-border">
            <div className="text-xs text-muted-foreground font-medium">
              Unassigned Shipments
            </div>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
              {unassignedShipmentsCount}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-6 mt-6 border-b border-border -mb-6">
          <button
            onClick={() => setActiveTab('loads')}
            className={`pb-3 text-xs font-semibold border-b-2 transition ${
              activeTab === 'loads'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Loads ({loads.length})
          </button>
          <button
            onClick={() => setActiveTab('shipments')}
            className={`pb-3 text-xs font-semibold border-b-2 transition ${
              activeTab === 'shipments'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Shipments ({shipments.length})
          </button>
          <button
            onClick={() => setActiveTab('control-tower')}
            className={`pb-3 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'control-tower'
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-indigo-500 animate-pulse" />
            Control Tower
          </button>
          <button
            onClick={() => setActiveTab('map')}
            className={`pb-3 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
              activeTab === 'map'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            Live Fleet Map ({activeVehiclesCount || activeLoadsCount})
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-8 space-y-6">
        {/* Search & Filter Toolbar */}
        {activeTab !== 'control-tower' && (
          <div className="flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${activeTab}...`}
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex items-center gap-3">
              {activeTab === 'loads' && (
                <button
                  type="button"
                  onClick={() => setIsSplitView((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                    isSplitView
                      ? 'bg-primary/10 border-primary text-primary font-semibold'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  }`}
                  title={isSplitView ? 'Switch to Table Only' : 'Switch to Split View'}
                >
                  <Layers className="w-3.5 h-3.5" />
                  {isSplitView ? 'Table Only' : 'Split View'}
                </button>
              )}

              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Filter className="w-3.5 h-3.5" />
                <span>Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs text-foreground"
                >
                  <option value="all">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="assigned">Assigned</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="in_transit">In Transit</option>
                  <option value="delivered">Delivered</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1: Loads Table */}
        {activeTab === 'loads' && (
          <div className={isSplitView ? 'grid grid-cols-1 xl:grid-cols-12 gap-6 items-start' : ''}>
            <div className={isSplitView ? 'xl:col-span-7' : ''}>
              <div className="border border-border rounded-xl bg-card overflow-hidden">
                {isLoading ? (
                  <div className="p-12 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading loads...
                  </div>
                ) : filteredLoads.length === 0 ? (
                  <div className="p-12 text-center">
                    <Truck className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-xs text-muted-foreground">
                      No loads found matching criteria.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/30 border-b border-border text-muted-foreground font-medium">
                      <tr>
                        <th className="px-5 py-3">Load Number</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3">Tender</th>
                        <th className="px-5 py-3">Client & Credit Risk</th>
                        <th className="px-5 py-3">Carrier / Driver</th>
                        <th className="px-5 py-3">Vehicle Plate</th>
                        <th className="px-5 py-3">Stops</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredLoads.map((load) => {
                        const p = load.props || {};
                        const status = (p.status as string) || 'draft';
                        const tenderStatus = (p.tender_status as string) || 'none';
                        const stopsArr = Array.isArray(p.stops) ? p.stops : [];
                        const client = clients?.find((c) => c.id === p.client);
                        const clientRate = p.agreed_rate ? Number(p.agreed_rate) : null;
                        const isClientOverLimit = client
                          ? (client.credit_limit > 0 ? client.outstanding_balance >= client.credit_limit : client.outstanding_balance > 0)
                          : false;
                        const isClientCaution = client && !isClientOverLimit
                          ? (client.credit_limit > 0 && (client.outstanding_balance / client.credit_limit) >= 0.8)
                          : false;

                        return (
                          <tr
                            key={load.id}
                            onClick={() => setSelectedLoadId(load.id)}
                            className={`cursor-pointer transition group ${
                              selectedLoadId === load.id
                                ? 'bg-primary/10 dark:bg-primary-950/40 ring-1 ring-inset ring-primary/30'
                                : 'hover:bg-muted/20'
                            }`}
                          >
                            <td className="px-5 py-3.5 font-bold text-foreground">
                              {(p.load_number as string) || load.id}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex flex-col gap-1 items-start">
                                <span
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border uppercase tracking-wider ${getStatusBadge(
                                    status
                                  )}`}
                                >
                                  {status}
                                </span>
                                {Boolean(p.invoice_status === 'invoiced') && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                    <Receipt className="w-2.5 h-2.5" />
                                    {p.invoice_number ? `INV: ${p.invoice_number}` : 'INVOICED'}
                                  </span>
                                )}
                                {Boolean(p.exception_flag) && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    EXCEPTION
                                  </span>
                                )}
                                {!p.exception_flag && Boolean(p.last_status_code) && (
                                  <span className="text-[10px] text-muted-foreground font-mono">
                                    Milestone: {String(p.last_status_code)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-5 py-3.5">
                              <span
                                className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border uppercase tracking-wider ${getTenderBadge(
                                  tenderStatus
                                )}`}
                              >
                                {tenderStatus === 'none' ? '—' : tenderStatus}
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              {client ? (
                                <div>
                                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                                    <span>{client.name}</span>
                                    {isClientOverLimit ? (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-destructive/15 text-destructive border border-destructive/20">
                                        OVER LIMIT
                                      </span>
                                    ) : isClientCaution ? (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                        HIGH RISK
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                        APPROVED
                                      </span>
                                    )}
                                  </div>
                                  {clientRate !== null && (
                                    <span className="text-[11px] text-muted-foreground font-mono">
                                      Rate: €{clientRate.toLocaleString()}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground italic">—</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-muted-foreground">
                              {(p.carrier as string) || 'Unassigned'}
                              {(p.driver as string) && (
                                <span className="block text-[11px] text-foreground font-medium">
                                  {p.driver as string}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-muted-foreground font-mono">
                              {(p.vehicle_plate as string) || '—'}
                            </td>
                            <td className="px-5 py-3.5 text-muted-foreground">
                              {stopsArr.length} stops
                            </td>
                            <td className="px-5 py-3.5 text-right space-x-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTenderModalLoad(load);
                                }}
                                className="px-2 py-1 bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-md text-[11px] font-medium transition border border-border"
                                title="Tender load via EDI 204"
                              >
                                Tender
                              </button>
                              {tenderStatus !== 'none' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setResponseModalLoad(load);
                                  }}
                                  className="px-2 py-1 bg-muted hover:bg-muted/80 text-foreground rounded-md text-[11px] font-medium transition border border-border"
                                  title="Process carrier EDI 990 response"
                                >
                                  990
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setStatusModalLoad(load);
                                }}
                                className="px-2 py-1 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-md text-[11px] font-medium transition border border-blue-500/20"
                                title="Send Status (EDI 214)"
                              >
                                214
                              </button>
                              {(status === 'delivered' || status === 'completed') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInvoiceModalLoad(load);
                                  }}
                                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition border ${
                                    p.invoice_status === 'invoiced'
                                      ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                      : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold'
                                  }`}
                                  title="Generate or view Freight Invoice (EDI 210)"
                                >
                                  {p.invoice_status === 'invoiced' ? '210' : 'Invoice (210)'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAssigningLoad(load);
                                }}
                                className="px-2 py-1 bg-primary/10 text-primary hover:bg-primary/20 rounded-md text-[11px] font-medium transition"
                                title="Quick assign carrier & check credit risk guard"
                              >
                                Assign
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLoadId(load.id);
                                  setDrawerLoadId(load.id);
                                }}
                                className="px-2.5 py-1 bg-secondary text-secondary-foreground rounded-md text-[11px] font-medium hover:bg-secondary/80 transition"
                              >
                                Builder
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {isSplitView && (
              <div className="xl:col-span-5 sticky top-6">
                <LiveTrackingMap
                  loads={loads}
                  stops={stops}
                  selectedLoadId={selectedLoadId}
                  onSelectLoad={(id) => {
                    setSelectedLoadId(id);
                    setDrawerLoadId(id);
                  }}
                  previewRoute={previewRoute}
                  onClearPreview={() => setPreviewRoute(null)}
                  onCommitPreview={() => setIsHubOpen(true)}
                  className="h-[650px] shadow-sm rounded-xl border-border"
                />
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Shipments Table */}
        {activeTab === 'shipments' && (
          <div className="space-y-4">
            {/* Inline Quick Add Shipment Form */}
            <form
              onSubmit={handleCreateNewShipment}
              className="p-4 border border-border rounded-xl bg-card space-y-3"
            >
              <div className="text-xs font-semibold text-foreground">
                Quick Create Shipment
              </div>
              <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
                <div>
                  <input
                    type="text"
                    required
                    value={newShipmentRef}
                    onChange={(e) => setNewShipmentRef(e.target.value)}
                    placeholder="Reference (e.g. SH-901)"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={newShipmentOrigin}
                    onChange={(e) => setNewShipmentOrigin(e.target.value)}
                    placeholder="Origin (e.g. Koper)"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={newShipmentDest}
                    onChange={(e) => setNewShipmentDest(e.target.value)}
                    placeholder="Destination (e.g. Munich)"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    value={newShipmentWeight}
                    onChange={(e) => setNewShipmentWeight(e.target.value)}
                    placeholder="Weight kg"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    value={newShipmentPallets}
                    onChange={(e) => setNewShipmentPallets(e.target.value)}
                    placeholder="Pallets"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.1"
                    value={newShipmentVolume}
                    onChange={(e) => setNewShipmentVolume(e.target.value)}
                    placeholder="Vol m³"
                    className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs"
                  />
                  <button
                    type="submit"
                    disabled={isCreatingShipment || !newShipmentRef.trim()}
                    className="px-4 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 disabled:opacity-50 transition shrink-0"
                  >
                    {isCreatingShipment ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      'Add'
                    )}
                  </button>
                </div>
              </div>
            </form>

            <div className="border border-border rounded-xl bg-card overflow-hidden">
              {isLoading ? (
                <div className="p-12 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading shipments...
                </div>
              ) : filteredShipments.length === 0 ? (
                <div className="p-12 text-center">
                  <Package className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground">
                    No shipments found.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/30 border-b border-border text-muted-foreground font-medium">
                    <tr>
                      <th className="px-5 py-3">Reference</th>
                      <th className="px-5 py-3">Route</th>
                      <th className="px-5 py-3">Weight (kg)</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Assigned Load</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredShipments.map((shipment) => {
                      const p = shipment.props || {};
                      const status = (p.status as string) || 'draft';
                      const isUnlocated =
                        p.coordinates_status === 'unresolved' ||
                        !p.origin_lat ||
                        !p.origin_lng ||
                        !p.dest_lat ||
                        !p.dest_lng;
                      return (
                        <tr
                          key={shipment.id}
                          className="hover:bg-muted/20 transition"
                        >
                          <td className="px-5 py-3.5 font-bold text-foreground">
                            {(p.reference as string) || shipment.id}
                          </td>
                          <td className="px-5 py-3.5 text-muted-foreground">
                            <span>
                              {(p.origin as string) || 'N/A'}{' '}
                              <ArrowRight className="inline w-3 h-3 mx-1 text-muted-foreground/50" />{' '}
                              {(p.destination as string) || 'N/A'}
                            </span>
                            {isUnlocated && (
                              <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                                <AlertTriangle className="w-2.5 h-2.5" /> Unlocated
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-muted-foreground">
                            {(p.weight as number) || 0} kg
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border uppercase tracking-wider ${getStatusBadge(
                                status
                              )}`}
                            >
                              {status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-muted-foreground">
                            {(p.load as string) ? (
                              <span className="font-mono text-primary font-medium">
                                {p.load as string}
                              </span>
                            ) : (
                              <span className="text-amber-500 font-medium">
                                Unassigned
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* Tab: Autonomous Tendering Control Tower */}
        {activeTab === 'control-tower' && (
          <ControlTowerView />
        )}

        {/* Tab 3: Interactive Live Fleet Map */}
        {activeTab === 'map' && (
          <div className="space-y-4">
            {/* Quick stats toolbar */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3.5 rounded-xl bg-card border border-border flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Active Trucks</p>
                  <p className="text-xl font-bold text-foreground mt-0.5">{telematicsData?.vehicles?.length || 0}</p>
                </div>
                <div className="p-2 rounded-lg bg-primary/10 text-primary">
                  <Truck className="w-4 h-4" />
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-card border border-border flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">In Transit Loads</p>
                  <p className="text-xl font-bold text-primary mt-0.5">{activeLoadsCount}</p>
                </div>
                <div className="p-2 rounded-lg bg-primary/10 text-primary">
                  <Navigation className="w-4 h-4" />
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-card border border-border flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Moving Vehicles</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {telematicsData?.vehicles?.filter((v) => v.speed_kmh > 0).length || 0}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-card border border-border flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-muted-foreground font-medium">Unlocated Signals</p>
                  <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                    {filterUnlocatedLoads(loads, stops).length}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <AlertCircle className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Full-width interactive tracking map */}
            <div className="border border-border rounded-xl bg-card overflow-hidden shadow-sm">
              <LiveTrackingMap
                loads={loads}
                stops={stops}
                selectedLoadId={selectedLoadId}
                onSelectLoad={(id) => {
                  setSelectedLoadId(id);
                  setDrawerLoadId(id);
                }}
                previewRoute={previewRoute}
                onClearPreview={() => setPreviewRoute(null)}
                onCommitPreview={() => setIsHubOpen(true)}
                className="h-[750px] w-full"
              />
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over Load Builder Drawer */}
      <LoadBuilderDrawer
        isOpen={Boolean(drawerLoadId)}
        onClose={() => setDrawerLoadId(null)}
        load={selectedLoad}
        stops={selectedLoadStops}
        shipments={selectedLoadShipments}
        availableShipments={availableShipments}
        onSaveLoad={handleSaveLoadProps}
        onAddStop={handleAddStopToLoad}
        onDeleteStop={handleDeleteStop}
        onAttachShipment={handleAttachShipment}
        onDetachShipment={handleDetachShipment}
        onReloadData={() => {
          loadsQuery.refetch();
          stopsQuery.refetch();
          shipmentsQuery.refetch();
        }}
      />

      {/* Quick Load Assignment Modal with Credit-Risk Guard */}
      {assigningLoad && (
        <LoadAssignmentModal
          isOpen={Boolean(assigningLoad)}
          onClose={() => setAssigningLoad(null)}
          onAssigned={() => {
            loadsQuery.refetch();
          }}
          loadId={assigningLoad.id}
          initialLoadNumber={(assigningLoad.props?.load_number as string) || ''}
          initialClientId={(assigningLoad.props?.client as string) || ''}
          initialAmount={assigningLoad.props?.agreed_rate ? Number(assigningLoad.props.agreed_rate) : undefined}
        />
      )}

      {/* Inbound EDI 204 Import Modal */}
      <EdiImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImported={(newLoadId) => {
          loadsQuery.refetch();
          stopsQuery.refetch();
          shipmentsQuery.refetch();
          setSelectedLoadId(newLoadId);
          setDrawerLoadId(newLoadId);
        }}
      />

      {/* EDI Transactions Audit History Drawer */}
      <EdiTransactionsDrawer
        isOpen={isTransactionsDrawerOpen}
        onClose={() => setIsTransactionsDrawerOpen(false)}
      />

      {/* Table-level EDI 204 Tender Modal */}
      <EdiTenderModal
        isOpen={Boolean(tenderModalLoad)}
        onClose={() => setTenderModalLoad(null)}
        load={tenderModalLoad}
        onTendered={() => {
          loadsQuery.refetch();
          setTenderModalLoad(null);
        }}
      />

      {/* Table-level EDI 990 Response Modal */}
      <EdiResponseModal
        isOpen={Boolean(responseModalLoad)}
        onClose={() => setResponseModalLoad(null)}
        load={responseModalLoad}
        onProcessed={() => {
          loadsQuery.refetch();
          setResponseModalLoad(null);
        }}
      />

      {/* Inbound EDI 214 Import Modal */}
      <Edi214ImportModal
        isOpen={isStatusImportModalOpen}
        onClose={() => setIsStatusImportModalOpen(false)}
        onImported={(loadId) => {
          loadsQuery.refetch();
          stopsQuery.refetch();
          shipmentsQuery.refetch();
          setSelectedLoadId(loadId);
          setDrawerLoadId(loadId);
        }}
      />

      {/* Table-level EDI 214 Status Modal */}
      <Edi214StatusModal
        isOpen={Boolean(statusModalLoad)}
        onClose={() => setStatusModalLoad(null)}
        load={statusModalLoad}
        onStatusSent={() => {
          loadsQuery.refetch();
          setStatusModalLoad(null);
        }}
      />

      {/* Table-level EDI 210 Invoice Modal */}
      <Edi210InvoiceModal
        isOpen={Boolean(invoiceModalLoad)}
        onClose={() => setInvoiceModalLoad(null)}
        load={invoiceModalLoad}
        onInvoiceGenerated={() => {
          loadsQuery.refetch();
          setInvoiceModalLoad(null);
        }}
      />

      {/* Inbound EDI 210 Import Modal */}
      <Edi210ImportModal
        isOpen={isInvoiceImportModalOpen}
        onClose={() => setIsInvoiceImportModalOpen(false)}
        onImported={(loadId) => {
          loadsQuery.refetch();
          if (loadId) {
            setSelectedLoadId(loadId);
            setDrawerLoadId(loadId);
          }
        }}
      />

      {/* Dispatch Automations & Webhooks Drawer */}
      <DispatchAutomationsDrawer
        isOpen={isAutomationsDrawerOpen}
        onClose={() => setIsAutomationsDrawerOpen(false)}
      />

      {/* LTL Consolidation Hub Drawer */}
      <ConsolidationHubDrawer
        isOpen={isHubOpen}
        onClose={() => setIsHubOpen(false)}
        activePreviewId={previewRoute?.id}
        onPreviewRoute={(preview) => {
          setPreviewRoute(preview);
          if (activeTab !== 'map' && !isSplitView) {
            setIsSplitView(true);
          }
        }}
        onClearPreview={() => setPreviewRoute(null)}
        onCommitSuccess={() => {
          loadsQuery.refetch();
          shipmentsQuery.refetch();
          stopsQuery.refetch();
          setPreviewRoute(null);
        }}
      />

      {/* LTL Consolidation Operational Playbook Drawer */}
      <LtlPlaybookDrawer
        isOpen={isPlaybookOpen}
        onClose={() => setIsPlaybookOpen(false)}
      />
    </div>
  );
}
