import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, X } from 'lucide-react';
import { useStoreSettings } from '../hooks/useSettings';
import { openExternalUrl } from '../lib/platform';

export function ChatSupportFab() {
  const { pathname } = useLocation();
  const { data: settings } = useStoreSettings();
  const [open, setOpen] = useState(false);

  const whatsapp = (settings?.whatsappNumber || '8801700000000').replace(/\D/g, '');
  const messenger = (settings?.messengerUsername || 'rodrowstorebd').trim();
  const hideOnMobileProduct = pathname.startsWith('/product/');

  return (
    <div
      className={`fixed bottom-16 md:bottom-5 right-3.5 md:right-5 z-30 flex flex-col items-end ${
        hideOnMobileProduct ? 'hidden md:flex' : ''
      }`}
    >
      {open && (
        <div className="mb-2 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 w-52 space-y-2 animate-slide-up">
          <div className="flex items-center justify-between text-xs font-bold text-[#081B33]">
            <span>Need Help?</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close support menu"
              className="p-0.5 text-slate-400 hover:text-[#081B33]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => void openExternalUrl(`https://wa.me/${whatsapp}`)}
            className="w-full h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>WhatsApp Support</span>
          </button>
          <button
            type="button"
            onClick={() => void openExternalUrl(`https://m.me/${messenger}`)}
            className="w-full h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Messenger Chat</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open customer chat support"
        className="w-10 h-10 rounded-full bg-[#081B33] text-white shadow-lg border border-white/20 flex items-center justify-center hover:bg-[#FF5500] transition-colors cursor-pointer"
      >
        <MessageCircle className="w-4 h-4" />
      </button>
    </div>
  );
}
