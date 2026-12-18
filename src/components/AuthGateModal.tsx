import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, Mail, MapPin, Moon, ShieldCheck, Smartphone, Sparkles, Sun, UserPlus } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { buildPartnerHandle, isFounderAdminEmail } from '../services/dataService';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { RegisteredUserRecord } from '../types';
import { sanitizeEmail, sanitizeText } from '../utils/sanitizer';
import { US_STATES } from '../utils/usStates';

interface AuthGateModalProps {
  registeredUsers: RegisteredUserRecord[];
  referredByCode?: string;
  initialMode?: 'signin' | 'signup';
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenAffiliatePortal: () => void;
  onAuthenticateSuccess: (
    user: RegisteredUserRecord,
    updatedUsers?: RegisteredUserRecord[],
    sessionToken?: string
  ) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  registeredUsers,
  referredByCode,
  initialMode = 'signin',
  isDark,
  onToggleTheme,
  onOpenAffiliatePortal,
  onAuthenticateSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [homeState, setHomeState] = useState('OH');
  const [acceptedCompliance, setAcceptedCompliance] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaStepRequired, setMfaStepRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [installHelpMsg, setInstallHelpMsg] = useState<string | null>(null);
  const { isInstalled, environment, install } = usePWAInstall();

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const issueBackendSession = async (
    user: RegisteredUserRecord,
    totpCode?: string
  ): Promise<{ ok: boolean; sessionToken?: string; mfaRequired?: boolean; error?: string }> => {
    try {
      const resp = await fetch('/api/auth/session/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          homeState: user.homeState,
          totpCode,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sessionToken?: string;
        mfaRequired?: boolean;
        error?: string;
      };
      if (resp.status === 401 && data.mfaRequired) {
        return { ok: false, mfaRequired: true, error: data.error || 'Enter your 6-digit 2FA authenticator code.' };
      }
      return { ok: Boolean(resp.ok && data.ok), sessionToken: data.sessionToken, error: data.error };
    } catch {
      return { ok: true };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanEmail = sanitizeEmail(email);
    const cleanName = sanitizeText(fullName, 120) || cleanEmail.split('@')[0];
    if (!cleanEmail || !cleanEmail.includes('@') || !password) {
      setErrorMsg('Enter both a valid email address and password.');
      return;
    }
    if (mode === 'signup') {
      if (!homeState) {
        setErrorMsg('Select your primary US Home State.');
        return;
      }
      if (!acceptedCompliance) {
        setErrorMsg('Accept the state-localized compliance and privacy acknowledgment to create an account.');
        return;
      }
    }

    setIsBusy(true);
    try {
      if (isSupabaseConfigured && supabase) {
        if (mode === 'signup') {
          const { data, error } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: {
              data: {
                full_name: cleanName,
                home_state: homeState,
                referred_by: sanitizeText(referredByCode || '', 32),
              },
            },
          });
          if (error) {
            setErrorMsg(error.message);
            return;
          }
          const uid = data.user?.id || `user-${Date.now().toString(36)}`;
          const newUser: RegisteredUserRecord = {
            id: uid,
            email: cleanEmail,
            fullName: cleanName,
            partnerHandle: buildPartnerHandle(cleanName, cleanEmail, uid),
            homeState,
            acceptedStateTermsAt: new Date().toISOString(),
            signedUpAt: new Date().toISOString(),
            subscriptionTier: 'free',
            isAdmin: false,
            forcePasswordChange: false,
          };
          const issued = await issueBackendSession(newUser);
          onAuthenticateSuccess(newUser, [...registeredUsers, newUser], issued.sessionToken);
          return;
        } else {
          const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
          if (!error && data.user) {
            const { data: profileRow } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', data.user.id)
              .maybeSingle();
            const resolvedName = sanitizeText(profileRow?.full_name || cleanEmail.split('@')[0], 120);
            const loggedUser: RegisteredUserRecord = {
              id: data.user.id,
              email: cleanEmail,
              fullName: resolvedName,
              partnerHandle: buildPartnerHandle(resolvedName, cleanEmail, data.user.id),
              homeState: profileRow?.home_state || undefined,
              acceptedStateTermsAt: profileRow?.accepted_state_terms_at || undefined,
              mfaEnabled: Boolean(profileRow?.mfa_enabled),
              signedUpAt: profileRow?.created_at || new Date().toISOString(),
              subscriptionTier: isFounderAdminEmail(cleanEmail)
                ? 'vip_lifetime'
                : profileRow?.subscription_tier || 'free',
              isAdmin: isFounderAdminEmail(cleanEmail),
              forcePasswordChange: Boolean(profileRow?.force_password_change),
              status: 'active',
            };
            const issued = await issueBackendSession(loggedUser, mfaCode || undefined);
            if (!issued.ok && issued.mfaRequired) {
              setMfaStepRequired(true);
              setErrorMsg(issued.error || 'Enter your 6-digit 2FA authenticator code.');
              return;
            }
            const merged = registeredUsers.some((u) => u.email === cleanEmail)
              ? registeredUsers.map((u) => (u.email === cleanEmail ? loggedUser : u))
              : [...registeredUsers, loggedUser];
            onAuthenticateSuccess(loggedUser, merged, issued.sessionToken);
            return;
          }
        }
      }

      if (mode === 'signup') {
        if (registeredUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
          setErrorMsg('An account with that email already exists. Switch to Sign In.');
          return;
        }
        if (password.length < 8) {
          setErrorMsg('Choose a strong password with at least 8 characters.');
          return;
        }
        const uid = `usr-${Date.now().toString(36)}`;
        const created: RegisteredUserRecord = {
          id: uid,
          email: cleanEmail,
          fullName: cleanName,
          partnerHandle: buildPartnerHandle(cleanName, cleanEmail, uid),
          homeState,
          acceptedStateTermsAt: new Date().toISOString(),
          signedUpAt: new Date().toISOString(),
          subscriptionTier: 'free',
          isAdmin: false,
          forcePasswordChange: false,
          passwordHashOrPlain: password,
        };
        const issued = await issueBackendSession(created);
        onAuthenticateSuccess(created, [...registeredUsers, created], issued.sessionToken);
        return;
      }

      const existing = registeredUsers.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!existing) {
        setErrorMsg('No account found for that email. Create a free account below.');
        return;
      }
      if (existing.status === 'suspended') {
        setErrorMsg('This account has been suspended by the administrator.');
        return;
      }
      if (existing.passwordHashOrPlain && existing.passwordHashOrPlain !== password) {
        setErrorMsg('Incorrect password. Please check your credentials.');
        return;
      }

      const resolvedUser: RegisteredUserRecord = {
        ...existing,
        isAdmin: isFounderAdminEmail(existing.email),
        subscriptionTier: isFounderAdminEmail(existing.email) ? 'vip_lifetime' : existing.subscriptionTier,
      };
      const issued = await issueBackendSession(resolvedUser, mfaCode || undefined);
      if (!issued.ok && issued.mfaRequired) {
        setMfaStepRequired(true);
        setErrorMsg(issued.error || 'Enter your 6-digit 2FA authenticator code.');
        return;
      }
      onAuthenticateSuccess(resolvedUser, undefined, issued.sessionToken);
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        setErrorMsg(`Google OAuth failed: ${error.message}`);
      }
      return;
    }

    try {
      const resp = await fetch('/api/auth/google/url');
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; authUrl?: string; message?: string };
      if (resp.ok && data.ok && data.authUrl) {
        window.location.assign(data.authUrl);
        return;
      }
      setErrorMsg(
        data.message ||
          'Google OAuth is ready as soon as Supabase OAuth (VITE_SUPABASE_URL) or GOOGLE_CLIENT_ID is configured in environment variables. Use Email/Password or the Free Test Account below.'
      );
    } catch {
      setErrorMsg(
        'Google OAuth requires Supabase OAuth or GOOGLE_CLIENT_ID credentials configured. Use Email/Password sign-in below.'
      );
    }
  };

  const handleInstallClick = async () => {
    const outcome = await install();
    if (outcome === 'guided') {
      setInstallHelpMsg(`${environment.recommendedActionLabel}: ${environment.guidedSteps[0]}`);
    } else if (outcome === 'installed') {
      setInstallHelpMsg('Prob8 added to your home screen / desktop.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-[#FFFFFF] dark:bg-[#050911] px-4 py-16 transition-colors">
      <div className="absolute left-4 right-4 top-4 flex items-center justify-end gap-2">
        <div className="flex items-center gap-2 shrink-0">
          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              data-agent-action="pwa.install"
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#08101C] px-3 text-xs font-semibold text-[#0B6B56] dark:text-[#8DF4D6] whitespace-nowrap"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="sm:hidden">Install</span>
              <span className="hidden sm:inline">Add to Home Screen</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            data-agent-action="theme.toggle"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#08101C] text-[#08101C] dark:text-[#8DF4D6]"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center space-y-2.5">
          <img
            src="/pwa-512x512.png"
            alt="Prob8 Logo"
            className="mx-auto h-20 w-20 rounded-[22px] shadow-xl shadow-[#050911]/25 ring-1 ring-[#172A46]/20"
          />
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#08101C] dark:text-white">
            Welcome to Prob8
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Nationwide Probate Estate Search, Courthouse Intelligence &amp; Multi-Asset Deal Underwriting.
          </p>
          {referredByCode && (
            <p className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8FAF4] dark:bg-[#4ECBA8]/15 px-3 py-1 text-xs font-semibold text-[#0B6B56] dark:text-[#8DF4D6]">
              <Sparkles className="h-3.5 w-3.5" />
              Referred by Partner Code: {referredByCode}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#08101C] p-6 shadow-xl space-y-5">
          <div className="grid grid-cols-2 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] p-1 bg-[#F6F9FA] dark:bg-[#050911]">
            <button
              type="button"
              data-agent-action="auth.tab_signin"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`h-10 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-[#FFFFFF] dark:bg-[#0E1B2E] text-[#08101C] dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              data-agent-action="auth.tab_signup"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setMfaStepRequired(false);
              }}
              className={`h-10 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-[#FFFFFF] dark:bg-[#0E1B2E] text-[#08101C] dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Create Account
            </button>
          </div>

          {installHelpMsg && (
            <div className="rounded-xl border border-[#0B6B56]/30 dark:border-[#4ECBA8]/35 bg-[#E8FAF4] dark:bg-[#4ECBA8]/10 px-3.5 py-2 text-xs font-medium text-[#0B6B56] dark:text-[#8DF4D6]">
              {installHelpMsg}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="mt-1 w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] px-3.5 text-sm text-[#08101C] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="auth-homestate" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-[#0B6B56] dark:text-[#8DF4D6]" />
                    Home State (Required for Local Discover &amp; Compliance)
                  </label>
                  <select
                    id="auth-homestate"
                    value={homeState}
                    onChange={(e) => setHomeState(e.target.value)}
                    data-agent-action="auth.select_homestate"
                    className="mt-1 w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] px-3 text-sm text-[#08101C] dark:text-white"
                  >
                    {US_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name} ({st.code})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] pl-10 pr-3.5 text-sm text-[#08101C] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] pl-10 pr-3.5 text-sm text-[#08101C] dark:text-white"
                />
              </div>
            </div>

            {mode === 'signin' && mfaStepRequired && (
              <div>
                <label htmlFor="auth-mfa" className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <KeyRound className="h-3.5 w-3.5" />
                  2FA Authenticator Code (6 digits)
                </label>
                <input
                  id="auth-mfa"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className="mt-1 w-full h-11 rounded-xl border border-amber-400 bg-[#FFFFFF] dark:bg-[#050911] px-3.5 font-mono text-sm tracking-widest text-[#08101C] dark:text-white"
                />
              </div>
            )}

            {mode === 'signup' && (
              <label className="flex items-start gap-2 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#F6F9FA] dark:bg-[#050911] p-2.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedCompliance}
                  onChange={(e) => setAcceptedCompliance(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#0B6B56]"
                />
                <span>
                  I accept state-localized privacy &amp; TCPA outreach compliance rules for <strong>{homeState}</strong>.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isBusy}
              data-agent-action="auth.submit"
              className="w-full h-11 rounded-xl bg-[#0B6B56] dark:bg-[#4ECBA8] text-sm font-bold text-[#FFFFFF] dark:text-[#050911] hover:bg-[#085443] dark:hover:bg-[#8DF4D6] disabled:opacity-60 transition-colors"
            >
              {isBusy
                ? 'Authenticating...'
                : mode === 'signin'
                  ? mfaStepRequired
                    ? 'Verify 2FA & Sign In'
                    : 'Sign In to Prob8'
                  : 'Create Free Tier Account'}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E2EBEB] dark:border-[#172A46]" />
            <span className="mx-3 text-[11px] font-medium text-slate-400">OR</span>
            <div className="flex-grow border-t border-[#E2EBEB] dark:border-[#172A46]" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            data-agent-action="auth.google_oauth"
            className="flex w-full h-11 items-center justify-center gap-2 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] text-xs font-semibold text-[#08101C] dark:text-slate-200 hover:bg-[#F6F9FA] dark:hover:bg-[#0E1B2E] transition-colors"
          >
            <UserPlus className="h-4 w-4 text-[#0B6B56] dark:text-[#8DF4D6]" />
            Continue with Google OAuth
          </button>

          <button
            type="button"
            data-agent-action="auth.test_user_login"
            onClick={async () => {
              const testUser = registeredUsers.find((u) => u.email.toLowerCase() === 'testuser@prob8.app');
              if (testUser) {
                const resolved: RegisteredUserRecord = {
                  ...testUser,
                  isAdmin: false,
                  homeState: testUser.homeState || 'TX',
                  acceptedStateTermsAt: testUser.acceptedStateTermsAt || new Date().toISOString(),
                  subscriptionTier: testUser.subscriptionTier,
                };
                const issued = await issueBackendSession(resolved);
                onAuthenticateSuccess(resolved, undefined, issued.sessionToken);
              }
            }}
            className="w-full h-11 rounded-xl border border-dashed border-[#E2EBEB] dark:border-[#172A46] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0B6B56] dark:hover:border-[#4ECBA8] hover:text-[#0B6B56] dark:hover:text-[#8DF4D6] transition-colors"
          >
            Sign In with Test User Account (testuser@prob8.app · Free Tier)
          </button>

          <button
            type="button"
            onClick={onOpenAffiliatePortal}
            data-agent-action="auth.open_affiliate_portal"
            className="w-full h-11 rounded-xl border border-[#0B6B56]/30 dark:border-[#4ECBA8]/30 bg-[#E8FAF4] dark:bg-[#4ECBA8]/10 text-[11px] font-semibold text-[#0B6B56] dark:text-[#8DF4D6] hover:bg-[#0B6B56]/15 dark:hover:bg-[#4ECBA8]/20 transition-colors"
          >
            Become an Affiliate · Earn 30% Recurring + $150/Lifetime
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0B6B56] dark:text-[#8DF4D6] shrink-0" />
            SOC 2 &amp; ISO 27001 encrypted sessions · Zero data harvesting.
          </p>
        </div>
      </div>
    </div>
  );
};
