'use client';

import React, { useState, useRef, useEffect } from 'react';
import { UploadCloud, Send, FileSpreadsheet, Sparkles, FileText, AlertCircle } from 'lucide-react';

interface IntakeChatBoxProps {
  onAnalyze: (text: string, parsedData?: IntakeRows, file?: File) => void;
  isLoading?: boolean;
}

type IntakeRows = Record<string, string | number | boolean | null>[];

const TEMPLATE_STARTERS = [
  { id: 'client-onboard', label: 'Onboard New Client', text: 'I need to onboard a new client with logistics credit limits and contact details.' },
  { id: 'invoice-batch', label: 'Process Invoice Batch', text: 'Extract itemized totals, VAT numbers, and due dates from the attached invoice list.' },
  { id: 'fleet-telematics', label: 'Fleet Telematics Sync', text: 'Analyze driver hours, fuel efficiency, and vehicle maintenance schedules from CSV.' },
  { id: 'program-setup', label: 'Setup Custom Program', text: 'Create a mini-program to validate delivery proof documents automatically.' },
];

export default function IntakeChatBox({ onAnalyze, isLoading = false }: IntakeChatBoxProps) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<IntakeRows | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const readSession = useRef(0);
  const readerRef = useRef<FileReader | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cancelRead = () => {
    readSession.current += 1;
    readerRef.current?.abort();
    readerRef.current = null;
  };
  useEffect(() => () => {
    readSession.current += 1;
    readerRef.current?.abort();
  }, []);

  const removeFile = () => {
    cancelRead();
    setFile(null);
    setParsedData(null);
    setParseError(null);
    setIsParsing(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;
    cancelRead();
    const session = readSession.current;
    setFile(uploadedFile);
    setParsedData(null);
    setParseError(null);
    setIsParsing(false);
    const extension = uploadedFile.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['xlsx', 'xls', 'csv', 'json', 'txt'].includes(extension) || uploadedFile.size > 2 * 1024 * 1024) {
      setParseError('Use XLSX, XLS, CSV, JSON or TXT, up to 2 MB. PDF is not supported.');
      return;
    }
    const isExcelOrCsv = ['xlsx', 'xls', 'csv'].includes(extension);

    if (isExcelOrCsv) {
      const reader = new FileReader();
      readerRef.current = reader;
      setIsParsing(true);
      reader.onload = async (event) => {
        try {
          const xlsx = await import('xlsx');
          if (session !== readSession.current) return;
          const data = new Uint8Array(event.target?.result as ArrayBuffer);
          const wb = xlsx.read(data, { type: 'array', sheetRows: 1002 });
          if (wb.SheetNames.length > 0) {
            const firstSheet = wb.Sheets[wb.SheetNames[0]];
            const fullRange = firstSheet['!fullref'] || firstSheet['!ref'];
            if (fullRange && xlsx.utils.decode_range(fullRange).e.r > 1000) {
              throw new Error('Use a smaller sample: at most 1,000 data rows. No rows were submitted.');
            }
            const jsonData = xlsx.utils.sheet_to_json<IntakeRows[number]>(firstSheet, { defval: null });
            if (!jsonData.length) throw new Error('The spreadsheet is empty.');
            if (jsonData.length > 1000 || JSON.stringify(jsonData).length > 12000) {
              throw new Error('Use a smaller sample: at most 1,000 rows and 12,000 characters of data.');
            }
            setParsedData(jsonData);
          } else throw new Error('The spreadsheet has no worksheets.');
        } catch (err: unknown) {
          if (session === readSession.current) setParseError(err instanceof Error ? err.message : 'Could not parse spreadsheet. Remove it or choose another file.');
        } finally {
          if (session === readSession.current) { setIsParsing(false); readerRef.current = null; }
        }
      };
      reader.onerror = () => {
        if (session !== readSession.current) return;
        setParseError('Could not read the file. Remove it or try again.');
        setIsParsing(false);
        readerRef.current = null;
      };
      reader.readAsArrayBuffer(uploadedFile);
    } else {
      setParsedData(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isParsing || parseError || (!text.trim() && !file)) return;
    onAnalyze(text.trim(), parsedData ?? undefined, file || undefined);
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
            maxLength={6000}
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
              {isParsing ? <span role="status">Preparing file...</span> : parsedData && <span className="opacity-75">({parsedData.length} rows ready)</span>}
            </div>
            <button type="button" disabled={isLoading} onClick={removeFile} className="hover:underline font-bold">Remove</button>
          </div>
        )}

        {parseError && (
          <div role="alert" className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 p-2.5 rounded-lg">
            <AlertCircle className="w-4 h-4" /> {parseError}
          </div>
        )}

        <div className="flex items-center justify-between">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".xlsx,.xls,.csv,.json,.txt"
            disabled={isLoading}
            onChange={handleFileUpload}
          />
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 transition"
          >
            <UploadCloud className="w-4 h-4" /> Attach XLSX, XLS, CSV, JSON or TXT (up to 2 MB)
          </button>

          <button
            type="submit"
            disabled={isLoading || isParsing || !!parseError || (!text.trim() && !file)}
            className="flex items-center gap-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white font-bold text-sm px-5 py-2.5 rounded-xl transition shadow-sm"
          >
            {isLoading ? 'Analyzing...' : isParsing ? 'Preparing file...' : <>Submit Intake <Send className="w-4 h-4" /></>}
          </button>
        </div>
      </form>
    </div>
  );
}
