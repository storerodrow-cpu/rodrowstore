import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToastStore } from '../store/toastStore';
import { SeoHead } from '../components/SeoHead';

const BRAND_LOGO = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

export default function AuthPage() {
  const { user, authReady, signInWithEmail, registerWithEmail, resetPassword, resendVerificationEmail, reloadUser } = useAuth();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [resetSentMessage, setResetSentMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const [justRegisteredEmail, setJustRegisteredEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  if (authReady && user && !justRegisteredEmail) {
    return <Navigate to="/account" replace />;
  }

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSentMessage('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'forgot') {
        await resetPassword(email);
        setResetSentMessage(
          `Password reset link sent to ${email.trim()}. Check your Inbox (and Spam / Junk folder — ইনবক্সে না পেলে স্প্যাম ফোল্ডার দেখুন) to choose a new password.`,
        );
        pushToast('Password reset email sent — check Inbox & Spam folder', 'success');
        return;
      }

      if (mode === 'login') {
        await signInWithEmail(email, password);
        pushToast('Welcome back to RODROW!', 'success');
        navigate('/account');
      } else {
        const cleanedEmail = email.trim();
        const { verificationSent } = await registerWithEmail(name, cleanedEmail, password);
        setJustRegisteredEmail(cleanedEmail);
        setResendCooldown(verificationSent ? 60 : 0);
        pushToast(
          verificationSent
            ? `Account created! Check ${cleanedEmail} Inbox or Spam folder to verify.`
            : 'Account created! Use resend below to verify your email.',
          'success',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setResending(true);
    try {
      await resendVerificationEmail();
      setResendCooldown(60);
      pushToast(`Verification email re-sent to ${justRegisteredEmail} (check Inbox & Spam folder)`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to resend email right now.', 'error');
    } finally {
      setResending(false);
    }
  };

  const handleCheckVerified = async () => {
    setCheckingVerify(true);
    try {
      const ok = await reloadUser();
      if (ok) {
        pushToast('Email verified! Welcome to RODROW.', 'success');
        navigate('/account');
      } else {
        pushToast('Not verified yet. Check your Inbox or Spam folder and click the link first.', 'info');
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <SeoHead
        title="Sign In or Create Account | RODROW"
        description="Sign in or create your RODROW customer account using your email address."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Left Brand Panel */}
        <aside className="hidden lg:flex lg:col-span-5 bg-[#081B33] text-white p-8 flex-col justify-between">
          <div className="space-y-6">
            <div className="inline-flex bg-white rounded-xl px-3.5 py-2">
              <img src={BRAND_LOGO} alt="RODROW" className="h-7 w-auto object-contain" />
            </div>
            <div className="space-y-2.5">
              <h2 className="text-2xl font-bold tracking-tight leading-snug">
                Fast, reliable shopping across Bangladesh.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Track every order live, save Home &amp; Office addresses, unlock exclusive vouchers, and manage your account securely.
              </p>
            </div>
          </div>

          <div className="space-y-3.5 pt-8 border-t border-white/10 text-xs text-slate-200">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Nationwide Delivery</p>
                <p className="text-slate-400">Dhaka in 24–48h · All 64 districts via trusted couriers</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-white">Verified Accounts &amp; Payments</p>
                <p className="text-slate-400">bKash, Nagad, Rocket, Upay &amp; Cash on Delivery</p>
              </div>
            </div>
          </div>
        </aside>

        {/* Right Form / Verification Panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
          {justRegisteredEmail ? (
            <div className="space-y-5 max-w-md mx-auto w-full text-center">
              <div className="w-14 h-14 rounded-full bg-orange-50 border border-[#FF5500]/20 text-[#FF5500] flex items-center justify-center mx-auto">
                <Mail className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#081B33]">
                  Check your Inbox or Spam folder
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  We created your RODROW account and sent a welcome email plus a verification link to{' '}
                  <strong className="font-mono text-[#081B33]">{justRegisteredEmail}</strong>.
                </p>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 text-left leading-relaxed">
                <strong>মেইল খুঁজে পাচ্ছেন না?</strong> অনুগ্রহ করে আপনার ইমেইলের{' '}
                <strong>Inbox</strong> এর পাশাপাশি <strong>Spam / Junk</strong> অথবা <strong>Promotions</strong> ফোল্ডার চেক করুন এবং প্রয়োজনে &ldquo;Not Spam&rdquo; সিলেক্ট করুন।
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-600 text-left space-y-1">
                <p className="font-semibold text-[#081B33]">Next steps:</p>
                <p>1. Open the verification email (check Inbox, Spam/Junk, or Promotions).</p>
                <p>2. Click the confirmation link inside.</p>
                <p>3. Come back here and tap &ldquo;I&apos;ve Verified&rdquo; to unlock checkout.</p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={checkingVerify}
                  onClick={() => void handleCheckVerified()}
                  className="w-full h-11 rounded-lg bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
                  <span>{checkingVerify ? 'Checking...' : "I've Verified — Continue"}</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={resending || resendCooldown > 0}
                    onClick={() => void handleResend()}
                    className="h-10 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    {resending
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend (${resendCooldown}s)`
                        : 'Resend Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/account')}
                    className="h-10 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Go to Account
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5 max-w-md mx-auto w-full">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#081B33]">
                  {mode === 'forgot'
                    ? 'Reset Your Password'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  {mode === 'forgot'
                    ? 'Enter your email to receive a secure password reset link.'
                    : mode === 'login'
                      ? 'Access your orders, saved addresses, and reward points.'
                      : 'Register in seconds for faster checkout across Bangladesh.'}
                </p>
              </div>

              {mode !== 'forgot' && (
                <div className="flex border-b border-slate-200 text-xs sm:text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className={`flex-1 font-semibold pb-2.5 border-b-2 transition-colors cursor-pointer ${
                      mode === 'login'
                        ? 'text-[#081B33] border-[#FF5500]'
                        : 'text-slate-400 border-transparent hover:text-slate-700'
                    }`}
                  >
                    Existing Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className={`flex-1 font-semibold pb-2.5 border-b-2 transition-colors cursor-pointer ${
                      mode === 'register'
                        ? 'text-[#081B33] border-[#FF5500]'
                        : 'text-slate-400 border-transparent hover:text-slate-700'
                    }`}
                  >
                    New Registration
                  </button>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div className="space-y-1">
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setError('');
                            setResetSentMessage('');
                          }}
                          className="text-[11px] font-semibold text-[#FF5500] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="w-full h-10 pl-3 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#081B33] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <div className="space-y-1">
                    <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-700">
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                    />
                  </div>
                )}

                {resetSentMessage && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{resetSentMessage}</span>
                  </div>
                )}

                {error && (
                  <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 px-4 rounded-lg bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading
                    ? 'Please wait...'
                    : mode === 'forgot'
                      ? 'Send Password Reset Link'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                </button>

                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setResetSentMessage('');
                    }}
                    className="w-full h-9 text-xs font-semibold text-slate-600 hover:text-[#081B33] cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
