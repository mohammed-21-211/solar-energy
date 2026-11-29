-- ============================================================
-- Migration 12 (المرحلة 10): الأدوار والصلاحيات + سجل التدقيق + أسعار الصرف التاريخية
--
-- الأثر: داخل schema المشروع solar_energy_syria فقط (R1). لا يلمس public/auth/storage.
--
-- 1) الأدوار: مالك/مدير المؤسسة (من public.organization_members، كما كان) = كل الصلاحيات.
--    أدوار الموظفين تُخزَّن عندنا في staff_roles (الجدول المشترك لا يُعدَّل — R3):
--      manager · sales · accountant · technician · viewer
--    مصفوفة الصلاحيات دالة ثابتة role_permissions() — مرآتها في src/lib/permissions.ts
--    ويتحقق اختبار من تطابقهما.
-- 2) فرض الصلاحيات في القاعدة (RLS + الدوال): كل سياسة ودالة كانت تشترط is_org_admin()
--    تُعاد كتابتها آلياً إلى has_permission()/can_read() حسب القسم. الأصل يُحفَظ في
--    rbac_original ويستعيده سكربت التراجع حرفياً.
--    ما يبقى لمدير المؤسسة فقط: الإعدادات، الأدوار، سجل التدقيق، أسعار الصرف (كتابة)، افتراضيات العروض (كتابة).
-- 3) خصوصية التكلفة في العروض: أعمدة التكلفة محجوبة بصلاحيات الأعمدة، وتُقرأ عبر
--    get_quote_costs() لمن يملك صلاحية costs فقط؛ وsave_quote يتجاهل التكلفة القادمة من غير المخوَّل.
-- 4) سجل التدقيق: جدول إلحاقي يكتبه Trigger فقط؛ القراءة لمدير المؤسسة.
-- 5) exchange_rates: سعر صرف الدولار بالليرة لكل تاريخ.
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_roles_audit_fx_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) الأدوار
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.staff_roles (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role            text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id, user_id),
  CONSTRAINT staff_roles_role_valid CHECK (role IN ('manager','sales','accountant','technician','viewer'))
);
CREATE INDEX IF NOT EXISTS staff_roles_user_idx ON solar_energy_syria.staff_roles (user_id);

COMMENT ON TABLE solar_energy_syria.staff_roles IS
  'أدوار الموظفين لكل مؤسسة. المالك/المدير يأتيان من organization_members ولا يُخزَّنان هنا. الكتابة عبر set_staff_role فقط.';

-- مصفوفة الصلاحيات. «x» = قراءة وكتابة القسم، «x_read» = قراءة فقط.
CREATE OR REPLACE FUNCTION solar_energy_syria.role_permissions(p_role text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_role
    WHEN 'manager'    THEN ARRAY['catalog','inventory','costs','crm','quotes','sales','payments','expenses','projects','maintenance']
    WHEN 'sales'      THEN ARRAY['crm','quotes','sales','inventory_read','projects_read','maintenance_read']
    WHEN 'accountant' THEN ARRAY['payments','expenses','costs','sales_read','quotes_read','crm_read','inventory_read']
    WHEN 'technician' THEN ARRAY['maintenance','projects_read','crm_read','inventory_read']
    WHEN 'viewer'     THEN ARRAY['crm_read','sales_read','quotes_read','projects_read','maintenance_read','inventory_read']
    ELSE ARRAY[]::text[]
  END;
$$;

-- كل الصلاحيات (للمالك/المدير): الأقسام + إدارة الإعدادات والأدوار والتدقيق
CREATE OR REPLACE FUNCTION solar_energy_syria.all_permissions()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY['catalog','inventory','costs','crm','quotes','sales','payments','expenses','projects','maintenance',
               'settings','users','audit'];
$$;

CREATE OR REPLACE FUNCTION solar_energy_syria.has_permission(org_id uuid, perm text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
  SELECT solar_energy_syria.is_org_admin(org_id)
      OR EXISTS (
        SELECT 1 FROM solar_energy_syria.staff_roles s
         WHERE s.organization_id = org_id
           AND s.user_id = auth.uid()
           AND perm = ANY (solar_energy_syria.role_permissions(s.role))
      );
$$;

-- القراءة: صلاحية القسم الكاملة أو صلاحية قراءته
CREATE OR REPLACE FUNCTION solar_energy_syria.can_read(org_id uuid, area text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
  SELECT solar_energy_syria.has_permission(org_id, area)
      OR solar_energy_syria.has_permission(org_id, area || '_read');
$$;

CREATE OR REPLACE FUNCTION solar_energy_syria.is_staff(org_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
  SELECT solar_energy_syria.is_org_admin(org_id)
      OR EXISTS (SELECT 1 FROM solar_energy_syria.staff_roles s
                  WHERE s.organization_id = org_id AND s.user_id = auth.uid());
$$;

-- صلاحيات المستخدم الحالي للواجهة (الفرض الفعلي في RLS؛ هذه للعرض فقط)
CREATE OR REPLACE FUNCTION solar_energy_syria.my_access(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('role', NULL, 'is_admin', false, 'permissions', '[]'::jsonb);
  END IF;
  IF solar_energy_syria.is_org_admin(p_organization_id) THEN
    RETURN jsonb_build_object('role', 'admin', 'is_admin', true, 'permissions', to_jsonb(solar_energy_syria.all_permissions()));
  END IF;
  SELECT role INTO v_role FROM solar_energy_syria.staff_roles
   WHERE organization_id = p_organization_id AND user_id = auth.uid();
  RETURN jsonb_build_object('role', v_role, 'is_admin', false,
                            'permissions', to_jsonb(solar_energy_syria.role_permissions(v_role)));
END;
$$;

-- البحث عن مستخدم بالبريد الكامل (تطابق تام فقط، لا قوائم) لإضافته كموظف. لمدير المؤسسة فقط.
CREATE OR REPLACE FUNCTION solar_energy_syria.find_user_by_email(p_organization_id uuid, p_email text)
RETURNS TABLE (id uuid, full_name text, email text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
BEGIN
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
    SELECT p.id, p.full_name, p.email
      FROM public.profiles p
     WHERE lower(p.email) = lower(btrim(coalesce(p_email, '')))
       AND btrim(coalesce(p_email, '')) <> ''
     LIMIT 1;
END;
$$;

-- قائمة الموظفين مع بياناتهم. لمدير المؤسسة فقط.
CREATE OR REPLACE FUNCTION solar_energy_syria.list_staff(p_organization_id uuid)
RETURNS TABLE (user_id uuid, full_name text, email text, role text, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
BEGIN
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
    SELECT s.user_id, p.full_name, p.email, s.role, s.created_at
      FROM solar_energy_syria.staff_roles s
      LEFT JOIN public.profiles p ON p.id = s.user_id
     WHERE s.organization_id = p_organization_id
     ORDER BY s.created_at;
END;
$$;

-- تعيين دور موظف أو إزالته (p_role NULL = إزالة). لمدير المؤسسة فقط.
CREATE OR REPLACE FUNCTION solar_energy_syria.set_staff_role(p_organization_id uuid, p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members m
              WHERE m.organization_id = p_organization_id AND m.user_id = p_user_id
                AND m.role IN ('owner','admin')) THEN
    RAISE EXCEPTION 'USER_IS_ADMIN' USING ERRCODE = 'P0001';
  END IF;

  IF p_role IS NULL THEN
    DELETE FROM solar_energy_syria.staff_roles
     WHERE organization_id = p_organization_id AND user_id = p_user_id;
    RETURN;
  END IF;
  IF p_role NOT IN ('manager','sales','accountant','technician','viewer') THEN
    RAISE EXCEPTION 'INVALID_ROLE' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.staff_roles (organization_id, user_id, role, created_by)
  VALUES (p_organization_id, p_user_id, p_role, auth.uid())
  ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role;
END;
$$;

ALTER TABLE solar_energy_syria.staff_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_roles_admin_read" ON solar_energy_syria.staff_roles;
DROP POLICY IF EXISTS "staff_roles_self_read"  ON solar_energy_syria.staff_roles;
CREATE POLICY "staff_roles_admin_read" ON solar_energy_syria.staff_roles
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "staff_roles_self_read" ON solar_energy_syria.staff_roles
  FOR SELECT USING (user_id = auth.uid());

REVOKE ALL ON solar_energy_syria.staff_roles FROM anon, authenticated;
GRANT SELECT ON solar_energy_syria.staff_roles TO authenticated;
GRANT ALL ON solar_energy_syria.staff_roles TO service_role;

-- ------------------------------------------------------------
-- 2) سجل التدقيق (إلحاقي)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.audit_log (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  actor_id        uuid,
  actor_name      text NOT NULL DEFAULT '',
  action          text NOT NULL,
  table_name      text NOT NULL,
  record_id       text NOT NULL DEFAULT '',
  changed_columns text[] NOT NULL DEFAULT '{}',
  old_data        jsonb,
  new_data        jsonb,
  CONSTRAINT audit_log_action_valid CHECK (action IN ('insert','update','delete'))
);
CREATE INDEX IF NOT EXISTS audit_log_org_time_idx ON solar_energy_syria.audit_log (organization_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_table_idx    ON solar_energy_syria.audit_log (organization_id, table_name, occurred_at DESC);

COMMENT ON TABLE solar_energy_syria.audit_log IS
  'سجل تدقيق إلحاقي: يكتبه Trigger audit_row فقط. لا INSERT/UPDATE/DELETE من أي دور. القراءة لمدير المؤسسة.';

-- Trigger عام: يسجّل الإدراج والتعديل (الأعمدة المتغيّرة فقط) والحذف.
-- وسائط الـ Trigger = أعمدة تُتجاهل في فرق التعديل (مثل stock_quantity).
CREATE OR REPLACE FUNCTION solar_energy_syria.audit_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_old      jsonb;
  v_new      jsonb;
  v_row      jsonb;
  v_ignore   text[] := ARRAY['updated_at'] || TG_ARGV;
  v_org      uuid;
  v_changed  text[];
  v_old_diff jsonb;
  v_new_diff jsonb;
  v_actor    text := '';
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW); v_row := v_new;
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD); v_row := v_old;
  ELSE
    v_old := to_jsonb(OLD); v_new := to_jsonb(NEW); v_row := v_new;
    SELECT array_agg(k ORDER BY k) INTO v_changed
      FROM jsonb_object_keys(v_new) AS k
     WHERE NOT (k = ANY (v_ignore)) AND (v_new -> k) IS DISTINCT FROM (v_old -> k);
    IF v_changed IS NULL THEN
      RETURN NULL;   -- لا تغيير فعلي
    END IF;
    SELECT jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k)
      INTO v_old_diff, v_new_diff
      FROM unnest(v_changed) AS k;
    v_old := v_old_diff; v_new := v_new_diff;
  END IF;

  v_org := (v_row ->> 'organization_id')::uuid;
  IF auth.uid() IS NOT NULL THEN
    SELECT coalesce(nullif(p.full_name, ''), p.email, '') INTO v_actor
      FROM public.profiles p WHERE p.id = auth.uid();
  END IF;

  INSERT INTO solar_energy_syria.audit_log
    (organization_id, actor_id, actor_name, action, table_name, record_id, changed_columns, old_data, new_data)
  VALUES
    (v_org, auth.uid(), coalesce(v_actor, ''), lower(TG_OP), TG_TABLE_NAME,
     coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'organization_id', ''),
     coalesce(v_changed, '{}'), v_old, v_new);
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION solar_energy_syria.audit_row() FROM PUBLIC, anon, authenticated;

ALTER TABLE solar_energy_syria.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "audit_log_admin_read" ON solar_energy_syria.audit_log;
CREATE POLICY "audit_log_admin_read" ON solar_energy_syria.audit_log
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));

REVOKE ALL ON solar_energy_syria.audit_log FROM anon, authenticated;
GRANT SELECT ON solar_energy_syria.audit_log TO authenticated;
GRANT ALL ON solar_energy_syria.audit_log TO service_role;

-- ------------------------------------------------------------
-- 3) أسعار الصرف التاريخية (ليرة سورية لكل 1 دولار)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.exchange_rates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  effective_on    date NOT NULL,
  syp_per_usd     numeric(14,2) NOT NULL,
  note            text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  CONSTRAINT exchange_rates_rate_positive CHECK (syp_per_usd > 0),
  CONSTRAINT exchange_rates_one_per_day UNIQUE (organization_id, effective_on)
);
CREATE INDEX IF NOT EXISTS exchange_rates_org_date_idx ON solar_energy_syria.exchange_rates (organization_id, effective_on DESC);

COMMENT ON TABLE solar_energy_syria.exchange_rates IS
  'سعر صرف الدولار بالليرة لكل تاريخ. المستندات (عروض/طلبات) تثبّت سعرها وقت الإصدار ولا تتأثر بالتعديل هنا. القراءة لكل الموظفين، الكتابة لمدير المؤسسة.';

ALTER TABLE solar_energy_syria.exchange_rates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "exchange_rates_staff_read"  ON solar_energy_syria.exchange_rates;
DROP POLICY IF EXISTS "exchange_rates_admin_write" ON solar_energy_syria.exchange_rates;
CREATE POLICY "exchange_rates_staff_read" ON solar_energy_syria.exchange_rates
  FOR SELECT USING (solar_energy_syria.is_staff(organization_id));
CREATE POLICY "exchange_rates_admin_write" ON solar_energy_syria.exchange_rates
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

REVOKE ALL ON solar_energy_syria.exchange_rates FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON solar_energy_syria.exchange_rates TO authenticated;
GRANT ALL ON solar_energy_syria.exchange_rates TO service_role;

-- ------------------------------------------------------------
-- 4) Triggers التدقيق على الجداول الحسّاسة (بعد إنشاء كل الجداول)
-- ------------------------------------------------------------
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
      ('company_settings', ''), ('quote_settings', ''), ('staff_roles', ''), ('exchange_rates', ''),
      ('products', 'stock_quantity'), ('product_costs', ''), ('suppliers', ''),
      ('expenses', ''), ('payments', ''), ('orders', ''), ('customers', ''), ('projects', '')
    ) AS v(tbl, ignore_col)
  LOOP
    IF to_regclass('solar_energy_syria.' || t.tbl) IS NULL THEN
      RAISE EXCEPTION 'جدول التدقيق غير موجود: %', t.tbl;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS audit_row_trg ON solar_energy_syria.%I', t.tbl);
    IF t.ignore_col = '' THEN
      EXECUTE format('CREATE TRIGGER audit_row_trg AFTER INSERT OR UPDATE OR DELETE ON solar_energy_syria.%I
                      FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.audit_row()', t.tbl);
    ELSE
      EXECUTE format('CREATE TRIGGER audit_row_trg AFTER INSERT OR UPDATE OR DELETE ON solar_energy_syria.%I
                      FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.audit_row(%L)', t.tbl, t.ignore_col);
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 5) إعادة كتابة السياسات والدوال من is_org_admin إلى الصلاحيات
--    الأصل يُحفَظ في rbac_original (لا يُكتب فوق نسخة محفوظة سابقاً).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.rbac_original (
  kind       text NOT NULL CHECK (kind IN ('policy','function','view')),
  obj        text NOT NULL,
  definition text NOT NULL,
  PRIMARY KEY (kind, obj)
);
COMMENT ON TABLE solar_energy_syria.rbac_original IS
  'التعريفات الأصلية (قبل المرحلة 10) للسياسات والدوال التي أُعيدت كتابتها — يستعيدها سكربت التراجع. لا وصول من API.';
ALTER TABLE solar_energy_syria.rbac_original ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON solar_energy_syria.rbac_original FROM anon, authenticated;
GRANT ALL ON solar_energy_syria.rbac_original TO service_role;

DO $$
DECLARE
  m        record;
  p        record;
  f        record;
  v_def    text;
  v_new    text;
  v_q      text;
  v_wc     text;
  v_re     constant text := '(solar_energy_syria\.)?is_org_admin\(([^()]*)\)';
  v_area   text;
  v_read   text;
  v_write  text;
BEGIN
  -- ===== السياسات: (الجدول، قسم القراءة، قسم الكتابة — NULL = تبقى لمدير المؤسسة) =====
  FOR m IN SELECT * FROM (VALUES
      ('products','catalog','catalog'), ('product_categories','catalog','catalog'), ('product_brands','catalog','catalog'),
      ('suppliers','costs','costs'), ('product_costs','costs','costs'), ('order_item_costs','costs','costs'),
      ('inventory_movements','inventory','inventory'),
      ('customers','crm','crm'), ('customer_contacts','crm','crm'), ('leads','crm','crm'),
      ('lead_activities','crm','crm'), ('follow_ups','crm','crm'),
      ('quote_settings','quotes',NULL), ('quotes','quotes','quotes'), ('quote_items','quotes','quotes'),
      ('orders','sales','sales'), ('order_items','sales','sales'),
      ('payments','payments','payments'), ('expenses','expenses','expenses'),
      ('team_members','projects','projects'), ('projects','projects','projects'), ('project_stages','projects','projects'),
      ('project_members','projects','projects'), ('project_tasks','projects','projects'),
      ('warranties','maintenance','maintenance'), ('maintenance_tickets','maintenance','maintenance'),
      ('ticket_events','maintenance','maintenance')
    ) AS v(tbl, read_area, write_area)
  LOOP
    v_read := m.read_area; v_write := m.write_area;
    FOR p IN
      SELECT * FROM pg_policies
       WHERE schemaname = 'solar_energy_syria' AND tablename = m.tbl
         AND (coalesce(qual,'') ~ 'is_org_admin' OR coalesce(with_check,'') ~ 'is_org_admin')
    LOOP
      -- كتابة تبقى لمدير المؤسسة (مثل quote_settings): لا تغيير ولا حفظ أصل — وهذا يمنع
      -- التقاط السياسات المفصولة سابقاً (_i/_u/_d) عند إعادة التشغيل
      IF v_write IS NULL AND p.cmd IN ('INSERT','UPDATE','DELETE') THEN CONTINUE; END IF;

      INSERT INTO solar_energy_syria.rbac_original (kind, obj, definition)
      VALUES ('policy', m.tbl || '.' || p.policyname,
              format('CREATE POLICY %I ON solar_energy_syria.%I AS %s FOR %s TO %s%s%s',
                     p.policyname, m.tbl, p.permissive, p.cmd, array_to_string(p.roles, ', '),
                     CASE WHEN p.qual IS NOT NULL THEN ' USING (' || p.qual || ')' ELSE '' END,
                     CASE WHEN p.with_check IS NOT NULL THEN ' WITH CHECK (' || p.with_check || ')' ELSE '' END))
      ON CONFLICT (kind, obj) DO NOTHING;

      v_q  := p.qual;
      v_wc := coalesce(p.with_check, p.qual);

      IF p.cmd = 'SELECT' THEN
        EXECUTE format('ALTER POLICY %I ON solar_energy_syria.%I USING (%s)', p.policyname, m.tbl,
          regexp_replace(v_q, v_re, format('solar_energy_syria.can_read(\2, %L)', v_read), 'g'));

      ELSIF p.cmd IN ('INSERT','UPDATE','DELETE') THEN
        IF p.cmd = 'INSERT' THEN
          EXECUTE format('ALTER POLICY %I ON solar_energy_syria.%I WITH CHECK (%s)', p.policyname, m.tbl,
            regexp_replace(v_wc, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
        ELSIF p.cmd = 'DELETE' THEN
          EXECUTE format('ALTER POLICY %I ON solar_energy_syria.%I USING (%s)', p.policyname, m.tbl,
            regexp_replace(v_q, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
        ELSE
          EXECUTE format('ALTER POLICY %I ON solar_energy_syria.%I USING (%s) WITH CHECK (%s)', p.policyname, m.tbl,
            regexp_replace(v_q,  v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'),
            regexp_replace(v_wc, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
        END IF;

      ELSIF p.cmd = 'ALL' THEN
        -- سياسة FOR ALL تُفصَل: قراءة بصلاحية القراءة، وكتابة بصلاحية الكتابة (أو تبقى للمدير)
        EXECUTE format('DROP POLICY %I ON solar_energy_syria.%I', p.policyname, m.tbl);
        EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR SELECT USING (%s)', p.policyname || '_r', m.tbl,
          regexp_replace(v_q, v_re, format('solar_energy_syria.can_read(\2, %L)', v_read), 'g'));
        IF v_write IS NULL THEN
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR INSERT WITH CHECK (%s)', p.policyname || '_i', m.tbl, v_wc);
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR UPDATE USING (%s) WITH CHECK (%s)', p.policyname || '_u', m.tbl, v_q, v_wc);
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR DELETE USING (%s)', p.policyname || '_d', m.tbl, v_q);
        ELSE
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR INSERT WITH CHECK (%s)', p.policyname || '_i', m.tbl,
            regexp_replace(v_wc, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR UPDATE USING (%s) WITH CHECK (%s)', p.policyname || '_u', m.tbl,
            regexp_replace(v_q,  v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'),
            regexp_replace(v_wc, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
          EXECUTE format('CREATE POLICY %I ON solar_energy_syria.%I FOR DELETE USING (%s)', p.policyname || '_d', m.tbl,
            regexp_replace(v_q, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_write), 'g'));
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  -- ===== الدوال: (الاسم، القسم) =====
  FOR m IN SELECT * FROM (VALUES
      ('adjust_stock','inventory'), ('set_stock','inventory'),
      ('convert_lead_to_customer','crm'),
      ('save_quote','quotes'), ('set_quote_status','quotes'),
      ('create_sale','sales'), ('create_sale_from_quote','sales'), ('set_order_status','sales'),
      ('record_payment','payments'), ('void_payment','payments'),
      ('create_project','projects'), ('set_project_status','projects'), ('move_project_stage','projects'),
      ('create_ticket','maintenance'), ('set_ticket_status','maintenance'), ('void_warranty','maintenance')
    ) AS v(fn, area)
  LOOP
    v_area := m.area;
    FOR f IN
      SELECT pr.oid, pr.proname FROM pg_proc pr JOIN pg_namespace n ON n.oid = pr.pronamespace
       WHERE n.nspname = 'solar_energy_syria' AND pr.proname = m.fn
    LOOP
      v_def := pg_get_functiondef(f.oid);
      IF v_def !~ 'is_org_admin' THEN CONTINUE; END IF;      -- أُعيدت كتابتها سابقاً
      INSERT INTO solar_energy_syria.rbac_original (kind, obj, definition)
      VALUES ('function', f.oid::regprocedure::text, v_def)
      ON CONFLICT (kind, obj) DO NOTHING;
      v_new := regexp_replace(v_def, v_re, format('solar_energy_syria.has_permission(\2, %L)', v_area), 'g');
      IF v_new = v_def THEN RAISE EXCEPTION 'لم يتغير تعريف الدالة %', m.fn; END IF;
      EXECUTE v_new;
    END LOOP;
  END LOOP;

  -- ===== View الربح: لمن يملك صلاحية التكلفة =====
  SELECT pg_get_viewdef('solar_energy_syria.order_financials'::regclass, true) INTO v_def;
  IF v_def ~ 'is_org_admin' THEN
    INSERT INTO solar_energy_syria.rbac_original (kind, obj, definition)
    VALUES ('view', 'order_financials', v_def)
    ON CONFLICT (kind, obj) DO NOTHING;
    v_new := regexp_replace(v_def, v_re, 'solar_energy_syria.has_permission(\2, ''costs'')', 'g');
    EXECUTE 'CREATE OR REPLACE VIEW solar_energy_syria.order_financials WITH (security_invoker = true) AS ' || v_new;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 6) خصوصية التكلفة في العروض
-- ------------------------------------------------------------
-- أعمدة التكلفة لا تُقرأ مباشرة من أي دور؛ get_quote_costs() لمن يملك صلاحية costs.
DO $$
DECLARE
  v_cols text;
BEGIN
  REVOKE SELECT ON solar_energy_syria.quotes, solar_energy_syria.quote_items FROM anon, authenticated;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'solar_energy_syria' AND table_name = 'quotes'
     AND column_name NOT IN ('cost_total', 'uncosted_items');
  EXECUTE format('GRANT SELECT (%s) ON solar_energy_syria.quotes TO authenticated', v_cols);

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'solar_energy_syria' AND table_name = 'quote_items'
     AND column_name NOT IN ('unit_cost', 'cost_currency');
  EXECUTE format('GRANT SELECT (%s) ON solar_energy_syria.quote_items TO authenticated', v_cols);
END $$;

CREATE OR REPLACE FUNCTION solar_energy_syria.get_quote_costs(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
STABLE
AS $$
DECLARE
  v_q record;
BEGIN
  SELECT id, organization_id, cost_total, uncosted_items INTO v_q
    FROM solar_energy_syria.quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUOTE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.has_permission(v_q.organization_id, 'costs') THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object(
    'cost_total', v_q.cost_total,
    'uncosted_items', v_q.uncosted_items,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'unit_cost', i.unit_cost, 'cost_currency', i.cost_currency) ORDER BY i.position)
        FROM solar_energy_syria.quote_items i WHERE i.quote_id = p_quote_id), '[]'::jsonb));
END;
$$;

-- save_quote: غير المخوَّل بالتكلفة لا يُدخل تكلفة من الواجهة؛ تؤخذ من product_costs بمعرّف المنتج فقط
-- (وإلا يمسح تعديله للمسودة تكلفتها). تعديل نصي محدد على التعريف الحالي مع تحقق من حدوثه.
DO $$
DECLARE
  v_oid   oid;
  v_def   text;
  v_new   text;
  v_anchor constant text := '    v_line     := round(v_qty * v_price, v_scale);';
BEGIN
  SELECT pr.oid INTO v_oid FROM pg_proc pr JOIN pg_namespace n ON n.oid = pr.pronamespace
   WHERE n.nspname = 'solar_energy_syria' AND pr.proname = 'save_quote';
  v_def := pg_get_functiondef(v_oid);
  IF position('QUOTE_COST_SERVER_SIDE' IN v_def) > 0 THEN RETURN; END IF;   -- مطبَّق سابقاً
  IF position(v_anchor IN v_def) = 0 THEN RAISE EXCEPTION 'نقطة التعديل في save_quote غير موجودة'; END IF;
  v_new := replace(v_def, v_anchor,
    '    -- QUOTE_COST_SERVER_SIDE: التكلفة لغير المخوَّل من product_costs فقط' || E'\n' ||
    '    IF NOT solar_energy_syria.has_permission(p_organization_id, ''costs'') THEN' || E'\n' ||
    '      v_cost := NULL; v_ccur := ''SYP'';' || E'\n' ||
    '      IF v_product IS NOT NULL THEN' || E'\n' ||
    '        SELECT pc.purchase_price, pc.cost_currency INTO v_cost, v_ccur' || E'\n' ||
    '          FROM solar_energy_syria.product_costs pc WHERE pc.product_id = v_product;' || E'\n' ||
    '        v_ccur := coalesce(v_ccur, ''SYP'');' || E'\n' ||
    '      END IF;' || E'\n' ||
    '    END IF;' || E'\n' ||
    v_anchor);
  IF v_new = v_def THEN RAISE EXCEPTION 'لم يتغير تعريف save_quote'; END IF;
  INSERT INTO solar_energy_syria.rbac_original (kind, obj, definition)
  VALUES ('function', 'save_quote(costs-patch)', v_def) ON CONFLICT (kind, obj) DO NOTHING;
  EXECUTE v_new;
END $$;

-- ------------------------------------------------------------
-- الصلاحيات على الدوال (الافتراضي من الترحيل 2 يمنح التنفيذ؛ كل دالة تفحص المستدعي داخلها)
-- ------------------------------------------------------------
GRANT EXECUTE ON FUNCTION
  solar_energy_syria.has_permission(uuid, text), solar_energy_syria.can_read(uuid, text),
  solar_energy_syria.is_staff(uuid), solar_energy_syria.my_access(uuid),
  solar_energy_syria.find_user_by_email(uuid, text), solar_energy_syria.list_staff(uuid),
  solar_energy_syria.set_staff_role(uuid, uuid, text), solar_energy_syria.get_quote_costs(uuid),
  solar_energy_syria.role_permissions(text), solar_energy_syria.all_permissions()
  TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION
  solar_energy_syria.find_user_by_email(uuid, text), solar_energy_syria.list_staff(uuid),
  solar_energy_syria.set_staff_role(uuid, uuid, text), solar_energy_syria.get_quote_costs(uuid),
  solar_energy_syria.my_access(uuid)
  FROM PUBLIC, anon;

-- ============================================================
-- DOWN: supabase/rollback/20260711_roles_audit_fx_down.sql
-- ============================================================
