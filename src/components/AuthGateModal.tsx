import React, { useEffect, useState } from 'react';
import { Lock, Mail, Moon, ShieldCheck, Smartphone, Sparkles, Sun, UserPlus } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { buildPartnerHandle, isFounderAdminEmail } from '../services/dataService';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { RegisteredUserRecord } from '../types';
import { sanitizeEmail, sanitizeText } from '../utils/sanitizer';

interface AuthGateModalProps {
  registeredUsers: RegisteredUserRecord[];
  referredByCode?: string;
  initialMode?: 'signin' | 'signup';
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenAffiliatePortal: () => void;
  onAuthenticateSuccess: (user: RegisteredUserRecord, updatedUsers?: RegisteredUserRecord[]) => void;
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [installHelpMsg, setInstallHelpMsg] = useState<string | null>(null);
  const { isInstalled, environment, install } = usePWAInstall();

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanEmail = sanitizeEmail(email);
    const cleanName = sanitizeText(fullName, 120) || cleanEmail.split('@')[0];
    if (!cleanEmail || !cleanEmail.includes('@') || !password) {
      setErrorMsg('Enter both a valid email address and password.');
      return;
    }

    setIsBusy(true);
    try {
      if (isSupabaseConfigured && supabase) {
        if (mode === 'signup') {
          const { data, error } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: { data: { full_name: cleanName, referred_by: sanitizeText(referredByCode || '', 32) } },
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
            signedUpAt: new Date().toISOString(),
            subscriptionTier: 'free',
            isAdmin: false,
            forcePasswordChange: false,
          };
          onAuthenticateSuccess(newUser, [...registeredUsers, newUser]);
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
              signedUpAt: profileRow?.created_at || new Date().toISOString(),
              subscriptionTier: isFounderAdminEmail(cleanEmail)
                ? 'vip_lifetime'
                : profileRow?.subscription_tier || 'free',
              isAdmin: isFounderAdminEmail(cleanEmail),
              forcePasswordChange: Boolean(profileRow?.force_password_change),
              status: 'active',
            };
            const merged = registeredUsers.some((u) => u.email === cleanEmail)
              ? registeredUsers.map((u) => (u.email === cleanEmail ? loggedUser : u))
              : [...registeredUsers, loggedUser];
            onAuthenticateSuccess(loggedUser, merged);
            return;
          }
        }
      }

      // Local / preview auth registry supporting standard accounts + busapower07@gmail.com seed
      if (mode === 'signup') {
        if (registeredUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
          setErrorMsg('An account with that email already exists. Switch to Sign In.');
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Choose a password with at least 6 characters.');
          return;
        }
        const uid = `usr-${Date.now().toString(36)}`;
        const created: RegisteredUserRecord = {
          id: uid,
          email: cleanEmail,
          fullName: cleanName,
          partnerHandle: buildPartnerHandle(cleanName, cleanEmail, uid),
          signedUpAt: new Date().toISOString(),
          subscriptionTier: 'free',
          isAdmin: false,
          forcePasswordChange: false,
          passwordHashOrPlain: password,
        };
        onAuthenticateSuccess(created, [...registeredUsers, created]);
        return;
      }

      const existing = registeredUsers.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!existing) {
        setErrorMsg('No account found for that email. Create a free account in one click below.');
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
      onAuthenticateSuccess({
        ...existing,
        isAdmin: isFounderAdminEmail(existing.email),
        subscriptionTier: isFounderAdminEmail(existing.email) ? 'vip_lifetime' : existing.subscriptionTier,
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signInWithOAuth({ provider: 'google' });
      return;
    }
    const demoEmail = 'google.investor@prob8.app';
    let user = registeredUsers.find((u) => u.email === demoEmail);
    let nextUsers = registeredUsers;
    if (!user) {
      user = {
        id: 'usr-google-investor',
        email: demoEmail,
        fullName: 'Google Investor Account',
        signedUpAt: new Date().toISOString(),
        subscriptionTier: 'free',
        isAdmin: false,
        forcePasswordChange: false,
      };
      nextUsers = [...registeredUsers, user];
    }
    onAuthenticateSuccess(user, nextUsers);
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
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#08101C] px-3 text-xs font-semibold text-[#0B6B56] dark:text-[#8DF4D6] whitespace-nowrap"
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#08101C] text-[#08101C] dark:text-[#8DF4D6]"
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
            Nationwide Probate Search, Live Auctions &amp; Multi-Asset Deal Underwriting.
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
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-[#FFFFFF] dark:bg-[#0E1B2E] text-[#08101C] dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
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
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="mt-1 w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] px-3.5 text-sm text-[#08101C] dark:text-white"
                />
              </div>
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

            <button
              type="submit"
              disabled={isBusy}
              className="w-full h-11 rounded-xl bg-[#0B6B56] dark:bg-[#4ECBA8] text-sm font-bold text-[#FFFFFF] dark:text-[#050911] hover:bg-[#085443] dark:hover:bg-[#8DF4D6] disabled:opacity-60 transition-colors"
            >
              {isBusy
                ? 'Authenticating...'
                : mode === 'signin'
                  ? 'Sign In to Prob8'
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
            onClick={handleGoogleSignIn}
            className="flex w-full h-11 items-center justify-center gap-2 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-[#FFFFFF] dark:bg-[#050911] text-xs font-semibold text-[#08101C] dark:text-slate-200 hover:bg-[#F6F9FA] dark:hover:bg-[#0E1B2E] transition-colors"
          >
            <UserPlus className="h-4 w-4 text-[#0B6B56] dark:text-[#8DF4D6]" />
            Continue with Google
          </button>

          <button
            type="button"
            onClick={() => {
              const testUser = registeredUsers.find((u) => u.email.toLowerCase() === 'testuser@prob8.app');
              if (testUser) {
                onAuthenticateSuccess({
                  ...testUser,
                  isAdmin: false,
                  subscriptionTier: testUser.subscriptionTier,
                });
              }
            }}
            className="w-full h-9 rounded-xl border border-dashed border-[#E2EBEB] dark:border-[#172A46] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0B6B56] dark:hover:border-[#4ECBA8] hover:text-[#0B6B56] dark:hover:text-[#8DF4D6] transition-colors"
          >
            Sign In with Test User Account (testuser@prob8.app · Free Tier)
          </button>

          <button
            type="button"
            onClick={onOpenAffiliatePortal}
            className="w-full h-9 rounded-xl border border-[#0B6B56]/30 dark:border-[#4ECBA8]/30 bg-[#E8FAF4] dark:bg-[#4ECBA8]/10 text-[11px] font-semibold text-[#0B6B56] dark:text-[#8DF4D6] hover:bg-[#0B6B56]/15 dark:hover:bg-[#4ECBA8]/20 transition-colors"
          >
            Become an Affiliate · Earn 30% Recurring + $150/Lifetime
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0B6B56] dark:text-[#8DF4D6] shrink-0" />
            Zero data harvesting · Starts on Free Tier with nationwide search.
          </p>
        </div>
      </div>
    </div>
  );
};
