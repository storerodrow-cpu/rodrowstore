import { lazy, Suspense } from 'react';
import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './hooks/useAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Toaster } from './components/Toaster';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ChatSupportFab } from './components/ChatSupportFab';
import { AnalyticsScripts } from './components/AnalyticsScripts';
import { ProtectedUserRoute } from './components/ProtectedRoutes';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

const Shop = lazy(() => import('./pages/Shop'));
const ProductDetails = lazy(() => import('./pages/ProductDetails'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'));
const TrackOrder = lazy(() => import('./pages/TrackOrder'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const Account = lazy(() => import('./pages/Account'));
const PolicyPage = lazy(() => import('./pages/PolicyPage'));
const AdminRoutes =
  import.meta.env.MODE !== 'capacitor' ? lazy(() => import('./admin/AdminRoutes')) : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteLoader() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-[#081B33] border-t-[#FF5500] rounded-full animate-spin" />
    </div>
  );
}

function StorefrontLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B0F17] safe-bottom pb-14 md:pb-0">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
      <MobileBottomNav />
      <OfflineIndicator />
      <ChatSupportFab />
      <Toaster />
      <AnalyticsScripts />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoader />}>
              <Routes>
                <Route element={<StorefrontLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/shop" element={<Shop />} />
                  <Route path="/product/:id" element={<ProductDetails />} />
                  <Route path="/cart" element={<Cart />} />
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/order-success/:id" element={<OrderSuccess />} />
                  <Route path="/track" element={<TrackOrder />} />
                  <Route path="/policies/:slug" element={<PolicyPage />} />
                  <Route path="/login" element={<AuthPage />} />
                  <Route path="/register" element={<AuthPage />} />
                  <Route element={<ProtectedUserRoute />}>
                    <Route path="/account" element={<Account />} />
                  </Route>
                  <Route path="*" element={<NotFound />} />
                </Route>

                {AdminRoutes && <Route path="/admin/*" element={<AdminRoutes />} />}
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
