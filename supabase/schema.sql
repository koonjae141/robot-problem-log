-- Robot Problem Log: run this once in Supabase → SQL Editor → New query → Run.
-- Creates one table that holds every record (machines, parts, programs, logs, photo info, shared settings)
-- and a storage bucket for photos.

create sequence if not exists public.records_seq;

create table if not exists public.records (
  kind        text    not null,               -- machine | part | program | log | photo | setting
  id          text    not null,
  data        jsonb,                          -- the record itself (null when deleted)
  updated_at  bigint  not null default 0,     -- client time in ms, newest wins
  deleted     boolean not null default false,
  seq         bigint  not null default nextval('public.records_seq'),
  primary key (kind, id)
);

create index if not exists records_seq_idx on public.records (seq);
create index if not exists records_kind_idx on public.records (kind) where not deleted;

-- Every write gets a new seq so devices can pull "what changed since seq N".
-- An older write never overwrites a newer one.
create or replace function public.records_before_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.seq := nextval('public.records_seq');
  return new;
end $$;

drop trigger if exists records_before_write on public.records;
create trigger records_before_write before insert or update on public.records
for each row execute function public.records_before_write();

-- Access: the app uses the anon key. Anyone who has the project URL + anon key can read and write.
-- Keep the key inside the team (it is entered on each device, it is not in the public code).
alter table public.records enable row level security;
drop policy if exists "app read" on public.records;
drop policy if exists "app write" on public.records;
drop policy if exists "app update" on public.records;
create policy "app read"   on public.records for select to anon, authenticated using (true);
create policy "app write"  on public.records for insert to anon, authenticated with check (true);
create policy "app update" on public.records for update to anon, authenticated using (true) with check (true);

-- Photos bucket (private: files are read through the API with the key, not by public URL)
insert into storage.buckets (id, name, public)
values ('robot-photos', 'robot-photos', false)
on conflict (id) do nothing;

drop policy if exists "robot photos read"   on storage.objects;
drop policy if exists "robot photos insert" on storage.objects;
drop policy if exists "robot photos update" on storage.objects;
drop policy if exists "robot photos delete" on storage.objects;
create policy "robot photos read"   on storage.objects for select to anon, authenticated using (bucket_id = 'robot-photos');
create policy "robot photos insert" on storage.objects for insert to anon, authenticated with check (bucket_id = 'robot-photos');
create policy "robot photos update" on storage.objects for update to anon, authenticated using (bucket_id = 'robot-photos');
create policy "robot photos delete" on storage.objects for delete to anon, authenticated using (bucket_id = 'robot-photos');
