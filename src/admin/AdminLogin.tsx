import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LogOut, Mail, RefreshCw, Shield } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

export default function AdminLogin() {
  const {
    user,
    authReady,
    isAdmin,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerificationEmail,
    reloadUser,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'setup' | 'forgot'>('signin');
  const [email, setEmail] = useState(BOOTSTRAP_ADMIN_EMAIL);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#081B33] border-t-[#FF5500] rounded-full animate-spin" />
      </div>
    );
  }

  if (user && isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const isBootstrapPendingVerification = Boolean(
    user &&
      !user.emailVerified &&
      user.email?.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
  );

  if (user && !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-2 text-center">
            <img src={LOGO_URL} alt="RODROW" className="h-7 w-auto mx-auto object-contain" />
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#081B33]">
              <Shield className="w-3.5 h-3.5 text-[#FF5500]" />
              <span>
                {isBootstrapPendingVerification ? 'Verify Admin Email' : 'Admin Account Required'}
              </span>
            </div>
          </div>

          {isBootstrapPendingVerification ? (
            <div className="space-y-3 text-xs text-slate-600">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                <p className="font-semibold">Verification required for {user.email}</p>
                <p>
                  Click the verification link sent to <strong className="font-mono">{user.email}</strong>, then tap
                  &ldquo;I&apos;ve Verified&rdquo; to enter the RODROW Admin Console.
                </p>
              </div>

              {notice && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError('');
                    setNotice('');
                    setLoading(true);
                    try {
                      const ok = await reloadUser();
                      if (ok) {
                        navigate('/admin', { replace: true });
                      } else {
                        setError('Email is still not verified. Check your inbox or spam folder first.');
                      }
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Unable to check verification status.');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{loading ? 'Checking...' : "I've Verified — Open Admin Console"}</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError('');
                    setNotice('');
                    setLoading(true);
                    try {
                      await resendVerificationEmail();
                      setNotice(`Verification link sent to ${user.email}.`);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to send verification link.');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full py-2 px-4 rounded-lg border border-slate-300 text-xs font-semibold text-[#081B33] hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Resend Verification Email</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs text-slate-600">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p>
                  You are currently signed in as <strong className="font-mono text-[#081B33]">{user.email}</strong>, which
                  does not have admin access.
                </p>
                <p>
                  Sign out and sign in with <strong className="font-mono text-[#081B33]">{BOOTSTRAP_ADMIN_EMAIL}</strong>{' '}
                  or another promoted admin account.
                </p>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
            <Link to="/" className="text-xs font-medium text-slate-500 hover:text-[#081B33]">
              Back to Store
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const cleanEmail = email.trim();
      if (mode === 'forgot') {
        await resetPassword(cleanEmail);
        setNotice(
          `Password setup / reset email sent to ${cleanEmail}. Follow the link in your inbox, then sign in here.`,
        );
        return;
      }

      if (mode === 'setup') {
        if (cleanEmail.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
          setError(`Only the bootstrap admin email (${BOOTSTRAP_ADMIN_EMAIL}) can be initialized here.`);
          return;
        }
        const { verificationSent } = await registerWithEmail('RODROW Admin', cleanEmail, password);
        setNotice(
          verificationSent
            ? `Admin account created for ${cleanEmail}. Verify the link sent to your inbox to enter the Admin Console.`
            : `Admin account created for ${cleanEmail}. Request a verification link after signing in.`,
        );
        return;
      }

      await signInWithEmail(cleanEmail, password);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-2 text-center">
          <img src={LOGO_URL} alt="RODROW" className="h-7 w-auto mx-auto object-contain" />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#081B33]">
            <Shield className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Admin Console Access</span>
          </div>
          <p className="text-xs text-slate-500">
            Sign in with <span className="font-mono text-[#081B33]">{BOOTSTRAP_ADMIN_EMAIL}</span> or an authorized admin email.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={BOOTSTRAP_ADMIN_EMAIL}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
            />
          </div>

          {mode !== 'forgot' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="admin-pass" className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setNotice('');
                    }}
                    className="text-[11px] font-semibold text-[#FF5500] hover:underline cursor-pointer"
                  >
                    Set / Forgot password?
                  </button>
                )}
              </div>
              <input
                id="admin-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
              />
            </div>
          )}

          {notice && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
          >
            {loading
              ? 'Please wait...'
              : mode === 'forgot'
                ? 'Send Password Setup / Reset Link'
                : mode === 'setup'
                  ? 'Initialize Admin Account'
                  : 'Sign In to Admin'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          {mode === 'signin' ? (
            <button
              type="button"
              onClick={() => {
                setMode('setup');
                setEmail(BOOTSTRAP_ADMIN_EMAIL);
                setError('');
                setNotice('');
              }}
              className="text-[#081B33] font-semibold hover:underline cursor-pointer"
            >
              First-time admin setup?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
                setNotice('');
              }}
              className="text-[#081B33] font-semibold hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
          <Link to="/" className="hover:text-[#081B33]">
            View Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
