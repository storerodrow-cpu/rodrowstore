import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Shield } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import NotFound from '../pages/NotFound';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

export default function AdminLogin() {
  const { user, authReady, isAdmin, signInWithGoogle, signInWithEmail } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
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

  if (user && !isAdmin) {
    return <NotFound />;
  }

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmail = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signInWithEmail(email, password);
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
          <p className="text-xs text-slate-500">Authorized store administrators only.</p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGoogle()}
          className="w-full py-2.5 px-4 rounded-lg bg-[#081B33] text-white text-sm font-semibold hover:bg-[#102A4C] transition-colors cursor-pointer"
        >
          Sign in with Admin Google Account
        </button>

        <div className="relative flex items-center">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink mx-3 text-[11px] text-slate-400">or credentials</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={handleEmail} className="space-y-3">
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="admin-pass" className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              id="admin-pass"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
            />
          </div>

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
            {loading ? 'Verifying...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
