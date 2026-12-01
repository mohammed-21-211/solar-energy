-- ============================================================
-- الترحيل 14: إشعارات لوحة التحكم
--
-- • notifications: إشعار واحد لكل حدث على مستوى المؤسسة. يكتبه Trigger فقط (لا كتابة من أي دور).
--   القراءة لمن يملك قراءة القسم المرتبط (area) — طلبات المتجر → sales.
-- • notification_reads: حالة القراءة لكل مستخدم على حدة. تُكتب عبر دالتين فقط.
-- • orders_notify_after_insert: كل طلب جديد من المتجر (channel = 'online') يولّد إشعار new_order.
--   الطلبات اليدوية وأوامر البيع من العروض لا تولّد إشعاراً (يسجّلها الموظف بنفسه).
-- • تنظيف تلقائي: الإشعارات الأقدم من 180 يوماً تُحذف عند إدراج إشعار جديد للمؤسسة.
--
-- لا يلمس أي كائن خارج المخطط solar_energy_syria. التراجع: supabase/rollback/20260711_notifications_down.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS solar_energy_syria.notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind            text NOT NULL,
  area            text NOT NULL,
  title           text NOT NULL,
  body            text NOT NULL DEFAULT '',
  link            text NOT NULL DEFAULT '',
  entity_id       uuid,
  data            jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_kind_valid CHECK (kind IN ('new_order')),
  CONSTRAINT notifications_link_internal CHECK (link = '' OR link LIKE '/admin%')
);
CREATE INDEX IF NOT EXISTS notifications_org_time_idx
  ON solar_energy_syria.notifications (organization_id, created_at DESC);

COMMENT ON TABLE solar_energy_syria.notifications IS
  'إشعارات لوحة التحكم: يكتبها Trigger فقط. القراءة لمن يقرأ القسم area. حالة القراءة في notification_reads.';

CREATE TABLE IF NOT EXISTS solar_energy_syria.notification_reads (
  notification_id uuid NOT NULL REFERENCES solar_energy_syria.notifications(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL,
  read_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id)
);
CREATE INDEX IF NOT EXISTS notification_reads_user_idx
  ON solar_energy_syria.notification_reads (user_id);

COMMENT ON TABLE solar_energy_syria.notification_reads IS
  'من قرأ أي إشعار. يرى المستخدم صفوفه فقط، والكتابة عبر mark_notifications_read / mark_all_notifications_read.';

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
ALTER TABLE solar_energy_syria.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_read" ON solar_energy_syria.notifications;
CREATE POLICY "notifications_read" ON solar_energy_syria.notifications
  FOR SELECT TO authenticated
  USING (solar_energy_syria.can_read(organization_id, area));

ALTER TABLE solar_energy_syria.notification_reads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notification_reads_own" ON solar_energy_syria.notification_reads;
CREATE POLICY "notification_reads_own" ON solar_energy_syria.notification_reads
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON solar_energy_syria.notifications      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON solar_energy_syria.notification_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT ON solar_energy_syria.notifications      TO authenticated;
GRANT SELECT ON solar_energy_syria.notification_reads TO authenticated;
GRANT ALL ON solar_energy_syria.notifications      TO service_role;
GRANT ALL ON solar_energy_syria.notification_reads TO service_role;

-- ------------------------------------------------------------
-- Trigger: طلب جديد من المتجر → إشعار
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION solar_energy_syria.orders_notify_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_name text := nullif(btrim(coalesce(NEW.customer_name, '')), '');
BEGIN
  IF v_name IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT nullif(btrim(coalesce(p.full_name, p.email, '')), '') INTO v_name
      FROM public.profiles p WHERE p.id = NEW.user_id;
  END IF;

  INSERT INTO solar_energy_syria.notifications
    (organization_id, kind, area, title, body, link, entity_id, data)
  VALUES (
    NEW.organization_id, 'new_order', 'sales',
    'طلب جديد ' || coalesce(nullif(NEW.order_number, ''), ''),
    coalesce(v_name, 'عميل'),
    '/admin/orders/' || NEW.id::text,
    NEW.id,
    jsonb_build_object(
      'order_number',  coalesce(NEW.order_number, ''),
      'customer_name', coalesce(v_name, ''),
      'total',         NEW.total_amount,
      'currency',      coalesce(NEW.currency, 'SYP'),
      'phone',         coalesce(NEW.phone, '')
    ));

  DELETE FROM solar_energy_syria.notifications
   WHERE organization_id = NEW.organization_id
     AND created_at < now() - interval '180 days';

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION solar_energy_syria.orders_notify_after_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_notify_new ON solar_energy_syria.orders;
CREATE TRIGGER orders_notify_new
  AFTER INSERT ON solar_energy_syria.orders
  FOR EACH ROW
  WHEN (NEW.channel = 'online')
  EXECUTE FUNCTION solar_energy_syria.orders_notify_after_insert();

-- ------------------------------------------------------------
-- الدوال: العدّاد ووضع علامة «مقروء»
-- ------------------------------------------------------------

-- عدد الإشعارات غير المقروءة للمستخدم الحالي (RLS تطبَّق: SECURITY INVOKER)
CREATE OR REPLACE FUNCTION solar_energy_syria.notifications_unread_count(p_organization_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = solar_energy_syria, public
AS $$
  SELECT count(*)::int
    FROM solar_energy_syria.notifications n
   WHERE n.organization_id = p_organization_id
     AND NOT EXISTS (
       SELECT 1 FROM solar_energy_syria.notification_reads r
        WHERE r.notification_id = n.id AND r.user_id = auth.uid());
$$;

-- يضع علامة «مقروء» على إشعارات محدّدة يحق للمستخدم قراءتها. يعيد عدد ما عُلِّم.
CREATE OR REPLACE FUNCTION solar_energy_syria.mark_notifications_read(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_user  uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN 0;
  END IF;
  IF cardinality(p_ids) > 500 THEN
    RAISE EXCEPTION 'TOO_MANY_IDS' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.notification_reads (notification_id, user_id)
  SELECT n.id, v_user
    FROM solar_energy_syria.notifications n
   WHERE n.id = ANY (p_ids)
     AND solar_energy_syria.can_read(n.organization_id, n.area)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- يضع علامة «مقروء» على كل إشعارات المؤسسة التي يحق للمستخدم قراءتها
CREATE OR REPLACE FUNCTION solar_energy_syria.mark_all_notifications_read(p_organization_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = solar_energy_syria, public
AS $$
DECLARE
  v_user  uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO solar_energy_syria.notification_reads (notification_id, user_id)
  SELECT n.id, v_user
    FROM solar_energy_syria.notifications n
   WHERE n.organization_id = p_organization_id
     AND solar_energy_syria.can_read(n.organization_id, n.area)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION solar_energy_syria.notifications_unread_count(uuid)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.mark_notifications_read(uuid[])   FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION solar_energy_syria.mark_all_notifications_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION solar_energy_syria.notifications_unread_count(uuid)  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.mark_notifications_read(uuid[])   TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION solar_energy_syria.mark_all_notifications_read(uuid) TO authenticated, service_role;
