import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { useStoreSettings } from '../hooks/useSettings';
import { useUiStore } from '../store/uiStore';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

const SHOP_LINKS = [
  { label: 'All Products', to: '/shop' },
  { label: 'Smart Tech', to: '/shop?category=smart-tech' },
  { label: 'Audio Gear', to: '/shop?category=audio-gear' },
  { label: 'Carry & Bags', to: '/shop?category=carry-bags' },
  { label: 'Apparel', to: '/shop?category=apparel' },
  { label: 'Footwear', to: '/shop?category=footwear' },
];

export function Footer() {
  const navigate = useNavigate();
  const { data: settings } = useStoreSettings();
  const { language, toggleLanguage } = useUiStore();
  const [trackCode, setTrackCode] = useState('');

  const whatsappDigits = (settings?.whatsappNumber || '').replace(/\D/g, '');
  const messengerUser = (settings?.messengerUsername || '').trim();
  const supportEmail = (settings?.supportEmail || 'support@rodrow.com').trim();
  const supportPhone = (settings?.supportPhone || '+880 1700-000000').trim();
  const supportAddress = (settings?.supportAddress || 'Banani, Dhaka 1213, Bangladesh').trim();

  const handleQuickTrack = (e: FormEvent) => {
    e.preventDefault();
    const clean = trackCode.trim().toUpperCase();
    if (!clean) {
      navigate('/track');
      return;
    }
    navigate(`/track?order=${encodeURIComponent(clean)}`);
    setTrackCode('');
  };

  return (
    <footer className="mt-20 bg-white border-t border-slate-200">
      {/* Slim brand accent line */}
      <div className="h-[3px] bg-gradient-to-r from-[#FF5500] via-[#FF8A00] to-[#081B33]" />

      {/* Storefront value strip */}
      <div className="border-b border-slate-100 bg-slate-50/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="flex items-start gap-3">
            <Truck className="w-5 h-5 text-[#FF5500] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#081B33]">64-District Delivery</p>
              <p className="text-[11.5px] text-slate-500 mt-0.5">Fast courier dispatch nationwide</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#FF5500] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#081B33]">Quality Checked</p>
              <p className="text-[11.5px] text-slate-500 mt-0.5">Every order inspected before packing</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <RefreshCw className="w-5 h-5 text-[#FF5500] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#081B33]">7-Day Exchange</p>
              <p className="text-[11.5px] text-slate-500 mt-0.5">Simple size or defect replacement</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Wallet className="w-5 h-5 text-[#FF5500] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#081B33]">Flexible Checkout</p>
              <p className="text-[11.5px] text-slate-500 mt-0.5">Send Money or Cash on Delivery</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main footer columns */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-4">
            <Link to="/" className="inline-block" aria-label="RODROW Home">
              <img
                src={LOGO_URL}
                alt="RODROW"
                className="h-8 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </Link>
            <p className="text-[13px] leading-relaxed text-slate-600 max-w-xs">
              {settings?.tagline ||
                'Clean everyday tech, audio, carry, and breathable apparel curated for daily life in Bangladesh.'}
            </p>

            <div className="space-y-1.5 text-xs text-slate-600 pt-1">
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{supportAddress}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <a
                  href={`tel:${supportPhone.replace(/[^\d+]/g, '')}`}
                  className="hover:text-[#081B33] transition-colors"
                >
                  {supportPhone}
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <a
                  href={`mailto:${supportEmail}`}
                  className="hover:text-[#081B33] transition-colors"
                >
                  {supportEmail}
                </a>
              </div>
            </div>

            {(whatsappDigits || messengerUser) && (
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold text-[#081B33]">
                {whatsappDigits && (
                  <a
                    href={`https://wa.me/${whatsappDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:text-[#FF5500] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp</span>
                  </a>
                )}
                {messengerUser && (
                  <a
                    href={`https://m.me/${encodeURIComponent(messengerUser)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:text-[#FF5500] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-sky-600" />
                    <span>Messenger</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Shop Column */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="text-xs font-bold text-[#081B33] tracking-wide">Shop</h2>
            <ul className="space-y-2 text-[13px] text-slate-600">
              {SHOP_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="hover:text-[#FF5500] transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Care Column */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="text-xs font-bold text-[#081B33] tracking-wide">Customer Care</h2>
            <ul className="space-y-2 text-[13px] text-slate-600">
              <li>
                <Link to="/track" className="hover:text-[#FF5500] transition-colors whitespace-nowrap">
                  Track Order
                </Link>
              </li>
              <li>
                <Link to="/account" className="hover:text-[#FF5500] transition-colors whitespace-nowrap">
                  My Account
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-[#FF5500] transition-colors whitespace-nowrap">
                  Shopping Bag
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-[#FF5500] transition-colors whitespace-nowrap">
                  Sign In
                </Link>
              </li>
            </ul>
          </div>

          {/* Quick Order Lookup Column */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-xs font-bold text-[#081B33] tracking-wide">Quick Order Lookup</h2>
            <p className="text-[13px] text-slate-600 leading-relaxed max-w-sm">
              Enter your order number to check live packing, courier dispatch, and delivery status.
            </p>
            <form onSubmit={handleQuickTrack} className="flex items-center gap-2 max-w-sm">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="e.g. RDR-104281"
                aria-label="Order number for quick tracking"
                className="flex-1 min-w-0 h-10 px-3.5 text-xs font-mono uppercase rounded-lg border border-slate-300 bg-white text-[#081B33] placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#FF5500]"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Track</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
            <p className="text-[11.5px] text-slate-500">
              Free delivery on orders ৳{Number(settings?.freeDeliveryThreshold ?? 3500).toLocaleString('en-US')}+
            </p>
          </div>
        </div>
      </div>

      {/* Deep navy legal & payment bar */}
      <div className="bg-[#081B33] text-slate-300">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
          <p className="text-slate-400">
            &copy; {new Date().getFullYear()} RODROW. All rights reserved.
          </p>

          <p className="text-slate-300 text-center">
            bKash <span className="text-slate-500 px-1.5">&middot;</span> Nagad{' '}
            <span className="text-slate-500 px-1.5">&middot;</span> Rocket{' '}
            <span className="text-slate-500 px-1.5">&middot;</span> Upay{' '}
            <span className="text-slate-500 px-1.5">&middot;</span> Cash on Delivery
          </p>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 hover:border-slate-500 rounded-lg px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>{language === 'en' ? 'বাংলা' : 'English'}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
