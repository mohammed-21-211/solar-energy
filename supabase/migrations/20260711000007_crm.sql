-- ============================================================
-- Migration 7 (المرحلة 4): إدارة علاقات العملاء CRM
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--
-- ما يُنشئه:
--   • customers          — العملاء (أفراد أو شركات)
--   • customer_contacts  — جهات اتصال إضافية لكل عميل
--   • leads              — العملاء المحتملون ومراحل البيع (7 مراحل)
--   • lead_activities    — سجل نشاط العميل المحتمل (إلحاقي: لا تعديل ولا حذف)
--   • follow_ups         — المتابعات المجدولة (لعميل محتمل أو عميل)
--   • convert_lead_to_customer() — تحويل عميل محتمل إلى عميل في معاملة واحدة
--
-- ضمانات في القاعدة (لا تعتمد على الواجهة):
--   • كل الجداول لمدير المؤسسة فقط (بيانات العملاء خاصة؛ لا قراءة عامة إطلاقاً).
--   • مفاتيح أجنبية مركّبة (organization_id, id): لا يمكن ربط سجل بعميل/عميل
--     محتمل من مؤسسة أخرى حتى لو خُدعت الواجهة.
--   • إغلاق الصفقة: closed_at يُضبط تلقائياً، و«مفقود» يشترط سبباً.
--   • تغيير المرحلة يُسجَّل تلقائياً في lead_activities بـ Trigger (SECURITY DEFINER)؛
--     ولا يستطيع أي عميل API إدراج سجل stage_change/converted يدوياً (سياسة الإدراج تمنعه).
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_crm_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) العملاء
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.customers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_type   text NOT NULL DEFAULT 'individual',
  name            text NOT NULL,
  company_name    text NOT NULL DEFAULT '',
  phone           text NOT NULL DEFAULT '',
  phone_secondary text NOT NULL DEFAULT '',
  email           text NOT NULL DEFAULT '',
  governorate     text NOT NULL DEFAULT '',   -- معرّف المنطقة (قائمة قابلة للتهيئة في الواجهة)
  address         text NOT NULL DEFAULT '',
  source          text NOT NULL DEFAULT 'other',
  notes           text NOT NULL DEFAULT '',
  is_active       boolean NOT NULL DEFAULT TRUE,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT customers_type_valid CHECK (customer_type IN ('individual','company')),
  CONSTRAINT customers_source_valid CHECK (
    source IN ('website','calculator','whatsapp','phone','referral','walk_in','social','other')),
  -- يلزم وسيلة تواصل واحدة على الأقل
  CONSTRAINT customers_has_contact CHECK (btrim(phone) <> '' OR btrim(email) <> ''),
  -- مرجع مركّب لتثبيت الانتماء للمؤسسة في المفاتيح الأجنبية للجداول التابعة
  CONSTRAINT customers_org_id_key UNIQUE (organization_id, id)
);
CREATE INDEX IF NOT EXISTS customers_org_name_idx  ON solar_energy_syria.customers (organization_id, lower(name));
CREATE INDEX IF NOT EXISTS customers_org_phone_idx ON solar_energy_syria.customers (organization_id, phone);

COMMENT ON TABLE solar_energy_syria.customers IS
  'العملاء (أفراد/شركات). بيانات خاصة: القراءة والكتابة لمدير المؤسسة فقط. الأرشفة بـ is_active بدل الحذف للحفاظ على التاريخ.';

DROP TRIGGER IF EXISTS customers_updated_at ON solar_energy_syria.customers;
CREATE TRIGGER customers_updated_at
  BEFORE UPDATE ON solar_energy_syria.customers
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 2) جهات الاتصال
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.customer_contacts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  customer_id     uuid NOT NULL,
  name            text NOT NULL,
  job_title       text NOT NULL DEFAULT '',
  phone           text NOT NULL DEFAULT '',
  email           text NOT NULL DEFAULT '',
  is_primary      boolean NOT NULL DEFAULT FALSE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_contacts_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT customer_contacts_has_contact CHECK (btrim(phone) <> '' OR btrim(email) <> ''),
  CONSTRAINT customer_contacts_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS customer_contacts_customer_idx ON solar_energy_syria.customer_contacts (customer_id);
-- جهة اتصال رئيسية واحدة فقط لكل عميل
CREATE UNIQUE INDEX IF NOT EXISTS customer_contacts_one_primary_idx
  ON solar_energy_syria.customer_contacts (customer_id) WHERE is_primary;

-- ------------------------------------------------------------
-- 3) العملاء المحتملون (مراحل البيع)
--    new → contacted → site_visit → quoted → negotiation → won | lost
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.leads (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name                text NOT NULL,
  phone               text NOT NULL DEFAULT '',
  email               text NOT NULL DEFAULT '',
  governorate         text NOT NULL DEFAULT '',
  source              text NOT NULL DEFAULT 'other',
  interest            text NOT NULL DEFAULT '',   -- ما يريده (مثلاً: منظومة 5kW مع بطاريات)
  expected_value      numeric(14,2),
  currency            text NOT NULL DEFAULT 'SYP',
  stage               text NOT NULL DEFAULT 'new',
  lost_reason         text NOT NULL DEFAULT '',
  expected_close_date date,
  customer_id         uuid,                        -- يُملأ عند التحويل إلى عميل
  notes               text NOT NULL DEFAULT '',
  closed_at           timestamptz,
  created_by          uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leads_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT leads_has_contact CHECK (btrim(phone) <> '' OR btrim(email) <> ''),
  CONSTRAINT leads_stage_valid CHECK (
    stage IN ('new','contacted','site_visit','quoted','negotiation','won','lost')),
  CONSTRAINT leads_source_valid CHECK (
    source IN ('website','calculator','whatsapp','phone','referral','walk_in','social','other')),
  CONSTRAINT leads_value_positive CHECK (expected_value IS NULL OR expected_value >= 0),
  CONSTRAINT leads_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  -- لا يُغلق «مفقود» بلا سبب: يغذّي تحليل أسباب الخسارة لاحقاً
  CONSTRAINT leads_lost_needs_reason CHECK (stage <> 'lost' OR btrim(lost_reason) <> ''),
  CONSTRAINT leads_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT leads_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id)
);
CREATE INDEX IF NOT EXISTS leads_org_stage_idx    ON solar_energy_syria.leads (organization_id, stage);
CREATE INDEX IF NOT EXISTS leads_org_created_idx  ON solar_energy_syria.leads (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_customer_idx     ON solar_energy_syria.leads (customer_id);

COMMENT ON TABLE solar_energy_syria.leads IS
  'العملاء المحتملون ومراحل البيع. تغيير المرحلة يُسجَّل تلقائياً في lead_activities؛ closed_at يُضبط تلقائياً عند won/lost.';

-- يضبط closed_at ويصفّر سبب الخسارة عند إعادة الفتح
CREATE OR REPLACE FUNCTION solar_energy_syria.leads_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.stage IN ('won','lost') THEN
    IF TG_OP = 'INSERT' OR OLD.stage NOT IN ('won','lost') THEN
      NEW.closed_at := now();
    END IF;
  ELSE
    NEW.closed_at := NULL;
  END IF;

  IF NEW.stage <> 'lost' THEN
    NEW.lost_reason := '';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS leads_before_write ON solar_energy_syria.leads;
CREATE TRIGGER leads_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.leads
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.leads_before_write();

DROP TRIGGER IF EXISTS leads_updated_at ON solar_energy_syria.leads;
CREATE TRIGGER leads_updated_at
  BEFORE UPDATE ON solar_energy_syria.leads
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 4) سجل نشاط العميل المحتمل (إلحاقي)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.lead_activities (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  lead_id         uuid NOT NULL,
  activity_type   text NOT NULL,
  body            text NOT NULL DEFAULT '',
  from_stage      text,
  to_stage        text,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_activities_type_valid CHECK (
    activity_type IN ('note','call','whatsapp','visit','email','stage_change','converted')),
  CONSTRAINT lead_activities_stage_change_has_target CHECK (
    activity_type <> 'stage_change' OR to_stage IS NOT NULL),
  CONSTRAINT lead_activities_manual_has_body CHECK (
    activity_type IN ('stage_change','converted') OR btrim(body) <> ''),
  CONSTRAINT lead_activities_lead_fk FOREIGN KEY (organization_id, lead_id)
    REFERENCES solar_energy_syria.leads (organization_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS lead_activities_lead_idx ON solar_energy_syria.lead_activities (lead_id, created_at DESC);

COMMENT ON TABLE solar_energy_syria.lead_activities IS
  'سجل نشاط العميل المحتمل. إلحاقي: لا تعديل ولا حذف. سجلات stage_change/converted يكتبها النظام فقط.';

-- Trigger: كل تغيير في المرحلة يُسجَّل تلقائياً بمن نفّذه.
-- SECURITY DEFINER لأن سياسة الإدراج تمنع العميل من كتابة هذين النوعين يدوياً.
CREATE OR REPLACE FUNCTION solar_energy_syria.log_lead_stage_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO solar_energy_syria.lead_activities (
      organization_id, lead_id, activity_type, body, from_stage, to_stage, created_by)
    VALUES (
      NEW.organization_id, NEW.id, 'stage_change',
      CASE WHEN NEW.stage = 'lost' THEN NEW.lost_reason ELSE '' END,
      OLD.stage, NEW.stage, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS leads_log_stage_change ON solar_energy_syria.leads;
CREATE TRIGGER leads_log_stage_change
  AFTER UPDATE OF stage ON solar_energy_syria.leads
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.log_lead_stage_change();

-- ------------------------------------------------------------
-- 5) المتابعات
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.follow_ups (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  lead_id         uuid,
  customer_id     uuid,
  title           text NOT NULL,
  note            text NOT NULL DEFAULT '',
  due_at          timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'pending',
  completed_at    timestamptz,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follow_ups_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT follow_ups_status_valid CHECK (status IN ('pending','done','cancelled')),
  CONSTRAINT follow_ups_has_target CHECK (lead_id IS NOT NULL OR customer_id IS NOT NULL),
  CONSTRAINT follow_ups_lead_fk FOREIGN KEY (organization_id, lead_id)
    REFERENCES solar_energy_syria.leads (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT follow_ups_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS follow_ups_org_status_due_idx ON solar_energy_syria.follow_ups (organization_id, status, due_at);
CREATE INDEX IF NOT EXISTS follow_ups_lead_idx           ON solar_energy_syria.follow_ups (lead_id);
CREATE INDEX IF NOT EXISTS follow_ups_customer_idx       ON solar_energy_syria.follow_ups (customer_id);

COMMENT ON TABLE solar_energy_syria.follow_ups IS
  'متابعات مجدولة لعميل محتمل أو عميل. completed_at يُضبط تلقائياً عند الإنجاز.';

CREATE OR REPLACE FUNCTION solar_energy_syria.follow_ups_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.status = 'done' THEN
    IF NEW.completed_at IS NULL THEN NEW.completed_at := now(); END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS follow_ups_before_write ON solar_energy_syria.follow_ups;
CREATE TRIGGER follow_ups_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.follow_ups
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.follow_ups_before_write();

DROP TRIGGER IF EXISTS follow_ups_updated_at ON solar_energy_syria.follow_ups;
CREATE TRIGGER follow_ups_updated_at
  BEFORE UPDATE ON solar_energy_syria.follow_ups
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 6) تحويل عميل محتمل إلى عميل (معاملة واحدة، لا تكرار)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.convert_lead_to_customer(p_lead_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_lead solar_energy_syria.leads%ROWTYPE;
  v_customer uuid;
BEGIN
  -- قفل الصف: نقرتان متزامنتان لا تُنشئان عميلين
  SELECT * INTO v_lead FROM solar_energy_syria.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEAD_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_lead.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  -- محوَّل مسبقاً ⇒ أعد العميل نفسه
  IF v_lead.customer_id IS NOT NULL THEN
    RETURN v_lead.customer_id;
  END IF;

  INSERT INTO solar_energy_syria.customers (
    organization_id, name, phone, email, governorate, source, notes, created_by)
  VALUES (
    v_lead.organization_id, v_lead.name, v_lead.phone, v_lead.email,
    v_lead.governorate, v_lead.source, v_lead.notes, auth.uid())
  RETURNING id INTO v_customer;

  UPDATE solar_energy_syria.leads SET customer_id = v_customer WHERE id = p_lead_id;

  INSERT INTO solar_energy_syria.lead_activities (
    organization_id, lead_id, activity_type, body, created_by)
  VALUES (v_lead.organization_id, p_lead_id, 'converted', '', auth.uid());

  RETURN v_customer;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.convert_lead_to_customer(uuid) IS
  'ينشئ عميلاً من عميل محتمل ويربطهما ويسجّل النشاط في معاملة واحدة. يُعيد العميل نفسه إن كان محوَّلاً مسبقاً.';

-- ------------------------------------------------------------
-- 7) RLS — كل شيء لمدير المؤسسة فقط
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.customers         ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.customer_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.leads             ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.lead_activities   ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.follow_ups        ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customers_admin_all"         ON solar_energy_syria.customers;
DROP POLICY IF EXISTS "customer_contacts_admin_all" ON solar_energy_syria.customer_contacts;
DROP POLICY IF EXISTS "leads_admin_all"             ON solar_energy_syria.leads;
DROP POLICY IF EXISTS "lead_activities_admin_read"  ON solar_energy_syria.lead_activities;
DROP POLICY IF EXISTS "lead_activities_admin_insert" ON solar_energy_syria.lead_activities;
DROP POLICY IF EXISTS "follow_ups_admin_all"        ON solar_energy_syria.follow_ups;

CREATE POLICY "customers_admin_all" ON solar_energy_syria.customers
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "customer_contacts_admin_all" ON solar_energy_syria.customer_contacts
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "leads_admin_all" ON solar_energy_syria.leads
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "lead_activities_admin_read" ON solar_energy_syria.lead_activities
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
-- إدراج يدوي للملاحظات والمكالمات فقط، باسم المستخدم نفسه؛ سجلات النظام عبر Trigger/دالة
CREATE POLICY "lead_activities_admin_insert" ON solar_energy_syria.lead_activities
  FOR INSERT WITH CHECK (
    solar_energy_syria.is_org_admin(organization_id)
    AND activity_type NOT IN ('stage_change','converted')
    AND created_by IS NOT DISTINCT FROM auth.uid());

CREATE POLICY "follow_ups_admin_all" ON solar_energy_syria.follow_ups
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

-- ------------------------------------------------------------
-- 8) الصلاحيات (صريحة: الافتراضية من الترحيل 2 تمنح anon القراءة و authenticated كل شيء)
-- ------------------------------------------------------------
REVOKE ALL ON solar_energy_syria.customers, solar_energy_syria.customer_contacts,
              solar_energy_syria.leads, solar_energy_syria.lead_activities,
              solar_energy_syria.follow_ups FROM PUBLIC, anon, authenticated;

GRANT ALL ON solar_energy_syria.customers, solar_energy_syria.customer_contacts,
             solar_energy_syria.leads, solar_energy_syria.follow_ups
  TO authenticated, service_role;

-- سجل النشاط: قراءة وإدراج فقط (طبقة ثانية فوق غياب سياسات UPDATE/DELETE)
GRANT SELECT, INSERT ON solar_energy_syria.lead_activities TO authenticated;
GRANT ALL ON solar_energy_syria.lead_activities TO service_role;

-- دوال الـ Trigger لا تُستدعى مباشرة؛ التحويل للمصادَقين فقط
REVOKE ALL ON FUNCTION solar_energy_syria.leads_before_write()      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.log_lead_stage_change()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.follow_ups_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.convert_lead_to_customer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.convert_lead_to_customer(uuid) TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_crm_down.sql
-- ============================================================
