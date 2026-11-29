-- ============================================================
-- StudyNest: Launch features
-- Paid plans (entitlements), push notifications, terms consent,
-- syllabus, shared class library, weekly digest, audit log, quotas, reports.
-- Safe to run more than once. Nothing here drops or rewrites existing tables.
-- Every table has Row Level Security on; "anon" (logged-out visitors) gets no access at all.
-- ============================================================

-- ---------- 1. ENTITLEMENTS (paid plans) ----------
create table if not exists public.entitlements (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  plan                  text not null default 'free' check (plan in ('free','pro','circle')),
  status                text not null default 'active' check (status in ('active','past_due','canceled')),
  stripe_customer_id    text,
  stripe_subscription_id text,
  current_period_end    timestamptz,
  updated_at            timestamptz default now()
);

alter table public.entitlements enable row level security;

drop policy if exists entitlements_own_select on public.entitlements;
create policy entitlements_own_select on public.entitlements for select to authenticated
  using (user_id = auth.uid());

drop policy if exists entitlements_admin_select on public.entitlements;
create policy entitlements_admin_select on public.entitlements for select to authenticated
  using (public.is_admin());

grant select on public.entitlements to authenticated;

-- ---------- 2. TERMS ACCEPTANCE ----------
create table if not exists public.terms_acceptance (
  user_id     uuid references auth.users(id) on delete cascade,
  version     text not null,
  accepted_at timestamptz default now(),
  primary key (user_id, version)
);

alter table public.terms_acceptance enable row level security;

drop policy if exists terms_own_insert on public.terms_acceptance;
create policy terms_own_insert on public.terms_acceptance for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists terms_own_select on public.terms_acceptance;
create policy terms_own_select on public.terms_acceptance for select to authenticated
  using (user_id = auth.uid());

grant select, insert on public.terms_acceptance to authenticated;

-- ---------- 3. PUSH SUBSCRIPTIONS ----------
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  updated_at timestamptz default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_own_select on public.push_subscriptions;
create policy push_own_select on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());

drop policy if exists push_own_insert on public.push_subscriptions;
create policy push_own_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists push_own_update on public.push_subscriptions;
create policy push_own_update on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists push_own_delete on public.push_subscriptions;
create policy push_own_delete on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- ---------- 4. SYLLABUS ----------
create table if not exists public.syllabus (
  user_id    uuid references auth.users(id) on delete cascade,
  subject    text not null,
  chapter    text not null,
  done       boolean default false,
  updated_at timestamptz default now(),
  primary key (user_id, subject, chapter)
);

alter table public.syllabus enable row level security;

drop policy if exists syllabus_own on public.syllabus;
create policy syllabus_own on public.syllabus for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.syllabus to authenticated;

-- ---------- 5. CLASS LIBRARIES (shared) ----------
create table if not exists public.class_libraries (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references auth.users(id) on delete cascade,
  class_name text not null,
  title      text not null,
  kind       text not null default 'link',
  url        text not null,
  created_at timestamptz default now()
);

alter table public.class_libraries enable row level security;

drop policy if exists class_lib_select on public.class_libraries;
create policy class_lib_select on public.class_libraries for select to authenticated
  using (true);

drop policy if exists class_lib_insert on public.class_libraries;
create policy class_lib_insert on public.class_libraries for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists class_lib_delete on public.class_libraries;
create policy class_lib_delete on public.class_libraries for delete to authenticated
  using (owner_id = auth.uid());

grant select, insert, delete on public.class_libraries to authenticated;

create index if not exists class_libraries_owner_idx on public.class_libraries (owner_id);

-- ---------- 6. GROUP GOALS ----------
create table if not exists public.group_goals (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references auth.users(id) on delete cascade,
  class_name text not null,
  title      text not null,
  target     integer not null check (target > 0),
  progress   integer not null default 0,
  created_at timestamptz default now()
);

alter table public.group_goals enable row level security;

drop policy if exists group_goals_select on public.group_goals;
create policy group_goals_select on public.group_goals for select to authenticated
  using (true);

drop policy if exists group_goals_insert on public.group_goals;
create policy group_goals_insert on public.group_goals for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists group_goals_update on public.group_goals;
create policy group_goals_update on public.group_goals for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists group_goals_delete on public.group_goals;
create policy group_goals_delete on public.group_goals for delete to authenticated
  using (owner_id = auth.uid());

grant select, insert, update, delete on public.group_goals to authenticated;

create index if not exists group_goals_owner_idx on public.group_goals (owner_id);

-- ---------- 7. AUDIT LOG ----------
create table if not exists public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  admin_id   uuid references auth.users(id) on delete set null,
  action     text not null,
  target     text,
  detail     text,
  created_at timestamptz default now()
);

alter table public.audit_log enable row level security;

drop policy if exists audit_admin_select on public.audit_log;
create policy audit_admin_select on public.audit_log for select to authenticated
  using (public.is_admin());

drop policy if exists audit_admin_insert on public.audit_log;
create policy audit_admin_insert on public.audit_log for insert to authenticated
  with check (admin_id = auth.uid() and public.is_admin());

grant select, insert on public.audit_log to authenticated;

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- ---------- 8. USER QUOTAS ----------
create table if not exists public.user_quotas (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  daily_limit  integer not null default 600,
  plan         text default 'free',
  updated_at   timestamptz default now()
);

alter table public.user_quotas enable row level security;

drop policy if exists quotas_own_select on public.user_quotas;
create policy quotas_own_select on public.user_quotas for select to authenticated
  using (user_id = auth.uid());

drop policy if exists quotas_admin_select on public.user_quotas;
create policy quotas_admin_select on public.user_quotas for select to authenticated
  using (public.is_admin());

grant select on public.user_quotas to authenticated;

-- ---------- 9. USER QUOTA USAGE ----------
create table if not exists public.user_quota_usage (
  user_id uuid references auth.users(id) on delete cascade,
  day     date not null default current_date,
  used    integer not null default 0,
  primary key (user_id, day)
);

alter table public.user_quota_usage enable row level security;

drop policy if exists quota_usage_own_select on public.user_quota_usage;
create policy quota_usage_own_select on public.user_quota_usage for select to authenticated
  using (user_id = auth.uid());

grant select on public.user_quota_usage to authenticated;

-- ---------- 10. REPORTS ----------
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_type text not null,
  target_id   text,
  reason      text not null,
  status      text not null default 'open' check (status in ('open','dismissed','actioned')),
  created_at  timestamptz default now()
);

alter table public.reports enable row level security;

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists reports_select_own on public.reports;
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = auth.uid());

drop policy if exists reports_admin_select on public.reports;
create policy reports_admin_select on public.reports for select to authenticated
  using (public.is_admin());

drop policy if exists reports_admin_update on public.reports;
create policy reports_admin_update on public.reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.reports to authenticated;

-- ---------- 11. WEEKLY DIGEST ----------
create table if not exists public.digest_settings (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  enabled    boolean not null default false,
  day_of_week integer not null default 0 check (day_of_week between 0 and 6),
  updated_at timestamptz default now()
);

alter table public.digest_settings enable row level security;

drop policy if exists digest_own_select on public.digest_settings;
create policy digest_own_select on public.digest_settings for select to authenticated
  using (user_id = auth.uid());

drop policy if exists digest_own_insert on public.digest_settings;
create policy digest_own_insert on public.digest_settings for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists digest_own_update on public.digest_settings;
create policy digest_own_update on public.digest_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.digest_settings to authenticated;

-- Verify
select 'entitlements' as table_name, count(*) from public.entitlements
union all select 'terms_acceptance', count(*) from public.terms_acceptance
union all select 'push_subscriptions', count(*) from public.push_subscriptions
union all select 'syllabus', count(*) from public.syllabus
union all select 'class_libraries', count(*) from public.class_libraries
union all select 'group_goals', count(*) from public.group_goals
union all select 'audit_log', count(*) from public.audit_log
union all select 'user_quotas', count(*) from public.user_quotas
union all select 'user_quota_usage', count(*) from public.user_quota_usage
union all select 'reports', count(*) from public.reports
union all select 'digest_settings', count(*) from public.digest_settings;
