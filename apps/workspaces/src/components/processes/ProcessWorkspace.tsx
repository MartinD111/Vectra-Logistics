'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Loader2, Plus, Send, Sparkles, Upload, Play, AlertCircle } from 'lucide-react';
import { VxButton, VxCard } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { processesApi, type ProcessRecord, type ProcessProposal, type ProcessAttachment, type ProcessRun, type ProcessSummary } from '@/lib/api/processes.api';
import { readDataset, readEvidence, type Rows, type TextEncoding } from '@/lib/processes/files';
import {ProcessResults} from './ProcessResults';
import {ProcessAutomationPanel} from './ProcessAutomationPanel';

const fieldClass = 'w-full rounded-vx-md border border-vx-line bg-vx-surface px-3 py-2 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Dejanje ni uspelo. Poskusite znova.';

function SourceInput({ source, disabled, onRows }: { source: ProcessProposal['sources'][number]; disabled: boolean; onRows: (id: string, rows: Rows | null) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState('');
  const [encoding, setEncoding] = useState<TextEncoding>('utf-8');
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const epoch = useRef(0);
  useEffect(() => () => { epoch.current++; }, []);
  async function load(next: File, selected?: string, codec = encoding) {
    const request = ++epoch.current;
    setLoading(true); setError(''); setCount(null); onRows(source.id, null);
    try {
      const result = await readDataset(next, selected, codec);
      if (request !== epoch.current) return;
      const missing = result.rows.find(row => source.fields.some(field => !Object.hasOwn(row, field)));
      if (missing) throw new Error(`Datoteka potrebuje stolpce: ${source.fields.join(', ')}`);
      setSheets(result.sheets); setSheet(result.sheet); setCount(result.rows.length); onRows(source.id, result.rows);
    } catch (failure) { if (request === epoch.current) setError(errorText(failure)); }
    finally { if (request === epoch.current) setLoading(false); }
  }
  return <div className="space-y-2 rounded-vx-md border border-vx-line p-3">
    <label className="block text-vx-body font-semibold">{source.name}
      <input type="file" accept=".xlsx,.xls,.csv,.txt,.json" disabled={disabled || loading} className="mt-2 block w-full text-vx-label" onChange={event => {
        const next = event.target.files?.[0]; if (next) { setFile(next); void load(next); }
      }} />
    </label>
    <p className="text-vx-label text-vx-ink-2">{source.description}</p>
    <p className="break-words text-vx-label text-vx-ink-3">Polja: {source.fields.join(', ')}</p>
    <label className="block text-vx-label">Kodiranje TXT/CSV
      <select className={fieldClass} value={encoding} disabled={disabled || loading} onChange={event => {
        const codec = event.target.value as TextEncoding; setEncoding(codec); if (file) void load(file, sheet || undefined, codec);
      }}><option value="utf-8">UTF-8</option><option value="windows-1250">Windows-1250</option></select>
    </label>
    {sheets.length > 1 && <label className="block text-vx-label">List
      <select className={fieldClass} disabled={disabled || loading} value={sheet} onChange={event => { if (file) void load(file, event.target.value); }}>
        {sheets.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>}
    {loading && <p role="status">Berem podatke …</p>}
    {count !== null && <p className="text-vx-label">Prebrano vrstic: {count}</p>}
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
  </div>;
}

function ProposalReview({ proposal, issues }: { proposal: ProcessProposal; issues: string[] }) {
  return <div className="space-y-5">
    <h2 className="text-vx-heading font-semibold">{proposal.name}</h2>
    <p className="whitespace-pre-wrap text-vx-body text-vx-ink-2">{proposal.summary}</p>
    {proposal.confirmed.length > 0 && <section><h3 className="font-semibold">Dogovorjeno</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-vx-label">{proposal.confirmed.map((text, i) => <li key={i}>{text}</li>)}</ul></section>}
    {proposal.questions.length > 0 && <section className="rounded-vx-md border border-vx-line bg-vx-canvas p-4"><h3 className="font-semibold">AI potrebuje še odgovore</h3>
      <ol className="mt-3 list-decimal space-y-3 pl-5">{proposal.questions.map(question => <li key={question.id}><p>{question.question}</p><p className="mt-1 text-vx-label text-vx-ink-2">{question.reason}</p></li>)}</ol>
      <p className="mt-3 text-vx-label text-vx-ink-2">Odgovorite v pogovoru. AI bo dopolnil isti predlog.</p>
    </section>}
    {proposal.assumptions.length > 0 && <section><h3 className="font-semibold">Predpostavke za razjasnitev</h3><ul className="list-disc pl-5 text-vx-label">{proposal.assumptions.map((text, i) => <li key={i}>{text}</li>)}</ul></section>}
    <section><h3 className="font-semibold">Vhodni viri</h3><div className="mt-2 space-y-2">{proposal.sources.map(source => <div className="rounded-vx-md border border-vx-line p-3" key={source.id}><strong>{source.name}</strong><p className="text-vx-label text-vx-ink-2">{source.description}</p><p className="text-vx-label">{source.kind === 'upload' ? 'Naloženi podatki' : source.kind === 'outlook' ? 'Vhodna pošta Outlook' : 'Dovoljena mapa MSG'}</p></div>)}</div></section>
    <section><h3 className="font-semibold">Koraki obdelave</h3><ol className="mt-2 list-decimal space-y-2 pl-5 text-vx-label">{proposal.steps.map(step => <li key={step.id}>{step.label}</li>)}</ol></section>
    <section><h3 className="font-semibold">Predlagani pogledi in dashboard</h3><ul className="mt-2 space-y-2 text-vx-label">{proposal.views.map(view => <li key={view.id} className="rounded-vx-md border border-vx-line p-3"><strong>{view.name}</strong> · {view.kind === 'table' ? 'Tabela' : view.kind === 'count' ? 'Število zapisov' : 'Vsota'}<p className="text-vx-ink-2">Vir: {view.source}</p></li>)}</ul></section>
    {proposal.outputs.length > 0 && <section><h3 className="font-semibold">Izvozi</h3><ul className="mt-2 text-vx-label">{proposal.outputs.map(output => <li key={output.id}>{output.name} · {output.format==='template'?'Izvirna predloga':output.format.toUpperCase()}</li>)}</ul></section>}
    {issues.length > 0 && <section role="status" className="rounded-vx-md border border-amber-400/40 bg-amber-400/10 p-4"><h3 className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4" />Pred sprejemom uredite</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-vx-label">{issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></section>}
  </div>;
}

function ProcessWorkspaceSession({ slug }: { slug: string }) {
  const [list, setList] = useState<ProcessSummary[]>([]);
  const [current, setCurrent] = useState<ProcessRecord | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<ProcessAttachment[]>([]);
  const [encoding, setEncoding] = useState<TextEncoding>('utf-8');
  const [inputs, setInputs] = useState<Record<string, Rows>>({});
  const [runs, setRuns] = useState<ProcessRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<ProcessRun | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const alive = useRef(true);
  const epoch = useRef(0);
  const lock = useRef(false);
  const pendingRun = useRef<{ processId: string; revision: number; body: string; key: string } | null>(null);

  async function refreshList() {
    try { const response = await processesApi.list(); if (alive.current) { setList(response.processes); setListError(''); } }
    catch (failure) { if (alive.current) setListError(errorText(failure)); }
  }
  useEffect(() => { alive.current = true; void refreshList(); return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!message && !attachments.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [message, attachments.length]);

  function safeSwitch() { return !lock.current && (!(message || attachments.length) || window.confirm('Vnos še ni poslan. Ga želite zavreči?')); }
  function reset() { epoch.current++; setCurrent(null); setIssues([]); setMessage(''); setAttachments([]); setInputs({}); setRuns([]); setSelectedRun(null); setError(''); pendingRun.current = null; }
  async function open(id: string) {
    if (!safeSwitch()) return;
    reset(); const request = ++epoch.current; lock.current = true; setBusy('Odpiram proces …');
    try {
      const [response, history] = await Promise.all([processesApi.get(id), processesApi.runs(id)]);
      if (!alive.current || epoch.current !== request) return;
      setCurrent(response.process); setIssues(response.issues ?? []); setRuns(history.runs); setSelectedRun(history.runs[0] ?? null);
    } catch (failure) { if (alive.current && epoch.current === request) setError(errorText(failure)); }
    finally { if (alive.current && epoch.current === request) { lock.current = false; setBusy(''); } }
  }
  async function refreshCurrent() {
    if(!current)return;const request=epoch.current,id=current.id;
    try{const response=await processesApi.get(id);if(alive.current&&epoch.current===request){setCurrent(response.process);setIssues(response.issues??[]);}}catch(failure){if(alive.current&&epoch.current===request)setError(errorText(failure));}
  }
  function ask(text:string){setMessage(previous=>[previous,text].filter(Boolean).join('\n\n'));document.getElementById('process-message')?.focus();}
  async function send(event: React.FormEvent) {
    event.preventDefault(); if (lock.current || !message.trim()) return;
    lock.current = true; setBusy('AI pregleduje proces in priponke …'); setError(''); const request = epoch.current;
    try {
      let record = current;
      if (!record) {
        record = (await processesApi.create()).process;
        if (!alive.current || epoch.current !== request) return;
        setCurrent(record);
      }
      const response = await processesApi.discuss(record.id, record.revision, message, attachments);
      if (!alive.current || epoch.current !== request) return;
      setCurrent(response.process); setIssues(response.issues ?? []); setMessage(''); setAttachments([]); void refreshList();
    } catch (failure) { if (alive.current && epoch.current === request) setError(errorText(failure)); }
    finally { if (alive.current && epoch.current === request) { lock.current = false; setBusy(''); } }
  }
  async function addFiles(files: FileList | null) {
    if (!files || lock.current) return;
    lock.current = true; setBusy('Berem priponke …'); setError(''); const request = epoch.current;
    try {
      if (files.length + attachments.length > 6) throw new Error('Dodajte največ 6 priponk na sporočilo.');
      const parsed = await Promise.all(Array.from(files).map(file => readEvidence(file, encoding)));
      if (parsed.reduce((sum, file) => sum + file.text.length, 0) + attachments.reduce((sum, file) => sum + file.text.length, 0) > 35000) throw new Error('Priponke skupaj presegajo 35.000 znakov. Izberite manjši vzorec.');
      if (alive.current && epoch.current === request) setAttachments(previous => [...previous, ...parsed]);
    } catch (failure) { if (alive.current && epoch.current === request) setError(errorText(failure)); }
    finally { if (alive.current && epoch.current === request) { lock.current = false; setBusy(''); } }
  }
  async function accept() {
    if (!current || lock.current) return;
    lock.current = true; setBusy('Shranjujem sprejeto različico …'); setError(''); const request = epoch.current;
    try {
      const response = await processesApi.accept(current.id, current.revision);
      if (!alive.current || epoch.current !== request) return;
      setCurrent(response.process); setInputs({}); pendingRun.current = null; void refreshList();
    } catch (failure) { if (alive.current && epoch.current === request) setError(errorText(failure)); }
    finally { if (alive.current && epoch.current === request) { lock.current = false; setBusy(''); } }
  }
  async function run() {
    if (!current?.accepted_revision || lock.current) return;
    lock.current = true; setBusy('Proces se izvaja na strežniku …'); setError(''); const request = epoch.current;
    const body = JSON.stringify(inputs);
    const previous = pendingRun.current;
    const key = previous?.processId === current.id && previous.revision === current.accepted_revision && previous.body === body ? previous.key : crypto.randomUUID();
    pendingRun.current = { processId: current.id, revision: current.accepted_revision, body, key };
    try {
      const response = await processesApi.run(current.id, current.accepted_revision, key, inputs);
      if (!alive.current || epoch.current !== request) return;
      setSelectedRun(response.run); setRuns(previousRuns => [response.run, ...previousRuns.filter(item => item.id !== response.run.id)]); pendingRun.current = null;
    } catch (failure) { if (alive.current && epoch.current === request) setError(errorText(failure)); }
    finally { if (alive.current && epoch.current === request) { lock.current = false; setBusy(''); } }
  }

  return <div className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-6 text-vx-ink sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><p className="mb-2 flex items-center gap-2 text-vx-label font-semibold text-vx-accent"><Sparkles className="h-4 w-4" />Vectra AI</p><h1 className="text-vx-display font-semibold">Vaš proces. Vaša avtomatizacija.</h1><p className="mt-3 text-vx-body text-vx-ink-2">Opišite celoten potek dela in dodajte primere. AI razjasni neznanke ter pripravi workflow, poglede in izvoze za vaše podatke.</p></div>
        <Link className="text-vx-label font-semibold text-vx-accent underline" href={`/w/${encodeURIComponent(slug)}/programs`}>Mini programi</Link>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3"><VxButton className="h-auto min-h-11 max-w-full !whitespace-normal break-words [&>span]:min-w-0 [&>span]:max-w-full" variant="secondary" disabled={!!busy} leftIcon={<Plus className="h-4 w-4" />} onClick={() => { if (safeSwitch()) reset(); }}>Nov proces</VxButton>
          <h2 className="text-vx-label font-semibold">Shranjeni procesi</h2>
          {listError ? <div role="alert" className="text-sm text-red-600 dark:text-red-400">{listError}<button className="block underline" onClick={() => void refreshList()}>Poskusi znova</button></div> : !list.length ? <p className="text-vx-label text-vx-ink-2">Opišite svoj prvi proces.</p> : list.map(item => <button key={item.id} disabled={!!busy} onClick={() => void open(item.id)} aria-current={current?.id === item.id ? 'true' : undefined} className={`block w-full rounded-vx-md border p-3 text-left text-vx-label disabled:opacity-50 ${current?.id === item.id ? 'border-vx-accent bg-vx-accent-soft' : 'border-vx-line bg-vx-surface'}`}><span className="block truncate font-semibold">{item.name}</span><span className="text-vx-ink-2">{item.accepted_revision ? `Sprejeta v${item.accepted_revision}` : 'V pripravi'}</span></button>)}
        </aside>
        <div className="min-w-0 space-y-5">
          {busy && <p role="status" aria-live="polite" className="flex items-center gap-2 text-vx-label"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
          {error && <div role="alert" className="rounded-vx-md border border-red-400/30 p-4 text-sm text-red-600 dark:text-red-400">{error}<p className="mt-1">Vnos ostaja ohranjen. Pri spremenjeni različici ponovno odprite proces iz seznama.</p></div>}
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            <VxCard padding="lg" className="min-w-0 space-y-5"><h2 className="text-vx-heading font-semibold">Pogovor o procesu</h2>
              {current?.messages.length ? <div className="max-h-[520px] space-y-4 overflow-y-auto" aria-label="Zgodovina pogovora">{current.messages.map((item, i) => <article key={i} className={`rounded-vx-md p-3 ${item.role === 'user' ? 'border border-vx-line' : 'bg-vx-canvas'}`}><p className="mb-1 text-vx-label font-semibold">{item.role === 'user' ? 'Vi' : 'Vectra AI'}</p><p className="whitespace-pre-wrap break-words text-vx-body">{item.text}</p>{item.attachments?.map((file, index) => <details className="mt-2 text-vx-label" key={index}><summary className="cursor-pointer">{file.name}</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words">{file.text}</pre></details>)}</article>)}</div> : <p className="text-vx-body text-vx-ink-2">Kako se delo začne, katere informacije in datoteke prejmete, kaj naredite z njimi in kakšen rezultat želite? Lahko opišete proces po svoje; AI bo vprašal, kar manjka.</p>}
              <form onSubmit={event => void send(event)} className="space-y-3"><label className="block text-vx-label font-semibold" htmlFor="process-message">Opis procesa ali odgovor AI</label><textarea id="process-message" className={`${fieldClass} min-h-40 resize-y`} maxLength={12000} value={message} disabled={!!busy} onChange={event => setMessage(event.target.value)} placeholder="Prejemamo več vrst sporočil in prilog. Najprej … nato …" />
                <div className="flex flex-wrap items-center gap-3"><label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-vx-label font-semibold text-vx-accent"><Upload className="h-4 w-4" />Dodaj primere<input type="file" multiple accept=".txt,.csv,.xlsx,.xls,.json" className="sr-only" disabled={!!busy} onChange={event => { void addFiles(event.target.files); event.target.value = ''; }} /></label><label className="text-vx-label">Kodiranje besedila <select className="rounded-vx-md border border-vx-line bg-vx-surface p-2" disabled={!!busy} value={encoding} onChange={event => setEncoding(event.target.value as TextEncoding)}><option value="utf-8">UTF-8</option><option value="windows-1250">Windows-1250</option></select></label></div>
                <p className="text-vx-label text-vx-ink-3">Excel, TXT, CSV ali JSON. Shrani se prebrana vsebina vzorca; izvirne datoteke ohranite pri sebi.</p>
                {attachments.map((file, i) => <div key={i} className="flex items-center justify-between gap-2 rounded-vx-md border border-vx-line p-2 text-vx-label"><span className="min-w-0 truncate">{file.name}</span><button type="button" disabled={!!busy} aria-label={`Odstrani ${file.name}`} className="underline" onClick={() => setAttachments(previous => previous.filter((_, index) => i !== index))}>Odstrani</button></div>)}
                <VxButton className="h-auto min-h-11 max-w-full !whitespace-normal break-words [&>span]:min-w-0 [&>span]:max-w-full" type="submit" disabled={!!busy || !message.trim()} leftIcon={<Send className="h-4 w-4" />}>Pošlji AI</VxButton>
              </form>
            </VxCard>
            <VxCard padding="lg" className="min-w-0 space-y-5">{current?.proposal ? <><ProposalReview proposal={current.proposal} issues={issues} /><VxButton className="h-auto min-h-11 max-w-full !whitespace-normal break-words [&>span]:min-w-0 [&>span]:max-w-full" disabled={!!busy || issues.length > 0 || !!message.trim() || attachments.length > 0 || current.accepted_revision === current.revision} onClick={() => void accept()}>Sprejmi pregledani predlog</VxButton><p className="text-vx-label text-vx-ink-2">{current.accepted_revision ? `Sprejeta različica: ${current.accepted_revision}. Pogovor lahko nadaljujete in pripravite novo.` : 'Sprejem potrdi različico procesa. Samodejno obdelavo nato posebej objavite.'}</p></> : <div><h2 className="text-vx-heading font-semibold">Predlog vašega workflowa</h2><p className="mt-3 text-vx-body text-vx-ink-2">Tu se pokažejo dogovorjeni koraki, dodatna vprašanja, podatkovni viri in predlagani pogledi.</p></div>}</VxCard>
          </div>
          {current&&<ProcessAutomationPanel key={current.id} record={current} issues={issues} onChanged={refreshCurrent} ask={ask}/>}
          {current?.accepted&&current.accepted.sources.every(source=>source.kind==='upload') && <VxCard padding="lg" className="min-w-0 space-y-5"><h2 className="text-vx-heading font-semibold">Zagon sprejetega procesa · v{current.accepted_revision}</h2><p className="text-vx-body text-vx-ink-2">Naložite podatke za vsak vir. Ta ročni preizkus uporablja sprejeto različico; nastavitev in objava samodejne obdelave sta ločeni dejanji.</p><div className="grid gap-3 md:grid-cols-2">{current.accepted.sources.map(source => <SourceInput key={`${current.id}:${current.accepted_revision}:${source.id}`} source={source} disabled={!!busy} onRows={(id, rows) => setInputs(previous => {
            const next = { ...previous }; if (rows === null) delete next[id]; else next[id] = rows; return next;
          })} />)}</div>
            <VxButton className="h-auto min-h-11 max-w-full !whitespace-normal break-words [&>span]:min-w-0 [&>span]:max-w-full" disabled={!!busy || current.accepted.sources.some(source => !Object.hasOwn(inputs, source.id))} leftIcon={<Play className="h-4 w-4" />} onClick={() => void run()}>Zaženi na strežniku</VxButton>
            <h3 className="font-semibold">Shranjeni zagoni</h3><div className="flex flex-wrap gap-2">{!runs.length && <p className="text-vx-label text-vx-ink-2">Proces še nima shranjenega zagona.</p>}{runs.map(item => <button disabled={!!busy} key={item.id} aria-pressed={selectedRun?.id === item.id} className={`rounded-vx-md border p-2 text-vx-label ${selectedRun?.id === item.id ? 'border-vx-accent bg-vx-accent-soft' : 'border-vx-line'}`} onClick={() => setSelectedRun(item)}>{new Date(item.created_at).toLocaleString('sl-SI')} · v{item.accepted_revision} · {item.status === 'succeeded' ? 'Uspešno' : 'Napaka'}</button>)}</div>
            {selectedRun?.status==='failed'&&<p role="alert">Zagon ni uspel: {selectedRun.error}</p>}
            {selectedRun?.status==='succeeded'&&<ProcessResults definition={selectedRun.definition} results={selectedRun.results} version={`Sprejeta v${selectedRun.accepted_revision}`} disabled={!!busy} onOutput={output=>{if(lock.current)return;lock.current=true;setBusy('Pripravljam zasebni izvoz …');const request=epoch.current;void processesApi.render(current.id,{kind:'run',snapshotId:selectedRun.id,outputId:output.id,mapId:output.templateMapId}).then(async result=>{if(!alive.current||epoch.current!==request)return;if(result.artifact.status!=='ready'||!result.artifact.asset_id)throw new Error('Izvoz se še pripravlja. Poskusite znova.');const setup=await processesApi.setup(current.id);if(!alive.current||epoch.current!==request)return;const extension=output.format==='template'?setup.templateMaps.find(map=>map.id===output.templateMapId)?.definition.format??'bin':output.format;await processesApi.download(current.id,result.artifact.asset_id,`${output.name}.${extension}`);}).catch(failure=>{if(alive.current&&epoch.current===request)setError(errorText(failure));}).finally(()=>{if(alive.current&&epoch.current===request){lock.current=false;setBusy('');}});}}/>}
          </VxCard>}
        </div>
      </div>
    </div>
  </div>;
}

export default function ProcessWorkspace() {
  const { user } = useAuth();
  const params = useParams<{ slug: string }>();
  if (!user?.company_id || !params?.slug) return <p role="status" className="p-6">Nalagam delovni prostor …</p>;
  return <ProcessWorkspaceSession key={`${user.company_id}:${user.id}`} slug={params.slug} />;
}
