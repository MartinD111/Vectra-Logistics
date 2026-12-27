'use client';

import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  FileText, Copy, Settings, History as HistoryIcon,
  Sun, Moon, Users, Upload, Trash2, Printer, MapPin,
  Package, Layers, AlertTriangle, Snowflake, ChevronsUp,
  ChevronDown, PlusCircle, Check, X, Pencil, Save, Download,
  Search, ShieldAlert, Archive, FileArchive, Cloud, HardDrive, RefreshCw
} from 'lucide-react';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { get, set } from 'idb-keyval';
import { useTheme } from 'next-themes';
import { useAuth } from '@vectra/auth';
import { crossAppUrl } from '@vectra/ui';
import { CmrOperatorStatus } from './CmrOperatorStatus';
import { CmrOperatorSetupForm } from './CmrOperatorSetupForm';
import {
  createCmrObjectUrlRegistry,
  createCmrSessionGuard,
  createCmrTenantArchive,
  type CmrArchiveSession,
} from '@/lib/cmrTenantArchive';
import {
  CmrApiError,
  type CmrHistoryEntry,
  type LocalCmrHistoryInput,
  deleteCmrDocument,
  downloadCmrDocumentBlob,
  listCmrDocuments,
  mergeCmrHistory,
  normalizeLocalCmrHistoryEntry,
  uploadCmrDocument,
} from '@/lib/cmrApi';
import {
  createCmrPdf, createCustomTemplatePdf,
  GoodsItem, CmrData, Settings as AppSettings, User,
  CargoType, TemplateField, TEMPLATE_FIELD_KEYS
} from '@/lib/cmrGenerator';

type CmrSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

/* ── Types ── */
interface CustomCmrTemplate {
  id: string;
  name: string;
  fields: TemplateField[];
}

/* ── Cargo type config ── */
const CARGO_TYPES: { type: CargoType; label: string; desc: string; icon: React.ReactNode; color: string }[] = [
  { type: 'general',   label: 'Splošni tovor',               desc: 'Palete, škatle in običajno blago',   icon: <Package className="w-4 h-4"/>,       color: 'text-blue-600' },
  { type: 'adr',       label: 'Nevarno blago (ADR)',          desc: 'Vnetljivo, strupeno ali jedko blago', icon: <AlertTriangle className="w-4 h-4"/>, color: 'text-red-600' },
  { type: 'frigo',     label: 'Pokvarljivo blago (hlajeno)', desc: 'Živila, zdravila in nadzorovana temperatura', icon: <Snowflake className="w-4 h-4"/>, color: 'text-cyan-600' },
  { type: 'high_value', label: 'Blago visoke vrednosti',     desc: 'Elektronika, dragocenosti in prijavljena vrednost', icon: <Check className="w-4 h-4"/>, color: 'text-amber-600' },
  { type: 'oversized', label: 'Nadstandardni tovor',          desc: 'Stroji, izredne mere in posebna dovoljenja', icon: <ChevronsUp className="w-4 h-4"/>, color: 'text-purple-600' },
];

const GOODS_UNITS = [
  { value: 'box', label: 'škatla' },
  { value: 'bag', label: 'vreča' },
  { value: 'pallet', label: 'paleta' },
  { value: 'drum', label: 'sod' },
  { value: 'container', label: 'zabojnik' },
  { value: 'piece', label: 'kos' },
  { value: 'tonne', label: 'tona' },
  { value: 'litre', label: 'liter' },
];

const DEFAULT_TEMPLATES: Record<string, any> = {
  'Sample EU':   { name: 'Vzorčna relacija EU',       country: 'EU',       sender: 'Vaše podjetje d.o.o.\nVaš naslov\nKraj, država', consignee: 'Podjetje prejemnika\nNaslov prejemnika\nKraj, država', delivery: 'Skladišče prejemnika', instructions: '' },
  'Sample EX':   { name: 'Vzorčna relacija izven EU', country: 'Izven EU', sender: '', consignee: '', delivery: '', instructions: '' },
};

const createDefaultFormData = () => ({
  date: new Date().toISOString().split('T')[0],
  startCmr: 1,
  sender: '', consignee: '', delivery: '', loading: '',
  carrier: '', instr: '', plate: '',
  unNumber: '', officialName: '', hazardLabel: '', packingGroup: '', tunnelCode: '', netWeightADR: '', grossWeightADR: '',
  temperature: '', coolingInstructions: '', loadingTime: '', unloadingTime: '',
  declaredValue: '',
  l: '', w: '', h: '', permitNumber: '', specialNotes: '',
});

const EMPTY_SETTINGS: AppSettings = { logo: null, sign: null };

const cmrArchiveStorage = {
  get,
  set,
};

/* ── Main Component ── */
export default function CmrWorkspace() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const { user: platformUser, token } = useAuth();
  const isDark = resolvedTheme === 'dark';
  const session: CmrArchiveSession = {
    userId: platformUser?.id ?? null,
    companyId: platformUser?.company_id ?? null,
    token,
  };
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const tenantSessionKey = session.userId && session.companyId && session.token
    ? JSON.stringify([session.userId, session.companyId])
    : null;
  const tenantOperationKey = tenantSessionKey && session.token
    ? JSON.stringify([tenantSessionKey, session.token])
    : null;
  const [loadedTenantKey, setLoadedTenantKey] = useState<string | null>(null);
  const [archiveLoadError, setArchiveLoadError] = useState(false);
  const archiveRef = useRef<ReturnType<typeof createCmrTenantArchive> | null>(null);
  const archiveTenantKeyRef = useRef<string | null>(null);
  const statePersistQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastTenantKeyRef = useRef<string | null | undefined>(undefined);
  const objectUrlsRef = useRef(createCmrObjectUrlRegistry({
    createObjectURL: blob => URL.createObjectURL(blob),
    revokeObjectURL: url => URL.revokeObjectURL(url),
  }));
  
  const [activeTab, setActiveTab] = useState<'production'|'templates'|'settings'|'history'>('production');
  const [activeStep, setActiveStep] = useState(0); 
  const [cargoType, setCargoType] = useState<CargoType>('general');
  const [cargoDropOpen, setCargoDropOpen] = useState(false);
  const [printLoadingList, setPrintLoadingList] = useState(true);
  const [useCustomTemplate, setUseCustomTemplate] = useState(false);
  const [batchJobs, setBatchJobs] = useState<{ data: CmrData, goods: GoodsItem[] }[]>([]);
  const [editingTemplateId, setEditingTemplateId] = useState<string|null>(null);

  /* app state */
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User|null>(null);
  const [templates, setTemplates] = useState<any>(DEFAULT_TEMPLATES);
  const [settings, setSettings] = useState<AppSettings>({ logo: null, sign: null });
  const [history, setHistory] = useState<CmrHistoryEntry[]>([]);
  const [customCmrTemplates, setCustomCmrTemplates] = useState<CustomCmrTemplate[]>([]);
  const [syncStatus, setSyncStatus] = useState<CmrSyncStatus>('idle');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isSavingToHistory, setIsSavingToHistory] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  /* production form */
  const [formData, setFormData] = useState(createDefaultFormData);
  const [goods, setGoods] = useState<GoodsItem[]>([]);
  const [generatedPdf, setGeneratedPdf] = useState<string|null>(null);
  const [generatedPdfName, setGeneratedPdfName] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [pdfReadyToSave, setPdfReadyToSave] = useState<{ id: string, blob: Blob, data: any } | null>(null);
  const [isSavedToHistory, setIsSavedToHistory] = useState(false);

  /* history filters & selection */
  const [historySearch, setHistorySearch] = useState('');
  const historySearchRef = useRef<HTMLInputElement>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isZipping, setIsZipping] = useState(false);

  /* delete confirmation */
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteCode, setDeleteCode] = useState('');
  const [deleteInput, setDeleteInput] = useState('');
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const deleteInputRef = useRef<HTMLInputElement>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);

  /* custom template editor state */
  const [editFields, setEditFields] = useState<TemplateField[]>([]);
  const [templateBlobUrl, setTemplateBlobUrl] = useState<string|null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState({ x: 0, y: 0 });
  const [currentRect, setCurrentRect] = useState<{x:number,y:number,w:number,h:number}|null>(null);
  const [pendingRect, setPendingRect] = useState<{x:number,y:number,w:number,h:number}|null>(null);
  const [pendingFieldKey, setPendingFieldKey] = useState('sender');

  /* ── Tenant archive and session boundary ── */
  useLayoutEffect(() => {
    const previousTenantKey = lastTenantKeyRef.current;
    lastTenantKeyRef.current = tenantSessionKey;

    if (previousTenantKey !== tenantSessionKey) {
      objectUrlsRef.current.revokeAll();
      archiveRef.current = null;
      archiveTenantKeyRef.current = null;
      statePersistQueueRef.current = Promise.resolve();
      setLoadedTenantKey(null);
      setArchiveLoadError(false);
      setActiveTab('production');
      setActiveStep(0);
      setCargoType('general');
      setCargoDropOpen(false);
      setPrintLoadingList(true);
      setUseCustomTemplate(false);
      setBatchJobs([]);
      setEditingTemplateId(null);
      setUsers([]);
      setCurrentUser(null);
      setTemplates({ ...DEFAULT_TEMPLATES });
      setSettings({ ...EMPTY_SETTINGS });
      setHistory([]);
      setCustomCmrTemplates([]);
      setFormData(createDefaultFormData());
      setGoods([]);
      setGeneratedPdf(null);
      setGeneratedPdfName(null);
      setIsGenerating(false);
      setPdfReadyToSave(null);
      setIsSavedToHistory(false);
      setHistorySearch('');
      setSelectedIds([]);
      setIsZipping(false);
      setSyncStatus('idle');
      setSyncNotice(null);
      setIsSavingToHistory(false);
      setIsDeleting(false);
      setShowDeleteModal(false);
      setDeleteTargetId(null);
      setDeleteCode('');
      setDeleteInput('');
      setEditFields([]);
      setTemplateBlobUrl(null);
      setIsDrawing(false);
      setDrawStart({ x: 0, y: 0 });
      setCurrentRect(null);
      setPendingRect(null);
      setPendingFieldKey('sender');
    }

    if (!tenantSessionKey) return;

    const capturedSession = { ...sessionRef.current };
    const archive = createCmrTenantArchive(capturedSession, () => sessionRef.current, cmrArchiveStorage);
    archiveRef.current = archive;
    archiveTenantKeyRef.current = tenantSessionKey;
    let active = true;

    void archive.getState<{
      users?: User[];
      lastUserId?: string;
      templates?: Record<string, any>;
      settings?: AppSettings;
      history?: LocalCmrHistoryInput[];
      customCmrTemplates?: CustomCmrTemplate[];
    }>().then(saved => {
      if (!active || !archive.guard.isCurrent()) return;
      if (saved) {
        const savedUsers = saved.users || [];
        setUsers(savedUsers);
        const selectedUser = saved.lastUserId
          ? savedUsers.find(user => user.id === saved.lastUserId) ?? null
          : null;
        setCurrentUser(selectedUser);
        setFormData({ ...createDefaultFormData(), startCmr: selectedUser?.nextCmr ?? 1 });
        setTemplates(saved.templates || { ...DEFAULT_TEMPLATES });
        setSettings(saved.settings || { ...EMPTY_SETTINGS });
        setHistory((saved.history || []).map(normalizeLocalCmrHistoryEntry));
        setCustomCmrTemplates(saved.customCmrTemplates || []);
      }
      setArchiveLoadError(false);
      setLoadedTenantKey(tenantSessionKey);
    }).catch(error => {
      if (!active || !archive.guard.isCurrent()) return;
      console.error('CMR tenant archive load failed:', error);
      setArchiveLoadError(true);
    });

    return () => { active = false; };
  }, [tenantOperationKey, tenantSessionKey]);

  useEffect(() => {
    if (!tenantSessionKey || loadedTenantKey !== tenantSessionKey) return;
    const capturedSession = { ...sessionRef.current };
    if (!capturedSession.token || !capturedSession.companyId || !capturedSession.userId) return;
    const guard = createCmrSessionGuard(capturedSession, () => sessionRef.current);
    let active = true;

    setSyncStatus('syncing');
    void guard
      .run(() => listCmrDocuments(capturedSession.token!))
      .then(serverDocs => {
        if (!active || !guard.isCurrent()) return;
        setHistory(prev => mergeCmrHistory(serverDocs, prev));
        setSyncStatus('synced');
        setSyncNotice(null);
      })
      .catch(error => {
        if (!active || !guard.isCurrent()) return;
        console.error('CMR server sync failed:', error);
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setSyncStatus(isOffline ? 'offline' : 'error');
      });

    return () => { active = false; };
  }, [tenantOperationKey, tenantSessionKey, loadedTenantKey]);

  useEffect(() => () => objectUrlsRef.current.revokeAll(), []);

  useEffect(() => {
    if (!tenantSessionKey || loadedTenantKey !== tenantSessionKey) return;
    const archive = archiveRef.current;
    if (!archive?.available || archiveTenantKeyRef.current !== tenantSessionKey) return;
    const snapshot = {
      users,
      lastUserId: currentUser?.id,
      templates,
      settings,
      history,
      customCmrTemplates,
    };
    const write = statePersistQueueRef.current
      .catch(() => undefined)
      .then(() => archive.setState(snapshot));
    statePersistQueueRef.current = write.catch(() => undefined);
    void write.catch(error => {
      if (!archive.guard.isCurrent()) return;
      console.error('CMR tenant archive save failed:', error);
      setArchiveLoadError(true);
    });
  }, [tenantSessionKey, loadedTenantKey, users, currentUser, templates, settings, history, customCmrTemplates]);

  useEffect(() => {
    if (!showDeleteModal) return;
    deleteInputRef.current?.focus();

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowDeleteModal(false);
        setDeleteTargetId(null);
        window.requestAnimationFrame(() => deleteTriggerRef.current?.focus());
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = deleteDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => document.removeEventListener('keydown', handleDialogKeyDown);
  }, [showDeleteModal]);

  /* ── Canvas draw ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    editFields.forEach(f => {
      const x = (f.x/100)*canvas.width, y = (f.y/100)*canvas.height;
      const w = ((f as any).w/100)*canvas.width, h = ((f as any).h/100)*canvas.height;
      ctx.strokeStyle = '#10b981'; ctx.lineWidth = 1.5;
      ctx.strokeRect(x,y,w,h);
      ctx.fillStyle = 'rgba(16,185,129,0.08)'; ctx.fillRect(x,y,w,h);
      ctx.fillStyle = '#059669'; ctx.font = 'bold 10px sans-serif';
      ctx.fillText(f.name, x+3, y+13);
    });
    if (currentRect) {
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5;
      ctx.setLineDash([4,4]); ctx.strokeRect(currentRect.x,currentRect.y,currentRect.w,currentRect.h);
      ctx.setLineDash([]);
    }
  }, [editFields, currentRect]);

  const canvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  /* ── Goods helpers ── */
  const addGoodsItem = () => setGoods(g => [...g, {
    id: Date.now().toString(), marks: '', description: '', quantity: 1, unit: 'box', weight: 0, hsCode: ''
  }]);



  const updateGoods = (id: string, key: keyof GoodsItem, val: any) =>
    setGoods(g => g.map(x => x.id === id ? {...x, [key]: val} : x));

  const removeGoods = (id: string) => setGoods(g => g.filter(x => x.id !== id));

  const sessionArchive = tenantSessionKey && archiveTenantKeyRef.current === tenantSessionKey
    ? archiveRef.current
    : null;
  const isTenantArchiveReady = Boolean(
    tenantSessionKey && loadedTenantKey === tenantSessionKey && sessionArchive?.available
  );

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = objectUrlsRef.current.create(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => objectUrlsRef.current.revoke(url), 1000);
  };

  /* ── Excel import ── */
  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = evt => {
      const wb = XLSX.read(evt.target?.result, { type: 'binary' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any>(ws);
      
      const jobs: { data: CmrData, goods: GoodsItem[] }[] = [];
      let lastPlate: string | null = null;
      let currentJob: any = null;

      rows.forEach(r => {
        const plate = String(r['Plate'] || r['Kamionska Tablica'] || r['Tablica'] || 'TEMP').trim();
        if (plate !== lastPlate) {
          lastPlate = plate;
          const nextStartCmr = currentUser ? currentUser.nextCmr + jobs.length : (formData.startCmr + jobs.length);
          const cmrId = r['CmrID'] || (currentUser ? `${currentUser.initials}${String(nextStartCmr).padStart(7,'0')}` : `CMR-${Date.now()}`);
          
          currentJob = {
            data: {
              sender: r['Sender'] || r['Pošiljatelj'] || '',
              consignee: r['Consignee'] || r['Prejemnik'] || '',
              delivery: r['Delivery'] || r['Razklad'] || '',
              loading: r['Loading'] || r['Naklad'] || '',
              carrier: r['Carrier'] || r['Prevoznik'] || '',
              instr: r['Instructions'] || r['Navodila'] || '',
              date: r['Date'] || r['Datum'] || new Date().toISOString().split('T')[0],
              plate: plate,
              cmrId: cmrId,
              cargoType: (r['CargoType'] || r['Tip Tovora'] || 'general').toLowerCase(),
              unNumber: r['UN_Number'] || r['UN_Stevilka'] || '',
              officialName: r['OfficialName'] || r['Tehnicno_Ime'] || '',
              hazardLabel: r['HazardLabel'] || r['Nalepka'] || '',
              packingGroup: r['PackingGroup'] || r['Skupina_Embalaze'] || '',
              tunnelCode: r['TunnelCode'] || r['Tunelska_Koda'] || '',
              temperature: r['Temperature'] || r['Temperatura'] || '',
              coolingInstructions: r['CoolingInstructions'] || r['Navodila_Hlajenja'] || '',
              declaredValue: r['DeclaredValue'] || r['Vrednost'] || '',
              permitNumber: r['PermitNumber'] || r['Dovoljenje'] || '',
              specialNotes: r['SpecialNotes'] || r['Opis_Izredni'] || '',
            },
            goods: []
          };
          jobs.push(currentJob);
        }
        currentJob.goods.push({
          id: Math.random().toString(36).substr(2, 9),
          marks: r['Marks'] || r['Oznaka'] || '',
          description: r['Description'] || r['Opis'] || '',
          quantity: parseFloat(r['Qty'] || r['Kolicina'] || r['Quantity']) || 0,
          unit: r['Unit'] || r['Enota'] || 'pcs',
          weight: parseFloat(r['Weight'] || r['Teza'] || r['Weight(kg)']) || 0,
          hsCode: r['HSCode'] || r['HS'] || '',
        });
      });

      if (jobs.length === 1) {
        setFormData(prev => ({...prev, ...jobs[0].data}));
        setGoods(jobs[0].goods);
        setCargoType(jobs[0].data.cargoType || 'general');
        setActiveStep(0);
        alert('Podatki CMR so bili uspešno uvoženi.');
      } else if (jobs.length > 1) {
        setBatchJobs(jobs);
        alert(`Zaznanih je bilo ${jobs.length} različnih CMR-jev (glede na tablice). Preverite gumb za serijsko obdelavo.`);
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  /* ── Generate PDF ── */
  const handleGenerate = async () => {
    const capturedSession = { ...sessionRef.current };
    const guard = createCmrSessionGuard(capturedSession, () => sessionRef.current);
    const tenantArchive = isTenantArchiveReady ? sessionArchive : null;
    const canUseTenantArchive = Boolean(tenantArchive?.available && guard.isCurrent());
    if (canUseTenantArchive && !currentUser) return alert('V nastavitvah izberite CMR operaterja.');
    if (goods.length === 0) return alert('Dodajte vsaj eno postavko blaga.');
    setIsGenerating(true);
    try {
      const activeOperator = canUseTenantArchive ? currentUser : null;
      const cmrId = activeOperator
        ? `${activeOperator.initials}${String(formData.startCmr).padStart(7,'0')}`
        : `CMR-${Date.now()}`;
      const data: CmrData = {
        ...formData,
        date: new Date(formData.date).toLocaleDateString('en-GB'),
        cmrId,
        cargoType,
        dimensions: formData.l ? { l: formData.l, w: formData.w, h: formData.h } : undefined,
      };

      let blob: Blob;
      if (canUseTenantArchive && useCustomTemplate) {
        const activeTemplate = customCmrTemplates[0];
        if (!activeTemplate) return alert('Nimate nastavljene predloge po meri.');
        blob = await createCustomTemplatePdf(activeTemplate.fields, data, goods);
      } else {
        blob = await createCmrPdf(
          goods,
          cmrId,
          data,
          canUseTenantArchive ? settings : EMPTY_SETTINGS,
          activeOperator,
          printLoadingList,
        );
      }

      guard.assertCurrent();
      if (canUseTenantArchive) tenantArchive?.guard.assertCurrent();
      const nextPreviewUrl = objectUrlsRef.current.create(blob);
      setGeneratedPdf(previousUrl => {
        if (previousUrl) objectUrlsRef.current.revoke(previousUrl);
        return nextPreviewUrl;
      });
      setGeneratedPdfName(`CMR_${cmrId}.pdf`);
      setPdfReadyToSave(canUseTenantArchive ? { id: cmrId, blob, data: { ...data, goods } } : null);
      setIsSavedToHistory(false);
    } catch (err) {
      if (guard.isCurrent()) {
        console.error(err);
        alert('Napaka pri generiranju CMR-ja.');
      }
    } finally {
      if (guard.isCurrent()) setIsGenerating(false);
    }
  };

  const handleRefreshHistory = async () => {
    if (!isTenantArchiveReady) return;
    const capturedSession = { ...sessionRef.current };
    if (!capturedSession.token || !capturedSession.companyId || !capturedSession.userId) return;
    const guard = createCmrSessionGuard(capturedSession, () => sessionRef.current);
    setSyncStatus('syncing');
    try {
      const serverDocs = await guard.run(() => listCmrDocuments(capturedSession.token!));
      if (!guard.isCurrent()) return;
      setHistory(prev => mergeCmrHistory(serverDocs, prev));
      setSyncStatus('synced');
      setSyncNotice(null);
    } catch (error) {
      if (!guard.isCurrent()) return;
      console.error('CMR server refresh failed:', error);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setSyncStatus(isOffline ? 'offline' : 'error');
    }
  };

  const handleSaveToHistory = async () => {
    const archive = isTenantArchiveReady ? sessionArchive : null;
    if (!pdfReadyToSave || !currentUser || !archive?.available || isSavingToHistory) return;
    const guard = archive.guard;
    const capturedToken = sessionRef.current.token;
    setIsSavingToHistory(true);
    try {
      const { id, blob } = pdfReadyToSave;
      await archive.setPdf(id, blob);
      guard.assertCurrent();

      const consigneeSummary = String(pdfReadyToSave.data.consignee || '').split('\n')[0];
      const goodsCount = Array.isArray(pdfReadyToSave.data.goods) ? pdfReadyToSave.data.goods.length : 0;
      const fileName = `CMR_${id}.pdf`;
      const metadata: Record<string, unknown> = {
        date: pdfReadyToSave.data.date,
        plate: pdfReadyToSave.data.plate || undefined,
        loading: pdfReadyToSave.data.loading || undefined,
        delivery: pdfReadyToSave.data.delivery || undefined,
        carrier: pdfReadyToSave.data.carrier || undefined,
        sender: pdfReadyToSave.data.sender || undefined,
      };

      const entry: CmrHistoryEntry = {
        id,
        serverId: null,
        cmrNumber: id,
        date: new Date().toISOString(),
        user: currentUser.name,
        count: goodsCount,
        dest: consigneeSummary,
        cargoType: pdfReadyToSave.data.cargoType || 'general',
        fileName,
        storageSource: 'local',
        metadata,
      };

      const nextHistory = [entry, ...history.filter(x => x.id !== id)];
      const updated = { ...currentUser, nextCmr: currentUser.nextCmr + 1 };
      const nextUsers = users.map(user => user.id === currentUser.id ? updated : user);
      const nextState = {
        users: nextUsers,
        lastUserId: updated.id,
        templates,
        settings,
        history: nextHistory,
        customCmrTemplates,
      };
      const stateWrite = statePersistQueueRef.current
        .catch(() => undefined)
        .then(() => archive.setState(nextState));
      statePersistQueueRef.current = stateWrite.catch(() => undefined);
      if (!await stateWrite) throw new Error('Arhiv CMR za to sejo ni na voljo.');
      guard.assertCurrent();

      setHistory(prev => [entry, ...prev.filter(x => x.id !== id)]);
      setUsers(nextUsers);
      setCurrentUser(updated);
      setFormData(p => ({...p, startCmr: updated.nextCmr}));

      setIsSavedToHistory(true);
      setPdfReadyToSave(null);

      if (capturedToken) {
        try {
          const uploaded = await guard.run(() =>
            uploadCmrDocument(capturedToken, {
              blob,
              fileName,
              cmrNumber: id,
              operatorName: currentUser.name,
              cargoType: entry.cargoType,
              consigneeSummary,
              goodsCount,
              metadata,
            }),
          );
          if (!guard.isCurrent()) return;
          setHistory(prev =>
            prev.map(item =>
              item.id === id
                ? {
                    ...item,
                    serverId: uploaded.id,
                    cmrNumber: uploaded.cmr_number || id,
                    fileName: uploaded.file_name || item.fileName,
                    storageSource: 'server',
                  }
                : item,
            ),
          );
          setSyncStatus('synced');
          setSyncNotice(null);
          alert(`CMR ${id} je bil shranjen v zgodovino in sinhroniziran s strežnikom.`);
        } catch (uploadError) {
          if (!guard.isCurrent()) return;
          console.error('CMR server upload failed (local copy preserved):', uploadError);
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          setSyncStatus(isOffline ? 'offline' : 'error');
          setSyncNotice(`CMR ${id} je shranjen lokalno, vendar nalaganje na strežnik ni uspelo.`);
          alert(`CMR ${id} je bil shranjen lokalno, vendar sinhronizacija s strežnikom ni uspela. Lokalna kopija je ohranjena.`);
        }
      } else {
        alert(`CMR ${id} je bil shranjen v zgodovino.`);
      }
    } catch (e) {
      if (!guard.isCurrent()) return;
      console.error(e);
      alert('Napaka pri shranjevanju.');
    } finally {
      if (guard.isCurrent()) setIsSavingToHistory(false);
    }
  };

  const handleBatchGenerate = async () => {
    const archive = isTenantArchiveReady ? sessionArchive : null;
    if (!archive?.available) return;
    const guard = archive.guard;
    const capturedToken = sessionRef.current.token;
    if (!currentUser) return alert('Najprej izberite CMR operaterja.');
    if (batchJobs.length === 0) return;
    setIsGenerating(true);
    let count = 0;
    const generatedItems: Array<{
      entry: CmrHistoryEntry;
      blob: Blob;
      metadata: Record<string, unknown>;
    }> = [];
    try {
      for (const job of batchJobs) {
        const blob = await createCmrPdf(job.goods, job.data.cmrId, {
          ...job.data,
          date: new Date(job.data.date).toLocaleDateString('en-GB')
        }, settings, currentUser, printLoadingList);
        guard.assertCurrent();
        await archive.setPdf(job.data.cmrId, blob);
        guard.assertCurrent();

        const consigneeSummary = String(job.data.consignee || '').split('\n')[0];
        const fileName = `CMR_${job.data.cmrId}.pdf`;
        const metadata: Record<string, unknown> = {
          date: job.data.date,
          plate: job.data.plate || undefined,
          loading: job.data.loading || undefined,
          delivery: job.data.delivery || undefined,
          carrier: job.data.carrier || undefined,
          sender: job.data.sender || undefined,
        };
        const entry: CmrHistoryEntry = {
          id: job.data.cmrId,
          serverId: null,
          cmrNumber: job.data.cmrId,
          date: new Date().toISOString(),
          user: currentUser.name,
          count: job.goods.length,
          dest: consigneeSummary,
          cargoType: job.data.cargoType || 'general',
          fileName,
          storageSource: 'local',
          metadata,
        };
        generatedItems.push({ entry, blob, metadata });
        count++;
      }

      const newEntries = generatedItems.map(item => item.entry).reverse();
      const newIds = new Set(newEntries.map(item => item.id));
      const nextHistory = [...newEntries, ...history.filter(x => !newIds.has(x.id))];
      const finalUser = { ...currentUser, nextCmr: currentUser.nextCmr + batchJobs.length };
      const nextUsers = users.map(user => user.id === currentUser.id ? finalUser : user);
      const stateWrite = statePersistQueueRef.current
        .catch(() => undefined)
        .then(() => archive.setState({
          users: nextUsers,
          lastUserId: finalUser.id,
          templates,
          settings,
          history: nextHistory,
          customCmrTemplates,
        }));
      statePersistQueueRef.current = stateWrite.catch(() => undefined);
      if (!await stateWrite) throw new Error('Arhiv CMR za to sejo ni na voljo.');
      guard.assertCurrent();

      setHistory(prev => [...newEntries, ...prev.filter(x => !newIds.has(x.id))]);
      setUsers(nextUsers);
      setCurrentUser(finalUser);
      setFormData(p=>({...p, startCmr: finalUser.nextCmr}));
      setBatchJobs([]);

      if (capturedToken) {
        const uploadedMap = new Map<string, { serverId: string; cmrNumber: string; fileName: string | null }>();
        let uploadFailures = 0;

        for (const { entry, blob, metadata } of generatedItems) {
          try {
            const uploaded = await guard.run(() =>
              uploadCmrDocument(capturedToken, {
                blob,
                fileName: entry.fileName || `CMR_${entry.id}.pdf`,
                cmrNumber: entry.cmrNumber,
                operatorName: entry.user,
                cargoType: entry.cargoType,
                consigneeSummary: entry.dest,
                goodsCount: entry.count,
                metadata,
              }),
            );
            if (!guard.isCurrent()) return;
            uploadedMap.set(entry.id, {
              serverId: uploaded.id,
              cmrNumber: uploaded.cmr_number || entry.cmrNumber,
              fileName: uploaded.file_name || entry.fileName,
            });
          } catch (uploadError) {
            if (!guard.isCurrent()) return;
            uploadFailures++;
            console.error(`CMR batch upload failed for ${entry.id}:`, uploadError);
          }
        }

        if (uploadedMap.size > 0 && guard.isCurrent()) {
          setHistory(prev =>
            prev.map(item => {
              const uploaded = uploadedMap.get(item.id);
              if (!uploaded) return item;
              return {
                ...item,
                serverId: uploaded.serverId,
                cmrNumber: uploaded.cmrNumber,
                fileName: uploaded.fileName,
                storageSource: 'server',
              };
            }),
          );
        }

        if (uploadFailures === 0) {
          setSyncStatus('synced');
          setSyncNotice(null);
          alert(`Uspešno ustvarjenih, shranjenih in sinhroniziranih ${count} CMR dokumentov v zgodovino.`);
        } else {
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          setSyncStatus(isOffline ? 'offline' : 'error');
          setSyncNotice(`Shranjenih ${count} CMR-jev lokalno, vendar za ${uploadFailures} dokument(ov) nalaganje na strežnik ni uspelo.`);
          alert(`Ustvarjenih in lokalno shranjenih ${count} CMR dokumentov. Nalaganje na strežnik ni uspelo za ${uploadFailures} dokument(ov); lokalne kopije so ohranjene.`);
        }
      } else {
        alert(`Uspešno ustvarjenih in shranjenih ${count} CMR dokumentov v zgodovino.`);
      }
    } catch (e) {
      if (guard.isCurrent()) {
        console.error(e);
        alert('Napaka pri serijskem generiranju.');
      }
    } finally {
      if (guard.isCurrent()) setIsGenerating(false);
    }
  };

  /* ── History Actions ── */
  const openDeleteModal = (id: string, trigger: HTMLButtonElement) => {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    deleteTriggerRef.current = trigger;
    setDeleteCode(code);
    setDeleteTargetId(id);
    setDeleteInput('');
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (deleteInput !== deleteCode) return alert('Koda ni pravilna.');
    if (!deleteTargetId || isDeleting) return;

    const targetId = deleteTargetId;
    const targetEntry = history.find(x => x.id === targetId);
    const archive = isTenantArchiveReady ? sessionArchive : null;
    const guard = archive?.guard ?? createCmrSessionGuard({ ...sessionRef.current }, () => sessionRef.current);
    const capturedToken = sessionRef.current.token;

    setIsDeleting(true);
    try {
      if (targetEntry?.serverId && capturedToken) {
        try {
          await guard.run(() => deleteCmrDocument(capturedToken, targetEntry.serverId!));
        } catch (error) {
          if (!guard.isCurrent()) return;
          if (!(error instanceof CmrApiError && error.status === 404)) {
            console.error('CMR server delete failed:', error);
            alert('Dokumenta ni bilo mogoče izbrisati s strežnika. Preverite povezavo in poskusite znova.');
            return;
          }
        }
      }

      if (!guard.isCurrent()) return;
      setHistory(h => h.filter(x => x.id !== targetId));
      setSelectedIds(prev => prev.filter(x => x !== targetId));
      setShowDeleteModal(false);
      setDeleteTargetId(null);
      window.requestAnimationFrame(() => {
        if (deleteTriggerRef.current?.isConnected) deleteTriggerRef.current.focus();
        else historySearchRef.current?.focus();
      });
    } finally {
      if (guard.isCurrent()) setIsDeleting(false);
    }
  };

  const downloadZip = async () => {
    const archive = isTenantArchiveReady ? sessionArchive : null;
    if (!archive?.available || selectedIds.length === 0) return;
    const guard = archive.guard;
    const capturedToken = sessionRef.current.token;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      let addedCount = 0;
      let missingCount = 0;
      for (const id of selectedIds) {
        const entry = history.find(h => h.id === id);
        let blob = await archive.getPdf(id);
        guard.assertCurrent();
        if (!blob && capturedToken && (entry?.serverId || entry?.storageSource === 'server')) {
          const serverDocId = entry.serverId || entry.id;
          try {
            blob = await guard.run(() => downloadCmrDocumentBlob(capturedToken, serverDocId));
          } catch (fetchErr) {
            if (!guard.isCurrent()) throw fetchErr;
            console.error(`CMR server PDF fetch failed for ${serverDocId}:`, fetchErr);
          }
        }
        if (blob) {
          zip.file(entry?.fileName || `CMR_${id}.pdf`, blob);
          addedCount++;
        } else {
          missingCount++;
        }
      }
      if (addedCount === 0) {
        alert('Nobenega izbranega PDF-ja ni bilo mogoče pridobiti.');
        return;
      }
      const content = await zip.generateAsync({ type: "blob" });
      guard.assertCurrent();
      downloadBlob(content, `CMR_Izvoz_${new Date().toISOString().split('T')[0]}.zip`);
      if (missingCount > 0) {
        setSyncNotice(`V ZIP je bilo vključenih ${addedCount} dokumentov; ${missingCount} dokument(ov) ni bilo mogoče prenesti.`);
      }
    } catch (e) {
      if (guard.isCurrent()) {
        console.error(e);
        alert('Napaka pri ustvarjanju ZIP-a.');
      }
    } finally {
      if (guard.isCurrent()) setIsZipping(false);
    }
  };

  const downloadHistoryPdf = async (id: string) => {
    const archive = isTenantArchiveReady ? sessionArchive : null;
    if (!archive?.available) return;
    const guard = archive.guard;
    const capturedToken = sessionRef.current.token;
    const entry = history.find(h => h.id === id);
    try {
      let blob = await archive.getPdf(id);
      guard.assertCurrent();
      if (!blob && capturedToken && (entry?.serverId || entry?.storageSource === 'server')) {
        const serverDocId = entry.serverId || entry.id;
        blob = await guard.run(() => downloadCmrDocumentBlob(capturedToken, serverDocId));
      }
      if (blob) downloadBlob(blob, entry?.fileName || `CMR_${id}.pdf`);
      else alert('PDF ni več na voljo v lokalni shrambi.');
    } catch (error) {
      if (guard.isCurrent()) {
        console.error('CMR tenant PDF read failed:', error);
        alert('PDF-ja ni bilo mogoče odpreti.');
      }
    }
  };

  const filteredHistory = history.filter(h => {
    if (!historySearch) return true;
    const s = historySearch.toLowerCase();
    const dateStr = new Date(h.date).toLocaleDateString();
    return (
      String(h.id ?? '').toLowerCase().includes(s) ||
      String(h.cmrNumber ?? '').toLowerCase().includes(s) ||
      String(h.user ?? '').toLowerCase().includes(s) ||
      String(h.dest ?? '').toLowerCase().includes(s) ||
      dateStr.includes(s) ||
      (h.cargoType && String(h.cargoType).toLowerCase().includes(s))
    );
  });

  const applyTemplate = (id: string) => {
    const t = templates[id]; if (!t) return;
    setFormData(p => ({...p, sender: t.sender||'', consignee: t.consignee||'', delivery: t.delivery||'', instr: t.instructions||''}));
  };

  const selectedCargo = CARGO_TYPES.find(c => c.type === cargoType)!;
  const templateDisplayName = (key: string) => {
    if (key === 'Sample EU') return 'Vzorčna relacija EU';
    if (key === 'Sample EX') return 'Vzorčna relacija izven EU';
    return templates[key].name;
  };
  const templateDisplayConsignee = (key: string, consignee: string | undefined) => {
    if (key === 'Sample EU' && consignee === 'Receiver Company\nReceiver Address\nCity, Country') {
      return 'Podjetje prejemnika\nNaslov prejemnika\nKraj, država';
    }
    return consignee;
  };

  if (loadedTenantKey !== tenantSessionKey) {
    if (tenantSessionKey && archiveLoadError) {
      return (
        <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-4 p-6 text-center bg-slate-50 dark:bg-slate-950">
          <ShieldAlert className="w-8 h-8 text-amber-600" aria-hidden="true" />
          <p className="max-w-md text-sm text-slate-700 dark:text-slate-200">
            Arhiva CMR podjetja ni varno dostopna. Osvežite stran in poskusite znova.
          </p>
          <button onClick={() => window.location.reload()} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-bold text-white">
            Poskusi znova
          </button>
        </div>
      );
    }
    return (
      <div className="h-full min-h-[240px] flex items-center justify-center bg-slate-50 dark:bg-slate-950" role="status">
        <span className="text-sm text-slate-500 dark:text-slate-400">Varno nalaganje CMR podatkov podjetja …</span>
      </div>
    );
  }

  /* ── UI Components ── */
  const Toggle = ({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) => (
    <label className="flex items-center justify-between py-1.5 cursor-pointer group">
      <span className="text-[11px] font-medium text-gray-600 dark:text-gray-400 group-hover:text-primary-500 transition-colors uppercase tracking-wider">{label}</span>
      <div onClick={() => onChange(!value)} className={`relative w-8 h-4 rounded-full transition-all duration-300 ${value ? 'bg-primary-500 shadow-inner' : 'bg-gray-200 dark:bg-slate-700'}`}>
        <div className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full shadow-md transition-transform duration-300 ${value ? 'translate-x-4' : 'translate-x-0'}`}/>
      </div>
    </label>
  );

  function Accordion({ title, index, icon, children }: { title: string, index: number, icon: any, children: any }) {
    const isOpen = activeStep === index;
    return (
      <div className={`mb-3 transition-all duration-300 ${isOpen ? 'ring-2 ring-primary-500/20' : ''} rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800`}>
        <button onClick={() => setActiveStep(isOpen ? -1 : index)} className={`w-full px-4 py-3 flex items-center justify-between transition-colors ${isOpen ? 'bg-primary-50/50 dark:bg-primary-900/10' : 'hover:bg-gray-50 dark:hover:bg-slate-800/50'}`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${isOpen ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-500'}`}>{icon}</div>
            <span className={`text-xs font-bold uppercase tracking-tight ${isOpen ? 'text-primary-700 dark:text-primary-400' : 'text-gray-600 dark:text-gray-400'}`}>{title}</span>
          </div>
          <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}/>
        </button>
        <div className={`transition-all duration-500 ease-in-out ${isOpen ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'} overflow-hidden`}>
          <div className="p-4 border-t border-gray-50 dark:border-slate-800/50">{children}</div>
        </div>
      </div>
    );
  }


  /* ── Image upload helper ── */
  const handleImageUpload = (key: 'logo'|'sign', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const guard = createCmrSessionGuard({ ...sessionRef.current }, () => sessionRef.current);
    const r = new FileReader();
    r.onload = ev => {
      if (guard.isCurrent()) setSettings(s => ({...s, [key]: ev.target?.result as string}));
    };
    r.readAsDataURL(file);
  };

  /* ── Custom template PDF upload ── */
  const handleTemplatePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const url = objectUrlsRef.current.create(file);
    if (templateBlobUrl) objectUrlsRef.current.revoke(templateBlobUrl);
    setTemplateBlobUrl(url);
    const newTpl: CustomCmrTemplate = { id: Date.now().toString(), name: file.name.replace('.pdf',''), fields: [] };
    setCustomCmrTemplates(prev => [...prev, newTpl]);
    setEditingTemplateId(newTpl.id);
    setEditFields([]);
  };

  const saveTemplateFields = () => {
    if (!editingTemplateId) return;
    setCustomCmrTemplates(prev => prev.map(t => t.id === editingTemplateId ? {...t, fields: editFields} : t));
    setEditingTemplateId(null);
  };

  /* ════════════════════════════════════════ RENDER ════════════════════════════════════════ */
  return (
    <div className={`h-full min-h-0 flex flex-col ${isDark ? 'dark bg-slate-950 text-slate-50' : 'bg-slate-50 text-slate-900'}`}>

      {/* HEADER */}
      <header className="min-h-14 w-full bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 flex flex-wrap items-center justify-between px-3 py-2 sm:px-4 shrink-0 gap-2 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 w-full sm:w-auto sm:flex-1">

          {/* Cargo type dropdown */}
          <div className="relative w-full sm:w-auto max-w-full">
            <button
              type="button"
              onClick={() => setCargoDropOpen(v => !v)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition text-xs sm:text-sm font-bold w-full sm:w-auto sm:min-w-[200px] justify-between"
            >
              <span className={`flex items-center gap-2 min-w-0 ${selectedCargo.color}`}>
                {selectedCargo.icon}
                <span className="text-gray-800 dark:text-gray-100 truncate">{selectedCargo.label}</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform ${cargoDropOpen ? 'rotate-180' : ''}`}/>
            </button>
            {cargoDropOpen && (
              <div className="absolute top-full left-0 mt-1 z-50 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-xl w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden animate-fade-in">
                {CARGO_TYPES.map(c => (
                  <button
                    key={c.type}
                    onClick={() => { setCargoType(c.type); setCargoDropOpen(false); }}
                    className={`w-full flex items-start gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-slate-700 transition text-left ${cargoType === c.type ? 'bg-primary-50 dark:bg-primary-900/20' : ''}`}
                  >
                    <span className={`mt-0.5 ${c.color}`}>{c.icon}</span>
                    <div>
                      <div className="text-xs font-bold text-gray-800 dark:text-gray-100">{c.label}</div>
                      <div className="text-[10px] text-gray-500 dark:text-gray-400">{c.desc}</div>
                    </div>
                    {cargoType === c.type && <Check className="w-3.5 h-3.5 text-primary-500 ml-auto mt-0.5 shrink-0"/>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="hidden sm:block h-5 w-px bg-gray-200 dark:bg-slate-700"/>

          {/* Nav tabs */}
          <nav className="flex flex-wrap items-center gap-1 min-w-0">
            {([['production','Izdelava',FileText],['templates','Predloge',Copy],['settings','Nastavitve',Settings],['history','Zgodovina',HistoryIcon]] as const).map(([tab, label, Icon]) => (
              <button type="button" key={tab} onClick={() => setActiveTab(tab as any)}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${activeTab === tab ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800'}`}>
                <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {label}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 max-w-full">
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            className={`p-2 rounded-lg border transition ${isDark ? 'border-slate-700 bg-slate-800 text-amber-400 hover:bg-slate-700' : 'border-gray-200 bg-white text-indigo-600 hover:bg-gray-50'}`}
            aria-label={isDark ? "Preklopi na svetli način" : "Preklopi na temni način"}
            title={isDark ? "Preklopi na svetli način" : "Preklopi na temni način"}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <CmrOperatorStatus
            operatorName={currentUser?.name ?? null}
            isDark={isDark}
            onConfigure={() => setActiveTab('settings')}
          />
        </div>
      </header>

      {/* MAIN */}
      <main className="flex-1 min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden bg-white dark:bg-slate-950" onClick={() => cargoDropOpen && setCargoDropOpen(false)}>

        {/* ═══ TAB: PRODUCTION ═══ */}
        {activeTab === 'production' && (
          <div className="flex flex-col lg:flex-row w-full min-h-0 lg:h-full">

            {/* Sidebar */}
            <div className="w-full lg:w-[380px] xl:w-[420px] bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-slate-800 flex flex-col shadow-lg z-10 shrink-0 lg:h-full lg:min-h-0">
              <div className="p-3 sm:p-4 lg:overflow-y-auto flex-1 min-w-0">

                {/* Excel Import Summary (if batch) */}
                {isTenantArchiveReady && batchJobs.length > 0 && (
                  <div className="mb-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 p-3 rounded-xl">
                    <p className="text-xs font-bold text-primary-700 mb-1">Serija pripravljena: {batchJobs.length} CMR-jev</p>
                    <button onClick={handleBatchGenerate} disabled={isGenerating} className="w-full bg-primary-600 text-white text-[10px] font-bold py-1.5 rounded-lg hover:bg-primary-500 transition disabled:opacity-50">
                      Ustvari vse zdaj
                    </button>
                    <button onClick={() => setBatchJobs([])} className="w-full mt-1 text-[9px] text-gray-400 hover:text-red-500 underline transition">
                      Prekliči serijo
                    </button>
                  </div>
                )}

                {/* Step 1: Osnovni podatki */}
                <Accordion title="1. Osnovni podatki" index={0} icon={<FileText className="w-4 h-4"/>}>
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div>
                      <label className="label-xs">Datum</label>
                      <input type="date" value={formData.date} onChange={e => setFormData(p=>({...p, date: e.target.value}))} className="input-field"/>
                    </div>
                    <div>
                      <label className="label-xs">CMR Številka</label>
                      <input type="number" value={formData.startCmr} onChange={e => setFormData(p=>({...p, startCmr: parseInt(e.target.value)||1}))}
                        className="w-full border border-gray-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm font-mono font-bold text-primary-600 bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary-500"/>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div><label className="label-xs">Pošiljatelj</label><textarea rows={3} value={formData.sender} onChange={e=>setFormData(p=>({...p,sender:e.target.value}))} className="input-field shadow-inner"/></div>
                    <div><label className="label-xs">Prejemnik</label><textarea rows={3} value={formData.consignee} onChange={e=>setFormData(p=>({...p,consignee:e.target.value}))} className="input-field shadow-inner"/></div>
                    <button onClick={() => setActiveStep(1)} className="w-full bg-primary-600 text-white py-2 rounded-lg text-xs font-bold hover:bg-primary-500 transition">Naslednji korak</button>
                  </div>
                </Accordion>

                {/* Step 2: Transport & Tablica */}
                <Accordion title="2. Transportni podatki" index={1} icon={<MapPin className="w-4 h-4"/>}>
                  <div className="space-y-3">
                    <div><label className="label-xs">Kraj razklada</label><textarea rows={2} value={formData.delivery} onChange={e=>setFormData(p=>({...p,delivery:e.target.value}))} className="input-field"/></div>
                    <div><label className="label-xs">Kraj naklada</label><input value={formData.loading} onChange={e=>setFormData(p=>({...p,loading:e.target.value}))} className="input-field"/></div>
                    <div><label className="label-xs">Registrska tablica</label><input value={formData.plate} onChange={e=>setFormData(p=>({...p,plate:e.target.value}))} placeholder="npr. LJ-123-ABC" className="input-field font-bold uppercase"/></div>
                    <div><label className="label-xs">Prevoznik</label><textarea rows={2} value={formData.carrier} onChange={e=>setFormData(p=>({...p,carrier:e.target.value}))} className="input-field"/></div>
                    <button onClick={() => setActiveStep(2)} className="w-full bg-primary-600 text-white py-2 rounded-lg text-xs font-bold hover:bg-primary-500 transition">Naslednji korak</button>
                  </div>
                </Accordion>

                {/* Step 3: Tip tovora (ADR/Frigo) */}
                <Accordion title="3. Podrobnosti tovora" index={2} icon={<AlertTriangle className="w-4 h-4"/>}>
                   <div className="mb-4">
                    <label className="label-xs">Izberi tip prevoza</label>
                    <select value={cargoType} onChange={e => setCargoType(e.target.value as any)} className="input-field font-bold bg-white dark:bg-slate-800 border-l-4 border-primary-500">
                      {CARGO_TYPES.map(c => <option key={c.type} value={c.type}>{c.label}</option>)}
                    </select>
                  </div>

                  {cargoType === 'adr' && (
                    <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/40 p-3 rounded-xl space-y-2 mb-3">
                      <p className="text-[10px] font-black text-red-600 uppercase">ADR Podatki</p>
                      <div className="grid grid-cols-2 gap-2">
                        <input value={formData.unNumber} onChange={e=>setFormData(p=>({...p,unNumber:e.target.value}))} placeholder="UN Številka" className="input-field border-red-200"/>
                        <input value={formData.hazardLabel} onChange={e=>setFormData(p=>({...p,hazardLabel:e.target.value}))} placeholder="Nalepka" className="input-field border-red-200"/>
                      </div>
                      <input value={formData.officialName} onChange={e=>setFormData(p=>({...p,officialName:e.target.value}))} placeholder="Tehnično ime snovi" className="input-field border-red-200"/>
                    </div>
                  )}

                  {cargoType === 'frigo' && (
                    <div className="bg-cyan-50 dark:bg-cyan-900/10 border border-cyan-200 dark:border-cyan-900/40 p-3 rounded-xl space-y-2 mb-3">
                      <p className="text-[10px] font-black text-cyan-600 uppercase">Temperatura</p>
                      <input value={formData.temperature} onChange={e=>setFormData(p=>({...p,temperature:e.target.value}))} placeholder="-18°C" className="input-field border-cyan-200"/>
                    </div>
                  )}

                  <div>
                    <label className="label-xs">Navodila pošiljatelja</label>
                    <textarea rows={3} value={formData.instr} onChange={e=>setFormData(p=>({...p,instr:e.target.value}))} 
                      placeholder="Posebna navodila, rampe..."
                      className="input-field shadow-inner border-orange-200"/>
                  </div>
                  <button onClick={() => setActiveStep(3)} className="w-full mt-3 bg-primary-600 text-white py-2 rounded-lg text-xs font-bold hover:bg-primary-500 transition">Naslednji korak</button>
                </Accordion>

                {/* Step 4: GOODS */}
                <Accordion title={`4. Postavke blaga (${goods.length})`} index={3} icon={<Package className="w-4 h-4"/>}>
                  <div className="space-y-3">
                    <div className="bg-primary-50 dark:bg-primary-900/10 border border-primary-200 dark:border-primary-900/40 rounded-xl p-3 flex items-center gap-3">
                      <Upload className="w-4 h-4 text-primary-600 shrink-0"/>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-gray-700 dark:text-gray-200">Uvoz iz Excela (vsi podatki)</p>
                      </div>
                      <label className="bg-primary-600 hover:bg-primary-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition shrink-0">
                        Uvoz .xlsx <input type="file" className="hidden" accept=".xlsx,.xls" onChange={handleExcelImport}/>
                      </label>
                    </div>

                    <button onClick={addGoodsItem} className="w-full flex items-center justify-center gap-2 py-2 border-2 border-dashed border-gray-300 dark:border-slate-600 rounded-xl text-xs font-bold text-gray-500 hover:text-primary-600 hover:border-primary-400 transition">
                      <PlusCircle className="w-4 h-4"/> Dodaj postavko ročno
                    </button>

                    {goods.map((item, idx) => (
                      <div key={item.id} className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-3 relative group shadow-sm">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-black text-gray-400 uppercase">Blago #{idx+1}</span>
                          <button onClick={() => removeGoods(item.id)} className="text-gray-300 hover:text-red-500 transition"><X className="w-3.5 h-3.5"/></button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="col-span-2 min-w-0"><input value={item.description} onChange={e=>updateGoods(item.id,'description',e.target.value)} placeholder="Opis blaga *" className="input-field text-xs"/></div>
                          <div className="flex gap-1 min-w-0">
                            <input type="number" value={item.quantity} onChange={e=>updateGoods(item.id,'quantity',parseFloat(e.target.value)||0)} className="input-field text-xs w-14 sm:w-16 shrink-0" min={0}/>
                            <select value={item.unit} onChange={e => updateGoods(item.id,'unit',e.target.value)} className="input-field text-xs flex-1 min-w-0">
                               {GOODS_UNITS.map(unit=><option key={unit.value} value={unit.value}>{unit.label}</option>)}
                            </select>
                          </div>
                          <div className="flex items-center gap-1 min-w-0">
                            <input type="number" value={item.weight} onChange={e=>updateGoods(item.id,'weight',parseFloat(e.target.value)||0)} className="input-field text-xs min-w-0" min={0} step={0.1}/>
                            <span className="text-[10px] text-gray-400 font-bold shrink-0">kg</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Accordion>

                {/* Step 5: Predloge & Izpis */}
                <Accordion title="5. Predloge & Izpis" index={4} icon={<Settings className="w-4 h-4"/>}>
                  <div className="space-y-4">
                    <div>
                      <label className="label-xs">Predloga relacije CMR</label>
                      <select onChange={e => applyTemplate(e.target.value)} className="input-field border-l-4 border-l-primary-500 font-bold">
                        <option value="">— Ročni vnos —</option>
                        {Object.keys(templates).map(k => <option key={k} value={k}>{templateDisplayName(k)}</option>)}
                      </select>
                    </div>

                    <div className="bg-gray-50 dark:bg-slate-800 rounded-xl p-3 border border-gray-100 dark:border-slate-700">
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Nastavitve tiskanja</p>
                      <Toggle value={printLoadingList} onChange={setPrintLoadingList} label="Natisni s seznamom nakladanja"/>
                      <Toggle value={useCustomTemplate} onChange={setUseCustomTemplate} label="Uporabi predlogo CMR po meri"/>
                      {useCustomTemplate && customCmrTemplates.length === 0 && (
                        <p className="text-[10px] text-amber-600 mt-1">⚠ Nimate naložene nobene predloge.</p>
                      )}
                    </div>
                  </div>
                </Accordion>
              </div>

              {/* Generate button */}
              <div className="p-4 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-900/50 shrink-0">
                <button 
                  onClick={handleGenerate} 
                  disabled={isGenerating}
                  aria-busy={isGenerating}
                  className={`w-full py-4 rounded-2xl font-black shadow-2xl flex flex-col items-center justify-center transition-all duration-300 active:scale-95 group 
                    ${isGenerating 
                      ? 'bg-slate-200 dark:bg-slate-800 cursor-not-allowed opacity-50' 
                    : (goods.length === 0 || (isTenantArchiveReady && !currentUser))
                        ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 ring-2 ring-amber-200'
                        : 'bg-gradient-to-br from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white shadow-primary-500/30'}`}
                >
                  <div className="flex items-center gap-3">
                    {isGenerating ? <div className="w-5 h-5 border-2 border-slate-400 border-t-white rounded-full animate-spin"/> : <Printer className="w-6 h-6 group-hover:scale-110 transition-transform"/>}
                    <span className="text-sm tracking-tight">GENERIRAJ CMR DOKUMENT</span>
                  </div>
                  {goods.length === 0 ? (
                    <span className="text-[9px] font-bold mt-1 text-amber-600 flex items-center gap-1"><AlertTriangle className="w-3 h-3"/> Dodajte blago</span>
                  ) : isTenantArchiveReady && !currentUser ? (
                    <span className="text-[9px] font-bold mt-1 text-amber-600 flex items-center gap-1"><Users className="w-3 h-3"/> Izberite operaterja</span>
                  ) : isTenantArchiveReady && currentUser ? (
                    <span className="text-[9px] opacity-70 mt-1 uppercase tracking-widest">{currentUser.initials} • {String(formData.startCmr).padStart(4,'0')}</span>
                  ) : (
                    <span className="text-[9px] opacity-70 mt-1">Po ustvarjanju prenesite PDF</span>
                  )}
                </button>
              </div>
            </div>

            {/* Preview Area */}
            <div className="flex-1 min-w-0 bg-gray-100 dark:bg-[#0f172a] p-3 sm:p-4 md:p-8 flex flex-col lg:overflow-auto items-center">
              {!generatedPdf ? (
                <div className="w-full max-w-[800px] flex flex-col items-center">
                  {/* Blank CMR preview mockup - A4 Aspect Ratio */}
                  <div className="relative bg-white shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-gray-300 w-full aspect-[210/297] overflow-hidden flex flex-col origin-top shrink-0" style={{fontFamily:'Arial, sans-serif', fontSize: '10px', maxWidth: '640px'}}>
                    {/* PREVIEW watermark */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10" style={{transform:'rotate(-22deg)'}}>
                      <span className="text-gray-50/50 font-black tracking-widest uppercase text-4xl sm:text-6xl md:text-[80px]">PREDOGLED</span>
                    </div>
                    {/* Header */}
                    <div className="flex border-b-2 border-black">
                      <div className="flex-1 min-w-0 p-2 sm:p-3 border-r border-black">
                        <div className="text-[7px] font-black text-gray-500 uppercase tracking-wider mb-1">1. Pošiljatelj</div>
                        <div className="text-[9px] text-gray-600 whitespace-pre-wrap break-words min-h-[40px]">{formData.sender || <span className="text-gray-300 italic">Vnesite pošiljatelja v obrazec</span>}</div>
                      </div>
                      <div className="w-28 sm:w-40 md:w-48 p-1.5 sm:p-2 flex flex-col items-center justify-center border-r border-black bg-gray-50 shrink-0">
                        <div className="text-lg sm:text-2xl font-black tracking-widest text-gray-800">CMR</div>
                        <div className="text-[7px] text-gray-500 text-center leading-tight mt-0.5">Mednarodni tovorni list</div>
                        <div className="mt-2 text-[7px] font-bold text-gray-400 uppercase">Št. dokumenta</div>
                        <div className="mt-0.5 border border-dashed border-gray-300 rounded w-full text-center py-1 text-[9px] sm:text-[10px] font-mono font-bold text-primary-600 truncate px-1">
                          {currentUser ? `${currentUser.initials}${String(formData.startCmr).padStart(7,'0')}` : '??0000001'}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0 p-2 sm:p-3">
                        <div className="text-[7px] font-black text-gray-500 uppercase tracking-wider mb-1">3. Prejemnik</div>
                        <div className="text-[9px] text-gray-600 whitespace-pre-wrap break-words min-h-[40px]">{formData.consignee || <span className="text-gray-300 italic">Vnesite prejemnika v obrazec</span>}</div>
                      </div>
                    </div>
                    {/* Row 2 */}
                    <div className="flex border-b border-gray-300">
                      <div className="flex-1 min-w-0 p-2 sm:p-3 border-r border-gray-300">
                        <div className="text-[7px] font-black text-gray-500 uppercase tracking-wider mb-0.5">4. Kraj razklada</div>
                        <div className="text-[9px] text-gray-600 break-words">{formData.delivery || <span className="text-gray-300 italic">—</span>}</div>
                      </div>
                      <div className="flex-1 min-w-0 p-2 sm:p-3 border-r border-gray-300">
                        <div className="text-[7px] font-black text-gray-500 uppercase tracking-wider mb-0.5">17. Prevoznik</div>
                        <div className="text-[9px] text-gray-600 whitespace-pre-wrap break-words">{formData.carrier || <span className="text-gray-300 italic">—</span>}</div>
                      </div>
                      <div className="flex-1 min-w-0 p-2 sm:p-3">
                        <div className="text-[7px] font-black text-gray-500 uppercase tracking-wider mb-0.5">Tablica / Datum</div>
                        <div className="text-[9px] text-gray-700 font-bold break-words">{formData.plate || '—'}</div>
                        <div className="text-[9px] text-gray-500">{formData.date}</div>
                      </div>
                    </div>
                    {/* Goods table */}
                    <div className="border-b border-gray-300">
                      <div className="grid grid-cols-5 bg-gray-100 border-b border-gray-300">
                        {['Oznake in št.','Opis blaga','Kol. / Enota','Teža (kg)','Oznaka HS'].map(h => (
                          <div key={h} className="p-1.5 text-[7px] font-black text-gray-500 uppercase border-r border-gray-300 last:border-r-0 truncate">{h}</div>
                        ))}
                      </div>
                      {goods.length === 0 ? (
                        Array.from({length:3}).map((_,i) => (
                          <div key={i} className="grid grid-cols-5 border-t border-gray-100">
                            {[0,1,2,3,4].map(j => (
                              <div key={j} className="p-2 h-7 border-r border-dashed border-gray-100 last:border-r-0 text-[8px] text-gray-200">—</div>
                            ))}
                          </div>
                        ))
                      ) : goods.slice(0,8).map(item => (
                        <div key={item.id} className="grid grid-cols-5 border-t border-gray-100">
                          <div className="p-1.5 text-[8px] text-gray-600 border-r border-gray-200 truncate">{item.marks||'—'}</div>
                          <div className="p-1.5 text-[8px] text-gray-700 font-semibold border-r border-gray-200 truncate">{item.description}</div>
                          <div className="p-1.5 text-[8px] text-gray-600 border-r border-gray-200 truncate">{item.quantity} {GOODS_UNITS.find(u => u.value === item.unit)?.label ?? item.unit}</div>
                          <div className="p-1.5 text-[8px] text-gray-600 border-r border-gray-200 truncate">{item.weight} kg</div>
                          <div className="p-1.5 text-[8px] text-gray-500 truncate">{item.hsCode||'—'}</div>
                        </div>
                      ))}
                      {goods.length > 8 && (
                        <div className="p-2 text-[8px] text-gray-400 text-center border-t border-dashed border-gray-200">+ še {goods.length-8} postavk</div>
                      )}
                    </div>
                    {/* Totals row */}
                    <div className="flex border-b border-gray-300 bg-gray-50">
                      <div className="flex-1 p-2 border-r border-gray-300 text-[7px] text-gray-500 font-bold uppercase">Skupaj postavk: {goods.length}</div>
                      <div className="flex-1 p-2 border-r border-gray-300 text-[7px] text-gray-500 font-bold uppercase">Skupaj teža: {goods.reduce((s,g)=>s+(g.weight||0),0).toFixed(1)} kg</div>
                      <div className="flex-1 p-2"/>
                    </div>
                    {/* Signatures */}
                    <div className="flex">
                      {['Podpis in žig pošiljatelja','Podpis in žig prevoznika','Podpis prejemnika'].map(s => (
                        <div key={s} className="flex-1 min-w-0 p-2 sm:p-3 border-r border-gray-200 last:border-r-0">
                          <div className="text-[7px] font-bold text-gray-400 uppercase mb-2">{s}</div>
                          <div className="h-12 border border-dashed border-gray-200 rounded"/>
                        </div>
                      ))}
                    </div>
                  </div>
                  
                  <div className="mt-6 flex flex-col items-center gap-4 max-w-full">
                    {isTenantArchiveReady && pdfReadyToSave && !isSavedToHistory && (
                      <button 
                        onClick={handleSaveToHistory}
                        disabled={isSavingToHistory}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-8 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-xl shadow-emerald-500/20 animate-bounce active:scale-95 transition disabled:opacity-60"
                      >
                        <Save className="w-5 h-5" /> {isSavingToHistory ? 'Shranjevanje …' : 'Shrani v zgodovino'}
                      </button>
                    )}

                    {isSavedToHistory && (
                      <div role="status" aria-live="polite" className="flex items-center gap-2 text-emerald-500 font-bold bg-emerald-500/10 px-4 py-2 rounded-xl border border-emerald-500/20">
                        <Check className="w-4 h-4" /> Shranjeno v zgodovino
                      </div>
                    )}

                    <div className="flex items-center gap-2 bg-white/5 backdrop-blur-md px-4 sm:px-5 py-2.5 rounded-2xl sm:rounded-full border border-white/10 shadow-xl max-w-full">
                      <p className="text-[11px] font-medium text-gray-400 text-center">← Izpolnite obrazec in izberite <span className="font-bold text-primary-500">Generiraj CMR</span> za pripravo PDF dokumenta</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 w-full max-w-[900px] flex flex-col items-center gap-4">
                    {isTenantArchiveReady && pdfReadyToSave && !isSavedToHistory && (
                      <button 
                        onClick={handleSaveToHistory}
                        disabled={isSavingToHistory}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-8 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-xl shadow-emerald-500/20 active:scale-95 transition disabled:opacity-60"
                      >
                        <Save className="w-5 h-5" /> {isSavingToHistory ? 'Shranjevanje …' : 'Shrani v zgodovino'}
                      </button>
                    )}
                    {!isTenantArchiveReady && generatedPdf && generatedPdfName && (
                      <a href={generatedPdf} download={generatedPdfName} className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-primary-600 px-6 py-3 font-bold text-white shadow-lg hover:bg-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2">
                        <Download className="h-5 w-5" /> Prenesi PDF
                      </a>
                    )}
                  <iframe src={generatedPdf || undefined} className="min-h-[480px] lg:min-h-0 flex-1 w-full rounded-2xl shadow-[0_40px_100px_rgba(0,0,0,0.5)] bg-white border border-gray-300 dark:border-slate-800"/>
                  <button onClick={() => {
                    if (generatedPdf) objectUrlsRef.current.revoke(generatedPdf);
                    setGeneratedPdf(null);
                    setGeneratedPdfName(null);
                    setPdfReadyToSave(null);
                    setIsSavedToHistory(false);
                  }} className="text-xs font-bold text-gray-500 hover:text-white transition uppercase tracking-widest">Zapri predogled</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ TAB: TEMPLATES ═══ */}
        {activeTab === 'templates' && (
          <div className={`flex-1 overflow-y-auto p-4 sm:p-8 ${isDark ? 'bg-slate-950' : 'bg-slate-50'}`}>

            {/* Standard templates */}
            <h2 className="text-xl font-black mb-2 flex items-center gap-2"><Copy className="w-5 h-5 text-primary-500"/> Predloge relacij</h2>
            <p className={`text-xs mb-5 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>S predlogami hitro izpolnite običajne relacije. Izberite kartico, da podatke prenesete v obrazec.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-10">
              {Object.keys(templates).length === 0 && (
                <div className={`col-span-full text-center py-10 rounded-xl border-2 border-dashed text-sm ${isDark ? 'border-slate-700 text-slate-500' : 'border-gray-200 text-gray-400'}`}>Še ni shranjenih predlog relacij.</div>
              )}
              {Object.keys(templates).map(k => (
                <div key={k}
                  onClick={() => applyTemplate(k)}
                  className={`group rounded-xl p-5 border cursor-pointer shadow-sm hover:shadow-md transition-all ${isDark ? 'bg-slate-800 border-slate-700 hover:border-primary-600' : 'bg-white border-gray-200 hover:border-primary-400'}`}>
                  <div className="flex justify-between items-start">
                    <div className="flex-1 min-w-0">
                      <h3 className={`font-bold truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>{templateDisplayName(k)}</h3>
                      <span className={`inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full font-bold ${isDark ? 'bg-slate-700 text-slate-300' : 'bg-gray-100 text-gray-500'}`}>{templates[k].country || 'Po meri'}</span>
                    </div>
                    <button onClick={e => { e.stopPropagation(); const next = {...templates}; delete next[k]; setTemplates(next); }}
                      className="text-gray-300 hover:text-red-500 transition opacity-0 group-hover:opacity-100 ml-2 shrink-0">
                      <X className="w-4 h-4"/>
                    </button>
                  </div>
                  <p className={`text-xs mt-3 line-clamp-2 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>{templateDisplayConsignee(k, templates[k].consignee) || <span className="italic">Prejemnik ni določen</span>}</p>
                  <div className={`mt-3 text-[10px] font-bold flex items-center gap-1 transition group-hover:text-primary-500 ${isDark ? 'text-slate-500' : 'text-gray-400'}`}>
                    <Check className="w-3 h-3"/> Kliknite za uporabo
                  </div>
                </div>
              ))}
            </div>

            {/* Custom CMR Templates */}
            <h2 className="text-xl font-black mb-2 flex items-center gap-2"><Pencil className="w-5 h-5 text-primary-500"/> Predloge CMR po meri</h2>
            <p className={`text-xs mb-5 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>Naložite skeniran obrazec CMR v PDF-ju in označite položaj posameznih podatkov. Uporabno pri matričnih tiskalnikih in vnaprej natisnjenih obrazcih CMR.</p>

            {editingTemplateId ? (
              /* ─ Field editor ─ */
              <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200'}`}>
                <div className={`border-b px-5 py-3 flex items-center justify-between ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-gray-50 border-gray-200'}`}>
                  <span className="font-bold text-sm">Urejanje: {customCmrTemplates.find(t=>t.id===editingTemplateId)?.name}</span>
                  <div className="flex items-center gap-2">
                    <button onClick={saveTemplateFields} className="flex items-center gap-1.5 bg-primary-600 hover:bg-primary-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition">
                      <Save className="w-3.5 h-3.5"/> Shrani polja
                    </button>
                    <button onClick={() => setEditingTemplateId(null)} className="text-gray-400 hover:text-gray-700 transition p-1"><X className="w-4 h-4"/></button>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-0 overflow-hidden md:h-[840px]">
                  {/* Left: Add field control */}
                  <div className={`w-full md:w-64 border-b md:border-b-0 md:border-r p-4 overflow-y-auto shrink-0 ${isDark ? 'border-slate-700' : 'border-gray-200'}`}>
                    <p className={`text-[10px] font-black uppercase mb-3 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>Dodaj polje</p>
                    <div className="space-y-1.5 mb-4">
                      <label className="label-xs">Vrsta polja</label>
                      <select value={pendingFieldKey} onChange={e=>setPendingFieldKey(e.target.value)} className="input-field text-xs">
                        {TEMPLATE_FIELD_KEYS.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </div>
                    <p className={`text-[10px] mb-4 ${isDark ? 'text-slate-500' : 'text-gray-400'}`}>Na PDF-ju v desnem delu narišite pravokotnik za položaj polja.</p>

                    <p className={`text-[10px] font-black uppercase mb-2 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>Dodana polja ({editFields.length})</p>
                    <div className="space-y-1">
                      {editFields.map(f => (
                        <div key={f.id} className={`flex items-center justify-between px-2 py-1.5 rounded-lg ${isDark ? 'bg-slate-800' : 'bg-gray-50'}`}>
                          <span className="text-[10px] font-bold text-emerald-600">{f.name}</span>
                          <button onClick={() => setEditFields(prev => prev.filter(x=>x.id!==f.id))} className="text-gray-300 hover:text-red-500"><X className="w-3 h-3"/></button>
                        </div>
                      ))}
                    </div>

                    {pendingRect && (
                      <div className="mt-4 bg-amber-50 border border-amber-200 rounded-lg p-3">
                        <p className="text-[10px] font-bold text-amber-700 mb-2">Potrdite položaj polja?</p>
                        <div className="flex gap-2">
                          <button onClick={() => {
                            const fieldDef = TEMPLATE_FIELD_KEYS.find(f=>f.key===pendingFieldKey);
                            const newField: TemplateField = {
                              id: Date.now().toString(), name: fieldDef?.label||pendingFieldKey,
                              fieldKey: pendingFieldKey, x: pendingRect.x, y: pendingRect.y, fontSize: 9
                            };
                            (newField as any).w = pendingRect.w; (newField as any).h = pendingRect.h;
                            setEditFields(prev=>[...prev, newField]);
                            setPendingRect(null);
                          }} className="bg-emerald-600 text-white px-2 py-1 rounded text-xs font-bold flex items-center gap-1"><Check className="w-3 h-3"/> Dodaj polje</button>
                          <button onClick={()=>setPendingRect(null)} className={`px-2 py-1 rounded text-xs font-bold ${isDark ? 'bg-slate-700 text-slate-200' : 'bg-gray-200 text-gray-700'}`}>Prekliči</button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Canvas + PDF */}
                  <div className={`flex-1 overflow-auto relative ${isDark ? 'bg-slate-950' : 'bg-gray-100'}`}>
                    <div className="relative inline-block" style={{width:595, height:840}}>
                      {templateBlobUrl && (
                        <iframe src={templateBlobUrl} style={{width:595,height:840,border:'none',display:'block',pointerEvents:'none'}}/>
                      )}
                      {!templateBlobUrl && (
                        <div className={`absolute inset-0 flex items-center justify-center ${isDark ? 'bg-slate-900 text-slate-400' : 'bg-white text-gray-400'}`}>
                          <p className="text-sm">PDF predloga ni naložena.</p>
                        </div>
                      )}
                      <canvas
                        ref={canvasRef} width={595} height={840}
                        className="absolute top-0 left-0 cursor-crosshair"
                        style={{touchAction:'none'}}
                        onMouseDown={e=>{const p=canvasPos(e);setIsDrawing(true);setDrawStart(p);setCurrentRect(null);}}
                        onMouseMove={e=>{if(!isDrawing)return;const p=canvasPos(e);setCurrentRect({x:Math.min(drawStart.x,p.x),y:Math.min(drawStart.y,p.y),w:Math.abs(p.x-drawStart.x),h:Math.abs(p.y-drawStart.y)});}}
                        onMouseUp={e=>{
                          if(!isDrawing)return;setIsDrawing(false);
                          if(currentRect&&currentRect.w>8&&currentRect.h>8){
                            const c=canvasRef.current!;
                            setPendingRect({x:(currentRect.x/c.width)*100,y:(currentRect.y/c.height)*100,w:(currentRect.w/c.width)*100,h:(currentRect.h/c.height)*100});
                          }
                          setCurrentRect(null);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* ─ Template list ─ */
              <div>
                <label className="inline-flex items-center gap-2 bg-primary-600 hover:bg-primary-500 text-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition shadow-md mb-6">
                  <Upload className="w-4 h-4"/> Naloži skeniran obrazec CMR (PDF)
                  <input type="file" className="hidden" accept=".pdf" onChange={handleTemplatePdfUpload}/>
                </label>
                {customCmrTemplates.length === 0 && (
                  <div className={`text-center py-10 rounded-xl border-2 border-dashed text-sm ${isDark ? 'border-slate-700 text-slate-500' : 'border-gray-200 text-gray-400'}`}>Še ni predlog po meri. Zgoraj naložite skeniran CMR v PDF-ju.</div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {customCmrTemplates.map(t => (
                    <div key={t.id} className={`border rounded-xl p-4 shadow-sm ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-gray-200'}`}>
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-gray-900'}`}>{t.name}</h3>
                          <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>{t.fields.length} dodanih polj</p>
                        </div>
                        <button onClick={()=>setCustomCmrTemplates(prev=>prev.filter(x=>x.id!==t.id))} className="text-gray-300 hover:text-red-500"><X className="w-4 h-4"/></button>
                      </div>
                      <button onClick={()=>{setEditingTemplateId(t.id);setEditFields(t.fields);}} className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1">
                        <Pencil className="w-3 h-3"/> Uredi položaje polj
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ TAB: SETTINGS ═══ */}
        {activeTab === 'settings' && (
          <div className={`flex-1 overflow-y-auto p-4 sm:p-8 ${isDark ? 'bg-slate-950' : 'bg-slate-50'}`}>
            <h2 className="text-xl font-black mb-6 flex items-center gap-2"><Settings className="w-5 h-5 text-primary-500"/> Nastavitve in CMR operaterji</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

              {/* Users */}
              <div className={`rounded-2xl p-5 border shadow-sm ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-gray-200'}`}>
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center"><Users className="w-4 h-4"/></div>
                  <h3 className={`font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>CMR operaterji</h3>
                </div>
                <CmrOperatorSetupForm onAdd={() => {
                    const ni = document.getElementById('cmr-operator-name') as HTMLInputElement;
                    const ii = document.getElementById('cmr-operator-initials') as HTMLInputElement;
                    if(ni.value && ii.value){const nu={id:Date.now().toString(),name:ni.value,initials:ii.value.toUpperCase(),nextCmr:1};setUsers(u=>[...u,nu]);setCurrentUser(nu);ni.value='';ii.value='';}
                  }} />
                <div className={`space-y-2 border-t pt-3 ${isDark ? 'border-slate-700' : 'border-gray-100'}`}>
                  {users.length === 0 && (
                    <p className={`text-xs text-center py-3 ${isDark ? 'text-slate-500' : 'text-gray-400'}`}>Še ni dodanega CMR operaterja. Vnesite ime in inicialke zgoraj.</p>
                  )}
                  {users.map(u => (
                    <div key={u.id}
                      className={`flex justify-between items-center p-2.5 rounded-lg cursor-pointer transition border ${
                        currentUser?.id===u.id
                          ? 'bg-primary-50 border-primary-200 text-primary-700'
                          : isDark ? 'bg-slate-900 border-slate-700 hover:bg-slate-800 text-white' : 'bg-gray-50 border-transparent hover:bg-gray-100 text-gray-800'
                      }`}
                      onClick={() => {setCurrentUser(u);setFormData(p=>({...p,startCmr:u.nextCmr}));}}>
                      <div>
                        <p className="font-bold text-sm">{u.name}</p>
                        <p className={`text-[10px] font-mono ${isDark && currentUser?.id!==u.id ? 'text-slate-400' : 'text-gray-500'}`}>Inicialke: {u.initials} | Naslednji CMR: {u.nextCmr}</p>
                      </div>
                      <button onClick={e=>{e.stopPropagation();setUsers(prev=>prev.filter(x=>x.id!==u.id));if(currentUser?.id===u.id)setCurrentUser(null);}} className="text-gray-300 hover:text-red-500 transition"><Trash2 className="w-3.5 h-3.5"/></button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Branding */}
              <div className={`rounded-2xl p-5 border shadow-sm ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-gray-200'}`}>
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center"><FileText className="w-4 h-4"/></div>
                  <h3 className={`font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>Podoba podjetja</h3>
                </div>
                {(['logo','sign'] as const).map(key => (
                  <div key={key} className="mb-4">
                    <label className="label-xs capitalize">{key === 'logo' ? 'Logotip podjetja' : 'Podpis'}</label>
                    {settings[key] ? (
                      <div className="relative inline-block">
                        <img src={settings[key]!} alt={key} className="h-16 border border-gray-200 rounded-lg object-contain bg-white p-1"/>
                        <button onClick={()=>setSettings(s=>({...s,[key]:null}))} className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center"><X className="w-3 h-3"/></button>
                      </div>
                    ) : (
                      <label className={`flex items-center gap-2 px-3 py-2 border-2 border-dashed rounded-lg cursor-pointer hover:border-primary-400 transition w-fit ${isDark ? 'border-slate-600' : 'border-gray-300'}`}>
                        <Upload className="w-4 h-4 text-gray-400"/>
                        <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>{key === 'logo' ? 'Naloži logotip' : 'Naloži podpis'} (PNG)</span>
                        <input type="file" className="hidden" accept="image/png,image/jpeg" onChange={e=>handleImageUpload(key,e)}/>
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ═══ TAB: HISTORY ═══ */}
        {activeTab === 'history' && (
          !isTenantArchiveReady ? (
            <div className={`flex-1 overflow-y-auto p-4 sm:p-8 ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
              <div className="mx-auto mt-8 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:mt-16 sm:p-8" role="status">
                <ShieldAlert className="mx-auto mb-4 h-8 w-8 text-primary-600" aria-hidden="true" />
                <h2 className="text-xl font-black">Prijava je potrebna</h2>
                <p className={`mt-2 text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Za ogled shranjenih CMR dokumentov se prijavite v svoje podjetje.
                </p>
                <a
                  href={crossAppUrl('workspaces', '/auth')}
                  className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2"
                >
                  Prijava
                </a>
              </div>
            </div>
          ) : (() => {
            const syncBadge = {
              synced: {
                label: 'Sinhronizirano s strežnikom',
                dot: 'bg-emerald-500',
                cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
              },
              syncing: {
                label: 'Sinhronizacija …',
                dot: 'bg-sky-500 animate-pulse',
                cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800',
              },
              offline: {
                label: 'Lokalni način',
                dot: 'bg-slate-400',
                cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
              },
              error: {
                label: 'Sinhronizacija ni dosegljiva',
                dot: 'bg-amber-500',
                cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
              },
              idle: {
                label: 'Lokalni način',
                dot: 'bg-slate-400',
                cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
              },
            }[syncStatus];

            return (
          <div className={`flex-1 overflow-y-auto p-4 sm:p-8 ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
            <div className="max-w-6xl mx-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-black flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary-500 text-white flex items-center justify-center shadow-lg shadow-primary-500/20">
                        <HistoryIcon className="w-5 h-5"/>
                      </div>
                      Zgodovina generiranja
                    </h2>
                    <span
                      role="status"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${syncBadge.cls}`}
                    >
                      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${syncBadge.dot}`} />
                      {syncBadge.label}
                    </span>
                    <button
                      type="button"
                      onClick={handleRefreshHistory}
                      disabled={syncStatus === 'syncing'}
                      title="Osveži zgodovino s strežnika"
                      aria-label="Osveži zgodovino s strežnika"
                      className="p-1.5 rounded-lg border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} aria-hidden="true" />
                    </button>
                  </div>
                  <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pregled in upravljanje z vsemi vašimi CMR dokumenti.</p>
                </div>
                
                <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
                  {selectedIds.length > 0 && (
                    <button 
                      onClick={downloadZip}
                      disabled={isZipping}
                      className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg shadow-indigo-500/20 transition disabled:opacity-50"
                      aria-label={`Prenesi ZIP z ${selectedIds.length} izbranimi CMR dokumenti`}
                      aria-busy={isZipping}
                    >
                      {isZipping ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <FileArchive className="w-4 h-4"/>}
                      Prenesi ZIP ({selectedIds.length})
                    </button>
                  )}

                  <div className="relative w-full sm:w-[300px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      ref={historySearchRef}
                      type="text" 
                      placeholder="Išči po št., destinaciji, uporabniku..." 
                      aria-label="Išči v zgodovini CMR"
                      value={historySearch}
                      onChange={e => setHistorySearch(e.target.value)}
                      className={`w-full pl-10 pr-4 py-2.5 rounded-xl text-xs font-medium border transition-all sm:w-[300px] outline-none focus:ring-2 focus:ring-primary-500/50 ${
                        isDark ? 'bg-slate-900 border-slate-800 text-white placeholder:text-slate-600' : 'bg-white border-gray-200 text-gray-900'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {syncNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <span>{syncNotice}</span>
                  <button
                    type="button"
                    onClick={() => setSyncNotice(null)}
                    aria-label="Zapri obvestilo o sinhronizaciji"
                    className="shrink-0 rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className={`rounded-2xl shadow-xl border overflow-hidden ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-gray-100'}`}>
                <div className="overflow-x-auto" tabIndex={0} aria-label="Tabela zgodovine CMR">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className={`uppercase font-bold tracking-wider ${isDark ? 'bg-slate-800/50 text-slate-400 border-b border-slate-800' : 'bg-gray-50 text-gray-500 border-b border-gray-100'}`}>
                    <tr>
                      <th className="p-4 w-10">
                        <input 
                          type="checkbox" 
                          aria-label="Izberi vse prikazane CMR dokumente"
                          className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          checked={selectedIds.length === filteredHistory.length && filteredHistory.length > 0}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedIds(filteredHistory.map(h => h.id));
                            else setSelectedIds([]);
                          }}
                        />
                      </th>
                      <th className="p-4">Datum</th>
                      <th className="p-4">Uporabnik</th>
                      <th className="p-4">CMR Št.</th>
                      <th className="p-4">Tip</th>
                      <th className="p-4">Destinacija</th>
                      <th className="p-4">Shramba</th>
                      <th className="p-4 text-right">Akcije</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-gray-50'}`}>
                    {filteredHistory.length === 0 ? (
                      <tr><td colSpan={8} className={`p-8 text-center text-sm sm:p-16 ${isDark ? 'text-slate-400' : 'text-gray-500'}`}>
                        {history.length === 0 ? (
                          <><strong className="block">Ni shranjenih CMR dokumentov.</strong><span className="mt-1 block">Ustvarite CMR in ga shranite v zgodovino.</span></>
                        ) : 'Ni ujemajočih zapisov.'}
                      </td></tr>
                    ) : filteredHistory.map((h, i) => {
                      const isServerBacked = h.storageSource === 'server' || Boolean(h.serverId);
                      return (
                      <tr key={h.id || i} className={`group transition ${isDark ? 'hover:bg-slate-800/40' : 'hover:bg-gray-50/50'}`}>
                        <td className="p-4">
                          <input 
                            type="checkbox" 
                            aria-label={`Izberi CMR dokument ${h.id}`}
                            className="rounded border-gray-300 dark:border-slate-700 bg-transparent text-primary-600 focus:ring-primary-500"
                            checked={selectedIds.includes(h.id)}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedIds(prev => [...prev, h.id]);
                              else setSelectedIds(prev => prev.filter(x => x !== h.id));
                            }}
                          />
                        </td>
                        <td className={`p-4 font-medium ${isDark ? 'text-slate-400' : 'text-gray-600'}`}>{new Date(h.date).toLocaleDateString()}</td>
                        <td className={`p-4`}>
                          <div className="flex items-center gap-2">
                             <div className="w-6 h-6 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center text-[10px] font-bold uppercase">{(h.user || 'O').charAt(0)}</div>
                             <span className="font-bold">{h.user}</span>
                          </div>
                        </td>
                        <td className="p-4 font-mono font-bold text-primary-500">#{h.id}</td>
                        <td className="p-4">
                           <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                             h.cargoType === 'adr' ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' :
                             h.cargoType === 'frigo' ? 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400' :
                             'bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-slate-400'
                           }`}>
                             {CARGO_TYPES.find(cargo => cargo.type === h.cargoType)?.label ?? CARGO_TYPES[0].label}
                           </span>
                        </td>
                        <td className={`p-4 truncate max-w-[200px] font-medium ${isDark ? 'text-slate-400' : 'text-gray-600'}`}>{h.dest}</td>
                        <td className="p-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isServerBacked
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800/70'
                                : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {isServerBacked ? (
                              <><Cloud className="w-3 h-3" aria-hidden="true" /> Strežnik</>
                            ) : (
                              <><HardDrive className="w-3 h-3" aria-hidden="true" /> Lokalno</>
                            )}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            <button 
                              title="Prenesi PDF"
                              aria-label={`Prenesi PDF za CMR ${h.id}`}
                              onClick={() => downloadHistoryPdf(h.id)}
                              className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 transition shadow-sm">
                              <Download className="w-3.5 h-3.5"/>
                            </button>
                            <button 
                              title="Izbriši zapis"
                              aria-label={`Izbriši zapis CMR ${h.id}`}
                              onClick={event => openDeleteModal(h.id, event.currentTarget)}
                              className="p-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 transition shadow-sm">
                              <Trash2 className="w-3.5 h-3.5"/>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
                </div>
              </div>
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteModal && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in text-center">
                <div
                  ref={deleteDialogRef}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="cmr-delete-dialog-title"
                  tabIndex={-1}
                  className={`w-full max-w-md rounded-3xl p-8 shadow-2xl scale-in ${isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}`}
                >
                  <div className="w-16 h-16 rounded-2xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-6 shadow-lg">
                    <ShieldAlert className="w-8 h-8" />
                  </div>
                  <h3 id="cmr-delete-dialog-title" className="text-xl font-black mb-2 uppercase">Varnostno potrjevanje</h3>
                  <p className={`text-sm mb-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Ali ste prepričani, da želite dokončno izbrisati CMR dokument zapisa <b>#{deleteTargetId}</b>? Te akcije ni mogoče razveljaviti.
                  </p>
                  
                  <div className="mb-6 bg-slate-100 dark:bg-slate-800 rounded-2xl p-4">
                    <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Prepišite varnostno kodo:</p>
                    <div className="text-3xl font-black tracking-[0.5em] text-primary-500 select-none mb-3 font-mono">{deleteCode}</div>
                    <label htmlFor="cmr-delete-code" className="sr-only">Vnesite varnostno kodo</label>
                    <input
                      ref={deleteInputRef}
                      id="cmr-delete-code"
                      type="text" 
                      maxLength={6}
                      value={deleteInput}
                      onChange={e => setDeleteInput(e.target.value)}
                      placeholder="Vnesite 6 mest"
                      className={`w-full text-center py-3 rounded-xl font-mono text-xl font-bold border outline-none focus:ring-2 focus:ring-red-500 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 transition ${deleteInput === deleteCode ? 'border-emerald-500 ring-emerald-500 text-emerald-500' : ''}`}
                    />
                  </div>

                  <div className="flex flex-col gap-3">
                    <button 
                      onClick={confirmDelete}
                      disabled={deleteInput !== deleteCode || isDeleting}
                      className="w-full py-4 rounded-xl bg-red-600 text-white font-black text-sm uppercase tracking-wider hover:bg-red-500 transition shadow-lg shadow-red-500/20 disabled:opacity-30 active:scale-95"
                    >
                      {isDeleting ? 'Brisanje …' : 'Potrdi Brisanje'}
                    </button>
                    <button 
                      onClick={() => {
                        setShowDeleteModal(false);
                        setDeleteTargetId(null);
                        window.requestAnimationFrame(() => deleteTriggerRef.current?.focus());
                      }}
                      className={`w-full py-3 rounded-xl font-bold text-sm uppercase tracking-wider transition ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                    >
                      Prekliči
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
            );
          })()
        )}

      </main>

    </div>
  );
}
