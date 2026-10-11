'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Check, Eye, EyeOff } from 'lucide-react';
import { VxButton, useT } from '@vectra/ui';
import { useAuth, UserRole } from '@/context/AuthContext';
import { AuthField } from '@/components/auth/AuthField';
import { AuthSplitScreen } from '@/components/auth/AuthSplitScreen';
import { AuthSsoButton } from '@/components/auth/AuthSsoButton';
import { mapAuthError } from '@/components/auth/authErrors';
import { resolvePostLogin } from '@/components/auth/postLogin';

type FormMode = 'login' | 'signup' | 'forgot';

const TITLE_KEY = { login: 'auth.login.title', signup: 'auth.signup.title', forgot: 'auth.forgot.title' } as const;
const SUBTITLE_KEY = { login: 'auth.login.subtitle', signup: 'auth.signup.subtitle', forgot: 'auth.forgot.subtitle' } as const;

const LINK_BTN = 'text-vx-label font-semibold text-vx-accent hover:underline';

export default function AuthPage() {
  const { t } = useT();
  const { login, signup, user, isLoading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<FormMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);

  // Signup extra fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  // Multi-role: user can be both Carrier and Shipper
  const [isCarrier, setIsCarrier] = useState(true);
  const [isShipper, setIsShipper] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyVat, setCompanyVat] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyCity, setCompanyCity] = useState('');
  const [companyCountry, setCompanyCountry] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      const target = resolvePostLogin(new URLSearchParams(window.location.search).get('next'));
      if (target.type === 'external') {
        window.location.href = target.url; // cross-app return (e.g. marketplace board)
      } else {
        router.replace(target.path);
      }
    }
  }, [user, isLoading, router]);

  const switchMode = (next: FormMode) => {
    setMode(next);
    setError('');
    setSuccess('');
  };

  const showMapped = (err: unknown) => {
    const mapped = mapAuthError(err, mode);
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
        company_address: companyAddress, company_city: companyCity, company_country: companyCountry,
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

  if (isLoading) return null;

  const loginInvalid = mode === 'login' && !!error;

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
        if (!isCarrier && !isShipper) return;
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

      {mode !== 'forgot' ? (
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
          <label className="flex cursor-pointer items-center gap-2 text-vx-body text-vx-ink-2">
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} className="h-4 w-4 accent-[var(--vx-accent)]" />
            {t('auth.rememberMe')}
          </label>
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
              <Link href="#" className={LINK_BTN}>{t('auth.terms.tos')}</Link>{' '}
              {t('auth.terms.and')}{' '}
              <Link href="#" className={LINK_BTN}>{t('auth.terms.privacy')}</Link>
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
    </AuthSplitScreen>
  );
}
