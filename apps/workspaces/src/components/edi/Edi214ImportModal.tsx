'use client';

import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Radio,
  MapPin,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { useImport214, useValidate214 } from '@/lib/hooks/useEdi';
import type { Validate214Response } from '@/lib/api/edi.api';

interface Edi214ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (loadId: string) => void;
}

const SAMPLE_214_DEPARTURE = `ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~
GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~
ST*214*0001~
B10*LD-1049*SH-901*VECT~
LX*1~
AT7*AF*NS***20260904*1030*LT~
MS1*Koper**SVN~
MS2*VECT*KP-TR-882~
SE*8*0001~
GE*1*10~
IEA*1*000000010~`;

const SAMPLE_214_ENROUTE = `ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1400*U*00401*000000011*0*P*:~
GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1400*11*X*004010~
ST*214*0002~
B10*LD-1049*SH-901*VECT~
LX*1~
AT7*X6*NS***20260904*1400*LT~
MS1*Salzburg**AUT~
MS2*VECT*KP-TR-882~
SE*8*0002~
GE*1*11~
IEA*1*000000011~`;

const SAMPLE_214_DELIVERED = `ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260905*1400*U*00401*000000012*0*P*:~
GS*QM*CARRIER123*VECTRAPLATFORM*20260905*1400*12*X*004010~
ST*214*0003~
B10*LD-1049*SH-901*VECT~
LX*1~
AT7*D1*NS***20260905*1400*LT~
MS1*Munich*BY*DEU~
MS2*VECT*KP-TR-882~
K1*Delivered on time, cargo inspected and signed~
SE*9*0003~
GE*1*12~
IEA*1*000000012~`;

const SAMPLE_214_DELAY = `ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1530*U*00401*000000013*0*P*:~
GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1530*13*X*004010~
ST*214*0004~
B10*LD-1049*SH-901*VECT~
LX*1~
AT7*SD*TC***20260904*1530*LT~
MS1*Villach**AUT~
MS2*VECT*KP-TR-882~
K1*Severe traffic congestion on A1 motorway towards Austria~
SE*9*0004~
GE*1*13~
IEA*1*000000013~`;

export function Edi214ImportModal({
  isOpen,
  onClose,
  onImported,
}: Edi214ImportModalProps) {
  const [rawEdi, setRawEdi] = useState('');
  const [validationResult, setValidationResult] = useState<Validate214Response | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateMutation = useValidate214();
  const importMutation = useImport214();

  if (!isOpen) return null;

  const handleValidate = async (text: string) => {
    if (!text.trim()) {
      setValidationResult(null);
      return;
    }
    try {
      const result = await validateMutation.mutateAsync(text);
      setValidationResult(result);
    } catch (err: any) {
      setErrorMessage(err.message || 'Validation request failed');
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setRawEdi(val);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (val.trim().length > 30) {
      handleValidate(val);
    } else {
      setValidationResult(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = (evt.target?.result as string) || '';
      setRawEdi(text);
      handleValidate(text);
    };
    reader.readAsText(file);
  };

  const loadSample = (sample: string) => {
    setRawEdi(sample);
    setErrorMessage(null);
    setSuccessMessage(null);
    handleValidate(sample);
  };

  const handleImport = async () => {
    if (!rawEdi.trim()) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await importMutation.mutateAsync(rawEdi);
      setSuccessMessage(
        `Carrier status applied to Load #${res.loadNumber}! Status is now: ${res.updatedStatus.toUpperCase()}`
      );
      if (onImported) {
        onImported(res.loadId);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to apply carrier status update');
    }
  };

  const doc = validationResult?.document;
  const firstMilestone = doc?.milestones?.[0];
  const isDelay = firstMilestone?.at7?.statusCode === 'SD' || firstMilestone?.at7?.statusReasonCode === 'TC';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Import Carrier Status (EDI 214)</h2>
              <p className="text-xs text-zinc-400">
                Ingest milestone check-ins, arrivals, departures, or delays from carriers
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Preset Demo Buttons */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Quick Load Demo Scenarios
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_214_DEPARTURE)}
                className="px-3 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-zinc-200 transition"
              >
                Departed Pickup (AF)
              </button>
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_214_ENROUTE)}
                className="px-3 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-zinc-200 transition"
              >
                En Route Checkpoint (X6)
              </button>
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_214_DELIVERED)}
                className="px-3 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-zinc-200 transition"
              >
                Delivery Complete (D1)
              </button>
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_214_DELAY)}
                className="px-3 py-1.5 text-xs bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-lg text-rose-300 transition"
              >
                Traffic Delay Exception (SD)
              </button>
            </div>
          </div>

          {/* Textarea */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Raw ANSI ASC X12 (214) Text
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .edi / .x12 file
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".edi,.x12,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
            <textarea
              rows={8}
              value={rawEdi}
              onChange={handleTextChange}
              placeholder="Paste ANSI ASC X12 EDI 214 payload (starts with ISA... ends with IEA)..."
              className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl font-mono text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent leading-relaxed"
            />
          </div>

          {/* Validation Status Banner */}
          {validationResult && (
            <div className="space-y-4">
              {validationResult.valid ? (
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Valid ANSI ASC X12 214 Document ({validationResult.segmentCount} segments)
                  </div>

                  {/* Extracted Payload Summary */}
                  {doc && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-500/20 text-xs text-zinc-300">
                      <div>
                        <span className="text-zinc-500 block text-[10px] uppercase">Load Reference</span>
                        <span className="font-semibold text-white font-mono">{doc.b10.referenceId || doc.b10.shipmentId}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px] uppercase">Carrier SCAC</span>
                        <span className="font-semibold text-white font-mono">{doc.b10.scac}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px] uppercase">Status Code</span>
                        <span className="font-semibold text-emerald-400 font-mono">
                          {firstMilestone?.at7?.statusCode}
                          {firstMilestone?.at7?.statusReasonCode ? ` (${firstMilestone.at7.statusReasonCode})` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px] uppercase">Reported Location</span>
                        <span className="font-semibold text-white">
                          {firstMilestone?.ms1?.city || 'In Transit'}
                          {firstMilestone?.ms1?.country ? `, ${firstMilestone.ms1.country}` : ''}
                        </span>
                      </div>
                    </div>
                  )}

                  {isDelay && (
                    <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-300 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Exception Flag will be raised: {firstMilestone?.remarks?.[0] || 'Traffic / transit delay'}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-rose-400">
                    <AlertCircle className="w-4 h-4" />
                    Invalid EDI 214 Document
                  </div>
                  <ul className="list-disc list-inside text-xs space-y-1">
                    {validationResult.errors.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Feedback messages */}
          {errorMessage && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-900/80 flex items-center justify-between">
          <span className="text-xs text-zinc-500">
            ANSI ASC X12 Transportation Status Parser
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
              onClick={handleImport}
              disabled={!validationResult?.valid || importMutation.isPending}
              className="px-5 py-2 text-sm font-medium bg-purple-600 hover:bg-purple-500 text-white rounded-xl shadow-lg shadow-purple-600/20 transition flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {importMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Applying Status...
                </>
              ) : (
                <>
                  <FileUp className="w-4 h-4" />
                  Apply Carrier Status
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
