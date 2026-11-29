-- ============================================================
-- Migration 8 (المرحلة 5): عروض الأسعار
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--
-- ما يُنشئه:
--   • quote_settings   — افتراضيات العروض لكل مؤسسة (مدة الصلاحية، الضريبة، الشروط)
--   • quote_counters   — عدّاد الترقيم التسلسلي لكل مؤسسة وسنة
--   • quotes           — رأس العرض (لقطة بيانات العميل، العملة وسعر الصرف المثبَّت، المجاميع)
--   • quote_items      — بنود العرض (لقطة الاسم والسعر والتكلفة وقت التحرير)
--   • save_quote()     — إنشاء/تعديل مسودة مع بنودها وحساب المجاميع في الخادم (معاملة واحدة)
--   • set_quote_status() — الانتقال بين حالات العرض (الإصدار يثبّت المحتوى)
--
-- ضمانات في القاعدة (لا تعتمد على الواجهة):
--   • كل الجداول لمدير المؤسسة فقط — وفيها أسعار الشراء والربح، فلا قراءة عامة إطلاقاً.
--   • المجاميع تُحسب في الخادم من البنود؛ لا كتابة مباشرة على quotes/quote_items
--     (الصلاحية SELECT فقط، والحذف للمسودات فقط) — الكتابة عبر save_quote حصراً.
--   • العرض الصادر (غير مسودة) محتواه مثبَّت: save_quote يرفض تعديله (QUOTE_LOCKED).
--   • الترقيم لا يتكرر ولا يعاد استخدامه: عدّاد مقفول الصف لكل (مؤسسة، سنة).
--   • مفاتيح أجنبية مركّبة (organization_id, id): لا ربط بعميل/عميل محتمل من مؤسسة أخرى.
--   • سعر الصرف مطلوب كلما اختلفت العملات (عرض بالدولار، أو تكلفة بعملة غير عملة العرض).
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_quotes_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) افتراضيات العروض (صف لكل مؤسسة، بيانات خاصة)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.quote_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  number_prefix   text NOT NULL DEFAULT 'Q',
  validity_days   integer NOT NULL DEFAULT 15,
  tax_rate        numeric(5,2) NOT NULL DEFAULT 0,
  default_terms   text NOT NULL DEFAULT '',
  default_notes   text NOT NULL DEFAULT '',
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quote_settings_prefix_format CHECK (number_prefix ~ '^[A-Za-z0-9]{1,8}$'),
  CONSTRAINT quote_settings_validity_range CHECK (validity_days BETWEEN 1 AND 365),
  CONSTRAINT quote_settings_tax_range CHECK (tax_rate >= 0 AND tax_rate <= 100)
);

COMMENT ON TABLE solar_energy_syria.quote_settings IS
  'افتراضيات عروض الأسعار لكل مؤسسة. خاصة بمدير المؤسسة. غياب الصف يعني القيم الافتراضية في الواجهة.';

DROP TRIGGER IF EXISTS quote_settings_updated_at ON solar_energy_syria.quote_settings;
CREATE TRIGGER quote_settings_updated_at
  BEFORE UPDATE ON solar_energy_syria.quote_settings
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 2) عدّاد الترقيم (لكل مؤسسة وسنة)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.quote_counters (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year            integer NOT NULL,
  last_number     integer NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, year)
);

COMMENT ON TABLE solar_energy_syria.quote_counters IS
  'عدّاد ترقيم العروض لكل (مؤسسة، سنة). يُحدَّث داخل Trigger فقط؛ لا وصول مباشر لأي عميل API.';

-- ------------------------------------------------------------
-- 3) رأس العرض
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.quotes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  quote_number    text NOT NULL DEFAULT '',          -- يُولَّد بـ Trigger
  title           text NOT NULL DEFAULT '',
  status          text NOT NULL DEFAULT 'draft',

  -- المستلم: ارتباط + لقطة (تعديل العميل لاحقاً لا يغيّر عرضاً صدر)
  customer_id     uuid,
  lead_id         uuid,
  recipient_name  text NOT NULL,
  recipient_phone text NOT NULL DEFAULT '',
  recipient_email text NOT NULL DEFAULT '',
  recipient_address text NOT NULL DEFAULT '',

  -- العملة وسعر الصرف المثبَّت (ليرة سورية لكل 1 دولار)
  currency        text NOT NULL DEFAULT 'SYP',
  exchange_rate   numeric(14,4),

  issue_date      date NOT NULL DEFAULT current_date,
  valid_until     date,
  issued_at       timestamptz,                       -- لحظة الإصدار (الانتقال من مسودة)
  responded_at    timestamptz,                       -- لحظة القبول/الرفض

  discount_type   text NOT NULL DEFAULT 'none',
  discount_value  numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate        numeric(5,2) NOT NULL DEFAULT 0,

  -- مجاميع محسوبة في الخادم (بعملة العرض)
  subtotal        numeric(14,2) NOT NULL DEFAULT 0,
  discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  tax_amount      numeric(14,2) NOT NULL DEFAULT 0,
  total           numeric(14,2) NOT NULL DEFAULT 0,
  cost_total      numeric(14,2),                     -- مجموع التكلفة للبنود المعروفة التكلفة فقط
  uncosted_items  integer NOT NULL DEFAULT 0,        -- عدد البنود بلا تكلفة (الربح غير مكتمل)

  notes           text NOT NULL DEFAULT '',
  terms           text NOT NULL DEFAULT '',
  source_quote_id uuid,                              -- عرض سابق نُسخ منه (مراجعة)

  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT quotes_status_valid CHECK (status IN ('draft','sent','accepted','rejected')),
  CONSTRAINT quotes_recipient_not_blank CHECK (btrim(recipient_name) <> ''),
  CONSTRAINT quotes_currency_valid CHECK (currency IN ('SYP','USD')),
  CONSTRAINT quotes_rate_positive CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  -- عرض بالدولار بلا سعر صرف مثبَّت غير مقبول
  CONSTRAINT quotes_usd_needs_rate CHECK (currency <> 'USD' OR exchange_rate IS NOT NULL),
  CONSTRAINT quotes_discount_type_valid CHECK (discount_type IN ('none','percent','amount')),
  CONSTRAINT quotes_discount_value_valid CHECK (
    discount_value >= 0 AND (discount_type <> 'percent' OR discount_value <= 100)),
  CONSTRAINT quotes_tax_range CHECK (tax_rate >= 0 AND tax_rate <= 100),
  CONSTRAINT quotes_totals_non_negative CHECK (
    subtotal >= 0 AND discount_amount >= 0 AND tax_amount >= 0 AND total >= 0 AND uncosted_items >= 0),
  CONSTRAINT quotes_valid_until_after_issue CHECK (valid_until IS NULL OR valid_until >= issue_date),
  CONSTRAINT quotes_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT quotes_number_unique UNIQUE (organization_id, quote_number),
  CONSTRAINT quotes_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id),
  CONSTRAINT quotes_lead_fk FOREIGN KEY (organization_id, lead_id)
    REFERENCES solar_energy_syria.leads (organization_id, id) ON DELETE SET NULL (lead_id),
  CONSTRAINT quotes_source_fk FOREIGN KEY (organization_id, source_quote_id)
    REFERENCES solar_energy_syria.quotes (organization_id, id) ON DELETE SET NULL (source_quote_id)
);
CREATE INDEX IF NOT EXISTS quotes_org_created_idx  ON solar_energy_syria.quotes (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quotes_org_status_idx   ON solar_energy_syria.quotes (organization_id, status);
CREATE INDEX IF NOT EXISTS quotes_customer_idx     ON solar_energy_syria.quotes (customer_id);
CREATE INDEX IF NOT EXISTS quotes_lead_idx         ON solar_energy_syria.quotes (lead_id);

COMMENT ON TABLE solar_energy_syria.quotes IS
  'عروض الأسعار. المجاميع تُحسب في الخادم (save_quote). محتوى العرض الصادر مثبَّت. فيها تكلفة وربح: خاصة بمدير المؤسسة.';

DROP TRIGGER IF EXISTS quotes_updated_at ON solar_energy_syria.quotes;
CREATE TRIGGER quotes_updated_at
  BEFORE UPDATE ON solar_energy_syria.quotes
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ترقيم تسلسلي: PREFIX-YYYY-NNNN. الصف في quote_counters يُقفل أثناء المعاملة فلا يتكرر الرقم.
CREATE OR REPLACE FUNCTION solar_energy_syria.quotes_assign_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_year   integer := extract(year FROM NEW.issue_date)::integer;
  v_prefix text;
  v_next   integer;
BEGIN
  IF NEW.quote_number <> '' THEN
    RAISE EXCEPTION 'QUOTE_NUMBER_AUTO' USING ERRCODE = 'P0001';
  END IF;

  SELECT number_prefix INTO v_prefix FROM solar_energy_syria.quote_settings
   WHERE organization_id = NEW.organization_id;
  v_prefix := coalesce(v_prefix, 'Q');

  INSERT INTO solar_energy_syria.quote_counters AS c (organization_id, year, last_number)
  VALUES (NEW.organization_id, v_year, 1)
  ON CONFLICT (organization_id, year) DO UPDATE SET last_number = c.last_number + 1
  RETURNING last_number INTO v_next;

  NEW.quote_number := v_prefix || '-' || v_year || '-' || lpad(v_next::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS quotes_assign_number ON solar_energy_syria.quotes;
CREATE TRIGGER quotes_assign_number
  BEFORE INSERT ON solar_energy_syria.quotes
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.quotes_assign_number();

-- الرقم لا يتغير بعد الإنشاء
CREATE OR REPLACE FUNCTION solar_energy_syria.quotes_freeze_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.quote_number IS DISTINCT FROM OLD.quote_number THEN
    RAISE EXCEPTION 'QUOTE_NUMBER_IMMUTABLE' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS quotes_freeze_number ON solar_energy_syria.quotes;
CREATE TRIGGER quotes_freeze_number
  BEFORE UPDATE ON solar_energy_syria.quotes
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.quotes_freeze_number();

-- ------------------------------------------------------------
-- 4) بنود العرض
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.quote_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  quote_id        uuid NOT NULL,
  position        integer NOT NULL,
  product_id      uuid REFERENCES solar_energy_syria.products(id) ON DELETE SET NULL,
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  unit            text NOT NULL DEFAULT 'قطعة',
  quantity        numeric(12,3) NOT NULL,
  unit_price      numeric(14,2) NOT NULL,            -- بعملة العرض
  unit_cost       numeric(14,2),                     -- لقطة التكلفة (اختيارية)
  cost_currency   text NOT NULL DEFAULT 'SYP',
  line_total      numeric(14,2) NOT NULL DEFAULT 0,  -- يحسبه الخادم
  CONSTRAINT quote_items_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT quote_items_quantity_positive CHECK (quantity > 0),
  CONSTRAINT quote_items_price_non_negative CHECK (unit_price >= 0),
  CONSTRAINT quote_items_cost_non_negative CHECK (unit_cost IS NULL OR unit_cost >= 0),
  CONSTRAINT quote_items_cost_currency_valid CHECK (cost_currency IN ('SYP','USD')),
  CONSTRAINT quote_items_quote_fk FOREIGN KEY (organization_id, quote_id)
    REFERENCES solar_energy_syria.quotes (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT quote_items_position_unique UNIQUE (quote_id, position)
);
CREATE INDEX IF NOT EXISTS quote_items_quote_idx ON solar_energy_syria.quote_items (quote_id, position);

COMMENT ON TABLE solar_energy_syria.quote_items IS
  'بنود العرض: لقطة من المنتج (الاسم/السعر/التكلفة) وقت التحرير. الكتابة عبر save_quote فقط.';

-- ------------------------------------------------------------
-- 5) save_quote — إنشاء/تعديل مسودة مع حساب المجاميع في الخادم
--
-- p_data (jsonb):
--   customer_id?, lead_id?, recipient_name, recipient_phone?, recipient_email?, recipient_address?,
--   title?, currency, exchange_rate?, issue_date?, valid_until?, discount_type?, discount_value?,
--   tax_rate?, notes?, terms?, source_quote_id?,
--   items: [{ product_id?, name, description?, unit?, quantity, unit_price, unit_cost?, cost_currency? }]
-- إن كان p_quote_id فارغاً يُنشأ عرض جديد، وإلا تُعدَّل مسودته (غير المسودة مرفوضة).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.save_quote(p_organization_id uuid, p_quote_id uuid, p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_id        uuid := p_quote_id;
  v_status    text;
  v_org       uuid;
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
  v_cost_sum  numeric := 0;
  v_costed    integer := 0;
  v_uncosted  integer := 0;
  v_discount  numeric := 0;
  v_taxable   numeric;
  v_tax_amt   numeric;
  v_product   uuid;
  v_customer  uuid;
  v_lead      uuid;
  v_source    uuid;
  v_name      text;
BEGIN
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_data -> 'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data -> 'items') = 0 THEN
    RAISE EXCEPTION 'QUOTE_NEEDS_ITEMS' USING ERRCODE = 'P0001';
  END IF;

  -- تعديل: المسودة فقط، ومن مؤسسة المستدعي نفسها
  IF v_id IS NOT NULL THEN
    SELECT status, organization_id INTO v_status, v_org
      FROM solar_energy_syria.quotes WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR v_org <> p_organization_id THEN
      RAISE EXCEPTION 'QUOTE_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_status <> 'draft' THEN
      RAISE EXCEPTION 'QUOTE_LOCKED' USING ERRCODE = 'P0001';
    END IF;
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

  -- الروابط يجب أن تعود لمؤسسة المستدعي (المفتاح المركّب يمنعها أيضاً؛ هذا رفض بنص واضح)
  v_customer := nullif(p_data ->> 'customer_id', '')::uuid;
  v_lead     := nullif(p_data ->> 'lead_id', '')::uuid;
  v_source   := nullif(p_data ->> 'source_quote_id', '')::uuid;
  IF v_customer IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.customers WHERE id = v_customer AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_lead IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.leads WHERE id = v_lead AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'LEAD_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_source IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.quotes WHERE id = v_source AND organization_id = p_organization_id) THEN
    v_source := NULL;
  END IF;

  v_name := btrim(coalesce(p_data ->> 'recipient_name', ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'RECIPIENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  -- ---- حساب البنود ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_data -> 'items') LOOP
    v_pos   := v_pos + 1;
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    v_cost  := nullif(v_item ->> 'unit_cost', '')::numeric;
    v_ccur  := coalesce(nullif(v_item ->> 'cost_currency', ''), 'SYP');
    IF v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001'; END IF;
    IF v_price IS NULL OR v_price < 0 THEN RAISE EXCEPTION 'INVALID_PRICE' USING ERRCODE = 'P0001'; END IF;
    IF v_ccur NOT IN ('SYP','USD') THEN RAISE EXCEPTION 'INVALID_CURRENCY' USING ERRCODE = 'P0001'; END IF;

    v_product := nullif(v_item ->> 'product_id', '')::uuid;
    IF v_product IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM solar_energy_syria.products WHERE id = v_product AND organization_id = p_organization_id) THEN
      RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    v_line     := round(v_qty * v_price, v_scale);
    v_subtotal := v_subtotal + v_line;

    IF v_cost IS NULL THEN
      v_uncosted := v_uncosted + 1;
    ELSE
      IF v_ccur <> v_currency THEN
        -- تحويل التكلفة إلى عملة العرض بالسعر المثبَّت: USD→SYP ضرب، SYP→USD قسمة
        IF v_rate IS NULL OR v_rate <= 0 THEN
          RAISE EXCEPTION 'RATE_REQUIRED' USING ERRCODE = 'P0001';
        END IF;
        v_cost := CASE WHEN v_ccur = 'USD' THEN v_cost * v_rate ELSE v_cost / v_rate END;
      END IF;
      v_cost_sum := v_cost_sum + v_qty * v_cost;
      v_costed   := v_costed + 1;
    END IF;
  END LOOP;

  -- ---- الخصم والضريبة ----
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

  -- ---- الحفظ ----
  IF v_id IS NULL THEN
    INSERT INTO solar_energy_syria.quotes (
      organization_id, title, customer_id, lead_id,
      recipient_name, recipient_phone, recipient_email, recipient_address,
      currency, exchange_rate, issue_date, valid_until,
      discount_type, discount_value, tax_rate, notes, terms, source_quote_id,
      subtotal, discount_amount, tax_amount, total, cost_total, uncosted_items)
    VALUES (
      p_organization_id, btrim(coalesce(p_data ->> 'title', '')), v_customer, v_lead,
      v_name, btrim(coalesce(p_data ->> 'recipient_phone', '')),
      btrim(coalesce(p_data ->> 'recipient_email', '')), btrim(coalesce(p_data ->> 'recipient_address', '')),
      v_currency, v_rate, coalesce(nullif(p_data ->> 'issue_date', '')::date, current_date),
      nullif(p_data ->> 'valid_until', '')::date,
      v_dtype, v_dvalue, v_tax, btrim(coalesce(p_data ->> 'notes', '')), btrim(coalesce(p_data ->> 'terms', '')), v_source,
      v_subtotal, v_discount, v_tax_amt, v_taxable + v_tax_amt,
      CASE WHEN v_costed > 0 THEN round(v_cost_sum, v_scale) END, v_uncosted)
    RETURNING id INTO v_id;
  ELSE
    UPDATE solar_energy_syria.quotes SET
      title = btrim(coalesce(p_data ->> 'title', '')),
      customer_id = v_customer, lead_id = v_lead,
      recipient_name = v_name,
      recipient_phone = btrim(coalesce(p_data ->> 'recipient_phone', '')),
      recipient_email = btrim(coalesce(p_data ->> 'recipient_email', '')),
      recipient_address = btrim(coalesce(p_data ->> 'recipient_address', '')),
      currency = v_currency, exchange_rate = v_rate,
      issue_date = coalesce(nullif(p_data ->> 'issue_date', '')::date, issue_date),
      valid_until = nullif(p_data ->> 'valid_until', '')::date,
      discount_type = v_dtype, discount_value = v_dvalue, tax_rate = v_tax,
      notes = btrim(coalesce(p_data ->> 'notes', '')), terms = btrim(coalesce(p_data ->> 'terms', '')),
      subtotal = v_subtotal, discount_amount = v_discount, tax_amount = v_tax_amt,
      total = v_taxable + v_tax_amt,
      cost_total = CASE WHEN v_costed > 0 THEN round(v_cost_sum, v_scale) END,
      uncosted_items = v_uncosted
    WHERE id = v_id;
    DELETE FROM solar_energy_syria.quote_items WHERE quote_id = v_id;
  END IF;

  v_pos := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_data -> 'items') LOOP
    v_pos := v_pos + 1;
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    INSERT INTO solar_energy_syria.quote_items (
      organization_id, quote_id, position, product_id, name, description, unit,
      quantity, unit_price, unit_cost, cost_currency, line_total)
    VALUES (
      p_organization_id, v_id, v_pos, nullif(v_item ->> 'product_id', '')::uuid,
      btrim(coalesce(v_item ->> 'name', '')), btrim(coalesce(v_item ->> 'description', '')),
      coalesce(nullif(btrim(v_item ->> 'unit'), ''), 'قطعة'),
      v_qty, v_price, nullif(v_item ->> 'unit_cost', '')::numeric,
      coalesce(nullif(v_item ->> 'cost_currency', ''), 'SYP'),
      round(v_qty * v_price, v_scale));
  END LOOP;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.save_quote(uuid, uuid, jsonb) IS
  'ينشئ أو يعدّل مسودة عرض مع بنودها ويحسب المجاميع في الخادم (معاملة واحدة). يرفض تعديل العرض الصادر (QUOTE_LOCKED).';

-- ------------------------------------------------------------
-- 6) set_quote_status — الانتقالات المسموحة:
--      draft → sent          (إصدار: يثبّت المحتوى؛ يتقدّم العميل المحتمل إلى «عرض سعر»)
--      sent  → accepted | rejected
--    لا رجوع إلى المسودة ولا تغيير بعد القبول/الرفض: التعديل بنسخ العرض كمسودة جديدة.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.set_quote_status(p_quote_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_quote solar_energy_syria.quotes%ROWTYPE;
BEGIN
  SELECT * INTO v_quote FROM solar_energy_syria.quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUOTE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_quote.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF NOT (
    (v_quote.status = 'draft' AND p_status = 'sent') OR
    (v_quote.status = 'sent'  AND p_status IN ('accepted','rejected'))
  ) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'sent' THEN
    UPDATE solar_energy_syria.quotes SET status = 'sent', issued_at = now() WHERE id = p_quote_id;

    -- العميل المحتمل المرتبط يتقدّم إلى «عرض سعر» إن كان في مرحلة أبكر (Trigger يسجّل النشاط)
    IF v_quote.lead_id IS NOT NULL THEN
      UPDATE solar_energy_syria.leads SET stage = 'quoted'
       WHERE id = v_quote.lead_id AND organization_id = v_quote.organization_id
         AND stage IN ('new','contacted','site_visit');
    END IF;
  ELSE
    UPDATE solar_energy_syria.quotes SET status = p_status, responded_at = now() WHERE id = p_quote_id;
  END IF;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.set_quote_status(uuid, text) IS
  'تغيير حالة العرض ضمن الانتقالات المسموحة. الإصدار يسجّل issued_at ويقدّم العميل المحتمل المرتبط إلى مرحلة «عرض سعر».';

-- ------------------------------------------------------------
-- 7) RLS — كل شيء لمدير المؤسسة فقط
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.quote_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.quote_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.quotes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.quote_items    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quote_settings_admin_all"   ON solar_energy_syria.quote_settings;
DROP POLICY IF EXISTS "quotes_admin_read"          ON solar_energy_syria.quotes;
DROP POLICY IF EXISTS "quotes_admin_delete_draft"  ON solar_energy_syria.quotes;
DROP POLICY IF EXISTS "quote_items_admin_read"     ON solar_energy_syria.quote_items;

CREATE POLICY "quote_settings_admin_all" ON solar_energy_syria.quote_settings
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "quotes_admin_read" ON solar_energy_syria.quotes
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
-- الحذف للمسودات فقط؛ العرض الصادر يبقى للسجل
CREATE POLICY "quotes_admin_delete_draft" ON solar_energy_syria.quotes
  FOR DELETE USING (solar_energy_syria.is_org_admin(organization_id) AND status = 'draft');

CREATE POLICY "quote_items_admin_read" ON solar_energy_syria.quote_items
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
-- quote_counters: بلا أي سياسة ⇒ لا وصول لأي عميل API (الـ Trigger SECURITY DEFINER يكتبها)

-- ------------------------------------------------------------
-- 8) الصلاحيات (صريحة: الافتراضية من الترحيل 2 تمنح anon القراءة و authenticated كل شيء)
-- ------------------------------------------------------------
REVOKE ALL ON solar_energy_syria.quote_settings, solar_energy_syria.quote_counters,
              solar_energy_syria.quotes, solar_energy_syria.quote_items FROM PUBLIC, anon, authenticated;

GRANT ALL ON solar_energy_syria.quote_settings TO authenticated, service_role;
GRANT SELECT, DELETE ON solar_energy_syria.quotes TO authenticated;
GRANT SELECT ON solar_energy_syria.quote_items TO authenticated;
GRANT ALL ON solar_energy_syria.quotes, solar_energy_syria.quote_items, solar_energy_syria.quote_counters TO service_role;

REVOKE ALL ON FUNCTION solar_energy_syria.quotes_assign_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.quotes_freeze_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.save_quote(uuid, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.set_quote_status(uuid, text)  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.save_quote(uuid, uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.set_quote_status(uuid, text)  TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_quotes_down.sql
-- ============================================================
