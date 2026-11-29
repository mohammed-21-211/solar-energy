-- ============================================================
-- تراجع الترحيل 12 (المرحلة 10): الأدوار + سجل التدقيق + أسعار الصرف
-- يعيد السياسات والدوال والـ View إلى تعريفاتها الأصلية المحفوظة في rbac_original
-- (is_org_admin)، ثم يحذف كائنات المرحلة 10.
-- ⚠️ تُفقد: أدوار الموظفين، سجل التدقيق، أسعار الصرف التاريخية.
-- ============================================================

DO $$
DECLARE
  r   record;
  tbl text;
  pol text;
  sfx text;
BEGIN
  IF to_regclass('solar_energy_syria.rbac_original') IS NULL THEN
    RETURN;
  END IF;

  -- 1) الدوال (تُستثنى نسخة التعديل الوسيطة لـ save_quote)
  FOR r IN SELECT definition FROM solar_energy_syria.rbac_original
            WHERE kind = 'function' AND obj <> 'save_quote(costs-patch)' LOOP
    EXECUTE r.definition;
  END LOOP;

  -- 2) السياسات: حذف المفصولة (_r/_i/_u/_d) والمعدّلة ثم إنشاء الأصل
  FOR r IN SELECT obj, definition FROM solar_energy_syria.rbac_original WHERE kind = 'policy' LOOP
    tbl := split_part(r.obj, '.', 1);
    pol := substr(r.obj, length(tbl) + 2);
    EXECUTE format('DROP POLICY IF EXISTS %I ON solar_energy_syria.%I', pol, tbl);
    FOREACH sfx IN ARRAY ARRAY['_r', '_i', '_u', '_d'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON solar_energy_syria.%I', pol || sfx, tbl);
    END LOOP;
    EXECUTE r.definition;
  END LOOP;

  -- 3) View الربح
  FOR r IN SELECT definition FROM solar_energy_syria.rbac_original WHERE kind = 'view' LOOP
    EXECUTE 'CREATE OR REPLACE VIEW solar_energy_syria.order_financials WITH (security_invoker = true) AS ' || r.definition;
  END LOOP;
END $$;

-- 4) صلاحيات الأعمدة في العروض → SELECT على الجدول كله كما كان
REVOKE SELECT ON solar_energy_syria.quotes, solar_energy_syria.quote_items FROM authenticated;
GRANT SELECT ON solar_energy_syria.quotes, solar_energy_syria.quote_items TO authenticated;

-- 5) Triggers التدقيق
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['company_settings','quote_settings','exchange_rates','products','product_costs','suppliers',
                           'expenses','payments','orders','customers','projects'] LOOP
    IF to_regclass('solar_energy_syria.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_row_trg ON solar_energy_syria.%I', t);
    END IF;
  END LOOP;
END $$;

-- 6) كائنات المرحلة 10
DROP FUNCTION IF EXISTS solar_energy_syria.get_quote_costs(uuid);
DROP FUNCTION IF EXISTS solar_energy_syria.set_staff_role(uuid, uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.list_staff(uuid);
DROP FUNCTION IF EXISTS solar_energy_syria.find_user_by_email(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.my_access(uuid);

DROP TABLE IF EXISTS solar_energy_syria.audit_log CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.exchange_rates CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.rbac_original CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.staff_roles CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.audit_row();
DROP FUNCTION IF EXISTS solar_energy_syria.is_staff(uuid);
DROP FUNCTION IF EXISTS solar_energy_syria.can_read(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.has_permission(uuid, text);
DROP FUNCTION IF EXISTS solar_energy_syria.all_permissions();
DROP FUNCTION IF EXISTS solar_energy_syria.role_permissions(text);
