import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail, Phone, ShieldCheck } from 'lucide-react';
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { normalizeBdPhone, validateBdPhone } from '../lib/pricing';
import { useToastStore } from '../store/toastStore';
import { SeoHead } from '../components/SeoHead';

export default function AuthPage() {
  const { user, authReady, signInWithGoogle, signInWithEmail, registerWithEmail, resetPassword } = useAuth();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);

  const [authMethod, setAuthMethod] = useState<'email' | 'phone'>('email');
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [error, setError] = useState('');
  const [resetSentMessage, setResetSentMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      try {
        recaptchaRef.current?.clear();
      } catch {
        // ignore cleanup error
      }
      recaptchaRef.current = null;
    };
  }, []);

  if (authReady && user) {
    return <Navigate to="/account" replace />;
  }

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      pushToast('Signed in with Google', 'success');
      navigate('/account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSentMessage('');
    setLoading(true);
    try {
      if (mode === 'forgot') {
        await resetPassword(email);
        setResetSentMessage(
          `Password reset link sent to ${email.trim()}. Check your inbox (and spam folder) to choose a new password.`,
        );
        pushToast('Password reset email sent', 'success');
        return;
      }

      if (mode === 'login') {
        await signInWithEmail(email, password);
        pushToast('Welcome back to RODROW!', 'success');
      } else {
        const { verificationSent } = await registerWithEmail(name, email, password);
        pushToast(
          verificationSent
            ? `Account created! Verification link sent to ${email.trim()}.`
            : 'Account created! Please verify your email in Account settings.',
          'success',
        );
      }
      navigate('/account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validateBdPhone(phone)) {
      setError('Enter a valid BD mobile number (e.g. 01712345678).');
      return;
    }

    const e164Phone = `+88${normalizeBdPhone(phone)}`;
    setLoading(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        });
      }
      const result = await signInWithPhoneNumber(auth, e164Phone, recaptchaRef.current);
      setConfirmation(result);
      pushToast(`OTP sent to ${e164Phone}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send OTP.';
      if (msg.includes('operation-not-allowed') || msg.includes('billing-not-enabled')) {
        setError(
          'Phone OTP sign-in requires enabling Phone provider in Firebase Authentication Console. Use Google or Email Sign-In right now.',
        );
      } else {
        setError(msg);
      }
      try {
        recaptchaRef.current?.clear();
      } catch {
        // ignore
      }
      recaptchaRef.current = null;
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmation || otp.trim().length < 6) {
      setError('Enter the 6-digit OTP code sent to your mobile.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await confirmation.confirm(otp.trim());
      pushToast('Mobile number verified!', 'success');
      navigate('/account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-12">
      <SeoHead title="Sign In or Create Account | RODROW" description="Sign in to RODROW via Google, Email, or Mobile OTP." />

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-[#081B33]">
            {authMethod === 'phone'
              ? 'Mobile OTP Sign In'
              : mode === 'forgot'
                ? 'Reset Your Password'
                : mode === 'login'
                  ? 'Sign In to RODROW'
                  : 'Create Customer Account'}
          </h1>
          <p className="text-xs text-slate-500">
            Save delivery addresses, track orders live, and collect vouchers &amp; reward points.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGoogle()}
          className="w-full h-10 px-4 rounded-xl bg-[#081B33] text-white text-sm font-semibold hover:bg-[#102A4C] transition-colors cursor-pointer"
        >
          Continue with Google
        </button>

        <div className="relative flex items-center">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink mx-3 text-[11px] text-slate-400">or choose method</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setAuthMethod('email');
              setError('');
              setResetSentMessage('');
            }}
            className={`h-9 flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              authMethod === 'email' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMethod('phone');
              setError('');
              setResetSentMessage('');
            }}
            className={`h-9 flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              authMethod === 'phone' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Phone OTP</span>
          </button>
        </div>

        {authMethod === 'email' ? (
          <>
            <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setResetSentMessage('');
                }}
                className={`font-semibold pb-1 cursor-pointer ${
                  mode === 'login' ? 'text-[#FF5500] border-b-2 border-[#FF5500]' : 'text-slate-500'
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
                className={`font-semibold pb-1 cursor-pointer ${
                  mode === 'register' ? 'text-[#FF5500] border-b-2 border-[#FF5500]' : 'text-slate-500'
                }`}
              >
                New Registration
              </button>
            </div>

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
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#FF5500]"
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
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#FF5500]"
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
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#FF5500]"
                  />
                </div>
              )}

              {resetSentMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{resetSentMessage}</span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 px-4 rounded-xl bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] transition-colors cursor-pointer"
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
                  className="w-full text-xs font-medium text-slate-600 hover:text-[#081B33] cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </form>
          </>
        ) : (
          <form onSubmit={confirmation ? handleVerifyOtp : handleSendOtp} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-700">
                Bangladesh Mobile Number
              </label>
              <div className="flex">
                <span className="inline-flex items-center px-3 h-10 rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 text-xs font-mono text-slate-600">
                  +88
                </span>
                <input
                  id="auth-phone"
                  type="tel"
                  required
                  disabled={Boolean(confirmation)}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01712345678"
                  className="flex-1 h-10 px-3 text-sm font-mono border border-slate-300 rounded-r-xl focus:outline-none focus:border-[#FF5500]"
                />
              </div>
            </div>

            {confirmation && (
              <div className="space-y-1">
                <label htmlFor="auth-otp" className="block text-xs font-medium text-slate-700">
                  6-Digit SMS OTP
                </label>
                <input
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="w-full h-10 px-3 text-sm font-mono tracking-widest border border-slate-300 rounded-xl focus:outline-none focus:border-[#FF5500]"
                />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 px-4 rounded-xl bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loading ? 'Processing...' : confirmation ? 'Verify OTP & Sign In' : 'Send OTP Code'}</span>
            </button>

            {confirmation && (
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  setOtp('');
                }}
                className="w-full text-xs text-slate-500 hover:text-[#081B33] cursor-pointer"
              >
                Use a different mobile number
              </button>
            )}
          </form>
        )}

        <div id="recaptcha-container" />
      </div>
    </div>
  );
}
