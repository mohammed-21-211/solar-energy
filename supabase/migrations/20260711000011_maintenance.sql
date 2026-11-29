-- ============================================================
-- Migration 11 (المرحلة 8): الصيانة — التذاكر والضمانات والفنيون
--
-- الأثر: كل الكائنات داخل schema المشروع solar_energy_syria فقط.
--        لا يلمس public ولا auth ولا storage (قاعدة العزل R1/R2).
--        لا يعدّل أي جدول سابق. الفنيون = «فريق العمل» (team_members من الترحيل 10).
--
-- ما يُنشئه:
--   • warranties          — ضمانات المنظومات والمعدات (مدة بالأشهر، نهاية تُحسب في القاعدة، إبطال بسبب)
--   • ticket_counters     — عدّاد ترقيم التذاكر (لا وصول من API)
--   • maintenance_tickets — تذاكر الصيانة (T-2026-0001): إصلاحية أو وقائية، بعميلها ومشروعها وضمانها
--   • ticket_events       — سجل التذكرة الإلحاقي (إنشاء، تغيير حالة، إسناد، ملاحظات)
--   • create_ticket / set_ticket_status / void_warranty — الكتابة الحساسة عبر دوال
--
-- ضمانات في القاعدة (لا تعتمد على الواجهة):
--   • كل الجداول لمدير المؤسسة فقط.
--   • مفاتيح أجنبية مركّبة (organization_id, id): لا ربط بعميل/مشروع/ضمان/فني من مؤسسة أخرى.
--   • الحالة لا تُغيَّر إلا عبر set_ticket_status؛ والإدراج عبر create_ticket فقط.
--   • الإسناد لفني نشط فقط؛ بدء العمل يشترط فنياً مسنَداً؛ الحل يشترط وصف الحل؛ الإلغاء يشترط سبباً.
--   • التذكرة المغلقة/الملغاة مجمَّدة (لا تعديل) حتى يُعاد فتح المغلقة؛ الملغاة نهائية.
--   • «مغطاة بالضمان» تُثبَّت لحظة إنشاء التذكرة (ضمان فعّال وتاريخ اليوم ضمن مدته) ولا تتغير لاحقاً.
--   • نهاية الضمان = بداية + عدد الأشهر (شاملة)؛ تُحسب في Trigger فلا تُدخَل ولا تُعدَّل يدوياً.
--   • الضمان المُبطَل مجمَّد؛ الضمان الذي له تذاكر لا يُحذف (يُبطَل بدلاً من ذلك).
--   • فني له تذاكر لا يُحذف (يُؤرشف بـ is_active).
--   • سجل التذكرة: إلحاق فقط (لا تعديل ولا حذف من أي دور)؛ الملاحظات اليدوية فقط من API.
--
-- الترحيل قابل لإعادة التشغيل. التراجع: supabase/rollback/20260711_maintenance_down.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1) الضمانات
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.warranties (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id     uuid,
  project_id      uuid,
  item_name       text NOT NULL,
  serial_number   text NOT NULL DEFAULT '',
  coverage_type   text NOT NULL DEFAULT 'product',
  start_date      date NOT NULL,
  months          integer NOT NULL,
  end_date        date NOT NULL,
  status          text NOT NULL DEFAULT 'active',
  void_reason     text NOT NULL DEFAULT '',
  voided_at       timestamptz,
  notes           text NOT NULL DEFAULT '',
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warranties_item_not_blank CHECK (btrim(item_name) <> ''),
  CONSTRAINT warranties_coverage_valid CHECK (coverage_type IN ('product','installation','performance','full')),
  CONSTRAINT warranties_months_valid CHECK (months BETWEEN 1 AND 600),
  CONSTRAINT warranties_status_valid CHECK (status IN ('active','void')),
  CONSTRAINT warranties_void_needs_reason CHECK (status <> 'void' OR btrim(void_reason) <> ''),
  CONSTRAINT warranties_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT warranties_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id),
  CONSTRAINT warranties_project_fk FOREIGN KEY (organization_id, project_id)
    REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE SET NULL (project_id)
);
CREATE INDEX IF NOT EXISTS warranties_org_end_idx   ON solar_energy_syria.warranties (organization_id, end_date);
CREATE INDEX IF NOT EXISTS warranties_customer_idx  ON solar_energy_syria.warranties (customer_id);
CREATE INDEX IF NOT EXISTS warranties_project_idx   ON solar_energy_syria.warranties (project_id);

COMMENT ON TABLE solar_energy_syria.warranties IS
  'ضمانات المعدات والتركيب. end_date تُحسب في Trigger (بداية + أشهر). الإبطال عبر void_warranty؛ المُبطَل مجمَّد. حالة «منتهٍ» تُشتق من التاريخ ولا تُخزَّن.';

CREATE OR REPLACE FUNCTION solar_energy_syria.warranties_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'void' THEN
    RAISE EXCEPTION 'WARRANTY_VOID' USING ERRCODE = 'P0001';
  END IF;
  NEW.item_name     := btrim(NEW.item_name);
  NEW.serial_number := btrim(NEW.serial_number);
  NEW.end_date      := (NEW.start_date + (NEW.months * interval '1 month'))::date;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS warranties_before_write ON solar_energy_syria.warranties;
CREATE TRIGGER warranties_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.warranties
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.warranties_before_write();

DROP TRIGGER IF EXISTS warranties_updated_at ON solar_energy_syria.warranties;
CREATE TRIGGER warranties_updated_at
  BEFORE UPDATE ON solar_energy_syria.warranties
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 2) عدّاد ترقيم التذاكر
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.ticket_counters (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year            integer NOT NULL,
  last_number     integer NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, year)
);

COMMENT ON TABLE solar_energy_syria.ticket_counters IS
  'عدّاد ترقيم تذاكر الصيانة لكل (مؤسسة، سنة). يُحدَّث داخل Trigger فقط؛ لا وصول مباشر لأي عميل API.';

-- ------------------------------------------------------------
-- 3) تذاكر الصيانة
--    open → in_progress ⇄ waiting_parts → resolved → closed   (+ cancelled)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.maintenance_tickets (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ticket_number    text NOT NULL DEFAULT '',
  title            text NOT NULL,
  description      text NOT NULL DEFAULT '',
  category         text NOT NULL DEFAULT 'other',
  ticket_type      text NOT NULL DEFAULT 'corrective',
  priority         text NOT NULL DEFAULT 'normal',
  status           text NOT NULL DEFAULT 'open',
  customer_id      uuid,
  project_id       uuid,
  warranty_id      uuid,
  warranty_covered boolean,
  assignee_id      uuid,
  scheduled_date   date,
  governorate      text NOT NULL DEFAULT '',
  site_address     text NOT NULL DEFAULT '',
  resolution       text NOT NULL DEFAULT '',
  resolved_at      timestamptz,
  closed_at        timestamptz,
  cancel_reason    text NOT NULL DEFAULT '',
  created_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tickets_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT tickets_category_valid CHECK (category IN
    ('inverter','battery','panels','wiring','monitoring','cleaning','inspection','other')),
  CONSTRAINT tickets_type_valid CHECK (ticket_type IN ('corrective','preventive')),
  CONSTRAINT tickets_priority_valid CHECK (priority IN ('low','normal','high','urgent')),
  CONSTRAINT tickets_status_valid CHECK (status IN
    ('open','in_progress','waiting_parts','resolved','closed','cancelled')),
  CONSTRAINT tickets_preventive_needs_date CHECK (ticket_type = 'corrective' OR scheduled_date IS NOT NULL),
  CONSTRAINT tickets_resolved_needs_resolution CHECK (status NOT IN ('resolved','closed') OR btrim(resolution) <> ''),
  CONSTRAINT tickets_cancel_needs_reason CHECK (status <> 'cancelled' OR btrim(cancel_reason) <> ''),
  CONSTRAINT tickets_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT tickets_customer_fk FOREIGN KEY (organization_id, customer_id)
    REFERENCES solar_energy_syria.customers (organization_id, id) ON DELETE SET NULL (customer_id),
  CONSTRAINT tickets_project_fk FOREIGN KEY (organization_id, project_id)
    REFERENCES solar_energy_syria.projects (organization_id, id) ON DELETE SET NULL (project_id),
  -- RESTRICT: ضمان له تذاكر لا يُحذف (يُبطَل) فيبقى تاريخ التغطية سليماً
  CONSTRAINT tickets_warranty_fk FOREIGN KEY (organization_id, warranty_id)
    REFERENCES solar_energy_syria.warranties (organization_id, id) ON DELETE RESTRICT,
  -- RESTRICT: فني له تذاكر لا يُحذف (يُؤرشف)
  CONSTRAINT tickets_assignee_fk FOREIGN KEY (organization_id, assignee_id)
    REFERENCES solar_energy_syria.team_members (organization_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS tickets_number_unique ON solar_energy_syria.maintenance_tickets (organization_id, ticket_number)
  WHERE ticket_number <> '';
CREATE INDEX IF NOT EXISTS tickets_org_status_idx   ON solar_energy_syria.maintenance_tickets (organization_id, status);
CREATE INDEX IF NOT EXISTS tickets_org_created_idx  ON solar_energy_syria.maintenance_tickets (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tickets_assignee_idx     ON solar_energy_syria.maintenance_tickets (assignee_id);
CREATE INDEX IF NOT EXISTS tickets_customer_idx     ON solar_energy_syria.maintenance_tickets (customer_id);
CREATE INDEX IF NOT EXISTS tickets_warranty_idx     ON solar_energy_syria.maintenance_tickets (warranty_id);

COMMENT ON TABLE solar_energy_syria.maintenance_tickets IS
  'تذاكر الصيانة. الإدراج عبر create_ticket والحالة عبر set_ticket_status؛ الرقم T-YYYY-NNNN تلقائي وثابت؛ warranty_covered لقطة لحظة الإنشاء.';

CREATE OR REPLACE FUNCTION solar_energy_syria.tickets_assign_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_year integer := extract(year FROM now())::integer;
  v_next integer;
BEGIN
  IF NEW.ticket_number <> '' THEN
    RAISE EXCEPTION 'TICKET_NUMBER_AUTO' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.ticket_counters AS c (organization_id, year, last_number)
  VALUES (NEW.organization_id, v_year, 1)
  ON CONFLICT (organization_id, year) DO UPDATE SET last_number = c.last_number + 1
  RETURNING last_number INTO v_next;

  NEW.ticket_number := 'T-' || v_year || '-' || lpad(v_next::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tickets_assign_number ON solar_energy_syria.maintenance_tickets;
CREATE TRIGGER tickets_assign_number
  BEFORE INSERT ON solar_energy_syria.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.tickets_assign_number();

CREATE OR REPLACE FUNCTION solar_energy_syria.tickets_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_active boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.ticket_number IS DISTINCT FROM OLD.ticket_number AND OLD.ticket_number <> '' THEN
      RAISE EXCEPTION 'TICKET_NUMBER_IMMUTABLE' USING ERRCODE = 'P0001';
    END IF;
    -- مغلقة/ملغاة: لا تعديل إلا بتغيير الحالة (إعادة فتح المغلقة عبر set_ticket_status)
    IF OLD.status IN ('closed','cancelled') AND NEW.status = OLD.status THEN
      RAISE EXCEPTION 'TICKET_CLOSED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- الإسناد لفني نشط فقط (يُفحص عند الإنشاء وعند تغيير المسنَد إليه)
  IF NEW.assignee_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) THEN
    SELECT is_active INTO v_active FROM solar_energy_syria.team_members
     WHERE id = NEW.assignee_id AND organization_id = NEW.organization_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'MEMBER_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF NOT v_active THEN
      RAISE EXCEPTION 'ASSIGNEE_INACTIVE' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  NEW.title := btrim(NEW.title);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tickets_before_write ON solar_energy_syria.maintenance_tickets;
CREATE TRIGGER tickets_before_write
  BEFORE INSERT OR UPDATE ON solar_energy_syria.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.tickets_before_write();

DROP TRIGGER IF EXISTS tickets_updated_at ON solar_energy_syria.maintenance_tickets;
CREATE TRIGGER tickets_updated_at
  BEFORE UPDATE ON solar_energy_syria.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION solar_energy_syria.handle_updated_at();

-- ------------------------------------------------------------
-- 4) سجل التذكرة (إلحاق فقط)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS solar_energy_syria.ticket_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  ticket_id       uuid NOT NULL,
  kind            text NOT NULL,
  body            text NOT NULL DEFAULT '',
  from_status     text,
  to_status       text,
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_events_kind_valid CHECK (kind IN ('created','status','assigned','note')),
  CONSTRAINT ticket_events_note_not_blank CHECK (kind <> 'note' OR btrim(body) <> ''),
  CONSTRAINT ticket_events_body_length CHECK (length(body) <= 4000),
  CONSTRAINT ticket_events_ticket_fk FOREIGN KEY (organization_id, ticket_id)
    REFERENCES solar_energy_syria.maintenance_tickets (organization_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ticket_events_ticket_idx ON solar_energy_syria.ticket_events (ticket_id, created_at);

COMMENT ON TABLE solar_energy_syria.ticket_events IS
  'سجل التذكرة: إنشاء، تغيير حالة، إسناد (تلقائية من الدوال والـ Triggers)، وملاحظات يدوية. إلحاق فقط: لا UPDATE ولا DELETE لأي دور.';

-- تسجيل الإسناد تلقائياً
CREATE OR REPLACE FUNCTION solar_energy_syria.tickets_log_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_name text;
BEGIN
  IF NEW.assignee_id IS NOT NULL THEN
    SELECT full_name INTO v_name FROM solar_energy_syria.team_members WHERE id = NEW.assignee_id;
    INSERT INTO solar_energy_syria.ticket_events (organization_id, ticket_id, kind, body)
    VALUES (NEW.organization_id, NEW.id, 'assigned', 'أُسنِدت إلى ' || coalesce(v_name, ''));
  ELSE
    INSERT INTO solar_energy_syria.ticket_events (organization_id, ticket_id, kind, body)
    VALUES (NEW.organization_id, NEW.id, 'assigned', 'أُلغي الإسناد');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tickets_log_assignment ON solar_energy_syria.maintenance_tickets;
CREATE TRIGGER tickets_log_assignment
  AFTER UPDATE OF assignee_id ON solar_energy_syria.maintenance_tickets
  FOR EACH ROW WHEN (OLD.assignee_id IS DISTINCT FROM NEW.assignee_id)
  EXECUTE FUNCTION solar_energy_syria.tickets_log_assignment();

-- ------------------------------------------------------------
-- 5) create_ticket — إنشاء تذكرة في معاملة واحدة
--    p_data: { title, description?, category?, ticket_type?, priority?, customer_id?, project_id?, warranty_id?,
--              assignee_id?, scheduled_date?, governorate?, site_address? }
--    الضمان يملأ العميل والمشروع؛ المشروع يملأ العميل والعنوان. التعارض بينها مرفوض.
--    warranty_covered = ضمان فعّال وتاريخ اليوم بين بدايته ونهايته (شاملة).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.create_ticket(p_organization_id uuid, p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_id       uuid;
  v_title    text := btrim(coalesce(p_data->>'title', ''));
  v_desc     text := btrim(coalesce(p_data->>'description', ''));
  v_customer uuid := nullif(p_data->>'customer_id', '')::uuid;
  v_project  uuid := nullif(p_data->>'project_id', '')::uuid;
  v_warranty uuid := nullif(p_data->>'warranty_id', '')::uuid;
  v_assignee uuid := nullif(p_data->>'assignee_id', '')::uuid;
  v_address  text := btrim(coalesce(p_data->>'site_address', ''));
  v_gov      text := btrim(coalesce(p_data->>'governorate', ''));
  v_covered  boolean := NULL;
  v_w        solar_energy_syria.warranties%ROWTYPE;
  v_p        solar_energy_syria.projects%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(p_organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF v_title = '' THEN
    RAISE EXCEPTION 'TITLE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_title) > 200 OR length(v_desc) > 4000 OR length(v_address) > 500 THEN
    RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = 'P0001';
  END IF;

  IF v_warranty IS NOT NULL THEN
    SELECT * INTO v_w FROM solar_energy_syria.warranties
     WHERE id = v_warranty AND organization_id = p_organization_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'WARRANTY_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NOT NULL AND v_w.customer_id IS NOT NULL AND v_customer <> v_w.customer_id THEN
      RAISE EXCEPTION 'WARRANTY_CUSTOMER_MISMATCH' USING ERRCODE = 'P0001';
    END IF;
    IF v_project IS NOT NULL AND v_w.project_id IS NOT NULL AND v_project <> v_w.project_id THEN
      RAISE EXCEPTION 'WARRANTY_PROJECT_MISMATCH' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NULL THEN v_customer := v_w.customer_id; END IF;
    IF v_project  IS NULL THEN v_project  := v_w.project_id;  END IF;
    v_covered := v_w.status = 'active' AND current_date BETWEEN v_w.start_date AND v_w.end_date;
  END IF;

  IF v_project IS NOT NULL THEN
    SELECT * INTO v_p FROM solar_energy_syria.projects
     WHERE id = v_project AND organization_id = p_organization_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'PROJECT_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NOT NULL AND v_p.customer_id IS NOT NULL AND v_customer <> v_p.customer_id THEN
      RAISE EXCEPTION 'PROJECT_CUSTOMER_MISMATCH' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NULL THEN v_customer := v_p.customer_id; END IF;
    IF v_address = '' THEN v_address := btrim(v_p.address); END IF;
    IF v_gov = '' THEN v_gov := btrim(v_p.governorate); END IF;
  END IF;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'CUSTOMER_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.customers WHERE id = v_customer AND organization_id = p_organization_id) THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.maintenance_tickets (
    organization_id, title, description, category, ticket_type, priority,
    customer_id, project_id, warranty_id, warranty_covered, assignee_id,
    scheduled_date, governorate, site_address)
  VALUES (
    p_organization_id, v_title, v_desc,
    coalesce(nullif(p_data->>'category', ''), 'other'),
    coalesce(nullif(p_data->>'ticket_type', ''), 'corrective'),
    coalesce(nullif(p_data->>'priority', ''), 'normal'),
    v_customer, v_project, v_warranty, v_covered, v_assignee,
    nullif(p_data->>'scheduled_date', '')::date, v_gov, v_address)
  RETURNING id INTO v_id;

  INSERT INTO solar_energy_syria.ticket_events (organization_id, ticket_id, kind, to_status)
  VALUES (p_organization_id, v_id, 'created', 'open');

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.create_ticket(uuid, jsonb) IS
  'ينشئ تذكرة صيانة (حالة «مفتوحة») برقم تلقائي، يملأ العميل/المشروع/العنوان من الضمان أو المشروع، ويثبّت «مغطاة بالضمان» لحظة الإنشاء ويسجّل حدث الإنشاء.';

-- ------------------------------------------------------------
-- 6) set_ticket_status — الانتقالات المسموحة:
--       open          → in_progress | waiting_parts | cancelled
--       in_progress   → waiting_parts | resolved | cancelled
--       waiting_parts → in_progress | cancelled
--       resolved      → closed | in_progress (إعادة فتح)
--       closed        → in_progress (إعادة فتح)
--       cancelled     → (نهائي)
--     بدء العمل يشترط فنياً مسنَداً؛ الحل يشترط وصف الحل (p_note)؛ الإلغاء يشترط سبباً (p_note).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.set_ticket_status(p_ticket_id uuid, p_status text, p_note text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_t    solar_energy_syria.maintenance_tickets%ROWTYPE;
  v_note text := btrim(coalesce(p_note, ''));
  v_ok   boolean;
BEGIN
  SELECT * INTO v_t FROM solar_energy_syria.maintenance_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TICKET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_t.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_note) > 4000 THEN
    RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE = 'P0001';
  END IF;

  v_ok := CASE v_t.status
    WHEN 'open'          THEN p_status IN ('in_progress','waiting_parts','cancelled')
    WHEN 'in_progress'   THEN p_status IN ('waiting_parts','resolved','cancelled')
    WHEN 'waiting_parts' THEN p_status IN ('in_progress','cancelled')
    WHEN 'resolved'      THEN p_status IN ('closed','in_progress')
    WHEN 'closed'        THEN p_status = 'in_progress'
    ELSE FALSE
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'in_progress' AND v_t.assignee_id IS NULL THEN
    RAISE EXCEPTION 'ASSIGNEE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'resolved' AND v_note = '' THEN
    RAISE EXCEPTION 'RESOLUTION_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'cancelled' AND v_note = '' THEN
    RAISE EXCEPTION 'CANCEL_REASON_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE solar_energy_syria.maintenance_tickets SET
    status        = p_status,
    resolution    = CASE WHEN p_status = 'resolved' THEN v_note ELSE resolution END,
    cancel_reason = CASE WHEN p_status = 'cancelled' THEN v_note ELSE '' END,
    resolved_at   = CASE WHEN p_status = 'resolved' THEN now()
                         WHEN p_status = 'closed' THEN resolved_at
                         ELSE NULL END,
    closed_at     = CASE WHEN p_status = 'closed' THEN now() ELSE NULL END
  WHERE id = p_ticket_id;

  INSERT INTO solar_energy_syria.ticket_events (organization_id, ticket_id, kind, body, from_status, to_status)
  VALUES (v_t.organization_id, p_ticket_id, 'status', v_note, v_t.status, p_status);
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.set_ticket_status(uuid, text, text) IS
  'المسار الوحيد لتغيير حالة التذكرة. يفرض الانتقالات المسموحة، وفنياً مسنَداً قبل بدء العمل، ووصف الحل قبل الحل، وسبب الإلغاء، ويسجّل الحدث.';

-- ------------------------------------------------------------
-- 7) void_warranty — إبطال ضمان بسبب (نهائي)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.void_warranty(p_warranty_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_w solar_energy_syria.warranties%ROWTYPE;
BEGIN
  SELECT * INTO v_w FROM solar_energy_syria.warranties WHERE id = p_warranty_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WARRANTY_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT solar_energy_syria.is_org_admin(v_w.organization_id) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = 'P0001';
  END IF;
  IF v_w.status = 'void' THEN
    RAISE EXCEPTION 'WARRANTY_VOID' USING ERRCODE = 'P0001';
  END IF;
  IF btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'VOID_REASON_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE solar_energy_syria.warranties
     SET status = 'void', void_reason = btrim(p_reason), voided_at = now()
   WHERE id = p_warranty_id;
END;
$$;

COMMENT ON FUNCTION solar_energy_syria.void_warranty(uuid, text) IS
  'يُبطل ضماناً بسبب إلزامي. الإبطال نهائي والضمان المُبطَل مجمَّد. التذاكر السابقة تحتفظ بلقطة التغطية لحظة إنشائها.';

-- ------------------------------------------------------------
-- 8) RLS — كل شيء لمدير المؤسسة فقط
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.warranties          ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.ticket_counters     ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.maintenance_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_energy_syria.ticket_events       ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "warranties_admin_all"   ON solar_energy_syria.warranties;
DROP POLICY IF EXISTS "tickets_admin_read"     ON solar_energy_syria.maintenance_tickets;
DROP POLICY IF EXISTS "tickets_admin_update"   ON solar_energy_syria.maintenance_tickets;
DROP POLICY IF EXISTS "tickets_admin_delete"   ON solar_energy_syria.maintenance_tickets;
DROP POLICY IF EXISTS "ticket_events_admin_read"   ON solar_energy_syria.ticket_events;
DROP POLICY IF EXISTS "ticket_events_admin_note"   ON solar_energy_syria.ticket_events;

CREATE POLICY "warranties_admin_all" ON solar_energy_syria.warranties
  FOR ALL USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));

CREATE POLICY "tickets_admin_read" ON solar_energy_syria.maintenance_tickets
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
CREATE POLICY "tickets_admin_update" ON solar_energy_syria.maintenance_tickets
  FOR UPDATE USING (solar_energy_syria.is_org_admin(organization_id))
  WITH CHECK (solar_energy_syria.is_org_admin(organization_id));
-- الحذف: المفتوحة أو الملغاة فقط (تذكرة عُمل عليها تبقى سجلاً)
CREATE POLICY "tickets_admin_delete" ON solar_energy_syria.maintenance_tickets
  FOR DELETE USING (solar_energy_syria.is_org_admin(organization_id) AND status IN ('open','cancelled'));
-- لا سياسة INSERT: الإنشاء عبر create_ticket فقط

CREATE POLICY "ticket_events_admin_read" ON solar_energy_syria.ticket_events
  FOR SELECT USING (solar_energy_syria.is_org_admin(organization_id));
-- من API: ملاحظات يدوية فقط؛ باقي الأحداث تكتبها الدوال والـ Triggers
CREATE POLICY "ticket_events_admin_note" ON solar_energy_syria.ticket_events
  FOR INSERT WITH CHECK (solar_energy_syria.is_org_admin(organization_id) AND kind = 'note');
-- ticket_counters: بلا أي سياسة ⇒ لا وصول لأي عميل API

-- ------------------------------------------------------------
-- 9) الصلاحيات (صريحة: الافتراضية من الترحيل 2 تمنح authenticated كل شيء)
--    warranties: لا كتابة للحالة ولا للإبطال ولا لتاريخ النهاية (Trigger/دالة)
--    maintenance_tickets: قراءة وحذف + تعديل بأعمدة محددة (لا حالة ولا رقم ولا ارتباطات ولا لقطة الضمان)
--    ticket_events: قراءة وإدراج ملاحظات فقط
-- ------------------------------------------------------------
REVOKE ALL ON solar_energy_syria.warranties, solar_energy_syria.ticket_counters,
              solar_energy_syria.maintenance_tickets, solar_energy_syria.ticket_events
  FROM PUBLIC, anon, authenticated;

GRANT SELECT, DELETE ON solar_energy_syria.warranties TO authenticated;
GRANT INSERT (organization_id, customer_id, project_id, item_name, serial_number, coverage_type, start_date, months, notes)
  ON solar_energy_syria.warranties TO authenticated;
GRANT UPDATE (customer_id, project_id, item_name, serial_number, coverage_type, start_date, months, notes)
  ON solar_energy_syria.warranties TO authenticated;

GRANT SELECT, DELETE ON solar_energy_syria.maintenance_tickets TO authenticated;
GRANT UPDATE (title, description, category, ticket_type, priority, assignee_id, scheduled_date, governorate, site_address)
  ON solar_energy_syria.maintenance_tickets TO authenticated;

GRANT SELECT ON solar_energy_syria.ticket_events TO authenticated;
GRANT INSERT (organization_id, ticket_id, kind, body) ON solar_energy_syria.ticket_events TO authenticated;

GRANT ALL ON solar_energy_syria.warranties, solar_energy_syria.ticket_counters,
             solar_energy_syria.maintenance_tickets, solar_energy_syria.ticket_events TO service_role;

REVOKE ALL ON FUNCTION solar_energy_syria.warranties_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.tickets_assign_number()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.tickets_before_write()    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION solar_energy_syria.tickets_log_assignment()  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION solar_energy_syria.create_ticket(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.set_ticket_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.void_warranty(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.create_ticket(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.set_ticket_status(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.void_warranty(uuid, text) TO authenticated, service_role;

-- ============================================================
-- DOWN: supabase/rollback/20260711_maintenance_down.sql
-- ============================================================
