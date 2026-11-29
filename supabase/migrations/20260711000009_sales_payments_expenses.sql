-- ============================================================
-- Migration 9 (المرحلة 6): المبيعات والمدفوعات والمصاريف
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--
-- يغلق ثغرة S1 (السعر يحدده المتصفح):
--   • سحب INSERT/UPDATE/DELETE عن orders و order_items من authenticated.
--   • العميل ينشئ طلبه عبر place_order() التي تقرأ الأسعار من جدول products في الخادم.
--
-- ما يُنشئه:
--   • توسيع orders / order_items: ترقيم، عملة وسعر صرف مثبَّت، خصم وضريبة، مدفوع، حالة دفع، قناة
--   • order_item_costs  — لقطة تكلفة البنود (داخلية: لا يقرؤها إلا مدير المؤسسة)
--   • order_counters    — عدّاد الترقيم (لا وصول من API)
--   • payments          — دفعات جزئية بسجل إلحاقي (الإلغاء بتسجيل سبب لا بالحذف)
--   • expenses          — مصاريف الشركة
--   • order_financials  — View للتكلفة والربح (مدير المؤسسة فقط)
--   • place_order()               — طلب العميل من المتجر (تسعير الخادم)
--   • create_sale()               — أمر بيع يدوي يسجّله المدير (يخصم المخزون)
--   • create_sale_from_quote()    — تحويل عرض مقبول إلى أمر بيع (مرة واحدة)
--   • set_order_status()          — انتقالات الحالة؛ التأكيد يخصم المخزون، والإلغاء يعيده
--   • record_payment() / void_payment()
--
-- ضمانات في القاعدة (لا تعتمد على الواجهة):
--   • الأسعار والمجاميع تُحسب في الخادم؛ لا كتابة مباشرة على الطلبات من أي عميل API.
--   • المخزون يتغير فقط عبر adjust_stock (ترفض السالب)؛ فشل البند الواحد يُلغي العملية كلها.
--   • لا دفع يتجاوز المتبقي، ولا دفع على طلب ملغي، ولا إلغاء لطلب عليه دفعات فعّالة.
--   • أمر بيع واحد فعّال لكل عرض (فهرس فريد جزئي).
--   • التكلفة والربح لا يظهران للعميل أبداً (جدول منفصل + View بشرط المدير).
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_sales_payments_expenses_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) عدّاد ترقيم الطلبات
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.order_counters (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year            integer NOT NULL,
  last_number     integer NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, year)
);

COMMENT ON TABLE solar_energy_syria.order_counters IS
  'عدّاد ترقيم الطلبات لكل (مؤسسة، سنة). يُحدَّث داخل Trigger فقط؛ لا وصول مباشر لأي عميل API.';

-- ------------------------------------------------------------
-- 2) توسيع orders
--    الـ View تُحذف أولاً (تُنشأ من جديد في القسم 12): PostgreSQL يرفض ALTER TYPE لعمود تستخدمه View.
-- ------------------------------------------------------------
DROP VIEW IF EXISTS solar_energy_syria.order_financials;

ALTER TABLE solar_energy_syria.orders ALTER COLUMN user_id DROP NOT NULL;      -- أمر بيع يدوي لعميل بلا حساب
ALTER TABLE solar_energy_syria.orders ALTER COLUMN total_amount TYPE numeric(14,2);
ALTER TABLE solar_energy_syria.orders ALTER COLUMN shipping_address SET DEFAULT '';
ALTER TABLE solar_energy_syria.orders ALTER COLUMN phone SET DEFAULT '';

ALTER TABLE solar_energy_syria.orders
  ADD COLUMN IF NOT EXISTS order_number    text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS channel         text NOT NULL DEFAULT 'online',
  ADD COLUMN IF NOT EXISTS customer_id     uuid,
  ADD COLUMN IF NOT EXISTS customer_name   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_id         uuid,
  ADD COLUMN IF NOT EXISTS source_quote_id uuid,
  ADD COLUMN IF NOT EXISTS currency        text NOT NULL DEFAULT 'SYP',
  ADD COLUMN IF NOT EXISTS exchange_rate   numeric(14,4),
  ADD COLUMN IF NOT EXISTS subtotal        numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_type   text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS discount_value  numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_rate        numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_amount      numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_syp       numeric(16,2) NOT NULL DEFAULT 0,   -- الإجمالي بالليرة للتحليلات (بسعر الصرف المثبَّت)
  ADD COLUMN IF NOT EXISTS paid_amount     numeric(14,2) NOT NULL DEFAULT 0,   -- بعملة الطلب؛ تحدّثه دوال الدفع فقط
  ADD COLUMN IF NOT EXISTS payment_status  text NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS stock_deducted  boolean NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS confirmed_at    timestamptz,
  ADD COLUMN IF NOT EXISTS shipped_at      timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at    timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at    timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid();

-- الطلبات الموجودة قبل الترحيل كلها بالليرة: الإجمالي بالليرة = إجماليها
UPDATE solar_energy_syria.orders SET total_syp = total_amount, subtotal = total_amount
 WHERE total_syp = 0 AND total_amount > 0;

ALTER TABLE solar_energy_syria.orders
  DROP CONSTRAINT IF EXISTS orders_channel_valid,
  DROP CONSTRAINT IF EXISTS orders_currency_valid,
  DROP CONSTRAINT IF EXISTS orders_rate_positive,
  DROP CONSTRAINT IF EXISTS orders_usd_needs_rate,
  DROP CONSTRAINT IF EXISTS orders_discount_type_valid,
  DROP CONSTRAINT IF EXISTS orders_discount_value_valid,
  DROP CONSTRAINT IF EXISTS orders_tax_range,
  DROP CONSTRAINT IF EXISTS orders_payment_status_valid,
  DROP CONSTRAINT IF EXISTS orders_paid_within_total,
  DROP CONSTRAINT IF EXISTS orders_has_buyer,
  DROP CONSTRAINT IF EXISTS orders_customer_fk,
  DROP CONSTRAINT IF EXISTS orders_lead_fk,
  DROP CONSTRAINT IF EXISTS orders_quote_fk,
  ADD CONSTRAINT orders_channel_valid CHECK (channel IN ('online','manual','quote')),
  ADD CONSTRAINT orders_currency_valid CHECK (currency IN ('SYP','USD')),
  ADD CONSTRAINT orders_rate_positive CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  ADD CONSTRAINT orders_usd_needs_rate CHECK (currency <> 'USD' OR exchange_rate IS NOT NULL),
  ADD CONSTRAINT orders_discount_type_valid CHECK (discount_type IN ('none','percent','amount')),
  ADD CONSTRAINT orders_discount_value_valid CHECK (
    discount_value >= 0 AND (discount_type <> 'percent' OR discount_value <= 100)),
  ADD CONSTRAINT orders_tax_range CHECK (tax_rate >= 0 AND tax_rate <= 100),
  ADD CONSTRAINT orders_payment_status_valid CHECK (payment_status IN ('unpaid','partial','paid')),
  ADD CONSTRAINT orders_paid_within_total CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
  ADD CONSTRAINT orders_has_buyer CHECK (user_id IS NOT NULL OR customer_id IS NOT NULL OR btrim(customer_name) <> ''),
  ADD CONSTRAINT orders_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id),
  ADD CONSTRAINT orders_lead_fk FOREIGN KEY (organization_id, lead_id)
    REFERENCES solar_energy_syria.leads (organization_id, id) ON DELETE SET NULL (lead_id),
  ADD CONSTRAINT orders_quote_fk FOREIGN KEY (organization_id, source_quote_id)
    REFERENCES solar_energy_syria.quotes (organization_id, id) ON DELETE SET NULL (source_quote_id);

-- قيد فريد تعتمد عليه مفاتيح payments/expenses المركّبة: يُضاف مرة واحدة ولا يُحذف عند إعادة التشغيل
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_org_id_key'
                   AND conrelid = 'solar_energy_syria.orders'::regclass) THEN
    ALTER TABLE solar_energy_syria.orders ADD CONSTRAINT orders_org_id_key UNIQUE (organization_id, id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS orders_number_unique ON solar_energy_syria.orders (organization_id, order_number)
  WHERE order_number <> '';
-- أمر بيع فعّال واحد لكل عرض (الملغى يسمح بإعادة التحويل)
CREATE UNIQUE INDEX IF NOT EXISTS orders_quote_once ON solar_energy_syria.orders (source_quote_id)
  WHERE source_quote_id IS NOT NULL AND status <> 'cancelled';
CREATE INDEX IF NOT EXISTS orders_customer_idx ON solar_energy_syria.orders (customer_id);
CREATE INDEX IF NOT EXISTS orders_payment_status_idx ON solar_energy_syria.orders (organization_id, payment_status);

-- ترقيم تسلسلي: S-YYYY-NNNN. الصف في order_counters يُقفل أثناء المعاملة فلا يتكرر الرقم.
CREATE OR REPLACE FUNCTION solar_energy_syria.orders_assign_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_year integer := extract(year FROM now())::integer;
  v_next integer;
BEGIN
  IF NEW.order_number <> '' THEN
    RAISE EXCEPTION 'ORDER_NUMBER_AUTO' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.order_counters AS c (organization_id, year, last_number)
  VALUES (NEW.organization_id, v_year, 1)
  ON CONFLICT (organization_id, year) DO UPDATE SET last_number = c.last_number + 1
  RETURNING last_number INTO v_next;

  NEW.order_number := 'S-' || v_year || '-' || lpad(v_next::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_assign_number ON solar_energy_syria.orders;
CREATE TRIGGER orders_assign_number
  BEFORE INSERT ON solar_energy_syria.orders
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.orders_assign_number();

CREATE OR REPLACE FUNCTION solar_energy_syria.orders_freeze_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.order_number IS DISTINCT FROM OLD.order_number AND OLD.order_number <> '' THEN
    RAISE EXCEPTION 'ORDER_NUMBER_IMMUTABLE' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_freeze_number ON solar_energy_syria.orders;
CREATE TRIGGER orders_freeze_number
  BEFORE UPDATE ON solar_energy_syria.orders
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.orders_freeze_number();

-- ------------------------------------------------------------
-- 3) توسيع order_items + لقطة التكلفة
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN product_id DROP NOT NULL;   -- بند يدوي بلا منتج
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN quantity TYPE numeric(12,3);
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN unit_price TYPE numeric(14,2);

ALTER TABLE solar_energy_syria.order_items
  ADD COLUMN IF NOT EXISTS position    integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS name        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS unit        text NOT NULL DEFAULT 'قطعة',
  ADD COLUMN IF NOT EXISTS line_total  numeric(14,2) NOT NULL DEFAULT 0;

UPDATE solar_energy_syria.order_items SET line_total = round(quantity * unit_price, 2)
 WHERE line_total = 0 AND unit_price > 0;

CREATE TABLE IF NOT EXISTS solar_energy_syria.order_item_costs (
  order_item_id   uuid PRIMARY KEY REFERENCES solar_energy_syria.order_items(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  unit_cost       numeric(14,2) NOT NULL,
  cost_currency   text NOT NULL DEFAULT 'SYP',
  CONSTRAINT order_item_costs_cost_non_negative CHECK (unit_cost >= 0),
  CONSTRAINT order_item_costs_currency_valid CHECK (cost_currency IN ('SYP','USD'))
);
CREATE INDEX IF NOT EXISTS order_item_costs_org_idx ON solar_energy_syria.order_item_costs (organization_id);

COMMENT ON TABLE solar_energy_syria.order_item_costs IS
  'لقطة تكلفة بنود الطلب وقت البيع — بيانات داخلية لمدير المؤسسة فقط، منفصلة لأن العميل يقرأ طلباته وبنودها.';

-- ------------------------------------------------------------
-- 4) المدفوعات (سجل إلحاقي)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  order_id        uuid NOT NULL,
  amount          numeric(14,2) NOT NULL,                 -- كما استُلم، بـ currency
  currency        text NOT NULL,
  exchange_rate   numeric(14,4),                          -- لازم إن اختلفت عملة الدفع عن عملة الطلب
  applied_amount  numeric(14,2) NOT NULL,                 -- المحسوب بعملة الطلب (يحسبه الخادم)
  method          text NOT NULL DEFAULT 'cash',
  paid_on         date NOT NULL DEFAULT current_date,
  reference       text NOT NULL DEFAULT '',
  note            text NOT NULL DEFAULT '',
  voided_at       timestamptz,
  voided_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  void_reason     text NOT NULL DEFAULT '',
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_amount_positive CHECK (amount > 0 AND applied_amount > 0),
  CONSTRAINT payments_currency_valid CHECK (currency IN ('SYP','USD')),
  CONSTRAINT payments_rate_positive CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  CONSTRAINT payments_method_valid CHECK (method IN ('cash','bank_transfer','transfer_office','cheque','other')),
  CONSTRAINT payments_void_needs_reason CHECK (voided_at IS NULL OR btrim(void_reason) <> ''),
  CONSTRAINT payments_order_fk FOREIGN KEY (organization_id, order_id)
    REFERENCES solar_energy_syria.orders (organization_id, id)
);
CREATE INDEX IF NOT EXISTS payments_order_idx ON solar_energy_syria.payments (order_id);
CREATE INDEX IF NOT EXISTS payments_org_paid_idx ON solar_energy_syria.payments (organization_id, paid_on DESC);

COMMENT ON TABLE solar_energy_syria.payments IS
  'دفعات الطلبات. إلحاقي: لا UPDATE ولا DELETE من API؛ التسجيل عبر record_payment والإلغاء عبر void_payment (بسبب).';

-- محتوى الدفعة لا يتغير أبداً؛ المسموح فقط وسم الإلغاء مرة واحدة
CREATE OR REPLACE FUNCTION solar_energy_syria.payments_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF OLD.voided_at IS NOT NULL
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.order_id        IS DISTINCT FROM OLD.order_id
     OR NEW.amount          IS DISTINCT FROM OLD.amount
     OR NEW.currency        IS DISTINCT FROM OLD.currency
     OR NEW.exchange_rate   IS DISTINCT FROM OLD.exchange_rate
     OR NEW.applied_amount  IS DISTINCT FROM OLD.applied_amount
     OR NEW.method          IS DISTINCT FROM OLD.method
     OR NEW.paid_on         IS DISTINCT FROM OLD.paid_on
     OR NEW.reference       IS DISTINCT FROM OLD.reference
     OR NEW.created_at      IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'PAYMENT_IMMUTABLE' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payments_immutable ON solar_energy_syria.payments;
CREATE TRIGGER payments_immutable
  BEFORE UPDATE ON solar_energy_syria.payments
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.payments_immutable();

-- ------------------------------------------------------------
-- 5) المصاريف
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.expenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  category        text NOT NULL DEFAULT 'other',
  description     text NOT NULL,
  amount          numeric(14,2) NOT NULL,
  currency        text NOT NULL DEFAULT 'SYP',
  expense_date    date NOT NULL DEFAULT current_date,
  payment_method  text NOT NULL DEFAULT 'cash',
  supplier_id     uuid REFERENCES solar_energy_syria.suppliers(id) ON DELETE SET NULL,
  order_id        uuid,
  reference       text NOT NULL DEFAULT '',
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expenses_category_valid CHECK (category IN
    ('rent','salaries','transport','fuel','marketing','utilities','maintenance','supplies','taxes','other')),
  CONSTRAINT expenses_description_not_blank CHECK (btrim(description) <> ''),
  CONSTRAINT expenses_amount_positive CHECK (amount > 0),
  CONSTRAINT expenses_currency_valid CHECK (currency IN ('SYP','USD')),
  CONSTRAINT expenses_method_valid CHECK (payment_method IN ('cash','bank_transfer','transfer_office','cheque','other')),
  CONSTRAINT expenses_order_fk FOREIGN KEY (organization_id, order_id)
    REFERENCES solar_energy_syria.orders (organization_id, id) ON DELETE SET NULL (order_id)
);
CREATE INDEX IF NOT EXISTS expenses_org_date_idx ON solar_energy_syria.expenses (organization_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS expenses_category_idx ON solar_energy_syria.expenses (organization_id, category);

COMMENT ON TABLE solar_energy_syria.expenses IS
  'مصاريف الشركة. لكل مصروف عملته؛ لا تُجمع عملات مختلفة معاً ولا سعر صرف مكتوب في الكود. خاصة بمدير المؤسسة.';

-- المورّد (مفتاحه بسيط) يجب أن يتبع مؤسسة المصروف نفسها
CREATE OR REPLACE FUNCTION solar_energy_syria.expenses_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.supplier_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.suppliers WHERE id = NEW.supplier_id AND organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'SUPPLIER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  NEW.description := btrim(NEW.description);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS expenses_before_write ON solar_energy_syria.expenses;
CREATE TRIGGER expenses_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.expenses
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.expenses_before_write();

DROP TRIGGER IF EXISTS expenses_updated_at ON solar_energy_syria.expenses;
CREATE TRIGGER expenses_updated_at
  BEFORE UPDATE ON solar_energy_syria.expenses
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 6) المخزون: خصم/إعادة بنود الطلب عبر adjust_stock (المصدر الوحيد)
--    الخصم: كل البنود أو لا شيء (فشل بند واحد يُلغي المعاملة كلها).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.apply_order_stock(p_order_id uuid, p_sign integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_order solar_energy_syria.orders%ROWTYPE;
  v_item  record;
BEGIN
  SELECT * INTO v_order FROM solar_energy_syria.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  -- الخصم مرة واحدة، والإعادة فقط لما خُصم فعلاً
  IF (p_sign < 0 AND v_order.stock_deducted) OR (p_sign > 0 AND NOT v_order.stock_deducted) THEN
    RETURN;
  END IF;

  -- ترتيب ثابت بالمنتج: لا deadlock بين طلبين متزامنين
  FOR v_item IN
    SELECT i.product_id, i.quantity FROM solar_energy_syria.order_items i
     WHERE i.order_id = p_order_id AND i.product_id IS NOT NULL
     ORDER BY i.product_id, i.position
  LOOP
    IF v_item.quantity <> trunc(v_item.quantity) THEN
      RAISE EXCEPTION 'FRACTIONAL_STOCK_QUANTITY' USING ERRCODE = 'P0001';
    END IF;
    PERFORM solar_energy_syria.adjust_stock(
      v_item.product_id, (p_sign * v_item.quantity)::integer,
      CASE WHEN p_sign < 0 THEN 'sale' ELSE 'return' END,
      v_order.order_number, NULL, 'order', p_order_id);
  END LOOP;

  UPDATE solar_energy_syria.orders SET stock_deducted = (p_sign < 0) WHERE id = p_order_id;
END;
$$;

-- ------------------------------------------------------------
-- 7) place_order — طلب العميل من المتجر (يغلق S1)
--    السعر والاسم يُقرآن من products هنا؛ الواجهة ترسل معرّف المنتج والكمية فقط.
--    لا يُخصم مخزون عند الطلب: الخصم عند تأكيد المدير (set_order_status).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.place_order(
  p_organization_id  uuid,
  p_items            jsonb,
  p_shipping_address text,
  p_phone            text,
  p_notes            text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_user    uuid := auth.uid();
  v_row     record;
  v_prod    record;
  v_pos     integer := 0;
  v_total   numeric := 0;
  v_line    numeric;
  v_id      uuid;
  v_name    text;
  v_cost    numeric;
  v_ccur    text;
  v_item_id uuid;
  v_lines   jsonb := '[]'::jsonb;
  v_l       jsonb;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'ORG_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ORDER_NEEDS_ITEMS' USING ERRCODE = 'P0001';
  END IF;
  IF btrim(coalesce(p_shipping_address, '')) = '' THEN
    RAISE EXCEPTION 'ADDRESS_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF btrim(coalesce(p_phone, '')) = '' THEN
    RAISE EXCEPTION 'PHONE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF length(coalesce(p_notes, '')) > 500 OR length(p_shipping_address) > 500 OR length(p_phone) > 40 THEN
    RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = 'P0001';
  END IF;

  SELECT full_name INTO v_name FROM solar_energy_syria.profiles WHERE id = v_user;

  -- بنود مكررة لنفس المنتج تُدمج، والترتيب ثابت
  FOR v_row IN
    SELECT (e ->> 'product_id')::uuid AS product_id, sum((e ->> 'quantity')::numeric) AS quantity
      FROM jsonb_array_elements(p_items) e GROUP BY 1 ORDER BY 1
  LOOP
    IF v_row.product_id IS NULL OR v_row.quantity IS NULL
       OR v_row.quantity < 1 OR v_row.quantity <> trunc(v_row.quantity) OR v_row.quantity > 10000 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
    END IF;

    SELECT id, name, price, status, stock_quantity INTO v_prod
      FROM solar_energy_syria.products
     WHERE id = v_row.product_id AND organization_id = p_organization_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_prod.status <> 'active' THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001', DETAIL = v_prod.name;
    END IF;
    IF v_prod.stock_quantity < v_row.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001',
        DETAIL = format('%s available=%s requested=%s', v_prod.name, v_prod.stock_quantity, v_row.quantity);
    END IF;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_prod.id, 'quantity', v_row.quantity, 'name', v_prod.name, 'price', v_prod.price);
    v_total := v_total + round(v_row.quantity * v_prod.price, 0);
  END LOOP;

  INSERT INTO solar_energy_syria.orders (
    organization_id, user_id, status, channel, customer_name, shipping_address, phone, notes,
    currency, subtotal, total_amount, total_syp)
  VALUES (
    p_organization_id, v_user, 'pending', 'online', coalesce(v_name, ''), btrim(p_shipping_address), btrim(p_phone),
    nullif(btrim(coalesce(p_notes, '')), ''),
    'SYP', v_total, v_total, v_total)
  RETURNING id INTO v_id;

  FOR v_l IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    v_pos  := v_pos + 1;
    v_line := round((v_l ->> 'quantity')::numeric * (v_l ->> 'price')::numeric, 0);
    INSERT INTO solar_energy_syria.order_items (
      organization_id, order_id, product_id, position, name, unit, quantity, unit_price, line_total)
    VALUES (p_organization_id, v_id, (v_l ->> 'product_id')::uuid, v_pos, v_l ->> 'name', 'قطعة',
            (v_l ->> 'quantity')::numeric, (v_l ->> 'price')::numeric, v_line)
    RETURNING id INTO v_item_id;

    -- لقطة التكلفة من سعر الشراء إن وُجد (للربح الداخلي فقط)
    SELECT purchase_price, cost_currency INTO v_cost, v_ccur
      FROM solar_energy_syria.product_costs WHERE product_id = (v_l ->> 'product_id')::uuid;
    IF v_cost IS NOT NULL AND v_ccur IN ('SYP','USD') THEN
      INSERT INTO solar_energy_syria.order_item_costs (order_item_id, organization_id, unit_cost, cost_currency)
      VALUES (v_item_id, p_organization_id, v_cost, v_ccur);
    END IF;
  END LOOP;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.place_order(uuid, jsonb, text, text, text) IS
  'طلب العميل من المتجر: الأسعار تُقرأ من products في الخادم (يغلق S1). لا يخصم مخزوناً؛ التأكيد يخصم.';

-- ------------------------------------------------------------
-- 8) create_sale — أمر بيع يدوي يسجّله المدير
--    p_data بنفس شكل save_quote (بنود، عملة، سعر صرف، خصم، ضريبة، مستلم).
--    يُنشأ مؤكَّداً ويخصم مخزون البنود المرتبطة بمنتجات (كمية صحيحة فقط).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.create_sale(p_organization_id uuid, p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_id        uuid;
  v_currency  text;
  v_rate      numeric;
  v_scale     integer;
  v_dtype     text;
  v_dvalue    numeric;
  v_tax       numeric;
  v_item      jsonb;
  v_pos       integer := 0;
  v_qty       numeric;
  v_price     numeric;
  v_cost      numeric;
  v_ccur      text;
  v_line      numeric;
  v_subtotal  numeric := 0;
  v_discount  numeric := 0;
  v_taxable   numeric;
  v_tax_amt   numeric;
  v_total     numeric;
  v_product   uuid;
  v_customer  uuid;
  v_lead      uuid;
  v_name      text;
  v_item_id   uuid;
BEGIN
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_data -> 'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data -> 'items') = 0 THEN
    RAISE EXCEPTION 'SALE_NEEDS_ITEMS' USING ERRCODE = 'P0001';
  END IF;

  v_currency := coalesce(nullif(p_data ->> 'currency', ''), 'SYP');
  IF v_currency NOT IN ('SYP','USD') THEN
    RAISE EXCEPTION 'INVALID_CURRENCY' USING ERRCODE = 'P0001';
  END IF;
  v_rate   := nullif(p_data ->> 'exchange_rate', '')::numeric;
  v_scale  := CASE v_currency WHEN 'SYP' THEN 0 ELSE 2 END;
  v_dtype  := coalesce(nullif(p_data ->> 'discount_type', ''), 'none');
  v_dvalue := CASE WHEN v_dtype = 'none' THEN 0 ELSE coalesce(nullif(p_data ->> 'discount_value', '')::numeric, 0) END;
  v_tax    := coalesce(nullif(p_data ->> 'tax_rate', '')::numeric, 0);

  IF v_currency = 'USD' AND (v_rate IS NULL OR v_rate <= 0) THEN
    RAISE EXCEPTION 'RATE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  v_customer := nullif(p_data ->> 'customer_id', '')::uuid;
  v_lead     := nullif(p_data ->> 'lead_id', '')::uuid;
  IF v_customer IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.customers WHERE id = v_customer AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_lead IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.leads WHERE id = v_lead AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'LEAD_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  v_name := btrim(coalesce(p_data ->> 'recipient_name', ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'RECIPIENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  -- ---- تحقق وحساب ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_data -> 'items') LOOP
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    v_cost  := nullif(v_item ->> 'unit_cost', '')::numeric;
    v_ccur  := coalesce(nullif(v_item ->> 'cost_currency', ''), 'SYP');
    IF v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001'; END IF;
    IF v_price IS NULL OR v_price < 0 THEN RAISE EXCEPTION 'INVALID_PRICE' USING ERRCODE = 'P0001'; END IF;
    IF v_ccur NOT IN ('SYP','USD') THEN RAISE EXCEPTION 'INVALID_CURRENCY' USING ERRCODE = 'P0001'; END IF;
    IF btrim(coalesce(v_item ->> 'name', '')) = '' THEN RAISE EXCEPTION 'ITEM_NAME_REQUIRED' USING ERRCODE = 'P0001'; END IF;

    v_product := nullif(v_item ->> 'product_id', '')::uuid;
    IF v_product IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM solar_energy_syria.products WHERE id = v_product AND organization_id = p_organization_id) THEN
        RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = 'P0001';
      END IF;
      IF v_qty <> trunc(v_qty) THEN
        RAISE EXCEPTION 'FRACTIONAL_STOCK_QUANTITY' USING ERRCODE = 'P0001';
      END IF;
    END IF;
    v_subtotal := v_subtotal + round(v_qty * v_price, v_scale);
  END LOOP;

  IF v_dtype = 'percent' THEN
    v_discount := round(v_subtotal * v_dvalue / 100, v_scale);
  ELSIF v_dtype = 'amount' THEN
    v_discount := round(v_dvalue, v_scale);
  END IF;
  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'DISCOUNT_EXCEEDS_SUBTOTAL' USING ERRCODE = 'P0001';
  END IF;
  v_taxable := v_subtotal - v_discount;
  v_tax_amt := round(v_taxable * v_tax / 100, v_scale);
  v_total   := v_taxable + v_tax_amt;

  -- ---- الحفظ ----
  INSERT INTO solar_energy_syria.orders (
    organization_id, user_id, status, channel, customer_id, lead_id, customer_name,
    shipping_address, phone, notes, currency, exchange_rate,
    subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount,
    total_amount, total_syp, confirmed_at)
  VALUES (
    p_organization_id, NULL, 'confirmed', 'manual', v_customer, v_lead, v_name,
    btrim(coalesce(p_data ->> 'recipient_address', '')), btrim(coalesce(p_data ->> 'recipient_phone', '')),
    nullif(btrim(coalesce(p_data ->> 'notes', '')), ''), v_currency, v_rate,
    v_subtotal, v_dtype, v_dvalue, v_discount, v_tax, v_tax_amt,
    v_total, CASE WHEN v_currency = 'SYP' THEN v_total ELSE round(v_total * v_rate, 0) END, now())
  RETURNING id INTO v_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_data -> 'items') LOOP
    v_pos   := v_pos + 1;
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    v_line  := round(v_qty * v_price, v_scale);
    INSERT INTO solar_energy_syria.order_items (
      organization_id, order_id, product_id, position, name, description, unit, quantity, unit_price, line_total)
    VALUES (
      p_organization_id, v_id, nullif(v_item ->> 'product_id', '')::uuid, v_pos,
      btrim(v_item ->> 'name'), btrim(coalesce(v_item ->> 'description', '')),
      coalesce(nullif(btrim(v_item ->> 'unit'), ''), 'قطعة'), v_qty, v_price, v_line)
    RETURNING id INTO v_item_id;

    v_cost := nullif(v_item ->> 'unit_cost', '')::numeric;
    IF v_cost IS NOT NULL THEN
      INSERT INTO solar_energy_syria.order_item_costs (order_item_id, organization_id, unit_cost, cost_currency)
      VALUES (v_item_id, p_organization_id, v_cost, coalesce(nullif(v_item ->> 'cost_currency', ''), 'SYP'));
    END IF;
  END LOOP;

  PERFORM solar_energy_syria.apply_order_stock(v_id, -1);

  -- العميل المحتمل المرتبط يصبح «تم البيع» (Trigger يسجّل النشاط)
  IF v_lead IS NOT NULL THEN
    UPDATE solar_energy_syria.leads SET stage = 'won'
     WHERE id = v_lead AND organization_id = p_organization_id AND stage NOT IN ('won','lost');
  END IF;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.create_sale(uuid, jsonb) IS
  'أمر بيع يدوي مؤكَّد: الحساب في الخادم، خصم المخزون في المعاملة نفسها، فشل أي بند يُلغي كل شيء.';

-- ------------------------------------------------------------
-- 9) create_sale_from_quote — تحويل عرض مقبول (مرة واحدة)
--    القيم تُنسخ من العرض كما حُسبت وثُبّتت (لا إعادة حساب ولا إعادة تسعير).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.create_sale_from_quote(p_quote_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_q       solar_energy_syria.quotes%ROWTYPE;
  v_id      uuid;
  v_item    record;
  v_item_id uuid;
BEGIN
  SELECT * INTO v_q FROM solar_energy_syria.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUOTE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_q.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF v_q.status <> 'accepted' THEN
    RAISE EXCEPTION 'QUOTE_NOT_ACCEPTED' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM solar_energy_syria.orders WHERE source_quote_id = p_quote_id AND status <> 'cancelled') THEN
    RAISE EXCEPTION 'QUOTE_ALREADY_CONVERTED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.orders (
    organization_id, user_id, status, channel, customer_id, lead_id, source_quote_id, customer_name,
    shipping_address, phone, notes, currency, exchange_rate,
    subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount,
    total_amount, total_syp, confirmed_at)
  VALUES (
    v_q.organization_id, NULL, 'confirmed', 'quote', v_q.customer_id, v_q.lead_id, v_q.id, v_q.recipient_name,
    v_q.recipient_address, v_q.recipient_phone, nullif(v_q.notes, ''), v_q.currency, v_q.exchange_rate,
    v_q.subtotal, v_q.discount_type, v_q.discount_value, v_q.discount_amount, v_q.tax_rate, v_q.tax_amount,
    v_q.total, CASE WHEN v_q.currency = 'SYP' THEN v_q.total ELSE round(v_q.total * v_q.exchange_rate, 0) END, now())
  RETURNING id INTO v_id;

  FOR v_item IN SELECT * FROM solar_energy_syria.quote_items WHERE quote_id = p_quote_id ORDER BY position LOOP
    INSERT INTO solar_energy_syria.order_items (
      organization_id, order_id, product_id, position, name, description, unit, quantity, unit_price, line_total)
    VALUES (
      v_q.organization_id, v_id, v_item.product_id, v_item.position, v_item.name, v_item.description,
      v_item.unit, v_item.quantity, v_item.unit_price, v_item.line_total)
    RETURNING id INTO v_item_id;

    IF v_item.unit_cost IS NOT NULL THEN
      INSERT INTO solar_energy_syria.order_item_costs (order_item_id, organization_id, unit_cost, cost_currency)
      VALUES (v_item_id, v_q.organization_id, v_item.unit_cost, v_item.cost_currency);
    END IF;
  END LOOP;

  PERFORM solar_energy_syria.apply_order_stock(v_id, -1);

  IF v_q.lead_id IS NOT NULL THEN
    UPDATE solar_energy_syria.leads SET stage = 'won'
     WHERE id = v_q.lead_id AND organization_id = v_q.organization_id AND stage NOT IN ('won','lost');
  END IF;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.create_sale_from_quote(uuid) IS
  'يحوّل عرضاً مقبولاً إلى أمر بيع مؤكَّد بنسخ قيم العرض المثبَّتة، ويخصم المخزون، ويجعل العميل المحتمل «تم البيع».';

-- ------------------------------------------------------------
-- 10) set_order_status — الانتقالات المسموحة:
--       pending   → confirmed (يخصم المخزون) | cancelled
--       confirmed → shipped | cancelled (يعيد المخزون)
--       shipped   → delivered | cancelled (يعيد المخزون)
--     الإلغاء مرفوض إن وُجدت دفعات فعّالة (تُلغى الدفعات أولاً بسبب).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.set_order_status(p_order_id uuid, p_status text, p_reason text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_o solar_energy_syria.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_o FROM solar_energy_syria.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_o.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF NOT (
    (v_o.status = 'pending'   AND p_status IN ('confirmed','cancelled')) OR
    (v_o.status = 'confirmed' AND p_status IN ('shipped','cancelled')) OR
    (v_o.status = 'shipped'   AND p_status IN ('delivered','cancelled'))
  ) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'cancelled' AND v_o.paid_amount > 0 THEN
    RAISE EXCEPTION 'ORDER_HAS_PAYMENTS' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'confirmed' THEN
    PERFORM solar_energy_syria.apply_order_stock(p_order_id, -1);
    UPDATE solar_energy_syria.orders SET status = 'confirmed', confirmed_at = now() WHERE id = p_order_id;
  ELSIF p_status = 'shipped' THEN
    UPDATE solar_energy_syria.orders SET status = 'shipped', shipped_at = now() WHERE id = p_order_id;
  ELSIF p_status = 'delivered' THEN
    UPDATE solar_energy_syria.orders SET status = 'delivered', delivered_at = now() WHERE id = p_order_id;
  ELSE
    PERFORM solar_energy_syria.apply_order_stock(p_order_id, 1);
    UPDATE solar_energy_syria.orders
       SET status = 'cancelled', cancelled_at = now(), cancel_reason = btrim(coalesce(p_reason, ''))
     WHERE id = p_order_id;
  END IF;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.set_order_status(uuid, text, text) IS
  'تغيير حالة الطلب ضمن الانتقالات المسموحة. التأكيد يخصم المخزون والإلغاء يعيده؛ الإلغاء مرفوض مع وجود دفعات فعّالة.';

-- ------------------------------------------------------------
-- 11) المدفوعات: التسجيل والإلغاء (يعيدان حساب المدفوع وحالة الدفع)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.payment_status_of(p_paid numeric, p_total numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = solar_energy_syria, public
AS $$
  SELECT CASE
    WHEN p_total > 0 AND p_paid <= 0 THEN 'unpaid'
    WHEN p_paid >= p_total THEN 'paid'
    ELSE 'partial'
  END
$$;

CREATE OR REPLACE FUNCTION solar_energy_syria.record_payment(
  p_order_id      uuid,
  p_amount        numeric,
  p_currency      text,
  p_exchange_rate numeric DEFAULT NULL,
  p_method        text    DEFAULT 'cash',
  p_paid_on       date    DEFAULT NULL,
  p_reference     text    DEFAULT '',
  p_note          text    DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_o         solar_energy_syria.orders%ROWTYPE;
  v_applied   numeric;
  v_remaining numeric;
  v_new_paid  numeric;
  v_id        uuid;
BEGIN
  SELECT * INTO v_o FROM solar_energy_syria.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_o.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF v_o.status = 'cancelled' THEN
    RAISE EXCEPTION 'ORDER_CANCELLED' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;
  IF p_currency NOT IN ('SYP','USD') THEN
    RAISE EXCEPTION 'INVALID_CURRENCY' USING ERRCODE = 'P0001';
  END IF;

  -- المبلغ بعملة الطلب: نفس العملة بلا تحويل، وإلا بسعر الصرف المُدخل
  IF p_currency = v_o.currency THEN
    v_applied := round(p_amount, CASE v_o.currency WHEN 'SYP' THEN 0 ELSE 2 END);
  ELSE
    IF p_exchange_rate IS NULL OR p_exchange_rate <= 0 THEN
      RAISE EXCEPTION 'RATE_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
    v_applied := CASE WHEN p_currency = 'USD'
                      THEN round(p_amount * p_exchange_rate, 0)     -- دولار → ليرة
                      ELSE round(p_amount / p_exchange_rate, 2) END; -- ليرة → دولار
  END IF;
  IF v_applied <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  v_remaining := v_o.total_amount - v_o.paid_amount;
  IF v_applied > v_remaining THEN
    RAISE EXCEPTION 'OVERPAYMENT' USING ERRCODE = 'P0001', DETAIL = format('remaining=%s', v_remaining);
  END IF;

  INSERT INTO solar_energy_syria.payments (
    organization_id, order_id, amount, currency, exchange_rate, applied_amount,
    method, paid_on, reference, note)
  VALUES (
    v_o.organization_id, p_order_id, p_amount, p_currency,
    CASE WHEN p_currency = v_o.currency THEN NULL ELSE p_exchange_rate END, v_applied,
    coalesce(nullif(p_method, ''), 'cash'), coalesce(p_paid_on, current_date),
    btrim(coalesce(p_reference, '')), btrim(coalesce(p_note, '')))
  RETURNING id INTO v_id;

  v_new_paid := v_o.paid_amount + v_applied;
  UPDATE solar_energy_syria.orders
     SET paid_amount = v_new_paid,
         payment_status = solar_energy_syria.payment_status_of(v_new_paid, v_o.total_amount)
   WHERE id = p_order_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION solar_energy_syria.void_payment(p_payment_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_p        solar_energy_syria.payments%ROWTYPE;
  v_o        solar_energy_syria.orders%ROWTYPE;
  v_new_paid numeric;
BEGIN
  SELECT * INTO v_p FROM solar_energy_syria.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  -- قفل الطلب أولاً ثم إعادة قراءة الدفعة: لا سباق بين إلغاءين متزامنين
  SELECT * INTO v_o FROM solar_energy_syria.orders WHERE id = v_p.order_id FOR UPDATE;
  IF NOT solar_energy_syria.is_org_admin(v_o.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_p FROM solar_energy_syria.payments WHERE id = p_payment_id;
  IF v_p.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'ALREADY_VOIDED' USING ERRCODE = 'P0001';
  END IF;
  IF btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'VOID_REASON_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE solar_energy_syria.payments
     SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason)
   WHERE id = p_payment_id;

  SELECT coalesce(sum(applied_amount), 0) INTO v_new_paid
    FROM solar_energy_syria.payments WHERE order_id = v_o.id AND voided_at IS NULL;

  UPDATE solar_energy_syria.orders
     SET paid_amount = v_new_paid,
         payment_status = solar_energy_syria.payment_status_of(v_new_paid, v_o.total_amount)
   WHERE id = v_o.id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.record_payment(uuid, numeric, text, numeric, text, date, text, text) IS
  'تسجيل دفعة (جزئية أو كاملة): تحويل العملة بسعر الصرف المُدخل، ترفض الزيادة عن المتبقي والطلب الملغي.';
COMMENT ON FUNCTION solar_energy_syria.void_payment(uuid, text) IS
  'إلغاء دفعة بسبب إلزامي (لا حذف): يعيد حساب المدفوع وحالة الدفع.';

-- ------------------------------------------------------------
-- 12) View التكلفة والربح — مدير المؤسسة فقط
--     الربح = (المجموع − الخصم) − التكلفة، قبل الضريبة. بند بلا تكلفة (أو بعملة مختلفة بلا سعر صرف)
--     يُعدّ ولا يُختلق له رقم.
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW solar_energy_syria.order_financials
WITH (security_invoker = true) AS
  SELECT o.id AS order_id,
         o.organization_id,
         k.cost_total,
         k.uncosted_items,
         CASE WHEN k.cost_total IS NULL THEN NULL
              ELSE (o.subtotal - o.discount_amount) - k.cost_total END AS profit
    FROM solar_energy_syria.orders o
    LEFT JOIN LATERAL (
      SELECT
        CASE WHEN count(*) FILTER (WHERE x.cost IS NOT NULL) = 0 THEN NULL
             ELSE round(sum(x.cost), CASE o.currency WHEN 'SYP' THEN 0 ELSE 2 END) END AS cost_total,
        count(*) FILTER (WHERE x.cost IS NULL)::integer AS uncosted_items
      FROM (
        SELECT CASE
                 WHEN c.unit_cost IS NULL THEN NULL
                 WHEN c.cost_currency = o.currency THEN i.quantity * c.unit_cost
                 WHEN o.exchange_rate IS NULL THEN NULL
                 WHEN c.cost_currency = 'USD' THEN i.quantity * c.unit_cost * o.exchange_rate
                 ELSE i.quantity * c.unit_cost / o.exchange_rate
               END AS cost
          FROM solar_energy_syria.order_items i
          LEFT JOIN solar_energy_syria.order_item_costs c ON c.order_item_id = i.id
         WHERE i.order_id = o.id
      ) x
    ) k ON TRUE
   WHERE solar_energy_syria.is_org_admin(o.organization_id);

COMMENT ON VIEW solar_energy_syria.order_financials IS
  'تكلفة وربح كل طلب. security_invoker + شرط مدير المؤسسة: العميل لا يرى صفاً منها.';

-- ------------------------------------------------------------
-- 13) RLS
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.order_counters   ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.order_item_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.payments         ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.expenses         ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "orders_insert_own"         ON solar_energy_syria.orders;
DROP POLICY IF EXISTS "orders_org_admin_all"      ON solar_energy_syria.orders;
DROP POLICY IF EXISTS "orders_org_admin_read"     ON solar_energy_syria.orders;
DROP POLICY IF EXISTS "order_items_insert_own"    ON solar_energy_syria.order_items;
DROP POLICY IF EXISTS "order_items_org_admin_all" ON solar_energy_syria.order_items;
DROP POLICY IF EXISTS "order_items_org_admin_read" ON solar_energy_syria.order_items;
DROP POLICY IF EXISTS "order_item_costs_admin_read" ON solar_energy_syria.order_item_costs;
DROP POLICY IF EXISTS "payments_admin_read"       ON solar_energy_syria.payments;
DROP POLICY IF EXISTS "expenses_admin_all"        ON solar_energy_syria.expenses;

-- العميل يقرأ طلباته وبنودها فقط (السياستان orders_select_own / order_items_select_own باقيتان)
CREATE POLICY "orders_org_admin_read" ON solar_energy_syria.orders
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "order_items_org_admin_read" ON solar_energy_syria.order_items
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "order_item_costs_admin_read" ON solar_energy_syria.order_item_costs
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "payments_admin_read" ON solar_energy_syria.payments
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "expenses_admin_all" ON solar_energy_syria.expenses
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
-- order_counters: بلا أي سياسة ⇒ لا وصول لأي عميل API (الـ Trigger SECURITY DEFINER يكتبها)

-- ------------------------------------------------------------
-- 14) الصلاحيات (صريحة: الافتراضية من الترحيل 2 تمنح authenticated كل شيء)
--     الطلبات وبنودها: قراءة فقط من API — الكتابة عبر الدوال أعلاه حصراً (إغلاق S1).
-- ------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON solar_energy_syria.orders, solar_energy_syria.order_items
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON solar_energy_syria.orders, solar_energy_syria.order_items TO authenticated;

REVOKE ALL ON solar_energy_syria.order_counters, solar_energy_syria.order_item_costs,
              solar_energy_syria.payments, solar_energy_syria.expenses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON solar_energy_syria.order_item_costs, solar_energy_syria.payments TO authenticated;
GRANT ALL ON solar_energy_syria.expenses TO authenticated;
GRANT ALL ON solar_energy_syria.order_counters, solar_energy_syria.order_item_costs,
             solar_energy_syria.payments, solar_energy_syria.expenses TO service_role;

REVOKE ALL ON solar_energy_syria.order_financials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON solar_energy_syria.order_financials TO authenticated, service_role;

REVOKE ALL ON FUNCTION solar_energy_syria.orders_assign_number()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.orders_freeze_number()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.payments_immutable()    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.expenses_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.apply_order_stock(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.payment_status_of(numeric, numeric) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION solar_energy_syria.place_order(uuid, jsonb, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.create_sale(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.create_sale_from_quote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.set_order_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.record_payment(uuid, numeric, text, numeric, text, date, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.void_payment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.place_order(uuid, jsonb, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.create_sale(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.create_sale_from_quote(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.set_order_status(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.record_payment(uuid, numeric, text, numeric, text, date, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.void_payment(uuid, text) TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_sales_payments_expenses_down.sql
-- ============================================================
