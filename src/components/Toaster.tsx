import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToastStore } from '../store/toastStore';

export function Toaster() {
  const { toasts, dismiss } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-28 md:bottom-20 right-4 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-medium ${
            t.type === 'success'
              ? 'bg-[#081B33] text-white border-[#081B33]'
              : t.type === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : 'bg-white text-[#081B33] border-slate-200'
          }`}
        >
          {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#FF5500] shrink-0" />}
          {t.type === 'error' && <AlertCircle className="w-4 h-4 text-white shrink-0" />}
          {t.type === 'info' && <Info className="w-4 h-4 text-[#FF5500] shrink-0" />}
          <span className="flex-1 leading-snug">{t.message}</span>
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
