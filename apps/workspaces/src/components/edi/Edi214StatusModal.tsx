'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Send,
  Copy,
  Check,
  Download,
  AlertCircle,
  Loader2,
  FileCode,
  MapPin,
  Clock,
  Radio,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import type { CollectionRecord } from '@/lib/api/records.api';
import { useGenerate214 } from '@/lib/hooks/useEdi';

interface Edi214StatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  load: CollectionRecord | null;
  onStatusSent?: () => void;
}

const STATUS_OPTIONS = [
  { code: 'AF', label: 'Departed Pickup', desc: 'Left shipper facility (moves to In Transit)', badge: 'bg-blue-500/20 text-blue-400 border-blue-500/30' },
  { code: 'X3', label: 'Arrived at Pickup', desc: 'At origin shipper / loading terminal', badge: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30' },
  { code: 'X6', label: 'En Route Checkpoint', desc: 'In transit milestone ping', badge: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30' },
  { code: 'X1', label: 'Arrived at Delivery', desc: 'At destination consignee facility', badge: 'bg-amber-500/20 text-amber-400 border-amber-500/30' },
  { code: 'D1', label: 'Delivered', desc: 'Unloading completed at consignee', badge: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  { code: 'SD', label: 'Delay / Exception', desc: 'Transit delay or unforeseen disruption', badge: 'bg-rose-500/20 text-rose-400 border-rose-500/30' },
];

const REASON_OPTIONS = [
  { code: 'TC', label: 'Traffic Congestion / Road Work' },
  { code: 'MD', label: 'Mechanical Delay / Vehicle Issue' },
  { code: 'WO', label: 'Severe Weather / Road Conditions' },
  { code: 'HB', label: 'Held at Border / Customs Inspection' },
  { code: 'NA', label: 'Normal Appointment Status' },
  { code: 'A1', label: 'Missed Delivery Appointment' },
  { code: 'NS', label: 'Normal Transit Status' },
];

export function Edi214StatusModal({
  isOpen,
  onClose,
  load,
  onStatusSent,
}: Edi214StatusModalProps) {
  const loadProps = (load?.props as Record<string, unknown>) || {};
  const loadNumber = (loadProps.load_number as string) || (load?.id ? `LD-${load.id.slice(0, 8)}` : '');
  const carrierScac = (loadProps.tender_carrier_scac as string) || (loadProps.carrier as string) || 'VECT';

  const [statusCode, setStatusCode] = useState<string>('AF');
  const [reasonCode, setReasonCode] = useState<string>('NS');
  const [city, setCity] = useState<string>('Munich');
  const [country, setCountry] = useState<string>('DEU');
  const [remarks, setRemarks] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [generatedEdi, setGeneratedEdi] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const generateMutation = useGenerate214();

  useEffect(() => {
    if (load) {
      setStatusCode('AF');
      setReasonCode('NS');
      setCity('Munich');
      setCountry('DEU');
      setRemarks('');
      setGeneratedEdi(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [load]);

  if (!isOpen || !load) return null;

  const isDelay = statusCode === 'SD';

  const handleTransmit = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await generateMutation.mutateAsync({
        loadId: load.id,
        payload: {
          statusCode,
          reasonCode: isDelay ? reasonCode : undefined,
          city,
          country,
          remarks: remarks.trim() || undefined,
          carrierScac,
        },
      });
      setGeneratedEdi(res.rawEdi);
      setSuccessMsg(`EDI 214 status (${statusCode}) transmitted successfully`);
      if (onStatusSent) {
        onStatusSent();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to transmit EDI 214 status');
    }
  };

  const handleCopy = () => {
    if (generatedEdi) {
      navigator.clipboard.writeText(generatedEdi);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (generatedEdi) {
      const blob = new Blob([generatedEdi], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EDI_214_${loadNumber}_${statusCode}.x12`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                Send Shipment Status (EDI 214)
              </h2>
              <p className="text-xs text-zinc-400">
                Load #{loadNumber} • Carrier SCAC: <span className="font-mono font-medium text-zinc-200">{carrierScac}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Status Selection */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              Milestone Status Code (AT701)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    setStatusCode(opt.code);
                    if (opt.code === 'SD') setReasonCode('TC');
                    else setReasonCode('NS');
                  }}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                    statusCode === opt.code
                      ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500'
                      : 'border-zinc-800 bg-zinc-800/40 hover:border-zinc-700 hover:bg-zinc-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-xs font-bold text-white">{opt.code}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${opt.badge}`}>
                      {opt.label}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 line-clamp-1">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Delay Reason (Only when SD selected) */}
          {isDelay && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl space-y-2">
              <label className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                Delay Reason Code (AT702)
              </label>
              <select
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-900 border border-rose-500/40 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
              >
                {REASON_OPTIONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code} — {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Location Fields */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-blue-400" />
              Reported Location (MS1 Segment)
            </label>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <span className="text-[11px] text-zinc-500">City / Terminal</span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Munich or Koper"
                  className="w-full px-3 py-2 bg-zinc-800/60 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500">Country Code</span>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="DEU"
                  maxLength={3}
                  className="w-full px-3 py-2 bg-zinc-800/60 border border-zinc-700 rounded-lg text-sm text-zinc-100 uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Remarks */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Remarks / Exception Notes (K1 Segment)
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Unloaded at gate 4, recipient signature confirmed"
              className="w-full px-3 py-2 bg-zinc-800/60 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Generated Preview */}
          {generatedEdi && (
            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <FileCode className="w-3.5 h-3.5 text-blue-400" />
                  Generated ANSI ASC X12 (214) Preview
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="text-xs flex items-center gap-1 px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 rounded-md border border-zinc-700 text-zinc-300 transition"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="text-xs flex items-center gap-1 px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 rounded-md border border-zinc-700 text-zinc-300 transition"
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </button>
                </div>
              </div>
              <div className="bg-black/80 rounded-xl p-3 border border-zinc-800 font-mono text-xs text-emerald-400 max-h-40 overflow-y-auto select-all whitespace-pre-wrap leading-relaxed">
                {generatedEdi}
              </div>
            </div>
          )}

          {/* Notifications */}
          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/80 flex items-center justify-between">
          <span className="text-xs text-zinc-500">
            Standard: ANSI ASC X12 Release 004010 (QM)
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleTransmit}
              disabled={generateMutation.isPending}
              className="px-5 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-xl shadow-lg shadow-blue-600/20 transition flex items-center gap-2 disabled:opacity-50"
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Transmitting...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Transmit Status (EDI 214)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
