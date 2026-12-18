import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[65vh] flex flex-col items-center justify-center px-4 py-16 text-center space-y-4">
      <p className="text-xs font-mono font-semibold text-[#FF5500]">404</p>
      <h1 className="text-2xl sm:text-3xl font-bold text-[#081B33]">Page Not Found</h1>
      <p className="text-sm text-slate-500 max-w-md">
        The page you are looking for does not exist or may have been moved.
      </p>
      <Link
        to="/"
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#081B33] text-white text-xs sm:text-sm font-semibold hover:bg-[#102A4C] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Storefront</span>
      </Link>
    </div>
  );
}
