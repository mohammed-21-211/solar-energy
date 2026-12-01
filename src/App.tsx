import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { ThemeProvider } from './context/ThemeContext'
import { CompanyProvider } from './context/CompanyContext'
import Layout from './components/Layout'
// الرئيسية صفحة الهبوط: ضمن الحزمة الأساسية لتُرسم مباشرة بلا طلب شبكة إضافي (أسرع LCP)
import Home from './pages/Home'
import ProtectedRoute from './components/ProtectedRoute'
import Loader from './components/Loader'
import RequireAccess from './components/RequireAccess'
import RecoveryRedirect from './components/RecoveryRedirect'
import { SECTION_ACCESS, type AdminSection } from './lib/adminAccess'

// --- الصفحات — تُحمَّل عند الطلب (Code splitting) لتسريع التحميل الأول ---

const Shop              = lazy(() => import('./pages/Shop'))
const ProductDetail     = lazy(() => import('./pages/ProductDetail'))
const Contact           = lazy(() => import('./pages/Contact'))
const Privacy           = lazy(() => import('./pages/Privacy'))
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
const AdminStaff      = lazy(() => import('./pages/admin/Staff'))
const AdminAuditLog   = lazy(() => import('./pages/admin/AuditLog'))
const AdminExchangeRates = lazy(() => import('./pages/admin/ExchangeRates'))

// --- معرض المكوّنات: وضع التطوير فقط — الشرط يُحذف كلياً من نسخة الإنتاج ---
const UiGallery = import.meta.env.DEV ? lazy(() => import('./pages/dev/UiGallery')) : null

// ======================================================
// المكوّن الجذر للتطبيق — يُضبط المزودات والمسارات
// ======================================================
/** يحمي صفحة بصلاحيات قسمها (انظر lib/adminAccess) */
const guard = (section: AdminSection, element: React.ReactElement) => (
  <RequireAccess {...SECTION_ACCESS[section]}>{element}</RequireAccess>
)

export default function App() {
  return (
    <ThemeProvider>
    <CompanyProvider>
    <AuthProvider>
      <CartProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>

          <RecoveryRedirect />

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
              <Route path="privacy"    element={<Privacy />} />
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

            {/* ===== لوحة التحكم — للمالك/المدير والموظفين بأدوارهم (والصلاحيات مفروضة بـ RLS في القاعدة) ===== */}
            <Route
              path="admin"
              element={
                <ProtectedRoute requireStaff>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index           element={<AdminOverview />} />
              <Route path="customers" element={guard('customers', <AdminCustomers />)} />
              <Route path="customers/:id" element={guard('customers', <AdminCustomerDetail />)} />
              <Route path="leads"     element={guard('leads', <AdminLeads />)} />
              <Route path="follow-ups" element={guard('followUps', <AdminFollowUps />)} />
              <Route path="quotes" element={guard('quotes', <AdminQuotes />)} />
              <Route path="quotes/new" element={guard('quotes', <AdminQuoteEditor />)} />
              <Route path="quotes/:id" element={guard('quotes', <AdminQuoteDetail />)} />
              <Route path="quotes/:id/edit" element={guard('quotes', <AdminQuoteEditor />)} />
              <Route path="orders"   element={guard('orders', <AdminOrders />)} />
              <Route path="orders/new" element={guard('orders', <AdminSaleEditor />)} />
              <Route path="orders/:id" element={guard('orders', <AdminOrderDetail />)} />
              <Route path="projects" element={guard('projects', <AdminProjects />)} />
              <Route path="projects/:id" element={guard('projects', <AdminProjectDetail />)} />
              <Route path="team" element={guard('team', <AdminTeam />)} />
              <Route path="maintenance" element={guard('maintenance', <AdminTickets />)} />
              <Route path="maintenance/:id" element={guard('maintenance', <AdminTicketDetail />)} />
              <Route path="warranties" element={guard('warranties', <AdminWarranties />)} />
              <Route path="expenses" element={guard('expenses', <AdminExpenses />)} />
              <Route path="finance"  element={guard('finance', <AdminFinance />)} />
              <Route path="analytics" element={guard('analytics', <AdminAnalytics />)} />
              <Route path="products"  element={guard('products', <AdminProducts />)} />
              <Route path="catalog"   element={guard('catalog', <AdminCatalog />)} />
              <Route path="inventory" element={guard('inventory', <AdminInventory />)} />
              <Route path="settings" element={guard('settings', <AdminSettings />)} />
              <Route path="exchange-rates" element={guard('exchangeRates', <AdminExchangeRates />)} />
              <Route path="staff" element={guard('staff', <AdminStaff />)} />
              <Route path="audit" element={guard('audit', <AdminAuditLog />)} />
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
