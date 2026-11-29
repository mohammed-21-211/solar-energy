-- ============================================================
-- تراجع الترحيل 10 (المرحلة 7): مشاريع التركيب
-- يحذف كائنات المرحلة 7 ويعيد جدول expenses إلى شكله بعد الترحيل 9.
-- ⚠️ تُفقد: المشاريع ومراحلها ومهامها وفرقها وفريق الشركة. تبقى المصاريف (تُفصل عن مشاريعها).
-- ⚠️ المصاريف بالفئات الجديدة (مواد/عمالة/مقاولو باطن) تتحول إلى «أخرى».
-- ============================================================

DROP FUNCTION IF EXISTS solar_energy_syria.move_project_stage(uuid, integer);
DROP FUNCTION IF EXISTS solar_energy_syria.set_project_status(uuid, text, text);
DROP FUNCTION IF EXISTS solar_energy_syria.create_project(uuid, jsonb);

-- المصاريف: فصل المشروع واستعادة قيد الفئات القديم
ALTER TABLE solar_energy_syria.expenses DROP CONSTRAINT IF EXISTS expenses_project_fk;
DROP INDEX IF EXISTS solar_energy_syria.expenses_project_idx;
ALTER TABLE solar_energy_syria.expenses DROP COLUMN IF EXISTS project_id;

ALTER TABLE solar_energy_syria.expenses DROP CONSTRAINT IF EXISTS expenses_category_valid;
UPDATE solar_energy_syria.expenses SET category = 'other' WHERE category IN ('materials','labor','subcontract');
ALTER TABLE solar_energy_syria.expenses ADD CONSTRAINT expenses_category_valid CHECK (category IN
  ('rent','salaries','transport','fuel','marketing','utilities','maintenance','supplies','taxes','other'));

DROP TABLE IF EXISTS solar_energy_syria.project_tasks CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.project_members CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.project_stages CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.projects CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.project_counters CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.team_members CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.project_children_guard();
DROP FUNCTION IF EXISTS solar_energy_syria.project_members_after_delete();
DROP FUNCTION IF EXISTS solar_energy_syria.project_tasks_before_write();
DROP FUNCTION IF EXISTS solar_energy_syria.project_stages_before_write();
DROP FUNCTION IF EXISTS solar_energy_syria.projects_before_update();
DROP FUNCTION IF EXISTS solar_energy_syria.projects_assign_number();
