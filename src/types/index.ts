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

export type ProductStatus = 'active' | 'inactive' | 'discontinued'

export interface Product {
  id: string
  organization_id?: string // معرّف المؤسسة (Multi-Tenant)
  name: string
  description: string
  price: number        // بالليرة السورية
  /** الفئة القديمة (أربع قيم) — تُحدَّث تلقائياً من category_id عبر Trigger */
  category: ProductCategory
  image_url: string
  power_watts?: number   // للألواح: القدرة بالواط
  capacity_kwh?: number  // للبطاريات: السعة بالكيلواط/ساعة
  voltage?: number       // الجهد الكهربائي
  stock_quantity: number
  is_featured: boolean
  created_at: string

  // --- المرحلة 3 (اختيارية حتى تطبيق الترحيل 5) ---
  sku?: string | null
  barcode?: string | null
  category_id?: string | null
  brand_id?: string | null
  model?: string
  specs?: Record<string, string | number | boolean | null>
  min_stock?: number
  status?: ProductStatus
  warranty_months?: number | null
  datasheet_url?: string
  updated_at?: string
}

// --- الكتالوج (المرحلة 3) ---
export interface ProductCategoryRow {
  id: string
  organization_id: string
  name: string
  slug: string
  description: string
  legacy_key: ProductCategory | null
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface ProductBrand {
  id: string
  organization_id: string
  name: string
  country: string
  website: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Supplier {
  id: string
  organization_id: string
  name: string
  contact_name: string
  phone: string
  email: string
  address: string
  notes: string
  is_active: boolean
  created_at: string
  updated_at: string
}

/** تكلفة الشراء والمورّد — بيانات داخلية لا يراها الزوار */
export interface ProductCost {
  product_id: string
  organization_id: string
  purchase_price: number | null
  cost_currency: string
  supplier_id: string | null
  updated_at: string
  updated_by: string | null
}

// --- المخزون (المرحلة 3) ---
export type MovementType = 'initial' | 'purchase' | 'sale' | 'return' | 'adjustment' | 'damage' | 'loss'

export interface InventoryMovement {
  id: string
  organization_id: string
  product_id: string
  movement_type: MovementType
  quantity_change: number
  resulting_stock: number
  unit_cost: number | null
  reference_type: string | null
  reference_id: string | null
  note: string
  created_by: string | null
  created_at: string
}

export interface LowStockProduct {
  id: string
  organization_id: string
  name: string
  sku: string | null
  category_id: string | null
  stock_quantity: number
  min_stock: number
  status: string
  is_out_of_stock: boolean
}

// --- CRM (المرحلة 4) ---
export type CustomerType = 'individual' | 'company'
export type ContactSource = 'website' | 'calculator' | 'whatsapp' | 'phone' | 'referral' | 'walk_in' | 'social' | 'other'

export interface Customer {
  id: string
  organization_id: string
  customer_type: CustomerType
  name: string
  company_name: string
  phone: string
  phone_secondary: string
  email: string
  governorate: string
  address: string
  source: ContactSource
  notes: string
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface CustomerContact {
  id: string
  organization_id: string
  customer_id: string
  name: string
  job_title: string
  phone: string
  email: string
  is_primary: boolean
  created_at: string
}

export type LeadStage = 'new' | 'contacted' | 'site_visit' | 'quoted' | 'negotiation' | 'won' | 'lost'

export interface Lead {
  id: string
  organization_id: string
  name: string
  phone: string
  email: string
  governorate: string
  source: ContactSource
  interest: string
  expected_value: number | null
  currency: string
  stage: LeadStage
  lost_reason: string
  expected_close_date: string | null
  customer_id: string | null
  notes: string
  closed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type LeadActivityType = 'note' | 'call' | 'whatsapp' | 'visit' | 'email' | 'stage_change' | 'converted'

export interface LeadActivity {
  id: string
  organization_id: string
  lead_id: string
  activity_type: LeadActivityType
  body: string
  from_stage: LeadStage | null
  to_stage: LeadStage | null
  created_by: string | null
  created_at: string
}

export type FollowUpStatus = 'pending' | 'done' | 'cancelled'

export interface FollowUp {
  id: string
  organization_id: string
  lead_id: string | null
  customer_id: string | null
  title: string
  note: string
  due_at: string
  status: FollowUpStatus
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

// --- عروض الأسعار (المرحلة 5) ---
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected'
export type QuoteCurrency = 'SYP' | 'USD'
export type DiscountType = 'none' | 'percent' | 'amount'

export interface Quote {
  id: string
  organization_id: string
  quote_number: string
  title: string
  status: QuoteStatus
  customer_id: string | null
  lead_id: string | null
  recipient_name: string
  recipient_phone: string
  recipient_email: string
  recipient_address: string
  currency: QuoteCurrency
  /** ليرة سورية لكل 1 دولار، مثبَّت وقت التحرير */
  exchange_rate: number | null
  issue_date: string
  valid_until: string | null
  issued_at: string | null
  responded_at: string | null
  discount_type: DiscountType
  discount_value: number
  tax_rate: number
  subtotal: number
  discount_amount: number
  tax_amount: number
  total: number
  cost_total: number | null
  uncosted_items: number
  notes: string
  terms: string
  source_quote_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface QuoteItem {
  id: string
  organization_id: string
  quote_id: string
  position: number
  product_id: string | null
  name: string
  description: string
  unit: string
  quantity: number
  unit_price: number
  unit_cost: number | null
  cost_currency: QuoteCurrency
  line_total: number
}

export interface QuoteSettings {
  organization_id: string
  number_prefix: string
  validity_days: number
  tax_rate: number
  default_terms: string
  default_notes: string
  updated_at?: string
}

// --- الطلبات ---
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'

export type PaymentStatus = 'unpaid' | 'partial' | 'paid'
/** online: من المتجر · manual: أمر بيع يسجّله المدير · quote: محوَّل من عرض مقبول */
export type OrderChannel = 'online' | 'manual' | 'quote'

export interface OrderItem {
  id: string
  organization_id?: string
  order_id: string
  product_id: string | null
  product?: Product | null
  quantity: number
  unit_price: number
  // --- المرحلة 6 (اختيارية حتى تطبيق الترحيل 9) ---
  position?: number
  /** لقطة الاسم وقت البيع (فارغة في الطلبات القديمة ⇒ يُستخدم اسم المنتج) */
  name?: string
  description?: string
  unit?: string
  line_total?: number
}

export interface Order {
  id: string
  organization_id?: string
  /** null لأمر بيع يدوي لعميل بلا حساب في المتجر */
  user_id: string | null
  status: OrderStatus
  /** الإجمالي النهائي بعملة الطلب (بعد الخصم والضريبة) */
  total_amount: number
  shipping_address: string
  phone: string
  notes?: string | null
  items: OrderItem[]
  created_at: string
  updated_at: string

  // --- المرحلة 6 (اختيارية حتى تطبيق الترحيل 9) ---
  order_number?: string
  channel?: OrderChannel
  customer_id?: string | null
  customer_name?: string
  lead_id?: string | null
  source_quote_id?: string | null
  currency?: QuoteCurrency
  /** ليرة سورية لكل 1 دولار، مثبَّت وقت البيع */
  exchange_rate?: number | null
  subtotal?: number
  discount_type?: DiscountType
  discount_value?: number
  discount_amount?: number
  tax_rate?: number
  tax_amount?: number
  /** الإجمالي بالليرة للتحليلات (بسعر الصرف المثبَّت) */
  total_syp?: number
  /** المدفوع الفعّال بعملة الطلب (تحدّثه دوال الدفع فقط) */
  paid_amount?: number
  payment_status?: PaymentStatus
  stock_deducted?: boolean
  confirmed_at?: string | null
  shipped_at?: string | null
  delivered_at?: string | null
  cancelled_at?: string | null
  cancel_reason?: string
  created_by?: string | null
}

// --- المدفوعات والمصاريف (المرحلة 6) ---
export type PaymentMethod = 'cash' | 'bank_transfer' | 'transfer_office' | 'cheque' | 'other'

export interface Payment {
  id: string
  organization_id: string
  order_id: string
  /** كما استُلم، بعملة currency */
  amount: number
  currency: QuoteCurrency
  exchange_rate: number | null
  /** المحسوب بعملة الطلب (يحسبه الخادم) */
  applied_amount: number
  method: PaymentMethod
  paid_on: string
  reference: string
  note: string
  voided_at: string | null
  voided_by: string | null
  void_reason: string
  created_by: string | null
  created_at: string
}

export type ExpenseCategory =
  | 'rent' | 'salaries' | 'transport' | 'fuel' | 'marketing' | 'utilities' | 'maintenance' | 'supplies' | 'taxes' | 'other'
  // فئات مشاريع التركيب (الترحيل 10)
  | 'materials' | 'labor' | 'subcontract'

export interface Expense {
  id: string
  organization_id: string
  category: ExpenseCategory
  description: string
  amount: number
  currency: QuoteCurrency
  expense_date: string
  payment_method: PaymentMethod
  supplier_id: string | null
  order_id: string | null
  /** مشروع التركيب الذي يخصّه المصروف (الترحيل 10) */
  project_id?: string | null
  reference: string
  created_by: string | null
  created_at: string
  updated_at: string
}

/** تكلفة وربح الطلب — داخلي، من View لمدير المؤسسة فقط */
export interface OrderFinancial {
  order_id: string
  organization_id: string
  cost_total: number | null
  uncosted_items: number
  profit: number | null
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
  /** فئة الكتالوج (المرحلة 3) — تتقدّم على الفئة القديمة عند ضبطها */
  categoryId?: string | 'all'
  minPrice: number
  maxPrice: number
  searchQuery: string
  sortBy: 'price_asc' | 'price_desc' | 'newest' | 'popular'
}

// ======================================================
// مشاريع التركيب (المرحلة 7)
// ======================================================
export type TeamSpecialty = 'engineer' | 'electrician' | 'technician' | 'installer' | 'supervisor' | 'driver' | 'other'

export interface TeamMember {
  id: string
  organization_id: string
  full_name: string
  phone: string
  specialty: TeamSpecialty
  notes: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export type ProjectStatus = 'planning' | 'scheduled' | 'in_progress' | 'on_hold' | 'completed' | 'cancelled'
export type ProjectSystemType = 'off_grid' | 'hybrid' | 'on_grid' | 'other'

export interface Project {
  id: string
  organization_id: string
  project_number: string
  name: string
  customer_id: string | null
  order_id: string | null
  manager_id: string | null
  system_type: ProjectSystemType
  capacity_kw: number | null
  governorate: string
  address: string
  status: ProjectStatus
  start_date: string | null
  due_date: string | null
  completed_at: string | null
  budget: number | null
  currency: QuoteCurrency
  cancel_reason: string
  notes: string
  created_at: string
  updated_at: string
}

export type StageStatus = 'pending' | 'in_progress' | 'done'

export interface ProjectStage {
  id: string
  organization_id: string
  project_id: string
  position: number
  name: string
  status: StageStatus
  planned_start: string | null
  planned_end: string | null
  completed_at: string | null
  notes: string
  created_at: string
}

export interface ProjectMember {
  organization_id: string
  project_id: string
  member_id: string
  role_title: string
  created_at: string
}

export type TaskStatus = 'todo' | 'doing' | 'done' | 'blocked'
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface ProjectTask {
  id: string
  organization_id: string
  project_id: string
  stage_id: string | null
  title: string
  notes: string
  assignee_id: string | null
  priority: TaskPriority
  status: TaskStatus
  due_date: string | null
  completed_at: string | null
  created_at: string
}

// ======================================================
// الصيانة (المرحلة 8): الضمانات وتذاكر الصيانة. الفنيون = فريق العمل (TeamMember).
// ======================================================
export type WarrantyCoverage = 'product' | 'installation' | 'performance' | 'full'
export type WarrantyStatus = 'active' | 'void'

export interface Warranty {
  id: string
  organization_id: string
  customer_id: string | null
  project_id: string | null
  item_name: string
  serial_number: string
  coverage_type: WarrantyCoverage
  start_date: string
  months: number
  /** تُحسب في القاعدة (البداية + الأشهر)، شاملة */
  end_date: string
  status: WarrantyStatus
  void_reason: string
  voided_at: string | null
  notes: string
  created_at: string
  updated_at: string
}

export type TicketStatus = 'open' | 'in_progress' | 'waiting_parts' | 'resolved' | 'closed' | 'cancelled'
export type TicketCategory = 'inverter' | 'battery' | 'panels' | 'wiring' | 'monitoring' | 'cleaning' | 'inspection' | 'other'
export type TicketType = 'corrective' | 'preventive'
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface MaintenanceTicket {
  id: string
  organization_id: string
  ticket_number: string
  title: string
  description: string
  category: TicketCategory
  ticket_type: TicketType
  priority: TicketPriority
  status: TicketStatus
  customer_id: string | null
  project_id: string | null
  warranty_id: string | null
  /** لقطة لحظة الإنشاء؛ null = بلا ضمان مرتبط */
  warranty_covered: boolean | null
  assignee_id: string | null
  scheduled_date: string | null
  governorate: string
  site_address: string
  resolution: string
  resolved_at: string | null
  closed_at: string | null
  cancel_reason: string
  created_at: string
  updated_at: string
}

export type TicketEventKind = 'created' | 'status' | 'assigned' | 'note'

export interface TicketEvent {
  id: string
  organization_id: string
  ticket_id: string
  kind: TicketEventKind
  body: string
  from_status: TicketStatus | null
  to_status: TicketStatus | null
  created_at: string
}
