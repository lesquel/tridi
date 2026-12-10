-- Publishing is a choice of account holders, models carry a description,
-- and likes need an account.
alter table public.models
  add column description text check (description is null or char_length(description) <= 300),
  add column published boolean not null default false;

-- Everything shown in the gallery so far stays visible.
update public.models set published = true where thumb_path is not null;

create index models_published_new_idx on public.models (created_at desc) where published;
create index models_published_top_idx on public.models (likes desc, created_at desc) where published;

grant update (published) on public.models to authenticated;

drop policy "owner updates model" on public.models;
create policy "owner updates model" on public.models
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (published = false or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  );

drop policy "visitor adds own like" on public.likes;
create policy "account adds own like" on public.likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );
