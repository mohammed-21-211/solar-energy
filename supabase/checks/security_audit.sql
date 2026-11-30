-- فحص أمني وأدائي آلي لمخطط solar_energy_syria — قراءة فقط (لا يغيّر شيئاً).
-- يعمل على القاعدة الحيّة:  supabase db query --linked -f supabase/checks/security_audit.sql
-- ويعمل محلياً ضمن:        node supabase/checks/local-rls/security.mjs
-- كل صف في النتيجة = مخالفة. النتيجة الفارغة = نجاح. severity: error (يوقف التسليم) | warn (يُراجع).
--
-- الدوال المسموح بها لـ anon (واجهة المتجر العامة) تُعلَن هنا صراحةً؛ أي دالة أخرى مكشوفة لـ anon مخالفة.

with
s as (select 'solar_energy_syria'::name as sch),
-- دوال مسموح أن يستدعيها الزائر غير المسجّل (يجب أن تكون مبرَّرة وموثقة)
anon_allowed(fn) as (values ('can_manage_branding')),
-- جداول رفض-شامل مقصودة (تُدار عبر دوال SECURITY DEFINER فقط)
deny_all_ok(t) as (values ('order_counters'),('project_counters'),('quote_counters'),('ticket_counters'),('rbac_original')),
-- جداول واجهة المتجر العامة المقصودة (قراءة فقط للزائر) — موثّقة في docs/SECURITY.md
public_tables(t) as (values ('products'),('product_categories'),('product_brands'),('company_settings')),
tbls as (
  select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, s
   where n.nspname = s.sch and c.relkind in ('r','p')
),
rels as (
  select c.oid, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, s
   where n.nspname = s.sch and c.relkind in ('r','p','v','m','f')
),
fns as (
  select p.oid, p.proname, p.prosecdef, p.proconfig, p.proacl,
         pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace, s
   where n.nspname = s.sch and p.prokind = 'f'
)
-- 1) جدول بلا RLS
select 'rls_disabled' as check, 'error' as severity, relname::text as object, 'RLS غير مفعّل' as detail from tbls where not relrowsecurity
union all
-- 2) جدول RLS بلا أي سياسة (رفض شامل؛ مقبول فقط إن كان مقصوداً)
select 'rls_no_policy', 'warn', t.relname::text, 'RLS مفعّل بلا سياسات (رفض كامل) — تأكد أنه مقصود'
  from tbls t where t.relrowsecurity
   and not exists (select 1 from pg_policy p where p.polrelid = t.oid)
   and t.relname not in (select t from deny_all_ok)
union all
-- 3) صلاحيات جداول لـ anon أو PUBLIC (يجب ألا يوجد؛ الزائر يمرّ عبر دوال/عروض محدّدة)
select 'anon_table_grant', 'error', t.relname::text || ' → ' || g.grantee || ':' || g.privilege_type, 'صلاحية جدول/عرض ممنوحة للزائر/PUBLIC'
  from rels t
  join information_schema.role_table_grants g
    on g.table_schema = (select sch from s) and g.table_name = t.relname
 where g.grantee in ('anon','PUBLIC')
   and not (g.privilege_type = 'SELECT' and t.relname in (select t from public_tables))
union all
-- 4) سياسة مفتوحة (using true / with check true) لأي أمر كتابة أو لدور anon
select 'policy_open', 'error', pol.tablename || '.' || pol.policyname,
       'سياسة ' || pol.cmd || ' مفتوحة (true) للأدوار ' || array_to_string(pol.roles, ',')
  from pg_policies pol, s
 where pol.schemaname = s.sch
   and (coalesce(pol.qual,'') in ('true','(true)') or coalesce(pol.with_check,'') in ('true','(true)'))
   and (pol.cmd <> 'SELECT' or 'anon' = any(pol.roles) or 'public' = any(pol.roles))
   and not (pol.cmd = 'SELECT' and pol.tablename in (select t from public_tables))
union all
-- 6) دالة SECURITY DEFINER بلا search_path ثابت (خطر حقن مخطط)
select 'definer_no_search_path', 'error', f.proname || '(' || f.args || ')', 'SECURITY DEFINER بلا search_path'
  from fns f
 where f.prosecdef and not exists (select 1 from unnest(coalesce(f.proconfig, '{}')) c where c like 'search_path=%')
union all
-- 7) دالة SECURITY DEFINER قابلة للتنفيذ من PUBLIC/anon وغير مصرّح بها
select 'definer_public_exec', 'error', f.proname || '(' || f.args || ')', 'SECURITY DEFINER قابلة للتنفيذ من PUBLIC/anon'
  from fns f
 where f.prosecdef
   and f.proname not in (select fn from anon_allowed)
   and (f.proacl is null                               -- NULL = الافتراضي: PUBLIC تنفّذ
        or exists (select 1 from aclexplode(f.proacl) a
                    where a.privilege_type = 'EXECUTE'
                      and (a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon'))))
union all
-- 8) أي دالة (غير definer) قابلة للتنفيذ من anon — مراجعة
select 'invoker_anon_exec', 'warn', f.proname || '(' || f.args || ')', 'دالة قابلة للتنفيذ من anon'
  from fns f
 where not f.prosecdef
   and f.proname not in (select fn from anon_allowed)
   and exists (select 1 from aclexplode(coalesce(f.proacl, acldefault('f', (select proowner from pg_proc where oid = f.oid)))) a
                where a.privilege_type = 'EXECUTE'
                  and (a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon')))
   and f.proname !~ '^(.*_(before|after)_.*|.*_trg|.*_trigger)$'
union all
-- 9) عرض بلا security_invoker (يتجاوز RLS لصالح مالك العرض)
select 'view_not_invoker', 'error', c.relname::text, 'عرض بلا security_invoker=true'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace, s
 where n.nspname = s.sch and c.relkind = 'v'
   and not coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false)
union all
-- 10) مفتاح أجنبي بلا فهرس تبدأ أعمدته الأولى بأعمدة المفتاح نفسها (بأي ترتيب) — بطء الربط والحذف المتسلسل
select 'fk_no_index', 'warn',
       t.relname || '.' || (select string_agg(a.attname, ',' order by k.ord) from unnest(con.conkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum),
       'مفتاح أجنبي بلا فهرس'
  from pg_constraint con join tbls t on t.oid = con.conrelid
 where con.contype = 'f'
   and not (select bool_and(a.attname in ('created_by','updated_by','voided_by')) from unnest(con.conkey) k join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k)
   and not exists (
     select 1 from pg_index i
      where i.indrelid = con.conrelid
        and i.indpred is null
        and (select array_agg(x order by x) from unnest((i.indkey::int2[])[0:cardinality(con.conkey)-1]) x)
          = (select array_agg(x order by x) from unnest(con.conkey) x))
union all
-- 11) جدول فيه organization_id بلا فهرس يبدأ به (كل سياسات RLS تفلتر به)
select 'org_id_no_index', 'warn', t.relname::text, 'لا فهرس يبدأ بـ organization_id'
  from tbls t
  join pg_attribute a on a.attrelid = t.oid and a.attname = 'organization_id' and not a.attisdropped
 where not exists (select 1 from pg_index i where i.indrelid = t.oid and i.indkey[0] = a.attnum)
union all
-- 12) صلاحيات تسلسلات/أنواع ممنوحة لـ anon
select 'anon_sequence_grant', 'error', c.relname::text, 'تسلسل ممنوح لـ anon'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace, s
 where n.nspname = s.sch and c.relkind = 'S'
   and c.relacl is not null
   and exists (select 1 from aclexplode(c.relacl) a where a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon'))
order by 1, 3;
