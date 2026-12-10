-- Tridi schema: models, likes, thumbnails bucket, realtime.

create table public.models (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  prompt text not null check (char_length(prompt) between 1 and 200),
  style text not null check (style in ('suave', 'lowpoly', 'anime', 'bloques', 'pixel')),
  parts jsonb not null,
  scene jsonb not null,
  part_count int not null check (part_count between 1 and 80),
  thumb_path text,
  likes int not null default 0,
  created_at timestamptz not null default now()
);

create index models_created_idx on public.models (created_at desc) where thumb_path is not null;
create index models_top_idx on public.models (likes desc, created_at desc) where thumb_path is not null;
create index models_user_idx on public.models (user_id, created_at desc);

create table public.likes (
  model_id uuid not null references public.models (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (model_id, user_id)
);

create index likes_user_idx on public.likes (user_id);

alter table public.models enable row level security;
alter table public.likes enable row level security;

-- Anyone can look. Rows are inserted only by the generate Edge Function
-- (service role), so visitors cannot write parts by hand.
create policy "models are public" on public.models
  for select to anon, authenticated using (true);

create policy "owner deletes model" on public.models
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "owner updates model" on public.models
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- The owner may only change the thumbnail path.
revoke update on public.models from anon, authenticated;
grant update (thumb_path) on public.models to authenticated;
revoke insert on public.models from anon, authenticated;

create policy "likes are public" on public.likes
  for select to anon, authenticated using (true);

create policy "visitor adds own like" on public.likes
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "visitor removes own like" on public.likes
  for delete to authenticated using (user_id = (select auth.uid()));

-- Keep models.likes in step with the likes table.
create function public.sync_likes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.models set likes = likes + 1 where id = new.model_id;
  else
    update public.models set likes = greatest(likes - 1, 0) where id = old.model_id;
  end if;
  return null;
end;
$$;

create trigger likes_sync
  after insert or delete on public.likes
  for each row execute function public.sync_likes();

-- Realtime: the gallery listens to updates and deletes of models.
alter publication supabase_realtime add table public.models;
alter table public.models replica identity full;

-- Storage: public thumbnails, each visitor writes only inside their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbs', 'thumbs', true, 524288, array['image/png'])
on conflict (id) do nothing;

create policy "visitor uploads own thumbs" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "visitor replaces own thumbs" on storage.objects
  for update to authenticated
  using (bucket_id = 'thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "visitor deletes own thumbs" on storage.objects
  for delete to authenticated
  using (bucket_id = 'thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);
