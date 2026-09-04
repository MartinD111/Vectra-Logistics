'use client';

import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  Building2,
  Check,
  AlertTriangle,
  Code2,
} from 'lucide-react';
import { useImport210, useValidate210 } from '@/lib/hooks/useEdi';
import type { Validate210Response } from '@/lib/api/edi.api';

interface Edi210ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (loadId: string | null) => void;
}

const SAMPLE_210_STANDARD = `ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1200*U*00401*000000020*0*P*:~
GS*IM*CARRIER123*VECTRAPLATFORM*20260904*1200*20*X*004010~
ST*210*0001~
B3**INV-2026-901*LD-1049*PP**20260904*1780.00**20260904*035*VECT~
C3*EUR~
L11*LD-1049*SI*Load Number~
G62*11*20260904~
N1*BT*Acme Logistics B.V.*TX*DE123456789~
N3*Industriestrasse 12~
N4*Munich**DEU~
N7*TR*KP-TR-882*TL~
LX*1~
L5*1*Linehaul Freight Transport*FAK*N~
L0*1*24000*G*24000*G*33*PL***K~
L1*1*1500.00*FR*1500.00*400*Linehaul Base Freight~
LX*2~
L5*2*Fuel Surcharge (12%)*FSC*ZZ~
L1*2*12.00*FR*180.00*FSC*Fuel Surcharge 12%~
LX*3~
L5*3*Facility Detention Surcharge*DET*ZZ~
L1*3*100.00*FR*100.00*DET*Detention exceeding 2h free time~
L3*24000*G***1780.00**1780.00****K~
SE*21*0001~
GE*1*20~
IEA*1*000000020~`;

const SAMPLE_210_TOLLS_LAYOVER = `ISA*00*          *00*          *ZZ*SCHNEIDER      *ZZ*VECTRAPLATFORM *260905*1600*U*00401*000000021*0*P*:~
GS*IM*SCHNEIDER*VECTRAPLATFORM*20260905*1600*21*X*004010~
ST*210*0002~
B3**BILL-88219*LD-1050*PP**20260905*1895.00**20260905*035*SNI~
C3*EUR~
L11*LD-1050*SI*Load Number~
G62*11*20260905~
N1*BT*Vectra Logistics Platform*TX*SI99887766~
N3*Vojkovo Nabrezje 38~
N4*Koper**SVN~
N7*TR*LJ-TX-411*TL~
LX*1~
L5*1*Full Truckload Linehaul*FAK*N~
L1*1*1600.00*FR*1600.00*400*Linehaul Transport~
LX*2~
L5*2*Fuel Surcharge*FSC*ZZ~
L1*2*9.00*FR*144.00*FSC*Fuel Index 9%~
LX*3~
L5*3*Motorway Tolls*TOL*ZZ~
L1*3*51.00*FR*51.00*TOL*Austrian ASFINAG vignettes~
LX*4~
L5*4*Driver Weekend Layover*LGO*ZZ~
L1*4*100.00*FR*100.00*LGO*Mandatory weekend rest~
L3*22500*G***1895.00**1895.00****K~
SE*22*0002~
GE*1*21~
IEA*1*000000021~`;

export function Edi210ImportModal({
  isOpen,
  onClose,
  onImported,
}: Edi210ImportModalProps) {
  const [rawEdi, setRawEdi] = useState<string>('');
  const [validationResult, setValidationResult] = useState<Validate210Response | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateMutation = useValidate210();
  const importMutation = useImport210();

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
        res.loadId
          ? `Carrier freight bill recorded and linked to Load #${res.loadId}!`
          : `Carrier freight bill recorded as Invoice #${res.invoiceId}!`
      );
      if (onImported) {
        onImported(res.loadId);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to process carrier freight invoice');
    }
  };

  const doc = validationResult?.document as any;
  const b3 = doc?.b3;
  const lineItems = Array.isArray(doc?.lineItems) ? doc.lineItems : [];
  const billTo = Array.isArray(doc?.entities)
    ? doc.entities.find((e: any) => e.n1?.entityIdentifier === 'BT')
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Import Carrier Freight Bill (EDI 210)</h2>
              <p className="text-xs text-zinc-400">
                Ingest inbound carrier freight details, line items, and accessorial charges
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

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Preset Buttons & File Upload */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 font-medium">Load Samples:</span>
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_210_STANDARD)}
                className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
              >
                Standard Bill (€1,780.00)
              </button>
              <button
                type="button"
                onClick={() => loadSample(SAMPLE_210_TOLLS_LAYOVER)}
                className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
              >
                Tolls & Layover (€1,895.00)
              </button>
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".x12,.edi,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 transition"
              >
                <FileUp className="w-3.5 h-3.5 text-emerald-400" />
                Upload .x12 File
              </button>
            </div>
          </div>

          {/* Raw Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                Raw ANSI ASC X12 210 Message
              </label>
              <span className="text-[11px] text-zinc-500 font-mono">
                {rawEdi ? `${rawEdi.length} chars` : 'Paste X12 formatted text'}
              </span>
            </div>
            <textarea
              value={rawEdi}
              onChange={handleTextChange}
              rows={8}
              placeholder="ISA*00*          *00*          *ZZ*CARRIER...&#10;GS*IM*CARRIER*VECTRAPLATFORM...&#10;ST*210*0001~&#10;B3**INV-1234*LD-1049*PP..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-200 focus:outline-none focus:border-emerald-500 transition resize-y"
            />
          </div>

          {/* Validation Status & Live Parsed Summary */}
          {validationResult && (
            <div className="space-y-3">
              {validationResult.valid ? (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>ANSI X12 Release 004010 210 Syntax & Arithmetic Valid</span>
                  </div>
                  {validationResult.warnings.length > 0 && (
                    <span className="text-amber-400 text-[11px]">
                      {validationResult.warnings.length} warning(s)
                    </span>
                  )}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Validation Failed ({validationResult.errors.length} errors)</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-rose-300/90 pl-1">
                    {validationResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Parsed Inspection Card */}
              {doc && b3 && (
                <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-emerald-400" />
                      Extracted Carrier Bill Details
                    </h3>
                    <span className="text-xs font-mono font-bold text-white">
                      Net Due: €{Number(b3.netAmountDue || 0).toFixed(2)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">
                      <div className="text-[11px] text-zinc-500">Invoice Number</div>
                      <div className="font-mono font-semibold text-zinc-200">{b3.invoiceNumber || 'N/A'}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">
                      <div className="text-[11px] text-zinc-500">Matched Load / Ship Ref</div>
                      <div className="font-mono font-semibold text-emerald-400">{b3.shipmentId || 'N/A'}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">
                      <div className="text-[11px] text-zinc-500">Carrier SCAC</div>
                      <div className="font-mono font-semibold text-zinc-200">{b3.scac || 'N/A'}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">
                      <div className="text-[11px] text-zinc-500">Payment Terms</div>
                      <div className="font-mono font-semibold text-zinc-200">
                        {b3.paymentMethod === 'PP' ? 'Prepaid (PP)' : b3.paymentMethod || 'PP'}
                      </div>
                    </div>
                  </div>

                  {billTo && (
                    <div className="text-xs flex items-center gap-2 text-zinc-400 pt-1">
                      <Building2 className="w-3.5 h-3.5 text-zinc-500" />
                      <span>Bill-To:</span>
                      <span className="text-zinc-200 font-medium">{billTo.n1?.name}</span>
                      {billTo.n1?.id && <span className="text-zinc-500">({billTo.n1.id})</span>}
                    </div>
                  )}

                  {/* Line Items List */}
                  {lineItems.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] text-zinc-400 font-semibold uppercase tracking-wider">
                        Billed Line Items ({lineItems.length})
                      </div>
                      <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60 overflow-hidden text-xs">
                        {lineItems.map((item: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between p-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                {item.l1?.specialChargeCode || '400'}
                              </span>
                              <span className="text-zinc-200">{item.l5?.description || 'Freight Charge'}</span>
                            </div>
                            <span className="font-mono font-semibold text-zinc-100">
                              €{Number(item.l1?.chargeAmount || 0).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Feedback messages */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-800 bg-zinc-900/80">
          <div className="text-xs text-zinc-500">
            Parses ASC X12 210 bill and records carrier freight charges in accounts payable.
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
              onClick={handleImport}
              disabled={!rawEdi.trim() || importMutation.isPending || (validationResult !== null && !validationResult.valid)}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-lg shadow-emerald-500/20 flex items-center gap-2 transition"
            >
              {importMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Process Carrier Bill
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
