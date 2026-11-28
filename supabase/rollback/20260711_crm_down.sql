-- ============================================================
-- تراجع الترحيل 7 (المرحلة 4): CRM
-- يحذف جداول ودوال CRM فقط. لا أثر على أي schema أخرى ولا على جداول المراحل السابقة.
-- ⚠️ كل العملاء والعملاء المحتملين والمتابعات وسجل النشاط تُفقد.
-- ============================================================

DROP FUNCTION IF EXISTS solar_energy_syria.convert_lead_to_customer(uuid);

DROP TABLE IF EXISTS solar_energy_syria.follow_ups CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.lead_activities CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.leads CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.customer_contacts CASCADE;
DROP TABLE IF EXISTS solar_energy_syria.customers CASCADE;

DROP FUNCTION IF EXISTS solar_energy_syria.follow_ups_before_write();
DROP FUNCTION IF EXISTS solar_energy_syria.log_lead_stage_change();
DROP FUNCTION IF EXISTS solar_energy_syria.leads_before_write();
