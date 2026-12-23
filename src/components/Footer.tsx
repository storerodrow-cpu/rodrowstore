import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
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
    <footer className="bg-[#0B0F17] text-white border-t border-white/10">
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pt-16 sm:pt-20 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-12 lg:gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-5">
            <Link to="/" className="inline-flex items-center rounded-lg bg-white px-3 py-2" aria-label="RODROW Home">
              <img
                src={LOGO_URL}
                alt="RODROW"
                className="h-6 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </Link>
            <p className="text-[13.5px] leading-relaxed text-white/60 max-w-xs">
              {settings?.tagline ||
                'Clean everyday tech, audio, carry, and breathable apparel curated for daily life across Bangladesh.'}
            </p>

            <div className="space-y-2 text-xs text-white/65 pt-1">
              <div className="flex items-center gap-2.5">
                <MapPin className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <span>{supportAddress}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <a
                  href={`tel:${supportPhone.replace(/[^\d+]/g, '')}`}
                  className="hover:text-white transition-colors"
                >
                  {supportPhone}
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <a
                  href={`mailto:${supportEmail}`}
                  className="hover:text-white transition-colors"
                >
                  {supportEmail}
                </a>
              </div>
            </div>

            {(whatsappDigits || messengerUser) && (
              <div className="flex flex-wrap items-center gap-5 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
                {whatsappDigits && (
                  <a
                    href={`https://wa.me/${whatsappDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-white/80 hover:text-[#FF7A00] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                    <span>WhatsApp</span>
                  </a>
                )}
                {messengerUser && (
                  <a
                    href={`https://m.me/${encodeURIComponent(messengerUser)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-white/80 hover:text-[#FF7A00] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-sky-400" />
                    <span>Messenger</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Shop Column */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">Shop</h2>
            <ul className="space-y-2.5 text-[13.5px] text-white/75">
              {SHOP_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="hover:text-[#FF7A00] transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Care Column */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">Customer Care</h2>
            <ul className="space-y-2.5 text-[13.5px] text-white/75">
              <li>
                <Link to="/track" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Track Order
                </Link>
              </li>
              <li>
                <Link to="/account" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  My Account
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Shopping Bag
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Sign In
                </Link>
              </li>
              <li>
                <Link to="/policies/return-policy" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Return &amp; Refund
                </Link>
              </li>
              <li>
                <Link to="/policies/shipping-policy" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Shipping Policy
                </Link>
              </li>
              <li>
                <Link to="/policies/privacy-policy" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/policies/terms" className="hover:text-[#FF7A00] transition-colors whitespace-nowrap">
                  Terms &amp; Conditions
                </Link>
              </li>
            </ul>
          </div>

          {/* Quick Order Lookup Column */}
          <div className="lg:col-span-4 space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">Quick Order Lookup</h2>
            <p className="text-[13.5px] text-white/60 leading-relaxed max-w-sm">
              Enter your order ID for live packing, courier dispatch, and delivery status across all 64 districts.
            </p>
            <form onSubmit={handleQuickTrack} className="flex items-center max-w-sm border-b border-white/30 focus-within:border-[#FF4500] pb-1.5 transition-colors">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="e.g. RDR-104281"
                aria-label="Order number for quick tracking"
                className="flex-1 min-w-0 h-10 bg-transparent text-xs font-mono uppercase text-white placeholder:normal-case placeholder:font-sans placeholder:text-white/35 focus:outline-none"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#FF4500] text-white text-xs font-semibold hover:bg-[#DC3B00] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Track</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
            <p className="text-[11.5px] text-white/45">
              Free delivery on orders ৳{Number(settings?.freeDeliveryThreshold ?? 3500).toLocaleString('en-US')}+
            </p>
          </div>
        </div>

        {/* Bottom Architectural Rule & Wordmark */}
        <div className="mt-14 pt-6 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-white/50">
          <p>&copy; {new Date().getFullYear()} RODROW. All rights reserved.</p>

          <p className="text-white/65 tracking-[0.06em] uppercase text-[11px] text-center">
            bKash <span className="text-white/25 px-2">&middot;</span> Nagad{' '}
            <span className="text-white/25 px-2">&middot;</span> Rocket{' '}
            <span className="text-white/25 px-2">&middot;</span> Upay{' '}
            <span className="text-white/25 px-2">&middot;</span> Cash on Delivery
          </p>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 rounded-lg text-[11px] font-semibold uppercase tracking-[0.1em] text-white/80 hover:text-white border border-white/20 hover:border-white/50 px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-[#FF7A00]" />
            <span>{language === 'en' ? 'বাংলা' : 'English'}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
