import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  BellRing,
  Boxes,
  ExternalLink,
  FileSpreadsheet,
  FolderTree,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquareText,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  TicketPercent,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Toaster } from '../components/Toaster';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: BarChart3, end: true, minRole: 'staff' },
  { to: '/admin/products', label: 'Products', icon: Package, end: false, minRole: 'staff' },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes, end: false, minRole: 'staff' },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree, end: false, minRole: 'manager' },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, end: false, minRole: 'staff' },
  { to: '/admin/emails', label: 'Emails & Templates', icon: Mail, end: false, minRole: 'staff' },
  { to: '/admin/marketing', label: 'Flash & Banners', icon: Megaphone, end: false, minRole: 'manager' },
  { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent, end: false, minRole: 'manager' },
  { to: '/admin/reviews', label: 'Reviews & Q&A', icon: MessageSquareText, end: false, minRole: 'staff' },
  { to: '/admin/growth', label: 'Recovery & Policies', icon: BellRing, end: false, minRole: 'manager' },
  { to: '/admin/customers', label: 'Customers', icon: Users, end: false, minRole: 'manager' },
  { to: '/admin/reports', label: 'Sales Reports', icon: FileSpreadsheet, end: false, minRole: 'manager' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, end: false, minRole: 'super_admin' },
  { to: '/admin/team', label: 'Roles & Logs', icon: ShieldCheck, end: false, minRole: 'super_admin' },
] as const;

const ROLE_WEIGHT: Record<string, number> = {
  staff: 1,
  manager: 2,
  admin: 3,
  super_admin: 3,
};

export default function AdminLayout() {
  const { user, adminRole, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const userRank = ROLE_WEIGHT[adminRole || 'staff'] || 1;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
      isActive
        ? 'bg-[#FF5500] text-white'
        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#081B33] text-white border-r border-slate-900">
      <div className="h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between">
        <img src={LOGO_URL} alt="RODROW" className="h-6 w-auto object-contain" />
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close admin sidebar"
          className="lg:hidden p-1 text-slate-500 hover:text-[#081B33] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto" aria-label="Admin navigation">
        {NAV_ITEMS.filter((item) => userRank >= (ROLE_WEIGHT[item.minRole] || 1)).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setDrawerOpen(false)}
              className={linkClass}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-1.5">
        <Link
          to="/"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <span>View Storefront</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-red-300 hover:bg-slate-800 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex print:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-64 h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-[#081B33]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-[#081B33]">RODROW Admin Console</span>
            <span className="hidden sm:inline-block text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
              {adminRole || 'admin'}
            </span>
          </div>

          <span className="text-xs text-slate-500 truncate max-w-[180px] sm:max-w-xs">{user?.email}</span>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
