import { NavLink, useLocation } from 'react-router-dom';
import { Grid2x2, Home, ShoppingBag, User } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { useUiStore } from '../store/uiStore';
import { COPY } from '../lib/i18n';

export function MobileBottomNav() {
  const { pathname } = useLocation();
  const items = useCartStore((s) => s.items);
  const language = useUiStore((s) => s.language);
  const t = COPY[language];

  // Product detail page has its own sticky Buy Now bar at the bottom
  if (pathname.startsWith('/product/')) {
    return null;
  }

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[54px] text-[10px] font-semibold uppercase tracking-[0.06em] transition-colors ${
      isActive ? 'text-[#FF4500]' : 'text-[#0B0F17]/55'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E8E5DF] safe-bottom flex items-stretch"
    >
      <NavLink to="/" end className={tabClass}>
        <Home className="w-4 h-4" />
        <span>{t.home}</span>
      </NavLink>
      <NavLink to="/shop" className={tabClass}>
        <Grid2x2 className="w-4 h-4" />
        <span>{t.categories}</span>
      </NavLink>
      <NavLink to="/cart" className={tabClass}>
        <div className="relative">
          <ShoppingBag className="w-4 h-4" />
          {itemCount > 0 && (
            <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 bg-[#FF4500] text-white text-[9px] font-mono font-bold flex items-center justify-center">
              {itemCount}
            </span>
          )}
        </div>
        <span>{t.cart}</span>
      </NavLink>
      <NavLink to="/account" className={tabClass}>
        <User className="w-4 h-4" />
        <span>{t.account}</span>
      </NavLink>
    </nav>
  );
}
