'use client';

import { useState, useEffect, type KeyboardEvent } from 'react';
import {
  User,
  Building2,
  Shield,
  FileText,
  Truck,
  Bell,
  CreditCard,
  UploadCloud,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  Filter,
  Trash2,
  Plus,
  X,
  ChevronRight,
} from 'lucide-react';
import {
  VxAvatar,
  VxBadge,
  VxButton,
  VxCard,
  VxEmptyState,
  VxIconButton,
  VxInput,
  VxSelect,
  VxSwitch,
} from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { fleetApi } from '@/lib/api/fleet.api';
import type { CreateFleetDriverInput, FleetDriver, FleetVehicle } from '@/lib/api/fleet.api';
import { getProfileSubscriptionView } from '@/lib/billing/profileSubscription';

const TABS = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'fleet', label: 'Fleet', icon: Truck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'subscription', label: 'Subscription', icon: CreditCard },
] as const;

type ProfileDoc = {
  id: string;
  document_type: string;
  license_plate?: string;
  driver_name?: string;
  created_at: string;
  file_url: string;
};

function VerificationBadge({ status }: { status: string }) {
  const map: Record<string, { tone: string; label: string }> = {
    pending: { tone: 'bg-vx-risk-a-bg text-vx-risk-a-fg', label: 'Pending Verification' },
    approved: { tone: 'bg-vx-risk-g-bg text-vx-risk-g-fg', label: 'Verified' },
    rejected: { tone: 'bg-vx-risk-r-bg text-vx-risk-r-fg', label: 'Rejected' },
  };
  const { tone, label } = map[status] ?? map.pending;
  return (
    <VxBadge className={`rounded-vx-full px-3 py-1 ${tone}`}>
      {label}
    </VxBadge>
  );
}

export default function ProfilePage() {
  const { user, token, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Overview
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneVal, setPhoneVal] = useState('');

  // Company
  const [companyName, setCompanyName] = useState('');
  const [companyVat, setCompanyVat] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyCity, setCompanyCity] = useState('');
  const [companyCountry, setCompanyCountry] = useState('');
  const [companyPostal, setCompanyPostal] = useState('');
  const [companyStatus, setCompanyStatus] = useState('pending');

  // Security
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [twoFAEnabled, setTwoFAEnabled] = useState(false);

  // Documents
  const [docs, setDocs] = useState<ProfileDoc[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docFilters, setDocFilters] = useState({ from: '', to: '', license_plate: '', doc_type: '' });

  // Fleet
  const [drivers, setDrivers] = useState<FleetDriver[]>([]);
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [fleetLoading, setFleetLoading] = useState(false);
  const [fleetLoaded, setFleetLoaded] = useState(false);
  const [fleetError, setFleetError] = useState<string | null>(null);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [newDriver, setNewDriver] = useState({ first_name: '', last_name: '', phone: '', email: '', license_number: '' });
  const [newVehicle, setNewVehicle] = useState({ license_plate: '', vehicle_type: '', max_weight_kg: '', max_volume_m3: '', max_pallets: '' });

  // Notifications
  const [notifEmail, setNotifEmail] = useState(true);
  const [notifWhatsapp, setNotifWhatsapp] = useState(false);
  const [notifFreq, setNotifFreq] = useState('instant');

  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
  const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  useEffect(() => {
    if (user) {
      setFirstName(user.first_name);
      setLastName(user.last_name);
      setTwoFAEnabled(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'company') fetchCompany();
    if (activeTab === 'documents') fetchDocuments();
    if (activeTab === 'fleet') fetchFleet();
    if (activeTab === 'notifications') fetchPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const fetchCompany = async () => {
    try {
      const res = await fetch(`${API}/api/profile/company`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setCompanyName(data.name || '');
        setCompanyVat(data.vat_number || '');
        setCompanyAddress(data.address || '');
        setCompanyCity(data.city || '');
        setCompanyCountry(data.country || '');
        setCompanyPostal(data.postal_code || '');
        setCompanyStatus(data.status || 'pending');
      }
    } catch { }
  };

  const fetchDocuments = async () => {
    setDocsLoading(true);
    try {
      const params = new URLSearchParams(Object.fromEntries(Object.entries(docFilters).filter(([, v]) => v)));
      const res = await fetch(`${API}/api/documents?${params}`, { headers: authHeaders });
      if (res.ok) setDocs(await res.json());
    } catch { } finally { setDocsLoading(false); }
  };

  const fetchFleet = async () => {
    setFleetLoading(true);
    setFleetError(null);
    try {
      const [nextDrivers, nextVehicles] = await Promise.all([
        fleetApi.listDrivers(),
        fleetApi.listVehicles(),
      ]);
      setDrivers(nextDrivers);
      setVehicles(nextVehicles);
      setFleetLoaded(true);
    } catch {
      setFleetError('We could not load your fleet. Check your connection and try again.');
    } finally {
      setFleetLoading(false);
    }
  };

  const fetchPreferences = async () => {
    try {
      const res = await fetch(`${API}/api/profile/preferences`, { headers: authHeaders });
      if (res.ok) {
        const d = await res.json();
        setNotifEmail(d.email_notifications ?? true);
        setNotifWhatsapp(d.whatsapp_notifications ?? false);
        setNotifFreq(d.notification_frequency ?? 'instant');
      }
    } catch { }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API}/api/profile`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ first_name: firstName, last_name: lastName, phone: phoneVal }),
      });
      if (res.ok) showMsg('success', 'Profile updated successfully!');
      else showMsg('error', 'Failed to update profile.');
    } catch { showMsg('error', 'Network error.'); } finally { setSaving(false); }
  };

  const saveCompany = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API}/api/profile/company`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          name: companyName,
          vat_number: companyVat,
          address: companyAddress,
          city: companyCity,
          country: companyCountry,
          postal_code: companyPostal,
        }),
      });
      if (res.ok) showMsg('success', 'Company details saved!');
      else showMsg('error', 'Failed to save company details.');
    } catch { showMsg('error', 'Network error.'); } finally { setSaving(false); }
  };

  const saveNotifications = async () => {
    setSaving(true);
    try {
      await fetch(`${API}/api/profile/preferences`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          email_notifications: notifEmail,
          whatsapp_notifications: notifWhatsapp,
          notification_frequency: notifFreq,
        }),
      });
      showMsg('success', 'Notification preferences saved!');
    } catch { showMsg('error', 'Network error.'); } finally { setSaving(false); }
  };

  const addDriver = async () => {
    try {
      const payload: CreateFleetDriverInput = {
        first_name: newDriver.first_name.trim(),
        last_name: newDriver.last_name.trim(),
        ...(newDriver.phone.trim() ? { phone: newDriver.phone.trim() } : {}),
        ...(newDriver.email.trim() ? { email: newDriver.email.trim() } : {}),
        ...(newDriver.license_number.trim() ? { license_number: newDriver.license_number.trim() } : {}),
      };
      await fleetApi.createDriver(payload);
      setShowAddDriver(false);
      setNewDriver({ first_name: '', last_name: '', phone: '', email: '', license_number: '' });
      void fetchFleet();
      showMsg('success', 'Driver added!');
    } catch (error) {
      showMsg('error', error instanceof Error ? error.message : 'Failed to add driver.');
    }
  };

  const removeDriver = async (id: string) => {
    try {
      await fleetApi.deleteDriver(id);
      void fetchFleet();
      showMsg('success', 'Driver removed.');
    } catch (error) {
      showMsg('error', error instanceof Error ? error.message : 'Failed to remove driver.');
    }
  };

  const addVehicle = async () => {
    try {
      await fleetApi.createVehicle({
        license_plate: newVehicle.license_plate.trim(),
        vehicle_type: newVehicle.vehicle_type.trim(),
        max_weight_kg: Number(newVehicle.max_weight_kg || 0),
        max_volume_m3: Number(newVehicle.max_volume_m3 || 0),
        max_pallets: Number(newVehicle.max_pallets || 0),
      });
      setShowAddVehicle(false);
      setNewVehicle({ license_plate: '', vehicle_type: '', max_weight_kg: '', max_volume_m3: '', max_pallets: '' });
      void fetchFleet();
      showMsg('success', 'Vehicle added!');
    } catch (error) {
      showMsg('error', error instanceof Error ? error.message : 'Failed to add vehicle.');
    }
  };

  const removeVehicle = async (id: string) => {
    try {
      await fleetApi.deleteVehicle(id);
      void fetchFleet();
      showMsg('success', 'Vehicle removed.');
    } catch (error) {
      showMsg('error', error instanceof Error ? error.message : 'Failed to remove vehicle.');
    }
  };

  const visibleTabs = TABS.filter((t) => t.id !== 'fleet' || user?.role === 'carrier');

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIdx = (idx + 1) % visibleTabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = visibleTabs.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const nextId = visibleTabs[nextIdx].id;
    setActiveTab(nextId);
    window.requestAnimationFrame(() => document.getElementById(`profile-tab-${nextId}`)?.focus());
  };

  const roleBadgeClass = user?.role === 'carrier'
    ? 'bg-vx-st-assigned-bg text-vx-st-assigned-fg'
    : user?.role === 'shipper'
      ? 'bg-vx-accent-soft text-vx-ink'
      : 'bg-vx-risk-r-bg text-vx-risk-r-fg';

  const subscriptionView = getProfileSubscriptionView(user?.subscription ?? null);
  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'Account';
  const passwordMismatch = Boolean(newPassword && confirmPassword && newPassword !== confirmPassword);

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-7">
          <h1 className="text-vx-display font-semibold text-vx-ink">Profile &amp; Account</h1>
          <p className="mt-1 text-vx-body text-vx-ink-2">
            Manage your personal details, company verification, security, documents, and notification preferences.
          </p>
        </header>

        <div className="flex flex-col gap-8 lg:flex-row">
          {/* Sidebar */}
          <aside className="shrink-0 lg:w-64">
            <VxCard variant="raised" className="mb-4 flex flex-col items-center text-center">
              <div className="group relative mb-4 h-20 w-20 cursor-pointer">
                {user ? (
                  <VxAvatar
                    name={fullName}
                    size={40}
                    decorative
                    className="h-20 w-20 bg-vx-accent text-vx-accent-fg text-vx-display"
                  />
                ) : (
                  <span className="inline-flex h-20 w-20 items-center justify-center rounded-vx-full bg-vx-accent-soft text-vx-display font-semibold text-vx-ink">
                    ?
                  </span>
                )}
                <div className="absolute inset-0 flex items-center justify-center rounded-vx-full bg-vx-scrim opacity-0 transition-opacity group-hover:opacity-100">
                  <UploadCloud className="h-5 w-5 text-vx-accent-fg" aria-hidden="true" />
                </div>
              </div>
              <h2 className="text-vx-heading font-semibold text-vx-ink">
                {user?.first_name} {user?.last_name}
              </h2>
              <p className="mt-0.5 text-vx-label text-vx-ink-2">{user?.email}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {user?.role && (
                  <VxBadge className={`rounded-vx-full px-3 py-1 capitalize ${roleBadgeClass}`}>
                    {user.role}
                  </VxBadge>
                )}
                {user?.is_verified && (
                  <VxBadge className="rounded-vx-full bg-vx-risk-g-bg px-3 py-1 text-vx-risk-g-fg">
                    ✓ Verified
                  </VxBadge>
                )}
              </div>
            </VxCard>

            <VxCard variant="raised" padding="md" className="p-2">
              <nav role="tablist" aria-label="Profile sections" className="space-y-1">
                {visibleTabs.map((tab, idx) => {
                  const Icon = tab.icon;
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`profile-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={`profile-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(e) => onTabKeyDown(e, idx)}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-vx-md px-3 py-2 text-left text-vx-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent ${
                        selected
                          ? 'bg-vx-accent-soft text-vx-accent'
                          : 'text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{tab.label}</span>
                      {selected && <ChevronRight className="ml-auto h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </nav>
              <div className="mt-2 border-t border-vx-line pt-2">
                <VxButton
                  type="button"
                  variant="ghost"
                  onClick={logout}
                  leftIcon={<X className="h-4 w-4" />}
                  className="min-h-11 w-full justify-start text-vx-risk-r-fg hover:bg-vx-risk-r-bg"
                >
                  Sign Out
                </VxButton>
              </div>
            </VxCard>
          </aside>

          {/* Main Content */}
          <div className="min-w-0 flex-1">
            {msg && (
              <div
                role={msg.type === 'error' ? 'alert' : 'status'}
                className={`mb-6 flex items-center gap-3 rounded-vx-lg border px-4 py-3 text-vx-body ${
                  msg.type === 'success'
                    ? 'border-vx-line bg-vx-risk-g-bg text-vx-risk-g-fg'
                    : 'border-vx-danger bg-vx-risk-r-bg text-vx-risk-r-fg'
                }`}
              >
                {msg.type === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                )}
                <span>{msg.text}</span>
              </div>
            )}

            {/* ─── OVERVIEW TAB ─── */}
            {activeTab === 'overview' && (
              <section
                role="tabpanel"
                id="profile-panel-overview"
                aria-labelledby="profile-tab-overview"
                tabIndex={0}
              >
                <VxCard variant="raised" className="space-y-6">
                  <div className="border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <User className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Basic Information
                    </h2>
                    <p className="mt-1 text-vx-body text-vx-ink-2">
                      Update your personal information and contact details.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <VxInput
                      label="First name"
                      type="text"
                      size="lg"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                    />
                    <VxInput
                      label="Last name"
                      type="text"
                      size="lg"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                    />
                    <VxInput
                      label="Email address"
                      type="email"
                      size="lg"
                      value={user?.email || ''}
                      disabled
                      hint="Email changes require re-verification."
                    />
                    <VxInput
                      label="Phone number"
                      type="tel"
                      size="lg"
                      value={phoneVal}
                      onChange={(e) => setPhoneVal(e.target.value)}
                      placeholder="+386 41 ..."
                    />
                  </div>
                  <div className="flex justify-end pt-2">
                    <VxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      loading={saving}
                      onClick={saveProfile}
                      className="min-h-11 px-8"
                    >
                      Save Changes
                    </VxButton>
                  </div>
                </VxCard>
              </section>
            )}

            {/* ─── COMPANY TAB ─── */}
            {activeTab === 'company' && (
              <section
                role="tabpanel"
                id="profile-panel-company"
                aria-labelledby="profile-tab-company"
                tabIndex={0}
                className="space-y-6"
              >
                <VxCard variant="raised" className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vx-line pb-4">
                    <div>
                      <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                        <Building2 className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Company Details
                      </h2>
                      <p className="mt-1 text-vx-body text-vx-ink-2">
                        Your business registration and contact information.
                      </p>
                    </div>
                    <VerificationBadge status={companyStatus} />
                  </div>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <VxInput
                        label="Company name"
                        type="text"
                        size="lg"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                      />
                    </div>
                    <VxInput
                      label="VAT / Tax number"
                      type="text"
                      size="lg"
                      value={companyVat}
                      onChange={(e) => setCompanyVat(e.target.value)}
                      placeholder="SI12345678"
                    />
                    <VxInput
                      label="Postal code"
                      type="text"
                      size="lg"
                      value={companyPostal}
                      onChange={(e) => setCompanyPostal(e.target.value)}
                    />
                    <div className="sm:col-span-2">
                      <VxInput
                        label="Street address"
                        type="text"
                        size="lg"
                        value={companyAddress}
                        onChange={(e) => setCompanyAddress(e.target.value)}
                      />
                    </div>
                    <VxInput
                      label="City"
                      type="text"
                      size="lg"
                      value={companyCity}
                      onChange={(e) => setCompanyCity(e.target.value)}
                    />
                    <VxInput
                      label="Country"
                      type="text"
                      size="lg"
                      value={companyCountry}
                      onChange={(e) => setCompanyCountry(e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end pt-2">
                    <VxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      loading={saving}
                      onClick={saveCompany}
                      className="min-h-11 px-8"
                    >
                      Save Company
                    </VxButton>
                  </div>
                </VxCard>

                <VxCard variant="raised">
                  <h3 className="mb-2 text-vx-heading font-semibold text-vx-ink">Registration Documents</h3>
                  <p className="mb-5 text-vx-body text-vx-ink-2">
                    Upload your company registration certificate, trade license, or insurance documents (PDF or image).
                  </p>
                  <label className="flex h-36 w-full cursor-pointer flex-col items-center justify-center rounded-vx-lg border-2 border-dashed border-vx-line-strong bg-vx-surface-2 transition-colors hover:border-vx-accent hover:bg-vx-accent-soft">
                    <UploadCloud className="mb-2 h-8 w-8 text-vx-ink-3" aria-hidden="true" />
                    <span className="text-vx-body font-semibold text-vx-ink">Click to upload PDF or image</span>
                    <span className="mt-1 text-vx-label text-vx-ink-3">Max 10MB</span>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" />
                  </label>
                </VxCard>
              </section>
            )}

            {/* ─── SECURITY TAB ─── */}
            {activeTab === 'security' && (
              <section
                role="tabpanel"
                id="profile-panel-security"
                aria-labelledby="profile-tab-security"
                tabIndex={0}
                className="space-y-6"
              >
                <VxCard variant="raised" className="space-y-5">
                  <div className="border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <Shield className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Password
                    </h2>
                  </div>
                  <div className="relative">
                    <VxInput
                      label="Current password"
                      type={showPwd ? 'text' : 'password'}
                      size="lg"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="pr-11"
                    />
                    <button
                      type="button"
                      aria-label={showPwd ? 'Hide passwords' : 'Show passwords'}
                      onClick={() => setShowPwd(!showPwd)}
                      className="absolute right-2 top-7 inline-flex h-8 w-8 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                    >
                      {showPwd ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                  <VxInput
                    label="New password"
                    type={showPwd ? 'text' : 'password'}
                    size="lg"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <VxInput
                    label="Confirm new password"
                    type={showPwd ? 'text' : 'password'}
                    size="lg"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    error={passwordMismatch ? 'Passwords do not match.' : undefined}
                  />
                  <div className="flex justify-end">
                    <VxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      disabled={!currentPassword || !newPassword || newPassword !== confirmPassword}
                      className="min-h-11 px-8"
                    >
                      Update Password
                    </VxButton>
                  </div>
                </VxCard>

                <VxCard variant="raised" className="space-y-4">
                  <h2 className="border-b border-vx-line pb-4 text-vx-heading font-semibold text-vx-ink">
                    Two-Factor Authentication (2FA)
                  </h2>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-vx-body font-semibold text-vx-ink">Authenticator app</p>
                      <p className="mt-0.5 text-vx-label text-vx-ink-2">
                        Use Google Authenticator or Authy for enhanced security.
                      </p>
                    </div>
                    <VxSwitch
                      aria-label="Enable authenticator app two-factor authentication"
                      checked={twoFAEnabled}
                      onCheckedChange={setTwoFAEnabled}
                    />
                  </div>
                </VxCard>

                <VxCard variant="raised" className="space-y-4">
                  <h2 className="border-b border-vx-line pb-4 text-vx-heading font-semibold text-vx-ink">
                    Active Sessions
                  </h2>
                  <div className="flex items-center justify-between rounded-vx-md border border-vx-line bg-vx-surface-2 p-3">
                    <div>
                      <p className="text-vx-body font-semibold text-vx-ink">Current session</p>
                      <p className="mt-0.5 text-vx-label text-vx-ink-2">Windows • Chrome • Ljubljana, SI</p>
                    </div>
                    <VxBadge className="rounded-vx-full bg-vx-risk-g-bg px-2.5 py-1 text-vx-risk-g-fg">
                      Active
                    </VxBadge>
                  </div>
                  <VxButton type="button" variant="ghost" className="text-vx-risk-r-fg hover:bg-vx-risk-r-bg">
                    Log out all other sessions
                  </VxButton>
                </VxCard>

                <VxCard variant="raised" className="border-vx-danger">
                  <h2 className="mb-2 text-vx-heading font-semibold text-vx-risk-r-fg">Danger Zone</h2>
                  <p className="mb-4 text-vx-body text-vx-ink-2">
                    Permanently delete your account and all associated data. This action cannot be undone.
                  </p>
                  <VxButton type="button" variant="danger" size="md">
                    Request Account Deletion
                  </VxButton>
                </VxCard>
              </section>
            )}

            {/* ─── DOCUMENTS TAB ─── */}
            {activeTab === 'documents' && (
              <section
                role="tabpanel"
                id="profile-panel-documents"
                aria-labelledby="profile-tab-documents"
                tabIndex={0}
              >
                <VxCard variant="raised" className="space-y-6">
                  <div className="border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <FileText className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Documents &amp; e-CMR
                    </h2>
                    <p className="mt-1 text-vx-body text-vx-ink-2">
                      View and download your transport documents.
                    </p>
                  </div>

                  {/* Filters */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                    <VxInput
                      label="From date"
                      type="date"
                      size="md"
                      value={docFilters.from}
                      onChange={(e) => setDocFilters((f) => ({ ...f, from: e.target.value }))}
                    />
                    <VxInput
                      label="To date"
                      type="date"
                      size="md"
                      value={docFilters.to}
                      onChange={(e) => setDocFilters((f) => ({ ...f, to: e.target.value }))}
                    />
                    <VxInput
                      label="License plate"
                      type="text"
                      size="md"
                      placeholder="e.g. LJ1234"
                      value={docFilters.license_plate}
                      onChange={(e) => setDocFilters((f) => ({ ...f, license_plate: e.target.value }))}
                    />
                    <VxSelect
                      label="Type"
                      size="md"
                      value={docFilters.doc_type}
                      onChange={(e) => setDocFilters((f) => ({ ...f, doc_type: e.target.value }))}
                    >
                      <option value="">All types</option>
                      <option value="cmr">CMR</option>
                      <option value="invoice">Invoice</option>
                      <option value="proof_of_delivery">Proof of Delivery</option>
                    </VxSelect>
                  </div>
                  <div>
                    <VxButton
                      type="button"
                      variant="secondary"
                      size="md"
                      leftIcon={<Filter className="h-4 w-4" />}
                      onClick={fetchDocuments}
                    >
                      Apply Filters
                    </VxButton>
                  </div>

                  {docsLoading ? (
                    <div role="status" className="flex items-center justify-center gap-2 py-12 text-vx-body text-vx-ink-2">
                      <Loader2 className="h-6 w-6 animate-vx-spin text-vx-accent" aria-hidden="true" />
                      <span>Loading documents…</span>
                    </div>
                  ) : docs.length === 0 ? (
                    <VxEmptyState
                      variant="empty"
                      headingAs="h3"
                      icon={<FileText className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
                      title="No matching documents"
                      body="No documents found matching your filters."
                    />
                  ) : (
                    <div className="space-y-2">
                      {docs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-4 rounded-vx-md border border-vx-line bg-vx-surface-2 p-4 transition-colors hover:border-vx-line-strong"
                        >
                          <div className="min-w-0">
                            <p className="text-vx-body font-semibold capitalize text-vx-ink">{doc.document_type}</p>
                            <p className="mt-0.5 text-vx-label text-vx-ink-2">
                              {doc.license_plate} • {doc.driver_name} • {new Date(doc.created_at).toLocaleDateString()}
                            </p>
                          </div>
                          <a
                            href={`${API}${doc.file_url}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-vx-md px-3 text-vx-label font-semibold text-vx-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" /> PDF
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </VxCard>
              </section>
            )}

            {/* ─── FLEET TAB (Carrier only) ─── */}
            {activeTab === 'fleet' && user?.role === 'carrier' && (
              <section
                role="tabpanel"
                id="profile-panel-fleet"
                aria-labelledby="profile-tab-fleet"
                tabIndex={0}
                className="space-y-6"
              >
                {fleetError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-vx-lg border border-vx-danger bg-vx-risk-r-bg px-4 py-3 text-vx-body text-vx-risk-r-fg"
                  >
                    <span>{fleetError}</span>
                    <VxButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={fetchFleet}
                      disabled={fleetLoading}
                    >
                      Retry fetch
                    </VxButton>
                  </div>
                )}

                {/* Drivers */}
                <VxCard variant="raised" className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <User className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Drivers
                    </h2>
                    <VxButton
                      type="button"
                      variant="secondary"
                      size="md"
                      leftIcon={<Plus className="h-4 w-4" />}
                      onClick={() => setShowAddDriver(true)}
                    >
                      Add Driver
                    </VxButton>
                  </div>

                  {fleetLoading ? (
                    <div role="status" className="flex items-center gap-2 py-4 text-vx-body text-vx-ink-2">
                      <Loader2 className="h-5 w-5 animate-vx-spin text-vx-accent" aria-hidden="true" />
                      <span>Loading drivers…</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {drivers.length === 0 && fleetLoaded && !fleetError && (
                        <VxEmptyState
                          variant="empty"
                          headingAs="h3"
                          className="py-8"
                          title="No drivers registered"
                          body="No drivers yet. Add your first driver above."
                        />
                      )}
                      {drivers.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-3 rounded-vx-md border border-vx-line bg-vx-surface-2 p-4"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <VxAvatar name={`${d.first_name} ${d.last_name}`} size={32} decorative />
                            <div className="min-w-0">
                              <p className="text-vx-body font-semibold text-vx-ink">
                                {d.first_name} {d.last_name}
                              </p>
                              <p className="text-vx-label text-vx-ink-2">
                                {d.phone} • {d.license_number || 'No license'}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <VxBadge
                              className={`rounded-vx-full px-2.5 py-1 capitalize ${
                                d.status === 'active'
                                  ? 'bg-vx-risk-g-bg text-vx-risk-g-fg'
                                  : 'bg-vx-surface text-vx-ink-2 border border-vx-line'
                              }`}
                            >
                              {d.status}
                            </VxBadge>
                            <VxIconButton
                              aria-label={`Remove driver ${d.first_name} ${d.last_name}`}
                              icon={<Trash2 className="h-4 w-4 text-vx-risk-r-fg" />}
                              onClick={() => removeDriver(d.id)}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {showAddDriver && (
                    <div className="space-y-4 rounded-vx-lg border border-vx-line bg-vx-surface-2 p-4">
                      <h3 className="text-vx-body font-semibold text-vx-ink">New Driver</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <VxInput
                          label="First name"
                          type="text"
                          size="md"
                          placeholder="First name"
                          value={newDriver.first_name}
                          onChange={(e) => setNewDriver((d) => ({ ...d, first_name: e.target.value }))}
                        />
                        <VxInput
                          label="Last name"
                          type="text"
                          size="md"
                          placeholder="Last name"
                          value={newDriver.last_name}
                          onChange={(e) => setNewDriver((d) => ({ ...d, last_name: e.target.value }))}
                        />
                        <VxInput
                          label="Phone"
                          type="tel"
                          size="md"
                          placeholder="Phone"
                          value={newDriver.phone}
                          onChange={(e) => setNewDriver((d) => ({ ...d, phone: e.target.value }))}
                        />
                        <VxInput
                          label="License number"
                          type="text"
                          size="md"
                          placeholder="License number"
                          value={newDriver.license_number}
                          onChange={(e) => setNewDriver((d) => ({ ...d, license_number: e.target.value }))}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <VxButton type="button" variant="primary" size="md" onClick={addDriver}>
                          Add driver
                        </VxButton>
                        <VxButton type="button" variant="ghost" size="md" onClick={() => setShowAddDriver(false)}>
                          Cancel
                        </VxButton>
                      </div>
                    </div>
                  )}
                </VxCard>

                {/* Vehicles */}
                <VxCard variant="raised" className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <Truck className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Trucks &amp; Trailers
                    </h2>
                    <VxButton
                      type="button"
                      variant="secondary"
                      size="md"
                      leftIcon={<Plus className="h-4 w-4" />}
                      onClick={() => setShowAddVehicle(true)}
                    >
                      Add Vehicle
                    </VxButton>
                  </div>

                  {fleetLoading ? (
                    <div role="status" className="flex items-center gap-2 py-4 text-vx-body text-vx-ink-2">
                      <Loader2 className="h-5 w-5 animate-vx-spin text-vx-accent" aria-hidden="true" />
                      <span>Loading vehicles…</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {vehicles.length === 0 && fleetLoaded && !fleetError && (
                        <VxEmptyState
                          variant="empty"
                          headingAs="h3"
                          className="py-8"
                          title="No vehicles registered"
                          body="No vehicles yet. Add your first truck above."
                        />
                      )}
                      {vehicles.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 rounded-vx-md border border-vx-line bg-vx-surface-2 p-4"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-vx-md bg-vx-st-assigned-bg text-vx-st-assigned-fg">
                              <Truck className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-mono text-vx-body font-semibold text-vx-ink">{v.license_plate}</p>
                              <p className="text-vx-label text-vx-ink-2">
                                {v.vehicle_type} • {v.max_weight_kg}kg • {v.max_pallets} pallets
                              </p>
                            </div>
                          </div>
                          <VxIconButton
                            aria-label={`Remove vehicle ${v.license_plate}`}
                            icon={<Trash2 className="h-4 w-4 text-vx-risk-r-fg" />}
                            onClick={() => removeVehicle(v.id)}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {showAddVehicle && (
                    <div className="space-y-4 rounded-vx-lg border border-vx-line bg-vx-surface-2 p-4">
                      <h3 className="text-vx-body font-semibold text-vx-ink">New Vehicle</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <VxInput
                          label="License plate"
                          type="text"
                          size="md"
                          placeholder="License plate"
                          value={newVehicle.license_plate}
                          onChange={(e) => setNewVehicle((v) => ({ ...v, license_plate: e.target.value }))}
                        />
                        <VxInput
                          label="Vehicle type"
                          type="text"
                          size="md"
                          placeholder="Type (e.g. Curtainsider)"
                          value={newVehicle.vehicle_type}
                          onChange={(e) => setNewVehicle((v) => ({ ...v, vehicle_type: e.target.value }))}
                        />
                        <VxInput
                          label="Max weight (kg)"
                          type="number"
                          size="md"
                          placeholder="Max weight (kg)"
                          value={newVehicle.max_weight_kg}
                          onChange={(e) => setNewVehicle((v) => ({ ...v, max_weight_kg: e.target.value }))}
                        />
                        <VxInput
                          label="Pallets"
                          type="number"
                          size="md"
                          placeholder="Pallets"
                          value={newVehicle.max_pallets}
                          onChange={(e) => setNewVehicle((v) => ({ ...v, max_pallets: e.target.value }))}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <VxButton type="button" variant="primary" size="md" onClick={addVehicle}>
                          Add vehicle
                        </VxButton>
                        <VxButton type="button" variant="ghost" size="md" onClick={() => setShowAddVehicle(false)}>
                          Cancel
                        </VxButton>
                      </div>
                    </div>
                  )}
                </VxCard>
              </section>
            )}

            {/* ─── NOTIFICATIONS TAB ─── */}
            {activeTab === 'notifications' && (
              <section
                role="tabpanel"
                id="profile-panel-notifications"
                aria-labelledby="profile-tab-notifications"
                tabIndex={0}
              >
                <VxCard variant="raised" className="space-y-6">
                  <div className="border-b border-vx-line pb-4">
                    <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                      <Bell className="h-5 w-5 text-vx-accent" aria-hidden="true" /> Notification Preferences
                    </h2>
                    <p className="mt-1 text-vx-body text-vx-ink-2">
                      Control how and when VECTRA contacts you.
                    </p>
                  </div>
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-4 border-b border-vx-line py-3">
                      <div>
                        <p className="text-vx-body font-semibold text-vx-ink">Email notifications</p>
                        <p className="mt-0.5 text-vx-label text-vx-ink-2">
                          Match alerts, booking confirmations, CMR updates
                        </p>
                      </div>
                      <VxSwitch
                        aria-label="Toggle email notifications"
                        checked={notifEmail}
                        onCheckedChange={setNotifEmail}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 border-b border-vx-line py-3">
                      <div>
                        <p className="text-vx-body font-semibold text-vx-ink">WhatsApp to drivers</p>
                        <p className="mt-0.5 text-vx-label text-vx-ink-2">
                          Send pickup details, addresses, and CMR links directly to drivers
                        </p>
                      </div>
                      <VxSwitch
                        aria-label="Toggle WhatsApp notifications to drivers"
                        checked={notifWhatsapp}
                        onCheckedChange={setNotifWhatsapp}
                      />
                    </div>
                    <div>
                      <p className="mb-3 text-vx-body font-semibold text-vx-ink">Notification frequency</p>
                      <div className="flex flex-wrap gap-3" role="group" aria-label="Notification frequency">
                        {(['instant', 'daily', 'weekly'] as const).map((freq) => {
                          const selected = notifFreq === freq;
                          return (
                            <button
                              key={freq}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setNotifFreq(freq)}
                              className={`min-h-11 rounded-vx-md border-2 px-5 py-2 text-vx-body font-semibold capitalize transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent ${
                                selected
                                  ? 'border-vx-accent bg-vx-accent-soft text-vx-ink'
                                  : 'border-vx-line-strong bg-vx-surface text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink'
                              }`}
                            >
                              {freq}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end pt-2">
                    <VxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      loading={saving}
                      onClick={saveNotifications}
                      className="min-h-11 px-8"
                    >
                      Save Preferences
                    </VxButton>
                  </div>
                </VxCard>
              </section>
            )}

            {/* ─── SUBSCRIPTION TAB ─── */}
            {activeTab === 'subscription' && (
              <section
                role="tabpanel"
                id="profile-panel-subscription"
                aria-labelledby="profile-tab-subscription"
                tabIndex={0}
                className="space-y-6"
              >
                <VxCard variant="raised" className="border-vx-accent bg-vx-accent-soft">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-vx-label font-semibold text-vx-ink-2">Current Plan</p>
                      <h2 className="mt-1 text-vx-display font-semibold text-vx-ink">
                        {subscriptionView.currentPlanLabel}
                      </h2>
                      {user?.subscription === 'active' && (
                        <p className="mt-1 text-vx-body text-vx-ink-2">
                          3% commission per matched transport (min €15)
                        </p>
                      )}
                      <p className="mt-1 text-vx-body text-vx-ink-2">
                        {subscriptionView.availabilityMessage}
                      </p>
                    </div>
                    <CreditCard className="h-12 w-12 text-vx-accent" aria-hidden="true" />
                  </div>
                </VxCard>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <VxCard
                    variant="raised"
                    className={
                      subscriptionView.currentPlan === 'subscriber'
                        ? 'border-2 border-vx-accent'
                        : undefined
                    }
                  >
                    {subscriptionView.currentPlan === 'subscriber' && (
                      <VxBadge variant="count" className="mb-4 rounded-vx-full px-3 py-1 uppercase">
                        Current Plan
                      </VxBadge>
                    )}
                    <h3 className="text-vx-heading font-semibold text-vx-ink">Subscriber</h3>
                    <div className="my-3 font-mono text-vx-display font-semibold text-vx-accent tabular-nums">3%</div>
                    <p className="mb-5 text-vx-body text-vx-ink-2">commission per transport</p>
                    <ul className="mb-6 space-y-2">
                      {['No advertisements', 'Full CMR & e-CMR access', 'Priority AI matching', 'WhatsApp driver alerts'].map((f) => (
                        <li key={f} className="flex items-center gap-2 text-vx-body text-vx-ink">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-vx-risk-g-fg" aria-hidden="true" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <VxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      disabled={subscriptionView.actions.subscriber.disabled}
                      title={subscriptionView.availabilityMessage}
                      className="min-h-11 w-full"
                    >
                      {subscriptionView.actions.subscriber.label}
                    </VxButton>
                  </VxCard>

                  <VxCard
                    variant="raised"
                    className={
                      subscriptionView.currentPlan === 'free'
                        ? 'border-2 border-vx-accent'
                        : undefined
                    }
                  >
                    {subscriptionView.currentPlan === 'free' && (
                      <VxBadge variant="count" className="mb-4 rounded-vx-full px-3 py-1 uppercase">
                        Current Plan
                      </VxBadge>
                    )}
                    <h3 className="text-vx-heading font-semibold text-vx-ink">Free Tier</h3>
                    <div className="my-3 font-mono text-vx-display font-semibold text-vx-ink-2 tabular-nums">6%</div>
                    <p className="mb-5 text-vx-body text-vx-ink-2">commission per transport</p>
                    <ul className="mb-6 space-y-2">
                      {['Ad-supported platform', 'Basic marketplace access', 'Standard matching'].map((f) => (
                        <li key={f} className="flex items-center gap-2 text-vx-body text-vx-ink-2">
                          <span className="h-4 w-4 shrink-0 rounded-vx-full border-2 border-vx-line-strong" aria-hidden="true" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <VxButton
                      type="button"
                      variant="secondary"
                      size="lg"
                      disabled={subscriptionView.actions.free.disabled}
                      title={subscriptionView.availabilityMessage}
                      className="min-h-11 w-full"
                    >
                      {subscriptionView.actions.free.label}
                    </VxButton>
                  </VxCard>
                </div>

                <VxCard variant="raised">
                  <h3 className="mb-2 text-vx-heading font-semibold text-vx-ink">Billing History</h3>
                  <VxEmptyState
                    variant="empty"
                    headingAs="h3"
                    className="py-6"
                    title="No billing history"
                    body="No payment history is available for this account yet."
                  />
                </VxCard>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
