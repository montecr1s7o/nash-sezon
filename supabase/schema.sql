-- Наш сезон: схема бази даних (Supabase / Postgres).
-- Запускається один раз на порожньому проєкті в SQL-редакторі.

-- ---------- хто є хто ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null unique check (role in ('krys', 'krysolda'))
);

create function public.is_member() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid()) $$;

create function public.is_krys() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'krys') $$;

-- Перший вхід: людина обирає свою роль. Якщо акаунтів рівно два, другий отримує іншу роль сам.
create function public.claim_role(p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare
  other_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_role not in ('krys', 'krysolda') then raise exception 'bad role'; end if;
  insert into public.profiles (id, role) values (auth.uid(), p_role);
  if (select count(*) from auth.users) = 2 then
    select id into other_id from auth.users where id <> auth.uid() limit 1;
    insert into public.profiles (id, role)
    values (other_id, case when p_role = 'krys' then 'krysolda' else 'krys' end)
    on conflict do nothing;
  end if;
end $$;

-- ---------- дані сезону ----------
create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.day_items (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  title text not null check (char_length(title) between 1 and 80),
  done boolean not null default false,
  done_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.evenings (
  day date primary key,
  film_by uuid not null references auth.users (id),
  dinner_by uuid not null references auth.users (id),
  film_set boolean not null default false,
  dinner_set boolean not null default false,
  revealed boolean not null default false,
  finished boolean not null default false,
  photo_path text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (film_by <> dinner_by),
  check (not revealed or (film_set and dinner_set)),
  check (not finished or revealed)
);

create table public.evening_choices (
  day date not null references public.evenings (day) on delete cascade,
  kind text not null check (kind in ('film', 'dinner')),
  chooser uuid not null default auth.uid() references auth.users (id),
  value text not null check (char_length(value) between 1 and 120),
  primary key (day, kind)
);

create table public.evening_ratings (
  day date not null references public.evenings (day) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id),
  film int check (film between 1 and 5),
  dinner int check (dinner between 1 and 5),
  primary key (day, user_id)
);

create table public.hunts (
  id int primary key check (id between 1 and 4),
  day date not null,
  state text not null default 'hidden' check (state in ('hidden', 'swap', 'done')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create table public.hunt_gifts (
  hunt_id int not null references public.hunts (id) on delete cascade,
  receiver uuid not null default auth.uid() references auth.users (id),
  title text check (title is null or char_length(title) <= 120),
  photo_path text,
  primary key (hunt_id, receiver)
);

create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id),
  title text not null check (char_length(title) between 1 and 120),
  url text check (url is null or char_length(url) <= 500),
  created_at timestamptz not null default now()
);

create table public.wish_claims (
  wish_id uuid primary key references public.wishes (id) on delete cascade,
  claimed_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.rewards (
  threshold int primary key check (threshold in (100, 200, 300)),
  title text not null check (char_length(title) between 1 and 120),
  set_by uuid not null default auth.uid() references auth.users (id)
);

create function public.season_points() returns int
language sql stable security definer set search_path = public as $$
  select ((select count(*) from public.day_items where done) * 5
        + (select count(*) from public.evenings where finished) * 10
        + (select count(*) from public.hunts where state = 'done') * 15)::int
$$;

create function public.reset_season() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_krys() then raise exception 'not allowed'; end if;
  delete from public.day_items where true;
  delete from public.evenings where true;
  delete from public.hunts where true;
end $$;

-- ---------- правила доступу ----------
alter table public.profiles enable row level security;
alter table public.ideas enable row level security;
alter table public.day_items enable row level security;
alter table public.evenings enable row level security;
alter table public.evening_choices enable row level security;
alter table public.evening_ratings enable row level security;
alter table public.hunts enable row level security;
alter table public.hunt_gifts enable row level security;
alter table public.wishes enable row level security;
alter table public.wish_claims enable row level security;
alter table public.rewards enable row level security;

create policy profiles_read on public.profiles for select to authenticated using (public.is_member() or id = auth.uid());

create policy ideas_all on public.ideas for all to authenticated using (public.is_member()) with check (public.is_member());
create policy items_all on public.day_items for all to authenticated using (public.is_member()) with check (public.is_member());
create policy evenings_all on public.evenings for all to authenticated using (public.is_member()) with check (public.is_member());
create policy hunts_all on public.hunts for all to authenticated using (public.is_member()) with check (public.is_member());

-- Вибір фільму чи вечері бачить лише той, хто обрав, доки вечір не розкрито.
create policy choices_read on public.evening_choices for select to authenticated
  using (public.is_member() and (chooser = auth.uid()
    or exists (select 1 from public.evenings e where e.day = evening_choices.day and e.revealed)));
create policy choices_insert on public.evening_choices for insert to authenticated
  with check (public.is_member() and chooser = auth.uid()
    and exists (select 1 from public.evenings e where e.day = evening_choices.day and not e.revealed
      and ((evening_choices.kind = 'film' and e.film_by = auth.uid()) or (evening_choices.kind = 'dinner' and e.dinner_by = auth.uid()))));
create policy choices_update on public.evening_choices for update to authenticated
  using (chooser = auth.uid() and exists (select 1 from public.evenings e where e.day = evening_choices.day and not e.revealed))
  with check (chooser = auth.uid());

create policy ratings_read on public.evening_ratings for select to authenticated using (public.is_member());
create policy ratings_insert on public.evening_ratings for insert to authenticated with check (public.is_member() and user_id = auth.uid());
create policy ratings_update on public.evening_ratings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy gifts_read on public.hunt_gifts for select to authenticated using (public.is_member());
create policy gifts_insert on public.hunt_gifts for insert to authenticated with check (public.is_member() and receiver = auth.uid());
create policy gifts_update on public.hunt_gifts for update to authenticated using (receiver = auth.uid()) with check (receiver = auth.uid());

create policy wishes_read on public.wishes for select to authenticated using (public.is_member());
create policy wishes_insert on public.wishes for insert to authenticated with check (public.is_member() and owner = auth.uid());
create policy wishes_update on public.wishes for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy wishes_delete on public.wishes for delete to authenticated using (owner = auth.uid());

-- Позначку «беру це» бачить лише той, хто її поставив. Власник бажання її не бачить.
create policy claims_read on public.wish_claims for select to authenticated using (claimed_by = auth.uid());
create policy claims_insert on public.wish_claims for insert to authenticated
  with check (public.is_member() and claimed_by = auth.uid()
    and exists (select 1 from public.wishes w where w.id = wish_claims.wish_id and w.owner <> auth.uid()));
create policy claims_delete on public.wish_claims for delete to authenticated using (claimed_by = auth.uid());

-- Нагороду бачить той, хто її задав, а другий побачить після того, як поріг узято.
create policy rewards_read on public.rewards for select to authenticated
  using (public.is_member() and (set_by = auth.uid() or public.season_points() >= threshold));
create policy rewards_insert on public.rewards for insert to authenticated with check (public.is_krys() and set_by = auth.uid());
create policy rewards_update on public.rewards for update to authenticated using (public.is_krys() and set_by = auth.uid()) with check (set_by = auth.uid());

-- ---------- права ----------
revoke all on all tables in schema public from anon;
revoke execute on function public.is_member(), public.is_krys(), public.claim_role(text), public.season_points(), public.reset_season() from public, anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.ideas, public.day_items, public.evenings, public.evening_choices, public.evening_ratings,
  public.hunts, public.hunt_gifts, public.wishes, public.wish_claims, public.rewards
  to authenticated;
revoke insert, update, delete on public.profiles from authenticated;
grant execute on function public.is_member(), public.is_krys(), public.claim_role(text), public.season_points(), public.reset_season() to authenticated;

-- ---------- оновлення наживо ----------
-- wish_claims сюди не входить навмисно: подія про видалення позначки дійшла б і до власника бажання.
alter publication supabase_realtime add table
  public.profiles, public.ideas, public.day_items, public.evenings, public.evening_choices, public.evening_ratings,
  public.hunts, public.hunt_gifts, public.wishes, public.rewards;

-- ---------- фото ----------
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;
create policy photos_read on storage.objects for select to authenticated using (bucket_id = 'photos' and public.is_member());
create policy photos_insert on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.is_member());
create policy photos_update on storage.objects for update to authenticated using (bucket_id = 'photos' and public.is_member()) with check (bucket_id = 'photos' and public.is_member());
create policy photos_delete on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.is_member());
