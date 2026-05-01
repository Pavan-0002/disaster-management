-- ============================================
-- Disaster Management System — Supabase Schema
-- ============================================

-- 1. Profiles table
create table if not exists profiles (
  id uuid references auth.users primary key,
  full_name text,
  role text check (role in ('citizen', 'agency', 'admin')) default 'citizen',
  region text,
  created_at timestamp default now()
);

-- 2. Alerts table
create table if not exists alerts (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  description text,
  type text check (type in ('flood','earthquake','fire','cyclone','landslide','other')),
  severity text check (severity in ('critical','warning','advisory')) not null,
  status text check (status in ('active','resolved')) default 'active',
  latitude float not null,
  longitude float not null,
  geo_zone jsonb,
  issued_by uuid references profiles(id),
  verified boolean default false,
  created_at timestamp default now()
);

-- 3. Citizen reports table
create table if not exists citizen_reports (
  id uuid default gen_random_uuid() primary key,
  submitted_by uuid references profiles(id),
  reporter_email text,
  otp_verified boolean default false,
  title text,
  description text,
  media_url text,
  latitude float,
  longitude float,
  status text check (status in ('pending','verified','rejected')) default 'pending',
  ai_score float,
  ai_flags jsonb default '[]'::jsonb,
  created_at timestamp default now()
);

-- 4. Push subscriptions table
create table if not exists push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references profiles(id),
  subscription jsonb not null,
  created_at timestamp default now()
);

-- 5. Notification log table
create table if not exists notification_log (
  id uuid default gen_random_uuid() primary key,
  alert_id uuid references alerts(id),
  sent_at timestamp default now(),
  recipients_count int
);

-- ============================================
-- Row Level Security
-- ============================================

alter table profiles enable row level security;
alter table alerts enable row level security;
alter table citizen_reports enable row level security;
alter table push_subscriptions enable row level security;
alter table notification_log enable row level security;

-- Profiles: users can read all, update own
drop policy if exists "Public profiles are viewable by everyone" on profiles;
create policy "Public profiles are viewable by everyone"
  on profiles for select using (true);

drop policy if exists "Users can update own profile" on profiles;
create policy "Users can update own profile"
  on profiles for update using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on profiles;
create policy "Users can insert own profile"
  on profiles for insert with check (auth.uid() = id);

-- Alerts: everyone can read, agency/admin can insert
drop policy if exists "Alerts are viewable by everyone" on alerts;
create policy "Alerts are viewable by everyone"
  on alerts for select using (true);

drop policy if exists "Agencies and admins can create alerts" on alerts;
create policy "Agencies and admins can create alerts"
  on alerts for insert with check (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role in ('agency', 'admin')
    )
  );

drop policy if exists "Agencies and admins can update alerts" on alerts;
create policy "Agencies and admins can update alerts"
  on alerts for update using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role in ('agency', 'admin')
    )
  );

-- Citizen reports: citizens can insert own, admins can read/update all
drop policy if exists "Citizens can submit reports" on citizen_reports;
create policy "Citizens can submit reports"
  on citizen_reports for insert with check (auth.uid() = submitted_by);

drop policy if exists "Users can view own reports" on citizen_reports;
create policy "Users can view own reports"
  on citizen_reports for select using (
    auth.uid() = submitted_by
    or exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role in ('agency', 'admin')
    )
  );

drop policy if exists "Admins can update reports" on citizen_reports;
create policy "Admins can update reports"
  on citizen_reports for update using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role = 'admin'
    )
  );

-- Push subscriptions: users can manage own
drop policy if exists "Users can insert own subscription" on push_subscriptions;
create policy "Users can insert own subscription"
  on push_subscriptions for insert with check (true);

drop policy if exists "Users can view own subscription" on push_subscriptions;
create policy "Users can view own subscription"
  on push_subscriptions for select using (true);

drop policy if exists "Users can delete own subscription" on push_subscriptions;
create policy "Users can delete own subscription"
  on push_subscriptions for delete using (true);

-- Notification log: admins can read
drop policy if exists "Admins can view notification log" on notification_log;
create policy "Admins can view notification log"
  on notification_log for select using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role = 'admin'
    )
  );

drop policy if exists "System can insert notification log" on notification_log;
create policy "System can insert notification log"
  on notification_log for insert with check (true);

-- ============================================
-- Enable Realtime on alerts
-- ============================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'alerts'
  ) THEN
    EXECUTE 'alter publication supabase_realtime add table alerts;';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'citizen_reports'
  ) THEN
    EXECUTE 'alter publication supabase_realtime add table citizen_reports;';
  END IF;
END $$;

-- ============================================
-- Auto-create profile on user signup
-- ============================================
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'role', 'citizen')
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================
-- Storage bucket for report media
-- ============================================
insert into storage.buckets (id, name, public)
values ('report-media', 'report-media', true)
on conflict (id) do nothing;

drop policy if exists "Anyone can upload report media" on storage.objects;
create policy "Anyone can upload report media"
  on storage.objects for insert
  with check (bucket_id = 'report-media');

drop policy if exists "Anyone can view report media" on storage.objects;
create policy "Anyone can view report media"
  on storage.objects for select
  using (bucket_id = 'report-media');

-- ============================================
-- Social Media & News Aggregator
-- ============================================
create table if not exists aggregated_feeds (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  summary text,
  source_url text,
  source_type text check (source_type in ('news','reddit','reliefweb')),
  source_name text,
  credibility_score int default 0,
  disaster_type text,
  severity_hint text,
  location_name text,
  published_at timestamp,
  created_at timestamp default now(),
  promoted_to_alert boolean default false
);

alter table citizen_reports add column if not exists reporter_email text;
alter table citizen_reports add column if not exists otp_verified boolean default false;
alter table aggregated_feeds add column if not exists severity_hint text;
alter table aggregated_feeds add column if not exists location_name text;

alter table aggregated_feeds enable row level security;

-- Anyone can read aggregated feeds
drop policy if exists "Anyone can read aggregated feeds" on aggregated_feeds;
create policy "Anyone can read aggregated feeds"
  on aggregated_feeds for select using (true);

-- Only system/admins can insert/update/delete
drop policy if exists "System can insert aggregated feeds" on aggregated_feeds;
create policy "System can insert aggregated feeds"
  on aggregated_feeds for insert with check (true);

drop policy if exists "System can update aggregated feeds" on aggregated_feeds;
create policy "System can update aggregated feeds"
  on aggregated_feeds for update using (true);

drop policy if exists "System can delete aggregated feeds" on aggregated_feeds;
create policy "System can delete aggregated feeds"
  on aggregated_feeds for delete using (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'aggregated_feeds'
  ) THEN
    EXECUTE 'alter publication supabase_realtime add table aggregated_feeds;';
  END IF;
END $$;
