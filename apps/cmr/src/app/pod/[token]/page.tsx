'use client';

// Javna stran za zajem potrdila o dostavi (POD) za voznike brez prijave.
// Odpre se prek enkratne povezave (/pod/<token>), poslane na voznikov telefon.

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Camera, CheckCircle2 } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

type Info = { label: string; status: string; expired: boolean; pod_url: string | null };

export default function PodPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token as string;
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/api/pod/${token}`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Ta povezava ni veljavna.');
        return r.json();
      })
      .then((data: Info) => { setInfo(data); if (data.status === 'delivered') setDone(true); })
      .catch((e) => setLoadError(e.message));
  }, [token]);

  const onPick = (f: File | null) => {
    setFile(f);
    setUploadError(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : null);
  };

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch(`${API}/api/pod/${token}`, { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Nalaganje ni uspelo.');
      setDone(true);
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] bg-gray-50 dark:bg-slate-950 flex items-start justify-center px-4 py-8 transition-colors">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary-600 text-white mb-3 shadow-sm">
            <Camera className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-black text-gray-900 dark:text-white">Potrdilo o dostavi</h1>
          {info && <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{info.label}</p>}
        </div>

        {loadError ? (
          <Card><p className="text-center text-red-600 dark:text-red-400 text-sm py-6">{loadError}</p></Card>
        ) : !info ? (
          <Card><p className="text-center text-gray-400 dark:text-slate-400 text-sm py-6">Nalaganje…</p></Card>
        ) : done ? (
          <Card>
            <div className="text-center py-6">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" aria-hidden="true" />
              <p className="font-bold text-emerald-600 dark:text-emerald-400">Dostava potrjena</p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Hvala. Potrdilo o dostavi je bilo uspešno zabeleženo.</p>
              {(preview || info.pod_url) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview ?? `${API}${info.pod_url}`} alt="Potrdilo o dostavi" className="mt-4 rounded-xl w-full object-cover max-h-64 border border-gray-200 dark:border-slate-700" />
              )}
            </div>
          </Card>
        ) : info.expired ? (
          <Card><p className="text-center text-amber-600 dark:text-amber-400 text-sm py-6">Ta povezava za dostavo je potekla. Za novo povezavo se obrnite na dispečerja.</p></Card>
        ) : (
          <Card>
            <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => onPick(e.target.files?.[0] ?? null)} />

            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Izbrana fotografija" className="rounded-xl w-full object-cover max-h-72 mb-3 border border-gray-200 dark:border-slate-700" />
            ) : (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="w-full border-2 border-dashed border-gray-300 dark:border-slate-700 rounded-xl py-12 flex flex-col items-center gap-2 text-gray-500 dark:text-slate-400 hover:border-primary-400 dark:hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
              >
                <Camera className="w-8 h-8" aria-hidden="true" />
                <span className="text-sm font-semibold">Tapnite za fotografiranje</span>
              </button>
            )}

            {uploadError && <p className="text-xs text-red-600 dark:text-red-400 mb-2">{uploadError}</p>}

            <div className="flex gap-2 mt-3">
              {preview && (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex-1 py-3 rounded-xl border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800 font-semibold text-sm transition-colors"
                >
                  Ponovno fotografiraj
                </button>
              )}
              <button
                type="button"
                onClick={upload}
                disabled={!file || uploading}
                className="flex-1 py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold text-sm disabled:opacity-50 transition-colors"
              >
                {uploading ? 'Nalaganje…' : 'Oddaj potrdilo o dostavi'}
              </button>
            </div>
          </Card>
        )}

        <p className="text-center text-[11px] text-gray-400 dark:text-slate-500 mt-4">Varna povezava za enkratno uporabo · VECTRA</p>
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm p-4">{children}</div>;
}
