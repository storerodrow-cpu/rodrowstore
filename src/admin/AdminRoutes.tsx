import { Route, Routes } from 'react-router-dom';
import { ProtectedAdminRoute } from '../components/ProtectedRoutes';
import AdminLogin from './AdminLogin';
import AdminLayout from './AdminLayout';
import AdminDashboard from './AdminDashboard';
import AdminProducts from './AdminProducts';
import AdminCategories from './AdminCategories';
import AdminOrders from './AdminOrders';
import AdminCustomers from './AdminCustomers';
import AdminCoupons from './AdminCoupons';
import AdminSettings from './AdminSettings';
import AdminInventory from './AdminInventory';
import AdminMarketing from './AdminMarketing';
import AdminReviews from './AdminReviews';
import AdminReports from './AdminReports';
import AdminTeam from './AdminTeam';
import AdminEmails from './AdminEmails';
import AdminGrowth from './AdminGrowth';
import NotFound from '../pages/NotFound';

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="login" element={<AdminLogin />} />
      <Route element={<ProtectedAdminRoute />}>
        <Route element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="inventory" element={<AdminInventory />} />
          <Route path="categories" element={<AdminCategories />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="emails" element={<AdminEmails />} />
          <Route path="marketing" element={<AdminMarketing />} />
          <Route path="coupons" element={<AdminCoupons />} />
          <Route path="reviews" element={<AdminReviews />} />
          <Route path="growth" element={<AdminGrowth />} />
          <Route path="customers" element={<AdminCustomers />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="team" element={<AdminTeam />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
