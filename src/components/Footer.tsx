import { Link } from 'react-router-dom';
import { useStoreSettings } from '../hooks/useSettings';
import { useUiStore } from '../store/uiStore';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

export function Footer() {
  const { data: settings } = useStoreSettings();
  const { language, toggleLanguage } = useUiStore();

  return (
    <footer className="bg-[#081B33] text-slate-300 border-t border-slate-800 mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b border-slate-800">
          <div className="space-y-3">
            <div className="inline-block bg-white px-2.5 py-1.5 rounded-lg">
              <img src={LOGO_URL} alt="RODROW" className="h-6 w-auto object-contain" />
            </div>
            <p className="text-xs leading-relaxed text-slate-400 max-w-xs">
              {settings?.tagline ||
                'Fast, dependable everyday tech, fashion & carry essentials delivered across Bangladesh.'}
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-white tracking-wide">Customer Care</h2>
            <ul className="space-y-1.5 text-xs">
              <li>
                <Link to="/shop" className="hover:text-white transition-colors">
                  All Products
                </Link>
              </li>
              <li>
                <Link to="/track" className="hover:text-white transition-colors">
                  Track Your Order
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-white transition-colors">
                  Shopping Bag
                </Link>
              </li>
              <li>
                <Link to="/account" className="hover:text-white transition-colors">
                  My Account & Orders
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold text-white tracking-wide">Support & Payments</h2>
            <div className="text-xs text-slate-400 space-y-1">
              <p>{settings?.supportAddress || 'Banani, Dhaka 1213, Bangladesh'}</p>
              <p>
                {settings?.supportPhone || '+880 1700-000000'} · {settings?.supportEmail || 'support@rodrow.com'}
              </p>
              <p className="text-slate-300 pt-1">bKash · Nagad · Rocket · Upay · Cash on Delivery</p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={toggleLanguage}
                className="text-xs font-medium px-2.5 py-1 rounded border border-slate-700 text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
              >
                {language === 'en' ? 'বাংলা ভাষা' : 'English'}
              </button>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} RODROW Bangladesh. All rights reserved.</p>
          <p>64-District Express Courier · Verified Payments</p>
        </div>
      </div>
    </footer>
  );
}
