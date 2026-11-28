-- ============================================================
-- Migration 5 (المرحلة 3): الكتالوج والمخزون
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--
-- ما يُنشئه:
--   • product_categories / product_brands / suppliers  (جداول مرجعية لكل مؤسسة)
--   • أعمدة جديدة على products (sku, barcode, category_id, brand_id, model,
--     specs, min_stock, status, warranty_months, datasheet_url, updated_at)
--   • product_costs — سعر الشراء والمورّد في جدول منفصل **لأن قراءة products عامة**
--     فلا يجوز أن يرى الزوار تكلفة الشراء.
--   • inventory_movements — سجل حركات غير قابل للتعديل (لا سياسة UPDATE/DELETE)
--   • adjust_stock() / set_stock() — المصدر الوحيد لتغيير stock_quantity،
--     داخل معاملة واحدة مع قفل صف المنتج ورفض المخزون السالب.
--   • low_stock_products — View (security_invoker) لتنبيهات النقص.
--
-- العمود القديم products.category يبقى كما هو (NOT NULL + CHECK) ويُحدَّث
-- تلقائياً من فئة المنتج عبر Trigger، فلا ينكسر أي كود قديم.
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_catalog_inventory_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) الفئات
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.product_categories (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  slug            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  -- يربط الفئة بالقيم الأربع القديمة في products.category (للتوافق)
  legacy_key      text,
  sort_order      integer NOT NULL DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT TRUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_categories_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT product_categories_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  CONSTRAINT product_categories_legacy_key_valid
    CHECK (legacy_key IS NULL OR legacy_key IN ('panel','battery','inverter','accessory'))
);
CREATE UNIQUE INDEX IF NOT EXISTS product_categories_org_slug_idx
  ON solar_energy_syria.product_categories (organization_id, slug);
CREATE INDEX IF NOT EXISTS product_categories_org_idx
  ON solar_energy_syria.product_categories (organization_id, sort_order);

COMMENT ON TABLE solar_energy_syria.product_categories IS
  'فئات المنتجات القابلة للتهيئة لكل مؤسسة. legacy_key يربطها بقيم products.category الأربع القديمة.';

-- ------------------------------------------------------------
-- 2) العلامات التجارية
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.product_brands (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  country         text NOT NULL DEFAULT '',
  website         text NOT NULL DEFAULT '',
  is_active       boolean NOT NULL DEFAULT TRUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_brands_name_not_blank CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS product_brands_org_name_idx
  ON solar_energy_syria.product_brands (organization_id, lower(name));

-- ------------------------------------------------------------
-- 3) الموردون (بيانات تجارية — ليست عامة)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.suppliers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  contact_name    text NOT NULL DEFAULT '',
  phone           text NOT NULL DEFAULT '',
  email           text NOT NULL DEFAULT '',
  address         text NOT NULL DEFAULT '',
  notes           text NOT NULL DEFAULT '',
  is_active       boolean NOT NULL DEFAULT TRUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT suppliers_name_not_blank CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_org_name_idx
  ON solar_energy_syria.suppliers (organization_id, lower(name));

COMMENT ON TABLE solar_energy_syria.suppliers IS
  'الموردون — بيانات تجارية داخلية: القراءة والكتابة لمدير المؤسسة فقط (لا قراءة عامة).';

-- ------------------------------------------------------------
-- 4) توسيع products
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.products
  ADD COLUMN IF NOT EXISTS sku             text,
  ADD COLUMN IF NOT EXISTS barcode         text,
  ADD COLUMN IF NOT EXISTS category_id     uuid REFERENCES solar_energy_syria.product_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS brand_id        uuid REFERENCES solar_energy_syria.product_brands(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS model           text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS specs           jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS min_stock       integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status          text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS warranty_months integer,
  ADD COLUMN IF NOT EXISTS datasheet_url   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at      timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_status_valid') THEN
    ALTER TABLE solar_energy_syria.products
      ADD CONSTRAINT products_status_valid CHECK (status IN ('active','inactive','discontinued'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_min_stock_positive') THEN
    ALTER TABLE solar_energy_syria.products
      ADD CONSTRAINT products_min_stock_positive CHECK (min_stock >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_warranty_positive') THEN
    ALTER TABLE solar_energy_syria.products
      ADD CONSTRAINT products_warranty_positive CHECK (warranty_months IS NULL OR warranty_months >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_specs_object') THEN
    ALTER TABLE solar_energy_syria.products
      ADD CONSTRAINT products_specs_object CHECK (jsonb_typeof(specs) = 'object');
  END IF;
END $$;

-- SKU فريد داخل المؤسسة (الفراغ يعني "بلا SKU" فلا يدخل في الفرادة)
CREATE UNIQUE INDEX IF NOT EXISTS products_org_sku_idx
  ON solar_energy_syria.products (organization_id, lower(sku))
  WHERE sku IS NOT NULL AND btrim(sku) <> '';
CREATE INDEX IF NOT EXISTS products_category_id_idx ON solar_energy_syria.products (category_id);
CREATE INDEX IF NOT EXISTS products_brand_id_idx    ON solar_energy_syria.products (brand_id);
CREATE INDEX IF NOT EXISTS products_status_idx      ON solar_energy_syria.products (organization_id, status);

DROP TRIGGER IF EXISTS products_updated_at ON solar_energy_syria.products;
CREATE TRIGGER products_updated_at
  BEFORE UPDATE ON solar_energy_syria.products
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- يبقي العمود القديم products.category متوافقاً مع الفئة الجديدة
CREATE OR REPLACE FUNCTION solar_energy_syria.sync_product_legacy_category()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_key text;
BEGIN
  IF NEW.category_id IS NOT NULL THEN
    SELECT legacy_key INTO v_key
      FROM solar_energy_syria.product_categories
     WHERE id = NEW.category_id;
    NEW.category := COALESCE(v_key, 'accessory');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_sync_legacy_category ON solar_energy_syria.products;
CREATE TRIGGER products_sync_legacy_category
  BEFORE INSERT OR UPDATE OF category_id ON solar_energy_syria.products
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.sync_product_legacy_category();

-- يمنع تعديل stock_quantity مباشرة: كل تغيير يجب أن يمر بـ adjust_stock()
-- (تضبط العلم shams_pro.stock_ctx داخل معاملتها) فيبقى السجل كاملاً وموثوقاً.
CREATE OR REPLACE FUNCTION solar_energy_syria.block_direct_stock_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
     AND COALESCE(current_setting('shams_pro.stock_ctx', true), '') <> 'on' THEN
    RAISE EXCEPTION 'STOCK_VIA_RPC_ONLY' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_block_direct_stock_change ON solar_energy_syria.products;
CREATE TRIGGER products_block_direct_stock_change
  BEFORE UPDATE OF stock_quantity ON solar_energy_syria.products
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.block_direct_stock_change();

-- ------------------------------------------------------------
-- 5) تكلفة الشراء والمورّد — جدول منفصل لأن قراءة products عامة
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.product_costs (
  product_id      uuid PRIMARY KEY REFERENCES solar_energy_syria.products(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchase_price  numeric(14,2),
  cost_currency   text NOT NULL DEFAULT 'SYP',
  supplier_id     uuid REFERENCES solar_energy_syria.suppliers(id) ON DELETE SET NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT product_costs_price_positive CHECK (purchase_price IS NULL OR purchase_price >= 0),
  CONSTRAINT product_costs_currency_format CHECK (cost_currency ~ '^[A-Z]{3}$')
);
CREATE INDEX IF NOT EXISTS product_costs_org_idx ON solar_energy_syria.product_costs (organization_id);

COMMENT ON TABLE solar_energy_syria.product_costs IS
  'سعر الشراء والمورّد لكل منتج — بيانات داخلية لمدير المؤسسة فقط، منفصلة عن products المقروء للعموم.';

-- ------------------------------------------------------------
-- 6) حركات المخزون (سجل غير قابل للتعديل)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.inventory_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id      uuid NOT NULL REFERENCES solar_energy_syria.products(id) ON DELETE CASCADE,
  movement_type   text NOT NULL,
  quantity_change integer NOT NULL,
  resulting_stock integer NOT NULL,
  unit_cost       numeric(14,2),
  reference_type  text,
  reference_id    uuid,
  note            text NOT NULL DEFAULT '',
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_movements_type_valid CHECK (
    movement_type IN ('initial','purchase','sale','return','adjustment','damage','loss')),
  CONSTRAINT inventory_movements_change_not_zero CHECK (quantity_change <> 0),
  CONSTRAINT inventory_movements_stock_positive CHECK (resulting_stock >= 0),
  CONSTRAINT inventory_movements_cost_positive CHECK (unit_cost IS NULL OR unit_cost >= 0)
);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx
  ON solar_energy_syria.inventory_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_org_idx
  ON solar_energy_syria.inventory_movements (organization_id, created_at DESC);

COMMENT ON TABLE solar_energy_syria.inventory_movements IS
  'سجل حركات المخزون — يُكتب حصراً عبر adjust_stock(): لا سياسة INSERT/UPDATE/DELETE لأي دور.';

-- ------------------------------------------------------------
-- 7) الدالة الوحيدة التي تغيّر المخزون
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.adjust_stock(
  p_product_id      uuid,
  p_quantity_change integer,
  p_movement_type   text    DEFAULT 'adjustment',
  p_note            text    DEFAULT '',
  p_unit_cost       numeric DEFAULT NULL,
  p_reference_type  text    DEFAULT NULL,
  p_reference_id    uuid    DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_org   uuid;
  v_stock integer;
  v_new   integer;
BEGIN
  IF p_quantity_change IS NULL OR p_quantity_change = 0 THEN
    RAISE EXCEPTION 'ZERO_CHANGE' USING ERRCODE = 'P0001';
  END IF;

  -- قفل صف المنتج حتى نهاية المعاملة: لا سباق بين طلبين متزامنين
  SELECT organization_id, stock_quantity INTO v_org, v_stock
    FROM solar_energy_syria.products
   WHERE id = p_product_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT solar_energy_syria.is_org_admin(v_org) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  v_new := v_stock + p_quantity_change;
  IF v_new < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK'
      USING ERRCODE = 'P0001',
            DETAIL = format('available=%s requested=%s', v_stock, abs(p_quantity_change));
  END IF;

  -- علم المعاملة: يسمح لـ block_direct_stock_change بهذا التحديث وحده
  PERFORM set_config('shams_pro.stock_ctx', 'on', true);

  UPDATE solar_energy_syria.products
     SET stock_quantity = v_new
   WHERE id = p_product_id;

  PERFORM set_config('shams_pro.stock_ctx', '', true);

  INSERT INTO solar_energy_syria.inventory_movements (
    organization_id, product_id, movement_type, quantity_change, resulting_stock,
    unit_cost, reference_type, reference_id, note, created_by)
  VALUES (
    v_org, p_product_id, p_movement_type, p_quantity_change, v_new,
    p_unit_cost, p_reference_type, p_reference_id, COALESCE(p_note, ''), auth.uid());

  RETURN v_new;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.adjust_stock(uuid, integer, text, text, numeric, text, uuid) IS
  'المصدر الوحيد لتغيير stock_quantity: يقفل صف المنتج، يرفض المخزون السالب، ويسجّل الحركة في نفس المعاملة.';

-- ضبط المخزون إلى قيمة محدّدة (جرد) — يحسب الفرق ويمرّره للدالة أعلاه
CREATE OR REPLACE FUNCTION solar_energy_syria.set_stock(
  p_product_id   uuid,
  p_new_quantity integer,
  p_note         text DEFAULT ''
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_stock integer;
  v_org   uuid;
BEGIN
  IF p_new_quantity IS NULL OR p_new_quantity < 0 THEN
    RAISE EXCEPTION 'NEGATIVE_STOCK' USING ERRCODE = 'P0001';
  END IF;

  SELECT organization_id, stock_quantity INTO v_org, v_stock
    FROM solar_energy_syria.products
   WHERE id = p_product_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_org) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_new_quantity = v_stock THEN
    RETURN v_stock;  -- لا حركة بلا تغيير
  END IF;

  RETURN solar_energy_syria.adjust_stock(
    p_product_id, p_new_quantity - v_stock, 'adjustment', COALESCE(p_note, ''));
END;
$$;

-- ------------------------------------------------------------
-- 8) View تنبيهات النقص
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW solar_energy_syria.low_stock_products
WITH (security_invoker = true) AS
  SELECT p.id,
         p.organization_id,
         p.name,
         p.sku,
         p.category_id,
         p.stock_quantity,
         p.min_stock,
         p.status,
         (p.stock_quantity = 0) AS is_out_of_stock
    FROM solar_energy_syria.products p
   WHERE p.status = 'active'
     AND p.stock_quantity <= GREATEST(p.min_stock, 0);

COMMENT ON VIEW solar_energy_syria.low_stock_products IS
  'المنتجات الفعّالة التي بلغ مخزونها الحد الأدنى أو نفد. security_invoker: تطبّق سياسات products.';

-- ------------------------------------------------------------
-- 9) RLS
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.product_categories  ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.product_brands      ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.suppliers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.product_costs       ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.inventory_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_categories_public_read"   ON solar_energy_syria.product_categories;
DROP POLICY IF EXISTS "product_categories_admin_write"   ON solar_energy_syria.product_categories;
DROP POLICY IF EXISTS "product_brands_public_read"       ON solar_energy_syria.product_brands;
DROP POLICY IF EXISTS "product_brands_admin_write"       ON solar_energy_syria.product_brands;
DROP POLICY IF EXISTS "suppliers_admin_all"              ON solar_energy_syria.suppliers;
DROP POLICY IF EXISTS "product_costs_admin_all"          ON solar_energy_syria.product_costs;
DROP POLICY IF EXISTS "inventory_movements_admin_read"   ON solar_energy_syria.inventory_movements;

-- الفئات والعلامات: قراءة عامة بقصد (فلاتر المتجر للزوار)، الكتابة لمدير المؤسسة
CREATE POLICY "product_categories_public_read" ON solar_energy_syria.product_categories
  FOR SELECT USING (TRUE);
CREATE POLICY "product_categories_admin_write" ON solar_energy_syria.product_categories
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "product_brands_public_read" ON solar_energy_syria.product_brands
  FOR SELECT USING (TRUE);
CREATE POLICY "product_brands_admin_write" ON solar_energy_syria.product_brands
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

-- الموردون والتكاليف: لا قراءة عامة إطلاقاً
CREATE POLICY "suppliers_admin_all" ON solar_energy_syria.suppliers
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "product_costs_admin_all" ON solar_energy_syria.product_costs
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

-- الحركات: قراءة لمدير المؤسسة فقط، ولا سياسة كتابة لأي دور (الكتابة عبر الدالة)
CREATE POLICY "inventory_movements_admin_read" ON solar_energy_syria.inventory_movements
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));

-- ------------------------------------------------------------
-- 10) الصلاحيات
-- ------------------------------------------------------------
GRANT SELECT ON solar_energy_syria.product_categories, solar_energy_syria.product_brands TO anon;
GRANT ALL    ON solar_energy_syria.product_categories, solar_energy_syria.product_brands TO authenticated, service_role;

REVOKE ALL ON solar_energy_syria.suppliers, solar_energy_syria.product_costs,
              solar_energy_syria.inventory_movements FROM anon;
GRANT ALL    ON solar_energy_syria.suppliers, solar_energy_syria.product_costs TO authenticated, service_role;

-- الحركات: قراءة فقط عبر الـ API؛ الكتابة حصراً من adjust_stock()
GRANT SELECT ON solar_energy_syria.inventory_movements TO authenticated;
GRANT ALL    ON solar_energy_syria.inventory_movements TO service_role;

GRANT SELECT ON solar_energy_syria.low_stock_products TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION solar_energy_syria.adjust_stock(uuid, integer, text, text, numeric, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION solar_energy_syria.set_stock(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION solar_energy_syria.adjust_stock(uuid, integer, text, text, numeric, text, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.set_stock(uuid, integer, text)
  TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_catalog_inventory_down.sql
-- ============================================================
