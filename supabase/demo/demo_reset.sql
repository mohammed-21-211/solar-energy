-- ============================================================
-- حذف بيانات العرض التجريبية لمؤسسة واحدة — Shams Pro
-- ⚠ يحذف كل بيانات التشغيل لهذه المؤسسة (منتجات، طلبات، عملاء، مشاريع…). لا يُشغَّل على مؤسسة فيها بيانات حقيقية.
-- لا يمس: إعدادات الشركة، أعضاء المؤسسة وأدوارهم، سجل التدقيق (يبقى كما هو).
-- الاستخدام: ضع معرّف المؤسسة مكان الأصفار في السطر التالي ثم: supabase db query --linked -f supabase/demo/demo_reset.sql
-- ============================================================
BEGIN;
SELECT set_config('demo.org', '00000000-0000-0000-0000-000000000000', true);

DO $$
DECLARE
  v_org uuid := current_setting('demo.org')::uuid;
BEGIN
  IF v_org = '00000000-0000-0000-0000-000000000000' THEN
    RAISE EXCEPTION 'ضع معرّف المؤسسة في أول الملف قبل التشغيل';
  END IF;
  DELETE FROM solar_energy_syria.maintenance_tickets WHERE organization_id = v_org;   -- + ticket_events
  DELETE FROM solar_energy_syria.warranties          WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.projects            WHERE organization_id = v_org;   -- + stages/tasks/members
  DELETE FROM solar_energy_syria.payments            WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.expenses            WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.orders              WHERE organization_id = v_org;   -- + order_items/costs
  DELETE FROM solar_energy_syria.quotes              WHERE organization_id = v_org;   -- + quote_items
  DELETE FROM solar_energy_syria.follow_ups          WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.leads               WHERE organization_id = v_org;   -- + lead_activities
  DELETE FROM solar_energy_syria.customers           WHERE organization_id = v_org;   -- + customer_contacts
  DELETE FROM solar_energy_syria.inventory_movements WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.products            WHERE organization_id = v_org;   -- + product_costs
  DELETE FROM solar_energy_syria.product_brands      WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.product_categories  WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.suppliers           WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.team_members        WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.exchange_rates      WHERE organization_id = v_org;
  -- عدّادات الترقيم: الأرقام تبدأ من 0001 من جديد
  DELETE FROM solar_energy_syria.order_counters      WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.quote_counters      WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.project_counters    WHERE organization_id = v_org;
  DELETE FROM solar_energy_syria.ticket_counters     WHERE organization_id = v_org;
END $$;

COMMIT;
