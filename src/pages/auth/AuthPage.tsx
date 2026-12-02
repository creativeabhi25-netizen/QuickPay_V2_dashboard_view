import React, { useEffect, useState } from 'react';
import { KeyRound, Shield, UserPlus } from 'lucide-react';
import { ApiError } from '../../lib/api.ts';
import { formatRoleLabel } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type { SetupStatus } from '../../shared/types.ts';
import { FeedbackBanner } from '../../components/ui/Primitives.tsx';

export function AuthPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { login, claimAccount, register, fetchSetupStatus } = useAuth();
  const [tab, setTab] = useState<'signin' | 'register' | 'sandbox'>('signin');
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);

  // Sign-in state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Claim / Activate state
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPassword, setClaimPassword] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regType, setRegType] = useState('D2C Brand & E-Commerce');
  const [regSeed, setRegSeed] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSetup = () => {
    fetchSetupStatus()
      .then((res) => {
        setSetupStatus(res);
        const firstUnclaimed = res.sandboxAccounts.find((a) => !a.claimed);
        if (firstUnclaimed && !claimEmail) {
          setClaimEmail(firstUnclaimed.email);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSetup();
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login(email, password);
      onNavigate(user.isPlatformAdmin ? '/admin' : '/console');
    } catch (err) {
      if (err instanceof ApiError && err.data.needsClaim) {
        setClaimEmail(email);
        setTab('sandbox');
      }
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await claimAccount(claimEmail, claimPassword);
      onNavigate(user.isPlatformAdmin ? '/admin' : '/console');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Account activation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register({
        fullName: regName,
        email: regEmail,
        password: regPassword,
        companyName: regCompany,
        businessType: regType,
        seedSampleData: regSeed,
      });
      onNavigate('/console');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const selectedSandboxAccount = setupStatus?.sandboxAccounts.find((a) => a.email === claimEmail);

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left Explanatory Panel */}
        <div className="lg:col-span-5 space-y-6">
          <p className="text-xs font-medium text-[#5E6760]">QUICKPAY Console Access</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#171B18]">
            Authenticate to the Merchant or Admin Sandbox
          </h1>
          <p className="text-sm text-[#3A423C] leading-relaxed">
            Sessions use server-verified Bearer tokens held strictly in browser memory. Tenant
            isolation is enforced server-side across all merchant accounts.
          </p>

          <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
            <p className="font-display text-sm font-semibold text-[#171B18]">
              Evaluating QUICKPAY?
            </p>
            <p className="text-xs text-[#5E6760] leading-relaxed">
              You can either register a brand-new isolated merchant workspace under{' '}
              <strong>Create Merchant Sandbox</strong>, or activate one of the pre-seeded demo
              accounts (Verve Retail D2C, Meridian FinServe NBFC, or Platform Admin) under{' '}
              <strong>Activate Demo Role</strong> by choosing a password on first use.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTab('sandbox');
                }}
                className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
              >
                Activate Seeded Demo Role
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTab('register');
                }}
                className="px-3.5 py-2 text-xs font-semibold border border-[#E4E1D6] text-[#171B18]"
              >
                Create New Merchant
              </button>
            </div>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="lg:col-span-7 border border-[#E4E1D6] bg-[#FCFCF9]">
          <div className="grid grid-cols-3 border-b border-[#E4E1D6] bg-[#F1EFE8]">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('signin');
              }}
              className={`py-3.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                tab === 'signin'
                  ? 'bg-[#FCFCF9] text-[#0F2A1E] border-[#0F2A1E]'
                  : 'text-[#5E6760] border-transparent hover:text-[#171B18]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('register');
              }}
              className={`py-3.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                tab === 'register'
                  ? 'bg-[#FCFCF9] text-[#0F2A1E] border-[#0F2A1E]'
                  : 'text-[#5E6760] border-transparent hover:text-[#171B18]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Create Sandbox</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('sandbox');
              }}
              className={`py-3.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                tab === 'sandbox'
                  ? 'bg-[#FCFCF9] text-[#0F2A1E] border-[#0F2A1E]'
                  : 'text-[#5E6760] border-transparent hover:text-[#171B18]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Demo Roles</span>
            </button>
          </div>

          <div className="p-8">
            {error && (
              <div className="mb-5">
                <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
              </div>
            )}

            {tab === 'signin' && (
              <form onSubmit={handleSignIn} className="space-y-5">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Work Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60 transition-colors"
                >
                  {busy ? 'Authenticating...' : 'Sign In to Console'}
                </button>
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                      Full Name *
                    </label>
                    <input
                      id="reg-name"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-company" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                      Merchant Business Name *
                    </label>
                    <input
                      id="reg-company"
                      required
                      value={regCompany}
                      onChange={(e) => setRegCompany(e.target.value)}
                      placeholder="e.g. Kaveri Crafts D2C"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                      Work Email *
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="founder@kaveri.example"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-type" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                      Segment
                    </label>
                    <select
                      id="reg-type"
                      value={regType}
                      onChange={(e) => setRegType(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                    >
                      <option value="D2C Brand & E-Commerce">D2C Brand & E-Commerce</option>
                      <option value="Startup / Digital-First">Startup / Digital-First</option>
                      <option value="NBFC & Lending Collections">NBFC & Lending Collections</option>
                      <option value="Enterprise Merchant">Enterprise Merchant</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-pass" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Password (min 8 characters) *
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[#3A423C] pt-1">
                  <input
                    type="checkbox"
                    checked={regSeed}
                    onChange={(e) => setRegSeed(e.target.checked)}
                    className="accent-[#0F2A1E]"
                  />
                  <span>Populate new tenant with clearly labeled sandbox demo transactions</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60 transition-colors"
                >
                  {busy ? 'Provisioning Tenant...' : 'Create Isolated Merchant Sandbox'}
                </button>
              </form>
            )}

            {tab === 'sandbox' && (
              <div className="space-y-5">
                <p className="text-xs text-[#5E6760] leading-relaxed">
                  Select a seeded sandbox persona below. Unclaimed roles can be activated once by
                  setting your chosen password; already-claimed roles sign in using their set
                  password.
                </p>

                <div className="border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
                  {(setupStatus?.sandboxAccounts ?? []).map((acct) => {
                    const selected = claimEmail === acct.email;
                    return (
                      <button
                        key={acct.email}
                        type="button"
                        onClick={() => {
                          setError(null);
                          setClaimEmail(acct.email);
                          if (acct.claimed) {
                            setEmail(acct.email);
                            setTab('signin');
                          }
                        }}
                        className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                          selected ? 'bg-[#F1EFE8]' : 'hover:bg-[#F9F8F4]'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-medium text-[#171B18]">{acct.fullName}</p>
                          <p className="font-mono text-xs text-[#5E6760]">
                            {acct.email} · {formatRoleLabel(acct.roleCode)}
                            {acct.merchantName ? ` · ${acct.merchantName}` : ' · Platform Scope'}
                          </p>
                        </div>
                        <span className="text-xs font-mono shrink-0 text-[#0F2A1E]">
                          {acct.claimed ? 'Claimed -> Sign In' : 'Unclaimed'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedSandboxAccount && !selectedSandboxAccount.claimed && (
                  <form onSubmit={handleClaim} className="border-t border-[#E4E1D6] pt-5 space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-[#171B18]">
                        Activate & Claim: {selectedSandboxAccount.email}
                      </p>
                      <p className="text-xs text-[#5E6760] mt-0.5">
                        {(selectedSandboxAccount.roleCode === 'super_admin' ||
                          selectedSandboxAccount.roleCode === 'ops_admin') &&
                        setupStatus?.envPasscodeConfigured
                          ? 'Enter the configured PLATFORM_ADMIN_PASSCODE from environment secrets.'
                          : 'Set a password (minimum 8 characters) to claim this sandbox role.'}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="claim-pw" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                        Choose Password *
                      </label>
                      <input
                        id="claim-pw"
                        type="password"
                        required
                        minLength={8}
                        value={claimPassword}
                        onChange={(e) => setClaimPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60 transition-colors"
                    >
                      {busy ? 'Activating Account...' : 'Activate & Enter Console'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
