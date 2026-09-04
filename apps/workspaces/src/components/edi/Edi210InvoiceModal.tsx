'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  FileText,
  Copy,
  Check,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Building2,
  DollarSign,
  Fuel,
  Receipt,
  Code2,
  Percent,
} from 'lucide-react';
import type { CollectionRecord } from '@/lib/api/records.api';
import { useClients } from '@/lib/hooks/useBilling';
import { useGenerate210 } from '@/lib/hooks/useEdi';
import type { AccessorialCharge } from '@/lib/api/edi.api';

interface Edi210InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  load: CollectionRecord | null;
  onInvoiceGenerated?: (invoiceId: string) => void;
}

const ACCESSORIAL_PRESETS = [
  { code: 'DET', name: 'Facility Detention Fee', defaultAmount: 120, note: 'Detention beyond 2h free time' },
  { code: 'TOL', name: 'Highway Toll Surcharge', defaultAmount: 65, note: 'Motorway and tunnel vignettes' },
  { code: 'LGO', name: 'Driver Layover Surcharge', defaultAmount: 180, note: 'Driver rest / overnight delay' },
  { code: 'STO', name: 'Cargo Storage Charge', defaultAmount: 90, note: 'Warehouse temporary hold' },
  { code: 'MSC', name: 'Custom Accessorial', defaultAmount: 50, note: 'Special handling surcharge' },
];

export function Edi210InvoiceModal({
  isOpen,
  onClose,
  load,
  onInvoiceGenerated,
}: Edi210InvoiceModalProps) {
  const { data: clients = [] } = useClients();
  const generateMutation = useGenerate210();

  const loadProps = (load?.props as Record<string, unknown>) || {};
  const loadNumber = (loadProps.load_number as string) || (load?.id ? `LD-${load.id.slice(0, 8).toUpperCase()}` : '');
  const loadStatus = String(loadProps.status || '').toLowerCase();
  const isDelivered = loadStatus === 'delivered' || loadStatus === 'completed';

  // Client resolution
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  // Financial inputs
  const [freightRate, setFreightRate] = useState<number>(1500);
  const [fuelSurchargePct, setFuelSurchargePct] = useState<number>(12);
  const [carrierScac, setCarrierScac] = useState<string>('VECT');
  const [accessorials, setAccessorials] = useState<AccessorialCharge[]>([]);
  const [newAccCode, setNewAccCode] = useState<string>('DET');
  const [newAccName, setNewAccName] = useState<string>('Facility Detention Fee');
  const [newAccAmount, setNewAccAmount] = useState<number>(100);
  const [newAccNote, setNewAccNote] = useState<string>('');

  // UI state
  const [activeTab, setActiveTab] = useState<'details' | 'x12'>('details');
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Initial load hydration
  useEffect(() => {
    if (load) {
      const lp = (load.props as Record<string, unknown>) || {};
      const rate = Number(lp.agreed_rate) || 1500;
      const fscPct = Number(lp.fuel_surcharge_pct) || 12;
      const scac = (lp.tender_carrier_scac as string) || (lp.carrier as string) || 'VECT';
      const initialClient = (lp.client as string) || (clients[0]?.id ?? '');

      setFreightRate(rate);
      setFuelSurchargePct(fscPct);
      setCarrierScac(scac);
      setSelectedClientId(initialClient);

      const accList: AccessorialCharge[] = [];
      if (lp.detention_fee && Number(lp.detention_fee) > 0) {
        accList.push({
          code: 'DET',
          name: 'Facility Detention Surcharge',
          amount: Number(lp.detention_fee),
          note: 'Detention beyond free time',
        });
      }
      if (lp.tolls_fee && Number(lp.tolls_fee) > 0) {
        accList.push({
          code: 'TOL',
          name: 'Highway Toll Surcharge',
          amount: Number(lp.tolls_fee),
        });
      }
      if (lp.layover_fee && Number(lp.layover_fee) > 0) {
        accList.push({
          code: 'LGO',
          name: 'Driver Layover Surcharge',
          amount: Number(lp.layover_fee),
        });
      }
      setAccessorials(accList);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [load, clients]);

  // Surcharges & Net Calculations
  const fuelSurchargeAmount = useMemo(
    () => Math.round(freightRate * (fuelSurchargePct / 100) * 100) / 100,
    [freightRate, fuelSurchargePct]
  );

  const accessorialsTotal = useMemo(
    () => accessorials.reduce((sum, a) => sum + (Number(a.amount) || 0), 0),
    [accessorials]
  );

  const netAmount = useMemo(
    () => Math.round((freightRate + fuelSurchargeAmount + accessorialsTotal) * 100) / 100,
    [freightRate, fuelSurchargeAmount, accessorialsTotal]
  );

  // Smart-VAT evaluation (client in EU with valid VAT ID -> reverse charge 0%; domestic SI -> 22%; non-EU -> 0%)
  const vatInfo = useMemo(() => {
    const clientCountry = selectedClient?.country?.toUpperCase() || 'DE';
    const vatId = selectedClient?.vat_id || '';
    const isDomestic = clientCountry === 'SI' || clientCountry === 'SLOVENIA';

    if (isDomestic) {
      const rate = 22;
      const vatAmount = Math.round(netAmount * (rate / 100) * 100) / 100;
      return {
        treatment: 'standard',
        rate,
        vatAmount,
        totalAmount: Math.round((netAmount + vatAmount) * 100) / 100,
        note: 'Domestic supply — standard Slovenia VAT 22%',
        badge: 'Standard VAT (22%)',
        badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
      };
    }

    // EU or international
    const isEU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'ES', 'SE'].includes(clientCountry);

    if (isEU && vatId.length >= 4) {
      return {
        treatment: 'reverse_charge',
        rate: 0,
        vatAmount: 0,
        totalAmount: netAmount,
        note: `Intra-community B2B supply (Art. 44 Directive 2006/112/EC) — VAT reverse charge (${vatId})`,
        badge: 'EU Reverse Charge (0%)',
        badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      };
    }

    return {
      treatment: 'export_zero',
      rate: 0,
      vatAmount: 0,
      totalAmount: netAmount,
      note: 'Export / out of EU scope supply — 0% VAT rate',
      badge: 'Export Zero (0%)',
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    };
  }, [selectedClient, netAmount]);

  // Generate live ANSI ASC X12 210 preview
  const previewEdi = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const clientName = selectedClient?.name || 'Acme Logistics B.V.';
    const clientVat = selectedClient?.vat_id || 'DE123456789';
    const lines = [
      `ISA*00*          *00*          *ZZ*VECTRAPLATFORM *ZZ*${carrierScac.padEnd(15, ' ')}*${today.slice(2)}*1200*U*00401*000000001*0*P*:~`,
      `GS*IM*VECTRAPLATFORM*${carrierScac}*${today}*1200*1*X*004010~`,
      'ST*210*0001~',
      `B3**PREVIEW-INV*${loadNumber}*PP**${today}*${netAmount.toFixed(2)}**${today}*035*${carrierScac}~`,
      'C3*EUR~',
      `L11*${loadNumber}*SI*Load Number~`,
      `G62*11*${today}~`,
      `N1*BT*${clientName}*TX*${clientVat}~`,
      'N7*TR*KP-TR-882*TL~',
      'LX*1~',
      'L5*1*Linehaul Freight Transport*FAK*N~',
      `L1*1*${freightRate.toFixed(2)}*FR*${freightRate.toFixed(2)}*400*Linehaul Base Freight~`,
      'LX*2~',
      `L5*2*Fuel Surcharge (${fuelSurchargePct}%)*FSC*ZZ~`,
      `L1*2*${fuelSurchargePct.toFixed(2)}*FR*${fuelSurchargeAmount.toFixed(2)}*FSC*Fuel Surcharge ${fuelSurchargePct}%~`,
    ];

    accessorials.forEach((acc, idx) => {
      lines.push(`LX*${idx + 3}~`);
      lines.push(`L5*${idx + 3}*${acc.name}*${acc.code}*ZZ~`);
      lines.push(`L1*${idx + 3}*${Number(acc.amount).toFixed(2)}*FR*${Number(acc.amount).toFixed(2)}*${acc.code}*${acc.note || acc.name}~`);
    });

    lines.push(`L3*24000*G***${netAmount.toFixed(2)}**${netAmount.toFixed(2)}****K~`);
    lines.push(`SE*${lines.length - 1}*0001~`);
    lines.push('GE*1*1~');
    lines.push('IEA*1*000000001~');

    return lines.join('\n');
  }, [loadNumber, carrierScac, selectedClient, freightRate, fuelSurchargePct, fuelSurchargeAmount, accessorials, netAmount]);

  if (!isOpen || !load) return null;

  const handleAddAccessorial = () => {
    if (!newAccAmount || newAccAmount <= 0) return;
    setAccessorials((prev) => [
      ...prev,
      {
        code: newAccCode,
        name: newAccName,
        amount: Number(newAccAmount),
        note: newAccNote.trim() || undefined,
      },
    ]);
    setNewAccAmount(50);
    setNewAccNote('');
  };

  const handleRemoveAccessorial = (index: number) => {
    setAccessorials((prev) => prev.filter((_, i) => i !== index));
  };

  const handlePresetSelect = (code: string) => {
    const preset = ACCESSORIAL_PRESETS.find((p) => p.code === code);
    if (preset) {
      setNewAccCode(preset.code);
      setNewAccName(preset.name);
      setNewAccAmount(preset.defaultAmount);
      setNewAccNote(preset.note);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(previewEdi);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateInvoice = async () => {
    if (!isDelivered) {
      setErrorMsg('Load must be in Delivered or Completed status before issuing a freight invoice.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await generateMutation.mutateAsync({
        loadId: load.id,
        payload: {
          freightRate,
          fuelSurchargePercent: fuelSurchargePct,
          accessorials,
          currency: 'EUR',
          carrierScac,
          billToId: selectedClientId || undefined,
          vatTreatment: vatInfo.treatment,
          vatRate: vatInfo.rate,
        },
      });

      setSuccessMsg(`Freight Invoice #${(res.invoice as any)?.number || '210'} generated and saved successfully!`);
      if (onInvoiceGenerated && res.invoice?.id) {
        onInvoiceGenerated(String(res.invoice.id));
      }
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate freight invoice');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">Generate Freight Invoice (EDI 210)</h2>
                <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                  {loadNumber}
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded font-medium ${
                    isDelivered ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  {loadStatus.toUpperCase() || 'DELIVERED'}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                ANSI ASC X12 Motor Carrier Freight Details & Invoicing with Smart-VAT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-zinc-800/80 p-0.5 rounded-lg border border-zinc-700/50 text-xs">
              <button
                onClick={() => setActiveTab('details')}
                className={`px-3 py-1.5 rounded-md font-medium transition ${
                  activeTab === 'details' ? 'bg-zinc-700 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Invoice Details
              </button>
              <button
                onClick={() => setActiveTab('x12')}
                className={`px-3 py-1.5 rounded-md font-medium flex items-center gap-1.5 transition ${
                  activeTab === 'x12' ? 'bg-zinc-700 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Raw EDI 210
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!isDelivered && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-amber-300 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <span className="font-semibold">Notice: Load not marked as Delivered.</span> Freight invoices
                are normally generated after final delivery confirmation. You may inspect rates and preview X12, but
                generation requires delivered status.
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'details' ? (
            <>
              {/* Row 1: Bill-To Client & Carrier SCAC */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                      Bill-To Customer (N1*BT)
                    </label>
                    {selectedClient && (
                      <span className="text-[11px] text-zinc-400">
                        Credit Limit: €{Number(selectedClient.credit_limit || 0).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <select
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">-- Select Client --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.country}) {c.vat_id ? `— ${c.vat_id}` : ''}
                      </option>
                    ))}
                  </select>

                  {selectedClient && (
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 text-zinc-400">
                      <div>
                        <span className="text-zinc-500">Country:</span> {selectedClient.country}
                      </div>
                      <div>
                        <span className="text-zinc-500">VAT ID:</span> {selectedClient.vat_id || 'N/A'}
                      </div>
                      <div className="col-span-2 truncate">
                        <span className="text-zinc-500">Address/Notes:</span>{' '}
                        {selectedClient.notes || 'Default registered address'}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-3">
                  <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                    Carrier SCAC
                  </label>
                  <input
                    type="text"
                    value={carrierScac}
                    onChange={(e) => setCarrierScac(e.target.value.toUpperCase())}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 font-mono uppercase focus:outline-none focus:border-emerald-500"
                    placeholder="e.g. VECT"
                  />
                  <div className="text-[11px] text-zinc-500">
                    Standard Carrier Alpha Code used in ISA/GS headers and B311 segment.
                  </div>
                </div>
              </div>

              {/* Row 2: Freight Rate & Fuel Surcharge */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                      Linehaul Freight Rate (EUR)
                    </label>
                    <span className="text-xs font-mono font-semibold text-emerald-400">
                      €{freightRate.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={freightRate}
                    onChange={(e) => setFreightRate(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="text-[11px] text-zinc-500">
                    Base tariff rate mapped to EDI 210 special charge code 400.
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Fuel className="w-3.5 h-3.5 text-amber-400" />
                      Fuel Surcharge (FSC)
                    </label>
                    <span className="text-xs font-mono text-amber-400">
                      {fuelSurchargePct}% (€{fuelSurchargeAmount.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="0"
                      max="40"
                      step="0.5"
                      value={fuelSurchargePct}
                      onChange={(e) => setFuelSurchargePct(Number(e.target.value))}
                      className="flex-1 accent-emerald-500"
                    />
                    <div className="w-16 flex items-center bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-mono text-zinc-200">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={fuelSurchargePct}
                        onChange={(e) => setFuelSurchargePct(Number(e.target.value) || 0)}
                        className="w-full bg-transparent text-right outline-none"
                      />
                      <Percent className="w-3 h-3 text-zinc-500 ml-0.5" />
                    </div>
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Calculated index applied to linehaul rate (Charge code FSC).
                  </div>
                </div>
              </div>

              {/* Row 3: Accessorial Charges Builder */}
              <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                      Accessorial Charges & Surcharges
                    </h3>
                  </div>
                  <div className="text-xs font-mono text-zinc-400">
                    Total Surcharges: <span className="text-white font-semibold">€{accessorialsTotal.toFixed(2)}</span>
                  </div>
                </div>

                {/* Preset badges */}
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="text-[11px] text-zinc-500 mr-1">Presets:</span>
                  {ACCESSORIAL_PRESETS.map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => handlePresetSelect(p.code)}
                      className={`text-[11px] px-2.5 py-1 rounded-md border transition ${
                        newAccCode === p.code
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-zinc-800/60 text-zinc-400 border-zinc-700 hover:text-white'
                      }`}
                    >
                      {p.code} - {p.name.split(' ')[1] || p.code} (€{p.defaultAmount})
                    </button>
                  ))}
                </div>

                {/* Added accessorial items list */}
                {accessorials.length > 0 ? (
                  <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60 overflow-hidden">
                    {accessorials.map((acc, index) => (
                      <div key={index} className="flex items-center justify-between p-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-zinc-800 text-emerald-400 border border-zinc-700">
                            {acc.code}
                          </span>
                          <span className="text-zinc-200 font-medium">{acc.name}</span>
                          {acc.note && <span className="text-zinc-500 text-[11px]">({acc.note})</span>}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-semibold text-zinc-100">
                            €{Number(acc.amount).toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAccessorial(index)}
                            className="text-zinc-500 hover:text-rose-400 p-1 rounded transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-4 border border-dashed border-zinc-800 rounded-lg text-xs text-zinc-500">
                    No accessorial charges attached. Add detention, tolls, or layover fees below.
                  </div>
                )}

                {/* Add Accessorial Form */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1 items-end">
                  <div className="md:col-span-2">
                    <label className="text-[11px] text-zinc-400 block mb-1">Code</label>
                    <input
                      type="text"
                      value={newAccCode}
                      onChange={(e) => setNewAccCode(e.target.value.toUpperCase())}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs uppercase font-mono text-zinc-100"
                      placeholder="DET"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="text-[11px] text-zinc-400 block mb-1">Description</label>
                    <input
                      type="text"
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-zinc-100"
                      placeholder="Charge description"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-[11px] text-zinc-400 block mb-1">Amount (€)</label>
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={newAccAmount}
                      onChange={(e) => setNewAccAmount(Number(e.target.value))}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="text-[11px] text-zinc-400 block mb-1">Note (Optional)</label>
                    <input
                      type="text"
                      value={newAccNote}
                      onChange={(e) => setNewAccNote(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-zinc-100"
                      placeholder="e.g. Free time 2h"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <button
                      type="button"
                      onClick={handleAddAccessorial}
                      className="w-full bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-md py-1.5 text-xs font-medium text-emerald-400 flex items-center justify-center transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 4: European Smart-VAT & Total Summary Card */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-zinc-800/80 to-zinc-900 border border-zinc-700/60 flex flex-col md:flex-row justify-between gap-4 items-center">
                <div className="space-y-1.5 text-left w-full md:w-auto">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">
                      Tax Treatment:
                    </span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${vatInfo.badgeColor}`}>
                      {vatInfo.badge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 max-w-lg">{vatInfo.note}</p>
                </div>

                <div className="flex items-center gap-6 w-full md:w-auto justify-end border-t md:border-t-0 pt-3 md:pt-0 border-zinc-800">
                  <div className="text-right">
                    <div className="text-[11px] text-zinc-400">Net Freight</div>
                    <div className="text-sm font-mono text-zinc-200">€{netAmount.toFixed(2)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-zinc-400">VAT ({vatInfo.rate}%)</div>
                    <div className="text-sm font-mono text-zinc-200">€{vatInfo.vatAmount.toFixed(2)}</div>
                  </div>
                  <div className="text-right pl-4 border-l border-zinc-700">
                    <div className="text-[11px] text-emerald-400 uppercase tracking-wider font-semibold">
                      Total Invoice
                    </div>
                    <div className="text-xl font-mono font-bold text-white">
                      €{vatInfo.totalAmount.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* ANSI ASC X12 Live Code Preview */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>ANSI ASC X12 Release 004010 EDI 210 Preview</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy EDI'}
                </button>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 font-mono text-xs text-zinc-300 leading-relaxed overflow-x-auto select-all max-h-[500px]">
                {previewEdi.split('\n').map((line, i) => (
                  <div key={i} className="hover:bg-zinc-900/50 px-1 py-0.5 rounded">
                    <span className="text-zinc-600 select-none mr-3 inline-block w-6 text-right">
                      {i + 1}
                    </span>
                    <span className={line.startsWith('ST*') || line.startsWith('SE*') ? 'text-purple-400 font-semibold' : line.startsWith('B3*') ? 'text-cyan-400 font-semibold' : line.startsWith('L1*') ? 'text-emerald-400' : 'text-zinc-300'}>
                      {line}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-800 bg-zinc-900/80">
          <div className="text-xs text-zinc-400">
            {isDelivered
              ? 'Creates approved freight invoice & logs outbound EDI 210 transaction.'
              : 'Load must be delivered to generate official invoice.'}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleGenerateInvoice}
              disabled={!isDelivered || generateMutation.isPending}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-lg shadow-emerald-500/20 flex items-center gap-2 transition"
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Receipt className="w-4 h-4" />
                  Generate & Save Invoice
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
