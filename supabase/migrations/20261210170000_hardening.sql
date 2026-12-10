-- Hardening after review: storage read policy, thumb_path ownership,
-- generation attempts for rate limiting, explicit grants.

-- Upload with upsert needs SELECT on the object in addition to INSERT/UPDATE.
create policy "visitor reads own thumbs" on storage.objects
  for select to authenticated
  using (bucket_id = 'thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- thumb_path may only point at the owner's own file for that model.
alter table public.models
  add constraint models_thumb_path_own
  check (thumb_path is null or thumb_path = user_id::text || '/' || id::text || '.png');

-- One row per generation attempt; the generate Edge Function counts them
-- for the hourly limit. Only the service role reads and writes this table.
create table public.generations (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index generations_user_idx on public.generations (user_id, created_at desc);

alter table public.generations enable row level security;
revoke all on public.generations from anon, authenticated;

-- Explicit grants, in case default privileges are missing.
grant select on public.models, public.likes to anon, authenticated;
grant delete on public.models to authenticated;
grant insert, delete on public.likes to authenticated;
