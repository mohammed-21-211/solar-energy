// ======================================================
// أنواع البيانات (TypeScript Types) للمشروع بأكمله
// ======================================================

// --- المستخدم ---
export type UserRole = 'admin' | 'customer'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  phone?: string | null
  // الدور مشتق من عضوية المؤسسة (organization_members) وليس من جدول profiles
  role: UserRole
  created_at: string
}

// --- المنتجات ---
export type ProductCategory = 'panel' | 'battery' | 'inverter' | 'accessory'

export interface Product {
  id: string
  organization_id?: string // معرّف المؤسسة (Multi-Tenant)
  name: string
  description: string
  price: number        // بالليرة السورية
  category: ProductCategory
  image_url: string
  power_watts?: number   // للألواح: القدرة بالواط
  capacity_kwh?: number  // للبطاريات: السعة بالكيلواط/ساعة
  voltage?: number       // الجهد الكهربائي
  stock_quantity: number
  is_featured: boolean
  created_at: string
}

// --- الطلبات ---
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

export interface OrderItem {
  id: string
  organization_id?: string
  order_id: string
  product_id: string
  product: Product
  quantity: number
  unit_price: number
}

export interface Order {
  id: string
  organization_id?: string
  user_id: string
  status: OrderStatus
  total_amount: number
  shipping_address: string
  phone: string
  notes?: string
  items: OrderItem[]
  created_at: string
  updated_at: string
}

// --- سلة التسوق (Client-Side) ---
export interface CartItem {
  product: Product
  quantity: number
}

// --- حاسبة الطاقة الشمسية ---
// المحرك وأنواعه الكاملة في src/lib/solar. الأنواع التالية هي الشكل المشترك
// الذي تعرضه الواجهة وتُخزّنه القاعدة، ويبقى متوافقاً مع الحسابات المحفوظة
// قبل المرحلة 2 (كانت لا تحتوي إلا هذه الحقول).

/** @deprecated استخدم LoadInput من src/lib/solar — باقٍ لتوافق البيانات القديمة */
export interface ApplianceInput {
  id: string
  name: string
  watts: number
  hoursPerDay: number
  quantity: number
}

/** @deprecated استخدم SolarSystemInput من src/lib/solar */
export interface SolarCalculationInput {
  appliances: ApplianceInput[]
  sunHoursPerDay: number
  batteryDays: number
}

/** الحقول الخمسة التي تعرضها كل الحسابات المحفوظة (قديمة وجديدة) */
export interface SolarCalculationResult {
  totalDailyWh: number          // إجمالي الاستهلاك اليومي بالواط/ساعة
  recommendedPanelWatts: number // إجمالي قدرة الألواح المطلوبة (واط)
  panelCount: number            // عدد الألواح
  batteryCapacityKwh: number    // سعة البطاريات الاسمية (كيلواط/ساعة)
  inverterKva: number           // حجم الإنفرتر (كيلو فولت أمبير)
}

export interface SavedCalculation {
  id: string
  organization_id?: string
  user_id: string
  name: string
  /** مدخلات الحساب كما حُفظت — تُوحَّد عبر normalizeStoredInput قبل الاستخدام */
  input_data: unknown
  /** النتيجة كما حُفظت؛ الصفوف الجديدة تحمل تفاصيل المرحلة 2 أيضاً */
  result_data: SolarCalculationResult
  created_at: string
}

// --- لوحة التحكم (Admin Statistics) ---
export interface DashboardStats {
  totalOrders: number
  pendingOrders: number
  totalRevenue: number
  totalProducts: number
}

// --- تصفية المنتجات ---
export interface ProductFilter {
  category: ProductCategory | 'all'
  minPrice: number
  maxPrice: number
  searchQuery: string
  sortBy: 'price_asc' | 'price_desc' | 'newest' | 'popular'
}
