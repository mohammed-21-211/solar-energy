-- ============================================================
-- تراجع الترحيل 9 (المرحلة 6): المبيعات والمدفوعات والمصاريف
-- يحذف كائنات المرحلة 6 ويعيد جدولَي orders وorder_items إلى شكلهما بعد الترحيل 8.
-- ⚠️ تُفقد: المدفوعات والمصاريف وأوامر البيع اليدوية (بلا حساب عميل) وأرقام الطلبات وتكاليفها.
-- ⚠️ بعد التراجع يعود إنشاء الطلب بالسعر الذي يحدده المتصفح (ثغرة S1) — لا تُبقِه على بيئة إنتاج.
-- ============================================================

DROP VIEW IF EXISTS solar_energy_syria.order_financials;

DROP FUNCTION IF EXISTS solar_energy_syria.void_payment(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.record_payment(uuid, numeric, text, numeric, text, date, text, text);
DROP FUNCTION IF EXISTS solar_energy_syria.set_order_status(uuid, text, text);
DROP FUNCTION IF EXISTS solar_energy_syria.create_sale_from_quote(uuid);
DROP FUNCTION IF EXISTS solar_energy_syria.create_sale(uuid, jsonb);
DROP FUNCTION IF EXISTS solar_energy_syria.place_order(uuid, jsonb, text, text, text);
DROP FUNCTION IF EXISTS solar_energy_syria.apply_order_stock(uuid, integer);
DROP FUNCTION IF EXISTS solar_energy_syria.payment_status_of(numeric, numeric);

DROP TABLE IF EXISTS solar_energy_syria.expenses CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.payments CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.order_item_costs CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.order_counters CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.expenses_before_write();
DROP FUNCTION IF EXISTS solar_energy_syria.payments_immutable();

DROP TRIGGER IF EXISTS orders_assign_number ON solar_energy_syria.orders;
DROP TRIGGER IF EXISTS orders_freeze_number ON solar_energy_syria.orders;
DROP FUNCTION IF EXISTS solar_energy_syria.orders_assign_number();
DROP FUNCTION IF EXISTS solar_energy_syria.orders_freeze_number();

-- أوامر البيع بلا حساب عميل لا مكان لها في الشكل القديم (user_id إلزامي)
DELETE FROM solar_energy_syria.orders WHERE user_id IS NULL;

DROP INDEX IF EXISTS solar_energy_syria.orders_number_unique;
DROP INDEX IF EXISTS solar_energy_syria.orders_quote_once;
DROP INDEX IF EXISTS solar_energy_syria.orders_customer_idx;
DROP INDEX IF EXISTS solar_energy_syria.orders_payment_status_idx;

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
  DROP CONSTRAINT IF EXISTS orders_org_id_key,
  DROP COLUMN IF EXISTS order_number, DROP COLUMN IF EXISTS channel, DROP COLUMN IF EXISTS customer_id,
  DROP COLUMN IF EXISTS customer_name, DROP COLUMN IF EXISTS lead_id, DROP COLUMN IF EXISTS source_quote_id,
  DROP COLUMN IF EXISTS currency, DROP COLUMN IF EXISTS exchange_rate, DROP COLUMN IF EXISTS subtotal,
  DROP COLUMN IF EXISTS discount_type, DROP COLUMN IF EXISTS discount_value, DROP COLUMN IF EXISTS discount_amount,
  DROP COLUMN IF EXISTS tax_rate, DROP COLUMN IF EXISTS tax_amount, DROP COLUMN IF EXISTS total_syp,
  DROP COLUMN IF EXISTS paid_amount, DROP COLUMN IF EXISTS payment_status, DROP COLUMN IF EXISTS stock_deducted,
  DROP COLUMN IF EXISTS confirmed_at, DROP COLUMN IF EXISTS shipped_at, DROP COLUMN IF EXISTS delivered_at,
  DROP COLUMN IF EXISTS cancelled_at, DROP COLUMN IF EXISTS cancel_reason, DROP COLUMN IF EXISTS created_by;

ALTER TABLE solar_energy_syria.orders ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE solar_energy_syria.orders ALTER COLUMN shipping_address DROP DEFAULT;
ALTER TABLE solar_energy_syria.orders ALTER COLUMN phone DROP DEFAULT;
ALTER TABLE solar_energy_syria.orders ALTER COLUMN total_amount TYPE numeric(12,2);

ALTER TABLE solar_energy_syria.order_items
  DROP COLUMN IF EXISTS position, DROP COLUMN IF EXISTS name, DROP COLUMN IF EXISTS description,
  DROP COLUMN IF EXISTS unit, DROP COLUMN IF EXISTS line_total;
DELETE FROM solar_energy_syria.order_items WHERE product_id IS NULL;
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN product_id SET NOT NULL;
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN quantity TYPE integer USING round(quantity)::integer;
ALTER TABLE solar_energy_syria.order_items ALTER COLUMN unit_price TYPE numeric(12,2);

-- السياسات والصلاحيات كما كانت بعد الترحيلين 1 و2
DROP POLICY IF EXISTS "orders_org_admin_read"      ON solar_energy_syria.orders;
DROP POLICY IF EXISTS "order_items_org_admin_read" ON solar_energy_syria.order_items;

CREATE POLICY "orders_insert_own" ON solar_energy_syria.orders
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "orders_org_admin_all" ON solar_energy_syria.orders
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "order_items_insert_own" ON solar_energy_syria.order_items
  FOR INSERT WITH CHECK (EXISTS (
    SELECT 1 FROM solar_energy_syria.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));
CREATE POLICY "order_items_org_admin_all" ON solar_energy_syria.order_items
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

GRANT ALL ON solar_energy_syria.orders, solar_energy_syria.order_items TO authenticated;
