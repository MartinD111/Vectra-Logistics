'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { VxButton, useT } from '@vectra/ui';
import { useAuth, UserRole } from '@/context/AuthContext';
import { AuthField } from '@/components/auth/AuthField';
import { AuthSplitScreen } from '@/components/auth/AuthSplitScreen';
import { AuthSsoButton } from '@/components/auth/AuthSsoButton';
import { mapAuthError } from '@/components/auth/authErrors';
import { resolvePostLogin } from '@/components/auth/postLogin';

type FormMode = 'login' | 'signup' | 'forgot' | 'verify' | 'reset';

const TITLE_KEY = {
  login: 'auth.login.title',
  signup: 'auth.signup.title',
  forgot: 'auth.forgot.title',
  verify: 'auth.verify.title',
  reset: 'auth.reset.title',
} as const;

const SUBTITLE_KEY = {
  login: 'auth.login.subtitle',
  signup: 'auth.signup.subtitle',
  forgot: 'auth.forgot.subtitle',
  verify: 'auth.verify.subtitle',
  reset: 'auth.reset.subtitle',
} as const;

const LINK_BTN = 'text-vx-label font-semibold text-vx-accent hover:underline';
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

function clearAuthTokenQuery(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.has('verifyToken') || url.searchParams.has('resetToken')) {
    url.searchParams.delete('verifyToken');
    url.searchParams.delete('resetToken');
    const search = url.searchParams.toString();
    window.history.replaceState(null, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`);
  }
}

export default function AuthPage() {
  const { t } = useT();
  const { login, signup, logout, user, isLoading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<FormMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Signup extra fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  // Multi-role: user can be both Carrier and Shipper
  const [isCarrier, setIsCarrier] = useState(true);
  const [isShipper, setIsShipper] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyVat, setCompanyVat] = useState('');
  const [companyCity, setCompanyCity] = useState('');
  const [companyCountry, setCompanyCountry] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Verify & reset token states
  const [verifying, setVerifying] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetDone, setResetDone] = useState(false);
  const verifyAttemptedRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasVerify = params.has('verifyToken');
    const rawVerify = params.get('verifyToken')?.trim() ?? '';
    const hasReset = params.has('resetToken');
    const rawReset = params.get('resetToken')?.trim() ?? '';

    if (hasVerify) {
      setMode('verify');
      setError('');
      setSuccess('');
      if (!rawVerify) {
        setVerifying(false);
        setError(tRef.current('auth.verify.invalidOrExpired'));
        return;
      }
      if (verifyAttemptedRef.current === rawVerify) return;
      verifyAttemptedRef.current = rawVerify;
      setVerifying(true);
      void (async () => {
        try {
          const res = await fetch(`${API_BASE}/api/auth/verify-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: rawVerify }),
          });
          if (!mountedRef.current) return;
          if (res.ok) {
            setSuccess(tRef.current('auth.verify.success'));
            clearAuthTokenQuery();
          } else if (res.status === 400) {
            setError(tRef.current('auth.verify.invalidOrExpired'));
          } else {
            setError(tRef.current('auth.verify.error'));
          }
        } catch (err) {
          if (!mountedRef.current) return;
          setError(err instanceof TypeError ? tRef.current('auth.error.network') : tRef.current('auth.verify.error'));
        } finally {
          if (mountedRef.current) setVerifying(false);
        }
      })();
      return;
    }

    if (hasReset) {
      setMode('reset');
      setError('');
      setSuccess('');
      setResetDone(false);
      if (!rawReset) {
        setResetToken('');
        setError(tRef.current('auth.reset.invalidOrExpired'));
      } else {
        setResetToken(rawReset);
      }
    }
  }, []);

  useEffect(() => {
    if (isLoading || !user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('verifyToken') || params.has('resetToken') || mode === 'verify' || mode === 'reset') {
      return;
    }
    const target = resolvePostLogin(params.get('next'));
    if (target.type === 'external') {
      window.location.href = target.url; // cross-app return (e.g. marketplace board)
    } else {
      router.replace(target.path);
    }
  }, [user, isLoading, router, mode]);

  const switchMode = (next: FormMode) => {
    if (next !== 'verify' && next !== 'reset') {
      clearAuthTokenQuery();
    }
    setMode(next);
    setError('');
    setSuccess('');
    setPassword('');
    setNewPassword('');
    setConfirmPassword('');
    if (next !== 'reset') {
      setResetDone(false);
    }
  };

  const showMapped = (err: unknown) => {
    const mapped = mapAuthError(err, mode === 'login' || mode === 'signup' ? mode : 'forgot');
    setError(mapped.kind === 'key' ? t(mapped.key) : mapped.message);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      // Redirect is handled by the effect above (honors ?next=, incl. cross-app).
    } catch (err) {
      showMapped(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!acceptedTerms) { setError(t('auth.error.terms')); return; }
    if (password.length < 8) { setError(t('auth.error.passwordShort')); return; }
    setLoading(true);
    try {
      // Primary role: carrier if checked, else shipper
      const primaryRole: UserRole = isCarrier ? 'carrier' : 'shipper';
      await signup({
        email, password, first_name: firstName, last_name: lastName, role: primaryRole, phone,
        company_name: companyName, company_vat: companyVat,
        company_address: '', company_city: companyCity, company_country: companyCountry,
      });
      setSuccess(t('auth.success.signup'));
      setTimeout(() => setMode('login'), 3000);
    } catch (err) {
      showMapped(err);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      setSuccess(t('auth.success.forgot'));
    } catch (err) {
      showMapped(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!resetToken) {
      setError(t('auth.reset.invalidOrExpired'));
      return;
    }
    if (newPassword.length < 8) {
      setError(t('auth.error.passwordShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('auth.reset.mismatch'));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      if (res.ok) {
        setNewPassword('');
        setConfirmPassword('');
        setResetToken('');
        setResetDone(true);
        clearAuthTokenQuery();
        if (user) logout();
        setSuccess(t('auth.reset.success'));
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 400) {
        if (data.error === 'Invalid or expired token') {
          setError(t('auth.reset.invalidOrExpired'));
        } else if (data.error === 'Password must be at least 8 characters long') {
          setError(t('auth.error.passwordShort'));
        } else if (data.error === 'Password must be at most 72 bytes long') {
          setError(t('auth.reset.passwordTooLong'));
        } else {
          setError(t('auth.reset.error'));
        }
      } else {
        setError(t('auth.reset.error'));
      }
    } catch (err) {
      setError(err instanceof TypeError ? t('auth.error.network') : t('auth.reset.error'));
    } finally {
      setLoading(false);
    }
  };

  if (isLoading) return null;

  const loginInvalid = mode === 'login' && !!error;
  const resetInvalid = mode === 'reset' && !!error;

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword(!showPassword)}
      aria-label={showPassword ? t('auth.password.hide') : t('auth.password.show')}
      className="inline-flex h-8 w-8 items-center justify-center rounded-vx-sm text-vx-ink-2 hover:text-vx-ink"
    >
      {showPassword ? <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
    </button>
  );

  const submit = (id: string, label: string, busyLabel: string) => (
    <VxButton id={id} type="submit" variant="primary" size="lg" loading={loading} rightIcon={<ArrowRight size={16} strokeWidth={1.75} />} className="vx-auth-cta">
      {loading ? busyLabel : label}
    </VxButton>
  );

  const accountType = (
    key: 'carrier' | 'shipper',
    active: boolean,
    toggle: () => void,
  ) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        if (active && isCarrier !== isShipper) return;
        toggle();
      }}
      className={`rounded-vx-md border px-3 py-3 text-left ${active ? 'border-vx-accent bg-vx-accent-soft' : 'border-vx-line-strong bg-vx-surface'}`}
    >
      <span className="flex items-center gap-2 text-vx-body font-semibold text-vx-ink">
        {active ? <Check size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
        {t(key === 'carrier' ? 'auth.accountType.carrier' : 'auth.accountType.shipper')}
      </span>
      <span className="mt-1 block text-vx-label text-vx-ink-2">
        {t(key === 'carrier' ? 'auth.accountType.carrierHint' : 'auth.accountType.shipperHint')}
      </span>
    </button>
  );

  return (
    <AuthSplitScreen>
      <div>
        <h1 className="text-vx-display font-semibold text-vx-ink">{t(TITLE_KEY[mode])}</h1>
        <p className="mt-1 text-vx-body text-vx-ink-2">{t(SUBTITLE_KEY[mode])}</p>
      </div>

      {mode === 'login' || mode === 'signup' ? (
        <>
          <AuthSsoButton />
          <div className="flex items-center gap-3 text-vx-label text-vx-ink-2">
            <span className="h-px flex-1 bg-vx-line" />
            <span>{t('auth.divider')}</span>
            <span className="h-px flex-1 bg-vx-line" />
          </div>
        </>
      ) : null}

      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-vx-md bg-vx-risk-r-bg p-3 text-vx-body text-vx-risk-r-fg">
          <AlertTriangle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {success ? (
        <div role="status" className="flex items-start gap-2 rounded-vx-md bg-vx-risk-g-bg p-3 text-vx-body text-vx-risk-g-fg">
          <Check size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      ) : null}

      {mode === 'login' && (
        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <AuthField
            id="login-email" type="email" required autoComplete="email" label={t('auth.field.email')}
            placeholder={t('auth.placeholder.email')} value={email} onChange={setEmail} invalid={loginInvalid}
          />
          <AuthField
            id="login-password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password"
            label={t('auth.field.password')} placeholder={t('auth.placeholder.password')} value={password} onChange={setPassword}
            trailing={passwordToggle} invalid={loginInvalid}
            labelAction={
              <button type="button" onClick={() => switchMode('forgot')} className={LINK_BTN}>
                {t('auth.forgotLink')}
              </button>
            }
          />
          {submit('login-submit', t('auth.submit.login'), t('auth.submit.loginBusy'))}
          <p className="text-vx-label text-vx-ink-2">{t('auth.footnote')}</p>
          <p className="text-vx-body text-vx-ink-2">
            {t('auth.switch.newTo')}{' '}
            <button type="button" onClick={() => switchMode('signup')} className={LINK_BTN}>
              {t('auth.switch.createAccount')}
            </button>
          </p>
        </form>
      )}

      {mode === 'signup' && (
        <form onSubmit={handleSignup} className="flex flex-col gap-4">
          <div>
            <p className="mb-1 text-vx-label font-semibold text-vx-ink-2">{t('auth.field.accountType')}</p>
            <div className="grid grid-cols-2 gap-3">
              {accountType('carrier', isCarrier, () => setIsCarrier(!isCarrier))}
              {accountType('shipper', isShipper, () => setIsShipper(!isShipper))}
            </div>
            {isCarrier && isShipper ? <p className="mt-2 text-vx-label text-vx-ink-2">{t('auth.accountType.both')}</p> : null}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <AuthField id="signup-first-name" required autoComplete="given-name" label={t('auth.field.firstName')} placeholder={t('auth.placeholder.firstName')} value={firstName} onChange={setFirstName} />
            <AuthField id="signup-last-name" required autoComplete="family-name" label={t('auth.field.lastName')} placeholder={t('auth.placeholder.lastName')} value={lastName} onChange={setLastName} />
          </div>
          <AuthField id="signup-email" type="email" required autoComplete="email" label={t('auth.field.email')} placeholder={t('auth.placeholder.email')} value={email} onChange={setEmail} />
          <AuthField id="signup-phone" type="tel" autoComplete="tel" label={t('auth.field.phone')} placeholder={t('auth.placeholder.phone')} value={phone} onChange={setPhone} />
          <AuthField id="signup-company-name" required autoComplete="organization" label={t('auth.field.companyName')} placeholder={t('auth.placeholder.companyName')} value={companyName} onChange={setCompanyName} />
          <AuthField id="signup-vat" label={t('auth.field.vat')} placeholder={t('auth.placeholder.vat')} value={companyVat} onChange={setCompanyVat} />
          <div className="grid grid-cols-2 gap-4">
            <AuthField id="signup-city" label={t('auth.field.city')} placeholder={t('auth.placeholder.city')} value={companyCity} onChange={setCompanyCity} />
            <AuthField id="signup-country" label={t('auth.field.country')} placeholder={t('auth.placeholder.country')} value={companyCountry} onChange={setCompanyCountry} />
          </div>
          <div>
            <AuthField
              id="signup-password" type={showPassword ? 'text' : 'password'} required autoComplete="new-password"
              label={t('auth.field.password')} placeholder={t('auth.placeholder.newPassword')} value={password} onChange={setPassword}
              trailing={passwordToggle}
            />
            {password ? (
              <div className="mt-2 flex gap-1" aria-hidden="true">
                {[8, 12, 16].map((len, i) => (
                  <div
                    key={len}
                    className={`h-1 flex-1 rounded-vx-full ${password.length >= len ? (i === 0 ? 'bg-vx-risk-r-dot' : i === 1 ? 'bg-vx-risk-a-dot' : 'bg-vx-risk-g-dot') : 'bg-vx-line'}`}
                  />
                ))}
              </div>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-vx-body text-vx-ink-2">
            <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--vx-accent)]" />
            <span>
              {t('auth.terms.before')}{' '}
              <Link href="/how-it-works" className={LINK_BTN}>{t('auth.terms.tos')}</Link>{' '}
              {t('auth.terms.and')}{' '}
              <Link href="/how-it-works" className={LINK_BTN}>{t('auth.terms.privacy')}</Link>
            </span>
          </label>
          {submit('signup-submit', t('auth.submit.signup'), t('auth.submit.signupBusy'))}
          <p className="text-vx-body text-vx-ink-2">
            {t('auth.switch.haveAccount')}{' '}
            <button type="button" onClick={() => switchMode('login')} className={LINK_BTN}>
              {t('auth.switch.signIn')}
            </button>
          </p>
        </form>
      )}

      {mode === 'forgot' && (
        <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
          <AuthField id="forgot-email" type="email" required autoComplete="email" label={t('auth.field.email')} placeholder={t('auth.placeholder.email')} value={email} onChange={setEmail} />
          {submit('forgot-submit', t('auth.submit.forgot'), t('auth.submit.forgotBusy'))}
          <button type="button" onClick={() => switchMode('login')} className={LINK_BTN + ' self-start'}>
            {t('auth.switch.backToSignIn')}
          </button>
        </form>
      )}

      {mode === 'verify' && (
        <div className="flex flex-col gap-4">
          {verifying ? (
            <div role="status" className="flex items-center gap-2 rounded-vx-md bg-vx-surface-2 p-3 text-vx-body text-vx-ink-2">
              <Loader2 size={16} strokeWidth={1.75} className="shrink-0 animate-vx-spin text-vx-accent" aria-hidden="true" />
              <span>{t('auth.verify.pending')}</span>
            </div>
          ) : (
            <VxButton
              id="verify-signin-button"
              type="button"
              variant={success ? 'primary' : 'secondary'}
              size="lg"
              rightIcon={<ArrowRight size={16} strokeWidth={1.75} />}
              className={success ? 'vx-auth-cta' : undefined}
              onClick={() => switchMode('login')}
            >
              {success ? t('auth.verify.signIn') : t('auth.switch.backToSignIn')}
            </VxButton>
          )}
        </div>
      )}

      {mode === 'reset' && (
        resetDone ? (
          <div className="flex flex-col gap-4">
            <VxButton
              id="reset-signin-button"
              type="button"
              variant="primary"
              size="lg"
              rightIcon={<ArrowRight size={16} strokeWidth={1.75} />}
              className="vx-auth-cta"
              onClick={() => switchMode('login')}
            >
              {t('auth.reset.signIn')}
            </VxButton>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="reset-password" className="text-vx-label font-semibold text-vx-ink-2">
                  {t('auth.reset.newPassword')}
                </label>
              </div>
              <div className="relative">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  placeholder={t('auth.placeholder.newPassword')}
                  aria-invalid={resetInvalid ? true : undefined}
                  className="auth-input text-vx-body pr-10"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2">{passwordToggle}</div>
              </div>
              {newPassword ? (
                <div className="mt-2 flex gap-1" aria-hidden="true">
                  {[8, 12, 16].map((len, i) => (
                    <div
                      key={len}
                      className={`h-1 flex-1 rounded-vx-full ${newPassword.length >= len ? (i === 0 ? 'bg-vx-risk-r-dot' : i === 1 ? 'bg-vx-risk-a-dot' : 'bg-vx-risk-g-dot') : 'bg-vx-line'}`}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="reset-confirm-password" className="text-vx-label font-semibold text-vx-ink-2">
                  {t('auth.reset.confirmPassword')}
                </label>
              </div>
              <div className="relative">
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  placeholder={t('auth.reset.placeholderConfirm')}
                  aria-invalid={resetInvalid ? true : undefined}
                  className="auth-input text-vx-body pr-10"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2">{passwordToggle}</div>
              </div>
            </div>

            {submit('reset-submit', t('auth.reset.submit'), t('auth.reset.submitBusy'))}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => switchMode('forgot')} className={LINK_BTN}>
                {t('auth.reset.requestNewLink')}
              </button>
              <button type="button" onClick={() => switchMode('login')} className={LINK_BTN}>
                {t('auth.switch.backToSignIn')}
              </button>
            </div>
          </form>
        )
      )}
    </AuthSplitScreen>
  );
}
