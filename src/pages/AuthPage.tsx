import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToastStore } from '../store/toastStore';
import { SeoHead } from '../components/SeoHead';

export default function AuthPage() {
  const { user, authReady, signInWithEmail, registerWithEmail, resetPassword } = useAuth();
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.push);

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [resetSentMessage, setResetSentMessage] = useState('');
  const [loading, setLoading] = useState(false);

  if (authReady && user) {
    return <Navigate to="/account" replace />;
  }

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

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-12">
      <SeoHead
        title="Sign In or Create Account | RODROW"
        description="Sign in or create your RODROW customer account using your email address."
      />

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF5500]">
            <Mail className="w-3.5 h-3.5" />
            <span>RODROW Account</span>
          </div>
          <h1 className="text-xl font-bold text-[#081B33]">
            {mode === 'forgot'
              ? 'Reset Your Password'
              : mode === 'login'
                ? 'Sign In with Email'
                : 'Create Customer Account'}
          </h1>
          <p className="text-xs text-slate-500">
            Save delivery addresses, track orders live, and collect vouchers &amp; reward points.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-slate-100 pb-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setResetSentMessage('');
            }}
            className={`font-semibold pb-1.5 cursor-pointer ${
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
            className={`font-semibold pb-1.5 cursor-pointer ${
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
      </div>
    </div>
  );
}
