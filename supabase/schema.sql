-- ҰБТ Математика: пайдаланушылар, рөлдер және нәтижелер.
-- Бұл файл әр build кезінде қайта орындалады, сондықтан бәрі қайталауға қауіпсіз (idempotent).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.results (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null,
  got int not null,
  max int not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists results_user_id_idx on public.results(user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.results enable row level security;

-- Ағымдағы пайдаланушының рөлі
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Тіркелгенде профиль жасау. Ең бірінші тіркелген адам — админ.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, full_name, role)
  values (
    new.id,
    lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when exists (select 1 from public.profiles) then 'student' else 'admin' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Логинмен кіргендіктен email растау қажет емес: тіркелгенде бірден расталады.
create or replace function public.auto_confirm_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email like '%@ubt-math.app' then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_autoconfirm on auth.users;
create trigger on_auth_user_autoconfirm
  before insert on auth.users
  for each row execute function public.auto_confirm_user();

-- Логин бос па? (тіркелу формасы үшін)
create or replace function public.username_taken(u text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where username = lower(u))
$$;
grant execute on function public.username_taken(text) to anon, authenticated;

-- ---------- Ережелер (RLS) ----------
drop policy if exists "profiles: өз профилі" on public.profiles;
create policy "profiles: өз профилі" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "profiles: мұғалім мен админ бәрін көреді" on public.profiles;
create policy "profiles: мұғалім мен админ бәрін көреді" on public.profiles
  for select using (public.my_role() in ('teacher', 'admin'));

drop policy if exists "profiles: тек админ өзгертеді" on public.profiles;
create policy "profiles: тек админ өзгертеді" on public.profiles
  for update using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists "results: өз нәтижелері" on public.results;
create policy "results: өз нәтижелері" on public.results
  for select using (user_id = auth.uid());

drop policy if exists "results: мұғалім мен админ бәрін көреді" on public.results;
create policy "results: мұғалім мен админ бәрін көреді" on public.results
  for select using (public.my_role() in ('teacher', 'admin'));

drop policy if exists "results: тек өзіне жазады" on public.results;
create policy "results: тек өзіне жазады" on public.results
  for insert with check (user_id = auth.uid());

drop policy if exists "results: админ өшіреді" on public.results;
create policy "results: админ өшіреді" on public.results
  for delete using (public.my_role() = 'admin');

-- Сайт иесі — админ
update public.profiles set role = 'admin'
where full_name = 'Ерсайын Құрманәлі' and role <> 'admin';

-- Оқушыны кім жасағаны (мұғалім/админ)
alter table public.profiles add column if not exists created_by uuid references public.profiles(id) on delete set null;
