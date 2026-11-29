-- ============================================================
-- Migration 10 (المرحلة 7): مشاريع التركيب
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--        يعدّل جدولاً واحداً سابقاً هو solar_energy_syria.expenses (عمود project_id + فئات جديدة).
--
-- ما يُنشئه:
--   • team_members      — فريق الشركة الميداني (مهندسون، كهربائيون، فنيو تركيب...)
--   • project_counters  — عدّاد ترقيم المشاريع (لا وصول من API)
--   • projects          — مشاريع التركيب (P-2026-0001) مع عميلها وأمر بيعها اختيارياً
--   • project_stages    — مراحل المشروع المرتّبة (معاينة، توريد، تركيب، تشغيل، تسليم...)
--   • project_members   — فريق كل مشروع
--   • project_tasks     — مهام المشروع (تتبع مرحلة وتُسند لعضو من فريق المشروع)
--   • create_project / set_project_status / move_project_stage — الكتابة الحساسة عبر دوال
--   • expenses.project_id — تكاليف المشروع هي مصاريفه (لا جدول تكاليف ثانٍ فلا ازدواج في الملخص المالي)
--
-- ضمانات في القاعدة (لا تعتمد على الواجهة):
--   • كل الجداول لمدير المؤسسة فقط.
--   • مفاتيح أجنبية مركّبة (organization_id, id): لا ربط بعميل/أمر بيع/عضو من مؤسسة أخرى.
--   • الحالة (status) لا تُغيَّر إلا عبر set_project_status: صلاحية UPDATE على projects
--     بأعمدة محددة لا تشمل الحالة ولا الرقم ولا أمر البيع؛ والإدراج عبر create_project فقط.
--   • إكمال المشروع يشترط اكتمال كل المراحل وإنجاز كل المهام؛ الإلغاء يشترط سبباً.
--   • مشروع مكتمل أو ملغى مجمَّد: لا تعديل على مراحله ومهامه وفريقه حتى يُعاد فتحه.
--   • المهمة تُسند فقط لعضو في فريق مشروعها؛ إزالة العضو من الفريق تفرّغ مهامه.
--   • عضو فريق انضم لمشروع لا يُحذف (يُؤرشف بـ is_active) فيبقى تاريخ المشاريع سليماً.
--   • مشروع واحد فعّال لكل أمر بيع (الملغى يسمح بإنشاء جديد).
--   • حذف المشروع مسموح للتخطيط/الملغى فقط؛ تكاليفه تبقى كمصاريف (تُفصل عنه).
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_projects_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) فريق الشركة
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.team_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  full_name       text NOT NULL,
  phone           text NOT NULL DEFAULT '',
  specialty       text NOT NULL DEFAULT 'technician',
  notes           text NOT NULL DEFAULT '',
  is_active       boolean NOT NULL DEFAULT TRUE,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT team_members_name_not_blank CHECK (btrim(full_name) <> ''),
  CONSTRAINT team_members_specialty_valid CHECK (
    specialty IN ('engineer','electrician','technician','installer','supervisor','driver','other')),
  CONSTRAINT team_members_org_id_key UNIQUE (organization_id, id)
);
CREATE INDEX IF NOT EXISTS team_members_org_name_idx ON solar_energy_syria.team_members (organization_id, lower(full_name));

COMMENT ON TABLE solar_energy_syria.team_members IS
  'فريق الشركة الميداني (مهندسون وفنيون). خاص بمدير المؤسسة. الأرشفة بـ is_active؛ لا حذف لعضو انضم لمشروع.';

DROP TRIGGER IF EXISTS team_members_updated_at ON solar_energy_syria.team_members;
CREATE TRIGGER team_members_updated_at
  BEFORE UPDATE ON solar_energy_syria.team_members
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 2) عدّاد ترقيم المشاريع
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.project_counters (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year            integer NOT NULL,
  last_number     integer NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, year)
);

COMMENT ON TABLE solar_energy_syria.project_counters IS
  'عدّاد ترقيم المشاريع لكل (مؤسسة، سنة). يُحدَّث داخل Trigger فقط؛ لا وصول مباشر لأي عميل API.';

-- ------------------------------------------------------------
-- 3) المشاريع
--    planning → scheduled → in_progress → completed   (+ on_hold / cancelled)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_number  text NOT NULL DEFAULT '',
  name            text NOT NULL,
  customer_id     uuid,
  order_id        uuid,
  manager_id      uuid,
  system_type     text NOT NULL DEFAULT 'other',
  capacity_kw     numeric(8,2),
  governorate     text NOT NULL DEFAULT '',
  address         text NOT NULL DEFAULT '',
  status          text NOT NULL DEFAULT 'planning',
  start_date      date,
  due_date        date,
  completed_at    timestamptz,
  budget          numeric(14,2),
  currency        text NOT NULL DEFAULT 'SYP',
  cancel_reason   text NOT NULL DEFAULT '',
  notes           text NOT NULL DEFAULT '',
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT projects_status_valid CHECK (
    status IN ('planning','scheduled','in_progress','on_hold','completed','cancelled')),
  CONSTRAINT projects_system_type_valid CHECK (system_type IN ('off_grid','hybrid','on_grid','other')),
  CONSTRAINT projects_capacity_positive CHECK (capacity_kw IS NULL OR capacity_kw > 0),
  CONSTRAINT projects_budget_valid CHECK (budget IS NULL OR budget >= 0),
  CONSTRAINT projects_currency_valid CHECK (currency IN ('SYP','USD')),
  CONSTRAINT projects_dates_order CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date),
  CONSTRAINT projects_cancel_needs_reason CHECK (status <> 'cancelled' OR btrim(cancel_reason) <> ''),
  CONSTRAINT projects_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT projects_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id),
  CONSTRAINT projects_order_fk FOREIGN KEY (organization_id, order_id)
    REFERENCES solar_energy_syria.orders (organization_id, id) ON DELETE SET NULL (order_id),
  CONSTRAINT projects_manager_fk FOREIGN KEY (organization_id, manager_id)
    REFERENCES solar_energy_syria.team_members (organization_id, id) ON DELETE SET NULL (manager_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_number_unique ON solar_energy_syria.projects (organization_id, project_number)
  WHERE project_number <> '';
-- مشروع فعّال واحد لكل أمر بيع (الملغى يسمح بإنشاء جديد)
CREATE UNIQUE INDEX IF NOT EXISTS projects_order_once ON solar_energy_syria.projects (order_id)
  WHERE order_id IS NOT NULL AND status <> 'cancelled';
CREATE INDEX IF NOT EXISTS projects_org_status_idx   ON solar_energy_syria.projects (organization_id, status);
CREATE INDEX IF NOT EXISTS projects_org_created_idx  ON solar_energy_syria.projects (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS projects_customer_idx     ON solar_energy_syria.projects (customer_id);

COMMENT ON TABLE solar_energy_syria.projects IS
  'مشاريع التركيب. الإدراج عبر create_project والحالة عبر set_project_status؛ الرقم P-YYYY-NNNN تلقائي وثابت.';

-- ترقيم تسلسلي: P-YYYY-NNNN (الصف في project_counters يُقفل أثناء المعاملة فلا يتكرر الرقم)
CREATE OR REPLACE FUNCTION solar_energy_syria.projects_assign_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_year integer := extract(year FROM now())::integer;
  v_next integer;
BEGIN
  IF NEW.project_number <> '' THEN
    RAISE EXCEPTION 'PROJECT_NUMBER_AUTO' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.project_counters AS c (organization_id, year, last_number)
  VALUES (NEW.organization_id, v_year, 1)
  ON CONFLICT (organization_id, year) DO UPDATE SET last_number = c.last_number + 1
  RETURNING last_number INTO v_next;

  NEW.project_number := 'P-' || v_year || '-' || lpad(v_next::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS projects_assign_number ON solar_energy_syria.projects;
CREATE TRIGGER projects_assign_number
  BEFORE INSERT ON solar_energy_syria.projects
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.projects_assign_number();

CREATE OR REPLACE FUNCTION solar_energy_syria.projects_before_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.project_number IS DISTINCT FROM OLD.project_number AND OLD.project_number <> '' THEN
    RAISE EXCEPTION 'PROJECT_NUMBER_IMMUTABLE' USING ERRCODE = 'P0001';
  END IF;
  NEW.name := btrim(NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS projects_before_update ON solar_energy_syria.projects;
CREATE TRIGGER projects_before_update
  BEFORE UPDATE ON solar_energy_syria.projects
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.projects_before_update();

DROP TRIGGER IF EXISTS projects_updated_at ON solar_energy_syria.projects;
CREATE TRIGGER projects_updated_at
  BEFORE UPDATE ON solar_energy_syria.projects
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 4) مراحل المشروع
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.project_stages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  project_id      uuid NOT NULL,
  position        integer,
  name            text NOT NULL,
  status          text NOT NULL DEFAULT 'pending',
  planned_start   date,
  planned_end     date,
  completed_at    timestamptz,
  notes           text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_stages_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT project_stages_status_valid CHECK (status IN ('pending','in_progress','done')),
  CONSTRAINT project_stages_dates_order CHECK (planned_start IS NULL OR planned_end IS NULL OR planned_end >= planned_start),
  CONSTRAINT project_stages_project_fk FOREIGN KEY (organization_id, project_id)
    REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT project_stages_project_id_key UNIQUE (project_id, id),
  -- يُفحص نهاية كل أمر (لا بعد كل صف) ليسمح بتبديل مرحلتين في أمر واحد
  CONSTRAINT project_stages_position_key UNIQUE (project_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

COMMENT ON TABLE solar_energy_syria.project_stages IS
  'مراحل المشروع مرتّبة. position يُعيَّن تلقائياً عند الإضافة؛ التبديل عبر move_project_stage؛ completed_at تلقائي.';

CREATE OR REPLACE FUNCTION solar_energy_syria.project_stages_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.position IS NULL THEN
    SELECT coalesce(max(position), 0) + 1 INTO NEW.position
      FROM solar_energy_syria.project_stages WHERE project_id = NEW.project_id;
  END IF;
  IF NEW.position IS NULL OR NEW.position < 1 THEN
    RAISE EXCEPTION 'INVALID_POSITION' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'done' THEN
    IF NEW.completed_at IS NULL THEN NEW.completed_at := now(); END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  NEW.name := btrim(NEW.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_stages_before_write ON solar_energy_syria.project_stages;
CREATE TRIGGER project_stages_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.project_stages
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_stages_before_write();

DROP TRIGGER IF EXISTS project_stages_updated_at ON solar_energy_syria.project_stages;
CREATE TRIGGER project_stages_updated_at
  BEFORE UPDATE ON solar_energy_syria.project_stages
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 5) فريق المشروع
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.project_members (
  organization_id uuid NOT NULL,
  project_id      uuid NOT NULL,
  member_id       uuid NOT NULL,
  role_title      text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, member_id),
  CONSTRAINT project_members_project_fk FOREIGN KEY (organization_id, project_id)
    REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE CASCADE,
  -- RESTRICT: عضو انضم لمشروع لا يُحذف (يُؤرشف) فيبقى تاريخ المشاريع سليماً
  CONSTRAINT project_members_member_fk FOREIGN KEY (organization_id, member_id)
    REFERENCES solar_energy_syria.team_members (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS project_members_member_idx ON solar_energy_syria.project_members (member_id);

COMMENT ON TABLE solar_energy_syria.project_members IS
  'فريق كل مشروع. إزالة عضو تفرّغ مهامه المسندة في المشروع.';

-- ------------------------------------------------------------
-- 6) مهام المشروع
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.project_tasks (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  project_id      uuid NOT NULL,
  stage_id        uuid,
  title           text NOT NULL,
  notes           text NOT NULL DEFAULT '',
  assignee_id     uuid,
  priority        text NOT NULL DEFAULT 'normal',
  status          text NOT NULL DEFAULT 'todo',
  due_date        date,
  completed_at    timestamptz,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_tasks_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT project_tasks_priority_valid CHECK (priority IN ('low','normal','high','urgent')),
  CONSTRAINT project_tasks_status_valid CHECK (status IN ('todo','doing','done','blocked')),
  CONSTRAINT project_tasks_project_fk FOREIGN KEY (organization_id, project_id)
    REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE CASCADE,
  -- المرحلة يجب أن تتبع المشروع نفسه؛ حذف المرحلة يُبقي المهمة بلا مرحلة
  CONSTRAINT project_tasks_stage_fk FOREIGN KEY (project_id, stage_id)
    REFERENCES solar_energy_syria.project_stages (project_id, id) ON DELETE SET NULL (stage_id),
  CONSTRAINT project_tasks_assignee_fk FOREIGN KEY (organization_id, assignee_id)
    REFERENCES solar_energy_syria.team_members (organization_id, id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX IF NOT EXISTS project_tasks_project_idx  ON solar_energy_syria.project_tasks (project_id, status);
CREATE INDEX IF NOT EXISTS project_tasks_assignee_idx ON solar_energy_syria.project_tasks (assignee_id);
CREATE INDEX IF NOT EXISTS project_tasks_org_due_idx  ON solar_energy_syria.project_tasks (organization_id, due_date)
  WHERE status <> 'done';

COMMENT ON TABLE solar_energy_syria.project_tasks IS
  'مهام المشروع. المسنَد إليه عضو في فريق المشروع حصراً؛ completed_at تلقائي.';

CREATE OR REPLACE FUNCTION solar_energy_syria.project_tasks_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF NEW.assignee_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM solar_energy_syria.project_members
       WHERE project_id = NEW.project_id AND member_id = NEW.assignee_id) THEN
      RAISE EXCEPTION 'ASSIGNEE_NOT_IN_TEAM' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NEW.status = 'done' THEN
    IF NEW.completed_at IS NULL THEN NEW.completed_at := now(); END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  NEW.title := btrim(NEW.title);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_tasks_before_write ON solar_energy_syria.project_tasks;
CREATE TRIGGER project_tasks_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.project_tasks
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_tasks_before_write();

DROP TRIGGER IF EXISTS project_tasks_updated_at ON solar_energy_syria.project_tasks;
CREATE TRIGGER project_tasks_updated_at
  BEFORE UPDATE ON solar_energy_syria.project_tasks
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- إزالة عضو من فريق المشروع تفرّغ مهامه فيه (لا مهمة مسندة لمن غادر)
CREATE OR REPLACE FUNCTION solar_energy_syria.project_members_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  UPDATE solar_energy_syria.project_tasks
     SET assignee_id = NULL
   WHERE project_id = OLD.project_id AND assignee_id = OLD.member_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS project_members_after_delete ON solar_energy_syria.project_members;
CREATE TRIGGER project_members_after_delete
  AFTER DELETE ON solar_energy_syria.project_members
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_members_after_delete();

-- ------------------------------------------------------------
-- 7) تجميد المشروع المكتمل/الملغى: لا تعديل على مراحله ومهامه وفريقه
--    (إن لم يوجد صف المشروع — كحذفه بالتتالي — لا اعتراض)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.project_children_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_project uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.project_id ELSE NEW.project_id END;
  v_status  text;
BEGIN
  SELECT status INTO v_status FROM solar_energy_syria.projects WHERE id = v_project;
  IF FOUND AND v_status IN ('completed','cancelled') THEN
    RAISE EXCEPTION 'PROJECT_CLOSED' USING ERRCODE = 'P0001';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS project_stages_closed_guard  ON solar_energy_syria.project_stages;
DROP TRIGGER IF EXISTS project_tasks_closed_guard   ON solar_energy_syria.project_tasks;
DROP TRIGGER IF EXISTS project_members_closed_guard ON solar_energy_syria.project_members;
CREATE TRIGGER project_stages_closed_guard
  BEFORE INSERT OR UPDATE OR DELETE ON solar_energy_syria.project_stages
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_children_guard();
CREATE TRIGGER project_tasks_closed_guard
  BEFORE INSERT OR UPDATE OR DELETE ON solar_energy_syria.project_tasks
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_children_guard();
CREATE TRIGGER project_members_closed_guard
  BEFORE INSERT OR UPDATE OR DELETE ON solar_energy_syria.project_members
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.project_children_guard();

-- ------------------------------------------------------------
-- 8) تكاليف المشروع = مصاريفه (توسيع expenses)
--    فئات جديدة: مواد وتجهيزات، عمالة وأجور ميدانية، مقاولو الباطن
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.expenses ADD COLUMN IF NOT EXISTS project_id uuid;

ALTER TABLE solar_energy_syria.expenses DROP CONSTRAINT IF EXISTS expenses_project_fk;
ALTER TABLE solar_energy_syria.expenses ADD CONSTRAINT expenses_project_fk FOREIGN KEY (organization_id, project_id)
  REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE SET NULL (project_id);
CREATE INDEX IF NOT EXISTS expenses_project_idx ON solar_energy_syria.expenses (project_id) WHERE project_id IS NOT NULL;

ALTER TABLE solar_energy_syria.expenses DROP CONSTRAINT IF EXISTS expenses_category_valid;
ALTER TABLE solar_energy_syria.expenses ADD CONSTRAINT expenses_category_valid CHECK (category IN
  ('rent','salaries','transport','fuel','marketing','utilities','maintenance','supplies','taxes','other',
   'materials','labor','subcontract'));

COMMENT ON COLUMN solar_energy_syria.expenses.project_id IS
  'مشروع التركيب الذي يخصّه المصروف (اختياري). تكلفة المشروع = مجموع مصاريفه بكل عملة على حدة.';

-- ------------------------------------------------------------
-- 9) create_project — إنشاء مشروع بمراحله الأولى في معاملة واحدة
--    p_data: { name, customer_id?, order_id?, manager_id?, system_type?, capacity_kw?, governorate?, address?,
--              start_date?, due_date?, budget?, currency?, notes?, stages?: [نص, ...] }
--    إن رُبط بأمر بيع: يُؤخذ العميل والعنوان منه إن لم يُحدَّدا.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.create_project(p_organization_id uuid, p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_id       uuid;
  v_name     text := btrim(coalesce(p_data->>'name', ''));
  v_customer uuid := nullif(p_data->>'customer_id', '')::uuid;
  v_order    uuid := nullif(p_data->>'order_id', '')::uuid;
  v_manager  uuid := nullif(p_data->>'manager_id', '')::uuid;
  v_address  text := btrim(coalesce(p_data->>'address', ''));
  v_ord      solar_energy_syria.orders%ROWTYPE;
  v_stage    text;
  v_count    integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'NAME_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_name) > 200 OR length(v_address) > 500 THEN
    RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = 'P0001';
  END IF;

  IF v_order IS NOT NULL THEN
    SELECT * INTO v_ord FROM solar_energy_syria.orders
     WHERE id = v_order AND organization_id = p_organization_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_ord.status = 'cancelled' THEN
      RAISE EXCEPTION 'ORDER_CANCELLED' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM solar_energy_syria.projects WHERE order_id = v_order AND status <> 'cancelled') THEN
      RAISE EXCEPTION 'ORDER_ALREADY_HAS_PROJECT' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NULL THEN v_customer := v_ord.customer_id; END IF;
    IF v_address = '' THEN v_address := btrim(coalesce(v_ord.shipping_address, '')); END IF;
  END IF;

  IF v_customer IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.customers WHERE id = v_customer AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_manager IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.team_members WHERE id = v_manager AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'MEMBER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.projects (
    organization_id, name, customer_id, order_id, manager_id, system_type, capacity_kw,
    governorate, address, start_date, due_date, budget, currency, notes)
  VALUES (
    p_organization_id, v_name, v_customer, v_order, v_manager,
    coalesce(nullif(p_data->>'system_type', ''), 'other'),
    nullif(p_data->>'capacity_kw', '')::numeric,
    btrim(coalesce(p_data->>'governorate', '')), v_address,
    nullif(p_data->>'start_date', '')::date, nullif(p_data->>'due_date', '')::date,
    nullif(p_data->>'budget', '')::numeric,
    coalesce(nullif(p_data->>'currency', ''), 'SYP'),
    btrim(coalesce(p_data->>'notes', '')))
  RETURNING id INTO v_id;

  -- المدير الميداني عضو في فريق المشروع تلقائياً
  IF v_manager IS NOT NULL THEN
    INSERT INTO solar_energy_syria.project_members (organization_id, project_id, member_id, role_title)
    VALUES (p_organization_id, v_id, v_manager, 'مدير المشروع');
  END IF;

  IF jsonb_typeof(p_data->'stages') = 'array' THEN
    FOR v_stage IN SELECT btrim(value) FROM jsonb_array_elements_text(p_data->'stages') LOOP
      CONTINUE WHEN v_stage = '';
      v_count := v_count + 1;
      IF v_count > 30 THEN
        RAISE EXCEPTION 'TOO_MANY_STAGES' USING ERRCODE = 'P0001';
      END IF;
      IF length(v_stage) > 120 THEN
        RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = 'P0001';
      END IF;
      INSERT INTO solar_energy_syria.project_stages (organization_id, project_id, name)
      VALUES (p_organization_id, v_id, v_stage);
    END LOOP;
  END IF;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.create_project(uuid, jsonb) IS
  'ينشئ مشروعاً (حالة «تخطيط») برقم تلقائي ومراحله الأولى في معاملة واحدة، ويضيف مديره لفريقه. يربط العميل والعنوان من أمر البيع إن وُجد.';

-- ------------------------------------------------------------
-- 10) set_project_status — الانتقالات المسموحة:
--       planning    → scheduled | in_progress | cancelled
--       scheduled   → planning | in_progress | on_hold | cancelled
--       in_progress → on_hold | completed | cancelled
--       on_hold     → in_progress | cancelled
--       completed   → in_progress (إعادة فتح)
--       cancelled   → (نهائي)
--     الإكمال يشترط اكتمال كل المراحل وإنجاز كل المهام؛ الإلغاء يشترط سبباً.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.set_project_status(p_project_id uuid, p_status text, p_reason text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_p solar_energy_syria.projects%ROWTYPE;
  v_ok boolean;
BEGIN
  SELECT * INTO v_p FROM solar_energy_syria.projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_p.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  v_ok := CASE v_p.status
    WHEN 'planning'    THEN p_status IN ('scheduled','in_progress','cancelled')
    WHEN 'scheduled'   THEN p_status IN ('planning','in_progress','on_hold','cancelled')
    WHEN 'in_progress' THEN p_status IN ('on_hold','completed','cancelled')
    WHEN 'on_hold'     THEN p_status IN ('in_progress','cancelled')
    WHEN 'completed'   THEN p_status = 'in_progress'
    ELSE FALSE
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'cancelled' AND btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'CANCEL_REASON_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'completed' THEN
    IF EXISTS (SELECT 1 FROM solar_energy_syria.project_stages WHERE project_id = p_project_id AND status <> 'done') THEN
      RAISE EXCEPTION 'STAGES_INCOMPLETE' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM solar_energy_syria.project_tasks WHERE project_id = p_project_id AND status <> 'done') THEN
      RAISE EXCEPTION 'OPEN_TASKS' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE solar_energy_syria.projects SET
    status        = p_status,
    cancel_reason = CASE WHEN p_status = 'cancelled' THEN btrim(p_reason) ELSE '' END,
    completed_at  = CASE WHEN p_status = 'completed' THEN now() ELSE NULL END,
    -- بدء التنفيذ يثبّت تاريخ البدء إن لم يُحدَّد
    start_date    = CASE WHEN p_status = 'in_progress' AND start_date IS NULL THEN current_date ELSE start_date END
  WHERE id = p_project_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.set_project_status(uuid, text, text) IS
  'المسار الوحيد لتغيير حالة المشروع. يفرض الانتقالات المسموحة، واكتمال المراحل والمهام قبل الإكمال، وسبب الإلغاء.';

-- ------------------------------------------------------------
-- 11) move_project_stage — تبديل مرحلة مع جارتها (p_direction: -1 للأعلى، 1 للأسفل)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.move_project_stage(p_stage_id uuid, p_direction integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_s solar_energy_syria.project_stages%ROWTYPE;
  v_other solar_energy_syria.project_stages%ROWTYPE;
  v_status text;
BEGIN
  IF p_direction NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'INVALID_DIRECTION' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_s FROM solar_energy_syria.project_stages WHERE id = p_stage_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'STAGE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_s.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  SELECT status INTO v_status FROM solar_energy_syria.projects WHERE id = v_s.project_id;
  IF v_status IN ('completed','cancelled') THEN
    RAISE EXCEPTION 'PROJECT_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF p_direction = -1 THEN
    SELECT * INTO v_other FROM solar_energy_syria.project_stages
     WHERE project_id = v_s.project_id AND position < v_s.position ORDER BY position DESC LIMIT 1 FOR UPDATE;
  ELSE
    SELECT * INTO v_other FROM solar_energy_syria.project_stages
     WHERE project_id = v_s.project_id AND position > v_s.position ORDER BY position ASC LIMIT 1 FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN;  -- في الطرف: لا شيء للتبديل
  END IF;

  UPDATE solar_energy_syria.project_stages
     SET position = CASE WHEN id = v_s.id THEN v_other.position ELSE v_s.position END
   WHERE id IN (v_s.id, v_other.id);
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.move_project_stage(uuid, integer) IS
  'يبدّل ترتيب مرحلة مع المرحلة المجاورة في أمر واحد (قيد position مؤجَّل إلى نهاية الأمر).';

-- ------------------------------------------------------------
-- 12) RLS — كل شيء لمدير المؤسسة فقط
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.team_members     ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.project_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.projects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.project_stages   ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.project_members  ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.project_tasks    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_members_admin_all"     ON solar_energy_syria.team_members;
DROP POLICY IF EXISTS "projects_admin_read"        ON solar_energy_syria.projects;
DROP POLICY IF EXISTS "projects_admin_update"      ON solar_energy_syria.projects;
DROP POLICY IF EXISTS "projects_admin_delete"      ON solar_energy_syria.projects;
DROP POLICY IF EXISTS "project_stages_admin_all"   ON solar_energy_syria.project_stages;
DROP POLICY IF EXISTS "project_members_admin_all"  ON solar_energy_syria.project_members;
DROP POLICY IF EXISTS "project_tasks_admin_all"    ON solar_energy_syria.project_tasks;

CREATE POLICY "team_members_admin_all" ON solar_energy_syria.team_members
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "projects_admin_read" ON solar_energy_syria.projects
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "projects_admin_update" ON solar_energy_syria.projects
  FOR UPDATE USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
-- الحذف: التخطيط أو الملغى فقط (مشروع نُفِّذ أو اكتمل يبقى سجلاً)
CREATE POLICY "projects_admin_delete" ON solar_energy_syria.projects
  FOR DELETE USING (solar_energy_syria.is_org_admin(organization_id) AND status IN ('planning','cancelled'));
-- لا سياسة INSERT: الإنشاء عبر create_project فقط

CREATE POLICY "project_stages_admin_all" ON solar_energy_syria.project_stages
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "project_members_admin_all" ON solar_energy_syria.project_members
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "project_tasks_admin_all" ON solar_energy_syria.project_tasks
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
-- project_counters: بلا أي سياسة ⇒ لا وصول لأي عميل API (الـ Trigger SECURITY DEFINER يكتبها)

-- ------------------------------------------------------------
-- 13) الصلاحيات (صريحة: الافتراضية من الترحيل 2 تمنح authenticated كل شيء)
--     projects: قراءة وحذف + تعديل بأعمدة محددة (لا حالة ولا رقم ولا أمر بيع ولا مؤسسة)
-- ------------------------------------------------------------
REVOKE ALL ON solar_energy_syria.team_members, solar_energy_syria.project_counters, solar_energy_syria.projects,
              solar_energy_syria.project_stages, solar_energy_syria.project_members,
              solar_energy_syria.project_tasks FROM PUBLIC, anon, authenticated;

GRANT ALL ON solar_energy_syria.team_members, solar_energy_syria.project_stages,
             solar_energy_syria.project_members, solar_energy_syria.project_tasks TO authenticated;
GRANT SELECT, DELETE ON solar_energy_syria.projects TO authenticated;
GRANT UPDATE (name, customer_id, manager_id, system_type, capacity_kw, governorate, address,
              start_date, due_date, budget, currency, notes)
  ON solar_energy_syria.projects TO authenticated;

GRANT ALL ON solar_energy_syria.team_members, solar_energy_syria.project_counters, solar_energy_syria.projects,
             solar_energy_syria.project_stages, solar_energy_syria.project_members,
             solar_energy_syria.project_tasks TO service_role;

REVOKE ALL ON FUNCTION solar_energy_syria.projects_assign_number()       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.projects_before_update()       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.project_stages_before_write()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.project_tasks_before_write()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.project_members_after_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.project_children_guard()       FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION solar_energy_syria.create_project(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.set_project_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.move_project_stage(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.create_project(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.set_project_status(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.move_project_stage(uuid, integer) TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_projects_down.sql
-- ============================================================
