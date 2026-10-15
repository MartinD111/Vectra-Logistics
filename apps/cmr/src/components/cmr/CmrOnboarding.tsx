'use client';

import { useState } from 'react';
import { FileText, Download, CheckSquare, ArrowRight, Package, BookOpen, AlertCircle, History } from 'lucide-react';
import * as XLSX from 'xlsx';

interface Props {
  onContinue: () => void;
}

export default function CmrOnboarding({ onContinue }: Props) {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const handleContinue = () => {
    if (dontShowAgain) localStorage.setItem('hide_cmr_onboarding', 'true');
    onContinue();
  };

  const handleDownloadTemplate = () => {
    const headers = ['Description', 'Marks', 'Quantity', 'Unit', 'Weight(kg)', 'HSCode'];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CMR_Goods_Template');
    XLSX.writeFile(wb, 'Vectra_CMR_Template.xlsx');
  };

  return (
    <div className="min-h-[calc(100vh-80px)] bg-gradient-to-br from-slate-50 to-blue-50 dark:from-slate-950 dark:to-slate-900 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full bg-white dark:bg-slate-900 rounded-3xl shadow-xl overflow-hidden border border-gray-100 dark:border-slate-800 animate-fade-in relative">

        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-primary-500 via-emerald-400 to-blue-500" />

        <div className="p-10">
          {/* Hero */}
          <div className="text-center mb-10">
            <div className="w-20 h-20 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 rounded-3xl flex items-center justify-center mx-auto mb-5 shadow-sm">
              <FileText className="w-10 h-10" />
            </div>
            <h1 className="text-3xl font-black mb-3 text-gray-900 dark:text-white">
              Dobrodošli v <span className="text-primary-600 dark:text-primary-400">CMR Helper</span>
            </h1>
            <p className="text-base text-gray-500 dark:text-gray-400 max-w-2xl mx-auto">
              Orodje za pripravo, tiskanje in upravljanje mednarodnih tovornih listov CMR za različne vrste tovora.
            </p>
          </div>

          {/* Info Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-8">

            {/* What is CMR */}
            <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 p-6 rounded-2xl">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2 text-sm">
                <span className="w-8 h-8 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </span>
                Kaj je tovorni list CMR?
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed mb-3">
                CMR (Convention Relative au Contrat de Transport International de Marchandises par Route) je mednarodna pogodba za cestni prevoz blaga, ki jo ureja Konvencija CMR iz leta 1956.
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-500 font-semibold mb-1">Tovorni list CMR mora vsebovati:</p>
              <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5 list-disc list-inside">
                <li>Opis blaga in vrste embalaže</li>
                <li>Število paketov in bruto težo</li>
                <li>Carinska navodila</li>
                <li>Prevoznino in povezane stroške</li>
              </ul>
            </div>

            {/* When CMR does NOT apply */}
            <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30 p-6 rounded-2xl">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2 text-sm">
                <span className="w-8 h-8 bg-amber-100 dark:bg-amber-900/30 rounded-lg flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </span>
                Kdaj se CMR ne uporablja
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-500 font-semibold mb-1">V skladu s 5. členom Konvencije CMR:</p>
              <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-1.5">
                <li className="flex gap-2">
                  <span className="text-amber-500 font-bold shrink-0">✗</span>
                  <span><b>Poštne pošiljke</b> — zanje veljajo mednarodne poštne konvencije</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-500 font-bold shrink-0">✗</span>
                  <span><b>Posmrtni ostanki</b> — zanje veljajo posebni zdravstveni predpisi</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-amber-500 font-bold shrink-0">✗</span>
                  <span><b>Selitve gospodinjstev ali pisarn</b> — ne štejejo za komercialni prevoz blaga</span>
                </li>
              </ul>
            </div>

            {/* Data Import */}
            <div className="bg-gray-50 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-700 p-6 rounded-2xl">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2 text-sm">
                <span className="w-8 h-8 bg-gray-100 dark:bg-slate-700 rounded-lg flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                </span>
                Uvoz podatkov iz Excela
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed mb-3">
                Uvozite blago z Excelovo predlogo. Stolpci: <span className="font-mono bg-gray-100 dark:bg-slate-700 px-1 rounded text-[10px]">Description, Marks, Quantity, Unit, Weight, HSCode</span>.
              </p>
              <button
                onClick={handleDownloadTemplate}
                className="flex items-center gap-2 text-xs font-bold text-primary-600 dark:text-primary-400 hover:text-primary-700 transition"
              >
                <Download className="w-3.5 h-3.5" /> Prenesi Excelovo predlogo
              </button>
            </div>

            {/* Generation & History */}
            <div className="bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-900/30 p-6 rounded-2xl">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2 text-sm">
                <span className="w-8 h-8 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg flex items-center justify-center shrink-0">
                  <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </span>
                Priprava in zgodovina
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                Izberite vrsto tovora, vnesite podatke o relaciji in blagu ter pripravite PDF dokumenta CMR s sprotnim predogledom. Dokumenti se shranijo v lokalno zgodovino brskalnika, kjer jih lahko pozneje znova prenesete.
              </p>
            </div>
          </div>

          {/* CTA */}
          <div className="flex flex-col items-center gap-4">
            <button
              onClick={handleContinue}
              className="bg-vx-accent hover:brightness-95 text-vx-accent-fg px-10 py-3.5 rounded-xl font-black text-base shadow-lg transition hover:-translate-y-0.5 flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent focus-visible:ring-offset-2"
            >
              Odpri CMR orodje <ArrowRight className="w-5 h-5" />
            </button>

            <label className="flex items-center gap-3 cursor-pointer group">
              <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${dontShowAgain ? 'bg-vx-accent border-vx-accent' : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-600 group-hover:border-vx-accent'}`}>
                {dontShowAgain && <CheckSquare className="w-3.5 h-3.5 text-white" />}
              </div>
              <input type="checkbox" className="hidden" checked={dontShowAgain} onChange={e => setDontShowAgain(e.target.checked)} />
              <span className="text-sm text-gray-500 dark:text-gray-400 group-hover:text-gray-800 dark:group-hover:text-gray-200 transition">
                Tega ne prikaži več
              </span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
