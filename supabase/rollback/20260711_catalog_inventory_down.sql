-- ============================================================
-- تراجع الترحيل 5 (المرحلة 3): الكتالوج والمخزون
-- يحذف الجداول والدوال والـ View والأعمدة المضافة إلى products فقط.
-- لا أثر على أي schema أخرى. ⚠️ سجل حركات المخزون والتكاليف تُفقد.
-- ============================================================

DROP VIEW IF EXISTS solar_energy_syria.low_stock_products;

DROP FUNCTION IF EXISTS solar_energy_syria.set_stock(uuid, integer, text);
DROP FUNCTION IF EXISTS solar_energy_syria.adjust_stock(uuid, integer, text, text, numeric, text, uuid);

DROP TRIGGER IF EXISTS products_block_direct_stock_change ON solar_energy_syria.products;
DROP TRIGGER IF EXISTS products_sync_legacy_category ON solar_energy_syria.products;
DROP TRIGGER IF EXISTS products_updated_at ON solar_energy_syria.products;
DROP FUNCTION IF EXISTS solar_energy_syria.sync_product_legacy_category();
DROP FUNCTION IF EXISTS solar_energy_syria.block_direct_stock_change();

DROP TABLE IF EXISTS solar_energy_syria.inventory_movements CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.product_costs CASCADE;

ALTER TABLE solar_energy_syria.products
  DROP CONSTRAINT IF EXISTS products_status_valid,
  DROP CONSTRAINT IF EXISTS products_min_stock_positive,
  DROP CONSTRAINT IF EXISTS products_warranty_positive,
  DROP CONSTRAINT IF EXISTS products_specs_object;

ALTER TABLE solar_energy_syria.products
  DROP COLUMN IF EXISTS sku,
  DROP COLUMN IF EXISTS barcode,
  DROP COLUMN IF EXISTS category_id,
  DROP COLUMN IF EXISTS brand_id,
  DROP COLUMN IF EXISTS model,
  DROP COLUMN IF EXISTS specs,
  DROP COLUMN IF EXISTS min_stock,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS warranty_months,
  DROP COLUMN IF EXISTS datasheet_url,
  DROP COLUMN IF EXISTS updated_at;

DROP TABLE IF EXISTS solar_energy_syria.suppliers CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.product_brands CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.product_categories CASCADE;
