import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { ThemeProvider } from './context/ThemeContext'
import { CompanyProvider } from './context/CompanyContext'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Loader from './components/Loader'

// --- الصفحات — تُحمَّل عند الطلب (Code splitting) لتسريع التحميل الأول ---
const Home              = lazy(() => import('./pages/Home'))
const Shop              = lazy(() => import('./pages/Shop'))
const ProductDetail     = lazy(() => import('./pages/ProductDetail'))
const Contact           = lazy(() => import('./pages/Contact'))
const ForgotPassword    = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword     = lazy(() => import('./pages/ResetPassword'))
const Calculator        = lazy(() => import('./pages/Calculator'))
const Cart              = lazy(() => import('./pages/Cart'))
const Login             = lazy(() => import('./pages/Login'))
const Register          = lazy(() => import('./pages/Register'))
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard'))
const NotFound          = lazy(() => import('./pages/NotFound'))

// --- لوحة التحكم ---
const DashboardLayout = lazy(() => import('./components/dashboard/DashboardLayout'))
const AdminOverview   = lazy(() => import('./pages/admin/Overview'))
const AdminOrders     = lazy(() => import('./pages/admin/Orders'))
const AdminOrderDetail = lazy(() => import('./pages/admin/OrderDetail'))
const AdminSaleEditor = lazy(() => import('./pages/admin/SaleEditor'))
const AdminProjects   = lazy(() => import('./pages/admin/Projects'))
const AdminProjectDetail = lazy(() => import('./pages/admin/ProjectDetail'))
const AdminTeam       = lazy(() => import('./pages/admin/Team'))
const AdminTickets    = lazy(() => import('./pages/admin/Tickets'))
const AdminTicketDetail = lazy(() => import('./pages/admin/TicketDetail'))
const AdminWarranties = lazy(() => import('./pages/admin/Warranties'))
const AdminExpenses   = lazy(() => import('./pages/admin/Expenses'))
const AdminFinance    = lazy(() => import('./pages/admin/Finance'))
const AdminAnalytics  = lazy(() => import('./pages/admin/Analytics'))
const AdminProducts   = lazy(() => import('./pages/admin/Products'))
const AdminCatalog    = lazy(() => import('./pages/admin/Catalog'))
const AdminInventory  = lazy(() => import('./pages/admin/Inventory'))
const AdminCustomers  = lazy(() => import('./pages/admin/Customers'))
const AdminCustomerDetail = lazy(() => import('./pages/admin/CustomerDetail'))
const AdminLeads      = lazy(() => import('./pages/admin/Leads'))
const AdminFollowUps  = lazy(() => import('./pages/admin/FollowUps'))
const AdminQuotes     = lazy(() => import('./pages/admin/Quotes'))
const AdminQuoteEditor = lazy(() => import('./pages/admin/QuoteEditor'))
const AdminQuoteDetail = lazy(() => import('./pages/admin/QuoteDetail'))
const AdminSettings   = lazy(() => import('./pages/admin/Settings'))

// --- معرض المكوّنات: وضع التطوير فقط — الشرط يُحذف كلياً من نسخة الإنتاج ---
const UiGallery = import.meta.env.DEV ? lazy(() => import('./pages/dev/UiGallery')) : null

// ======================================================
// المكوّن الجذر للتطبيق — يُضبط المزودات والمسارات
// ======================================================
export default function App() {
  return (
    <ThemeProvider>
    <CompanyProvider>
    <AuthProvider>
      <CartProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>

          {/* إشعارات Toast عربية وموجهة RTL */}
          <Toaster
            position="top-center"
            toastOptions={{
              duration: 3000,
              style: {
                fontFamily: 'Tajawal, sans-serif',
                fontSize: '14px',
                direction: 'rtl',
                borderRadius: '8px',
                padding: '12px 16px',
                background: 'rgb(var(--c-surface))',
                color: 'rgb(var(--c-fg))',
                border: '1px solid rgb(var(--c-border))',
                boxShadow: '0 4px 24px rgb(var(--c-shadow) / 0.08)',
              },
              success: { iconTheme: { primary: 'rgb(var(--c-success-600))', secondary: 'rgb(var(--c-surface))' } },
              error:   { iconTheme: { primary: 'rgb(var(--c-danger-500))', secondary: 'rgb(var(--c-surface))' } },
            }}
          />

          <Suspense fallback={<Loader fullPage text="جاري التحميل..." />}>
          <Routes>
            {/* ===== الصفحات العامة (مع Navbar + Footer) ===== */}
            <Route element={<Layout />}>
              <Route index             element={<Home />} />
              <Route path="shop"       element={<Shop />} />
              <Route path="shop/:id"   element={<ProductDetail />} />
              <Route path="contact"    element={<Contact />} />
              <Route path="calculator" element={<Calculator />} />
              <Route path="cart"       element={<Cart />} />

              {/* حساب العميل — يتطلب تسجيل دخول */}
              <Route
                path="dashboard"
                element={
                  <ProtectedRoute>
                    <CustomerDashboard />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* ===== لوحة التحكم — تتطلب صلاحية مدير (ومفروضة أيضاً بـ RLS في القاعدة) ===== */}
            <Route
              path="admin"
              element={
                <ProtectedRoute requireAdmin>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index           element={<AdminOverview />} />
              <Route path="customers" element={<AdminCustomers />} />
              <Route path="customers/:id" element={<AdminCustomerDetail />} />
              <Route path="leads"     element={<AdminLeads />} />
              <Route path="follow-ups" element={<AdminFollowUps />} />
              <Route path="quotes" element={<AdminQuotes />} />
              <Route path="quotes/new" element={<AdminQuoteEditor />} />
              <Route path="quotes/:id" element={<AdminQuoteDetail />} />
              <Route path="quotes/:id/edit" element={<AdminQuoteEditor />} />
              <Route path="orders"   element={<AdminOrders />} />
              <Route path="orders/new" element={<AdminSaleEditor />} />
              <Route path="orders/:id" element={<AdminOrderDetail />} />
              <Route path="projects" element={<AdminProjects />} />
              <Route path="projects/:id" element={<AdminProjectDetail />} />
              <Route path="team" element={<AdminTeam />} />
              <Route path="maintenance" element={<AdminTickets />} />
              <Route path="maintenance/:id" element={<AdminTicketDetail />} />
              <Route path="warranties" element={<AdminWarranties />} />
              <Route path="expenses" element={<AdminExpenses />} />
              <Route path="finance"  element={<AdminFinance />} />
              <Route path="analytics" element={<AdminAnalytics />} />
              <Route path="products"  element={<AdminProducts />} />
              <Route path="catalog"   element={<AdminCatalog />} />
              <Route path="inventory" element={<AdminInventory />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>

            {/* ===== معرض نظام التصميم (تطوير فقط، بدون حماية) ===== */}
            {UiGallery && (
              <Route path="__ui" element={<DashboardLayout />}>
                <Route index element={<UiGallery />} />
              </Route>
            )}

            {/* ===== صفحات المصادقة (بدون Navbar/Footer) ===== */}
            <Route path="login"    element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password"  element={<ResetPassword />} />

            {/* ===== صفحة 404 ===== */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
    </CompanyProvider>
    </ThemeProvider>
  )
}
