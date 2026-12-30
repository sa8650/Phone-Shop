import { Navigate, Route, Routes } from "react-router";
import { ConsoleShell } from "./shell";
import { AnalyticsPage, DashboardPage } from "./Overview";
import { OrderDetailPage, OrdersPage, PaymentsPage, ReturnsPage } from "./Orders";
import { BrandsPage, CategoriesPage, InventoryPage, ProductEditorPage, ProductsPage, ReviewsPage } from "./Catalog";
import { BannersPage, CouponsPage, HomepagePage } from "./Marketing";
import { FaqsPage, MessagesPage, NewsletterPage, PagesPage } from "./Content";
import { AuditPage, HealthPage, SettingsPage } from "./Settings";
import { ChatsPage } from "./Chats";
import { PaymentMethodsPage } from "./PaymentMethods";
import { CustomersPage, StaffPage } from "./Admin";

/** Every console screen lives under one shell, so navigation, badges and the guard stay in one place. */
export function ConsoleApp() {
  return (
    <Routes>
      <Route element={<ConsoleShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="payment-methods" element={<PaymentMethodsPage />} />
        <Route path="returns" element={<ReturnsPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductEditorPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="coupons" element={<CouponsPage />} />
        <Route path="banners" element={<BannersPage />} />
        <Route path="homepage" element={<HomepagePage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="chats" element={<ChatsPage />} />
        <Route path="newsletter" element={<NewsletterPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="pages" element={<PagesPage />} />
        <Route path="faqs" element={<FaqsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="health" element={<HealthPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="*" element={<Navigate to="/console" replace />} />
      </Route>
    </Routes>
  );
}
