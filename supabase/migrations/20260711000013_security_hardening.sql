-- ============================================================
-- المرحلة 11 — تحصين الأمان والأداء (الترحيل 13)
-- ============================================================
-- 1) أقل صلاحية للزائر (anon): قراءة جداول المتجر العام فقط (المنتجات، الفئات، العلامات، إعدادات الشركة).
--    كان الترحيل 2 يمنح anon القراءة على كل الجداول والعروض والتنفيذ على كل الدوال (RLS كانت تحجب
--    الصفوف، لكن الصلاحية نفسها لا يجب أن تكون ممنوحة — دفاع بالعمق).
-- 2) سحب EXECUTE من PUBLIC/anon لكل دوال المخطط (دوال المخزون adjust_stock/set_stock ودوال
--    الصلاحيات كانت قابلة للاستدعاء من الزائر عبر /rpc). تُحفظ صلاحية authenticated/service_role كما كانت.
--    الاستثناء: can_manage_branding (تُستخدم في سياسات bucket الهوية، لا أثر أمنياً لها).
-- 3) فهارس للمفاتيح الأجنبية المركّبة (organization_id, parent_id) وللأعمدة المستخدمة في الربط والحذف المتسلسل.
-- ملاحظة: يعمل داخل المخطط solar_energy_syria فقط. لا يلمس public/auth/storage.
-- التراجع: supabase/rollback/20260711_security_hardening_down.sql
-- قاعدة للترحيلات القادمة: أي دالة جديدة تبدأ بـ REVOKE ... FROM PUBLIC, anon (يفرضها supabase/checks/security_audit.sql).
-- ============================================================

-- ------------------------------------------------------------
-- 1) صلاحيات الجداول والعروض للزائر
-- ------------------------------------------------------------
DO $$
DECLARE
  r record;
  public_tables text[] := ARRAY['products','product_categories','product_brands','company_settings'];
BEGIN
  FOR r IN
    SELECT c.relname
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'solar_energy_syria' AND c.relkind IN ('r','p','v','m','f')
  LOOP
    EXECUTE format('REVOKE ALL ON solar_energy_syria.%I FROM PUBLIC, anon', r.relname);
    IF r.relname = ANY (public_tables) THEN
      EXECUTE format('GRANT SELECT ON solar_energy_syria.%I TO anon', r.relname);
    END IF;
  END LOOP;
END $$;

-- الجداول/العروض المستقبلية لا تُمنح لـ anon تلقائياً
ALTER DEFAULT PRIVILEGES IN SCHEMA solar_energy_syria REVOKE SELECT ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA solar_energy_syria REVOKE EXECUTE ON FUNCTIONS FROM anon;

-- ------------------------------------------------------------
-- 2) صلاحيات الدوال
-- ------------------------------------------------------------
DO $$
DECLARE
  r record;
  auth_oid oid := (SELECT oid FROM pg_roles WHERE rolname = 'authenticated');
  svc_oid  oid := (SELECT oid FROM pg_roles WHERE rolname = 'service_role');
  had_auth boolean;
  had_svc  boolean;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'solar_energy_syria' AND p.prokind = 'f'
  LOOP
    -- ما كان ممنوحاً لهم (صراحةً أو عبر PUBLIC) قبل السحب يبقى ممنوحاً صراحةً بعده
    had_auth := has_function_privilege(auth_oid, r.oid, 'EXECUTE');
    had_svc  := has_function_privilege(svc_oid,  r.oid, 'EXECUTE');
    EXECUTE format('REVOKE ALL ON FUNCTION solar_energy_syria.%I(%s) FROM PUBLIC, anon', r.proname, r.args);
    IF had_auth THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION solar_energy_syria.%I(%s) TO authenticated', r.proname, r.args);
    END IF;
    IF had_svc THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION solar_energy_syria.%I(%s) TO service_role', r.proname, r.args);
    END IF;
  END LOOP;
END $$;

GRANT EXECUTE ON FUNCTION solar_energy_syria.can_manage_branding(text) TO anon;

-- ------------------------------------------------------------
-- 3) الفهارس
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_customer_contacts_organization_id_customer_id  ON solar_energy_syria.customer_contacts (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_expenses_organization_id_order_id              ON solar_energy_syria.expenses (organization_id, order_id);
CREATE INDEX IF NOT EXISTS idx_expenses_organization_id_project_id            ON solar_energy_syria.expenses (organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_expenses_supplier_id                           ON solar_energy_syria.expenses (supplier_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_organization_id_customer_id         ON solar_energy_syria.follow_ups (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_organization_id_lead_id             ON solar_energy_syria.follow_ups (organization_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_activities_organization_id_lead_id        ON solar_energy_syria.lead_activities (organization_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_leads_organization_id_customer_id              ON solar_energy_syria.leads (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_tickets_organization_id_assignee_id ON solar_energy_syria.maintenance_tickets (organization_id, assignee_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_tickets_organization_id_customer_id ON solar_energy_syria.maintenance_tickets (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_tickets_organization_id_project_id ON solar_energy_syria.maintenance_tickets (organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_tickets_organization_id_warranty_id ON solar_energy_syria.maintenance_tickets (organization_id, warranty_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id                         ON solar_energy_syria.order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_orders_organization_id_customer_id             ON solar_energy_syria.orders (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_organization_id_lead_id                 ON solar_energy_syria.orders (organization_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_orders_organization_id_source_quote_id         ON solar_energy_syria.orders (organization_id, source_quote_id);
CREATE INDEX IF NOT EXISTS idx_payments_organization_id_order_id              ON solar_energy_syria.payments (organization_id, order_id);
CREATE INDEX IF NOT EXISTS idx_product_costs_supplier_id                      ON solar_energy_syria.product_costs (supplier_id);
CREATE INDEX IF NOT EXISTS idx_project_members_organization_id_member_id      ON solar_energy_syria.project_members (organization_id, member_id);
CREATE INDEX IF NOT EXISTS idx_project_members_organization_id_project_id     ON solar_energy_syria.project_members (organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_project_stages_organization_id_project_id      ON solar_energy_syria.project_stages (organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_project_tasks_organization_id_assignee_id      ON solar_energy_syria.project_tasks (organization_id, assignee_id);
CREATE INDEX IF NOT EXISTS idx_project_tasks_organization_id_project_id       ON solar_energy_syria.project_tasks (organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_project_tasks_project_id_stage_id              ON solar_energy_syria.project_tasks (project_id, stage_id);
CREATE INDEX IF NOT EXISTS idx_projects_organization_id_customer_id           ON solar_energy_syria.projects (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_projects_organization_id_manager_id            ON solar_energy_syria.projects (organization_id, manager_id);
CREATE INDEX IF NOT EXISTS idx_projects_organization_id_order_id              ON solar_energy_syria.projects (organization_id, order_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_organization_id_quote_id           ON solar_energy_syria.quote_items (organization_id, quote_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_product_id                         ON solar_energy_syria.quote_items (product_id);
CREATE INDEX IF NOT EXISTS idx_quotes_organization_id_customer_id             ON solar_energy_syria.quotes (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_quotes_organization_id_lead_id                 ON solar_energy_syria.quotes (organization_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_quotes_organization_id_source_quote_id         ON solar_energy_syria.quotes (organization_id, source_quote_id);
CREATE INDEX IF NOT EXISTS idx_ticket_events_organization_id_ticket_id        ON solar_energy_syria.ticket_events (organization_id, ticket_id);
CREATE INDEX IF NOT EXISTS idx_warranties_organization_id_customer_id         ON solar_energy_syria.warranties (organization_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_warranties_organization_id_project_id          ON solar_energy_syria.warranties (organization_id, project_id);
