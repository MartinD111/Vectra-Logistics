'use client';

import React, { useState, useRef } from 'react';
import * as xlsx from 'xlsx';
import { UploadCloud, Send, FileSpreadsheet, Sparkles, FileText, AlertCircle } from 'lucide-react';

interface IntakeChatBoxProps {
  onAnalyze: (text: string, parsedData?: any, file?: File) => void;
  isLoading?: boolean;
}

const TEMPLATE_STARTERS = [
  { id: 'client-onboard', label: 'Onboard New Client', text: 'I need to onboard a new client with logistics credit limits and contact details.' },
  { id: 'invoice-batch', label: 'Process Invoice Batch', text: 'Extract itemized totals, VAT numbers, and due dates from the attached invoice list.' },
  { id: 'fleet-telematics', label: 'Fleet Telematics Sync', text: 'Analyze driver hours, fuel efficiency, and vehicle maintenance schedules from CSV.' },
  { id: 'program-setup', label: 'Setup Custom Program', text: 'Create a mini-program to validate delivery proof documents automatically.' },
];

export default function IntakeChatBox({ onAnalyze, isLoading = false }: IntakeChatBoxProps) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<any[] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setParseError(null);

    const isExcelOrCsv = uploadedFile.name.endsWith('.xlsx') || uploadedFile.name.endsWith('.xls') || uploadedFile.name.endsWith('.csv');

    if (isExcelOrCsv) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const data = new Uint8Array(event.target?.result as ArrayBuffer);
          const wb = xlsx.read(data, { type: 'array' });
          if (wb.SheetNames.length > 0) {
            const firstSheet = wb.Sheets[wb.SheetNames[0]];
            const jsonData = xlsx.utils.sheet_to_json(firstSheet);
            setParsedData(jsonData);
          }
        } catch (err: any) {
          setParseError('Could not parse spreadsheet. AI will fall back to manual review.');
        }
      };
      reader.readAsArrayBuffer(uploadedFile);
    } else {
      setParsedData(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !file) return;
    onAnalyze(text, parsedData, file || undefined);
  };

  return (
    <div className="bg-white dark:bg-dark-card border border-gray-100 dark:border-dark-border rounded-2xl p-6 shadow-sm flex flex-col gap-6">
      <div>
        <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
          <Sparkles className="w-5 h-5 text-primary-500" /> AI Intake & Discovery
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Describe your project goals or attach files. AI will analyze requirements and draft an execution plan.
        </p>
      </div>

      {/* Template Starters (D-02) */}
      <div className="flex flex-wrap gap-2">
        <span className="text-xs font-semibold text-gray-400 self-center mr-1">Starters:</span>
        {TEMPLATE_STARTERS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setText(t.text)}
            className="text-xs bg-gray-50 dark:bg-slate-800 hover:bg-primary-50 dark:hover:bg-primary-900/20 text-gray-700 dark:text-gray-300 hover:text-primary-600 dark:hover:text-primary-400 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 transition"
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Form Submission (D-01) */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="relative">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type your requirements, parameters, or questions here..."
            className="w-full min-h-[120px] p-4 rounded-xl border border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none text-sm"
          />
        </div>

        {/* File Attachment Status */}
        {file && (
          <div className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl text-xs text-blue-700 dark:text-blue-300">
            <div className="flex items-center gap-2">
              {file.name.endsWith('.xlsx') || file.name.endsWith('.csv') ? (
                <FileSpreadsheet className="w-4 h-4 text-blue-500" />
              ) : (
                <FileText className="w-4 h-4 text-blue-500" />
              )}
              <span className="font-semibold">{file.name}</span>
              {parsedData && <span className="opacity-75">({parsedData.length} rows parsed client-side)</span>}
            </div>
            <button type="button" onClick={() => { setFile(null); setParsedData(null); }} className="hover:underline font-bold">Remove</button>
          </div>
        )}

        {parseError && (
          <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 p-2.5 rounded-lg">
            <AlertCircle className="w-4 h-4" /> {parseError}
          </div>
        )}

        <div className="flex items-center justify-between">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".xlsx,.xls,.csv,.json,.pdf,.txt"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 transition"
          >
            <UploadCloud className="w-4 h-4" /> Attach File (.xlsx, .csv, .pdf)
          </button>

          <button
            type="submit"
            disabled={isLoading || (!text.trim() && !file)}
            className="flex items-center gap-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white font-bold text-sm px-5 py-2.5 rounded-xl transition shadow-sm"
          >
            {isLoading ? 'Analyzing...' : <>Submit Intake <Send className="w-4 h-4" /></>}
          </button>
        </div>
      </form>
    </div>
  );
}
